-- Utskick, supportärenden, begränsningar per besökare och underlag för landningssidor.

create table public.support_tickets (
  id bigint generated always as identity (start with 1001) primary key,
  user_id uuid references public.profiles (id) on delete set null,
  email text not null check (char_length(email) <= 254),
  subject text not null check (char_length(subject) between 3 and 120),
  body text not null check (char_length(body) between 10 and 4000),
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index support_tickets_open_idx on public.support_tickets (created_at) where closed_at is null;
create index support_tickets_user_idx on public.support_tickets (user_id);
alter table public.support_tickets enable row level security;
create policy "Personal läser ärenden" on public.support_tickets for select to authenticated using ((select private.is_staff()));
create policy "Personal stänger ärenden" on public.support_tickets for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
grant select on public.support_tickets to authenticated;
grant update (closed_at) on public.support_tickets to authenticated;
grant all on public.support_tickets to service_role;

-- Räknare för servern, till exempel per IP-adress (som hash).
create function public.take_limit(p_key text, p_max int, p_minutes int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.rate_limit(p_key, p_max, make_interval(mins => p_minutes));
  return true;
exception when sqlstate 'PT429' then return false;
end $$;

-- Hämtar utskick som ska iväg. Varje försök skjuter fram nästa, så att inget skickas dubbelt.
create function public.claim_deliveries(p_channel text, p_limit int default 100) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  with due as (
    select d.id from public.notification_deliveries d
    where d.channel = p_channel and d.sent_at is null and d.send_after <= now() and d.attempts < 6
    order by d.send_after limit p_limit for update skip locked),
  taken as (
    update public.notification_deliveries d set attempts = d.attempts + 1,
      send_after = now() + interval '5 minutes' * power(3, d.attempts)
    from due where d.id = due.id returning d.id, d.notification_id, d.digest)
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'digest', t.digest, 'user_id', n.user_id, 'type', n.type, 'title', n.title,
      'body', n.body, 'link', n.link, 'read', n.read_at is not null, 'email', u.email, 'unsubscribe', s.unsubscribe_token) order by n.created_at), '[]')
    into result from taken t join public.notifications n on n.id = t.notification_id join auth.users u on u.id = n.user_id
    join public.notification_settings s on s.user_id = n.user_id;
  return result;
end $$;

create function public.finish_deliveries(p_ids bigint[], p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update public.notification_deliveries set sent_at = case when p_error is null then now() end, last_error = p_error where id = any (p_ids);
$$;

-- Antal aktiva annonser per huvudkategori och ort.
create function public.landing_counts() returns table (category text, city text, city_slug text, n bigint, latest timestamptz)
language sql stable security invoker set search_path = '' as $$
  select coalesce(p.slug, c.slug), min(l.city), l.city_slug, count(*), max(l.published_at)
  from public.listings l join public.categories c on c.id = l.category_id left join public.categories p on p.id = c.parent_id
  where l.status = 'published' and l.review_state = 'clear' and l.expires_at > now()
  group by 1, l.city_slug;
$$;

revoke execute on function public.take_limit(text, int, int), public.claim_deliveries(text, int),
  public.finish_deliveries(bigint[], text), public.landing_counts() from public, anon, authenticated;
grant execute on function public.take_limit(text, int, int), public.claim_deliveries(text, int),
  public.finish_deliveries(bigint[], text) to service_role;
grant execute on function public.landing_counts() to anon, authenticated, service_role;