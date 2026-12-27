-- Mejl som enda kanal för notiser, utskick som startas av databasen, och gallring av gamla uppgifter.

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

-- Pushnotiser finns inte längre.
drop table public.push_subscriptions;
alter table public.notification_settings drop column push_enabled;
alter table public.watches drop column via_push;
alter table public.notification_deliveries drop constraint notification_deliveries_channel_check;
alter table public.notification_deliveries alter column channel set default 'email',
  add constraint notification_deliveries_channel_check check (channel = 'email');

-- Nyckeln skapas här och lämnar aldrig databasen annat än i anropet till den egna webbplatsen.
create table private.mail_state (
  id boolean primary key default true check (id),
  token text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  last_call timestamptz
);
insert into private.mail_state default values;
-- Ett skickat mejl per rad, utan mottagare. Används för att hålla mejltjänstens gränser.
create table private.mail_log (
  id bigint generated always as identity primary key,
  kind text not null check (char_length(kind) <= 20),
  created_at timestamptz not null default now()
);
create index mail_log_created_idx on private.mail_log (created_at);
alter table private.mail_state enable row level security;
alter table private.mail_log enable row level security;

insert into public.app_settings values
  ('mail_per_day', '100', 'Mejl per dygn som mejltjänsten tillåter. Notiser stannar vid 80 procent, så att inloggningsmejl alltid ryms.'),
  ('mail_per_month', '3000', 'Mejl per månad som mejltjänsten tillåter. Notiser stannar vid 90 procent.');

-- Så många notismejl som ryms just nu.
create function private.mail_left() returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(
    floor(0.8 * (select (value #>> '{}')::int from public.app_settings where key = 'mail_per_day'))
      - (select count(*) from private.mail_log where created_at > now() - interval '24 hours'),
    floor(0.9 * (select (value #>> '{}')::int from public.app_settings where key = 'mail_per_month'))
      - (select count(*) from private.mail_log where created_at > now() - interval '30 days')))::int;
$$;

create function public.log_mail(p_kind text) returns void
language sql security definer set search_path = '' as $$
  insert into private.mail_log (kind) values (left(p_kind, 20));
$$;

drop function private.notify(uuid, text, text, text, text, text, public.watch_cadence, boolean, boolean);
create function private.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_dedupe text,
  p_cadence public.watch_cadence default 'instant', p_email boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare n uuid; wanted boolean; due timestamptz;
begin
  insert into public.notifications (user_id, type, title, body, link, dedupe_key)
    values (p_user, p_type, p_title, p_body, p_link, p_dedupe)
    on conflict (user_id, dedupe_key) do nothing returning id into n;
  if n is null then return; end if;
  select email_enabled into wanted from public.notification_settings where user_id = p_user;
  -- Beslut om konto och innehåll skickas alltid, så att den berörda kan överklaga i tid.
  if (p_email and wanted) or p_type = 'moderation' then
    due := private.delivery_time(p_user, p_cadence);
    -- Den som sitter i chatten hinner läsa meddelandet innan mejlet går iväg.
    if p_type = 'message' then due := due + interval '3 minutes'; end if;
    insert into public.notification_deliveries (notification_id, digest, send_after) values (n, p_cadence <> 'instant', due);
  end if;
end $$;

create or replace function private.post_message(p_conversation uuid, p_me uuid, p_body text, p_image text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.conversations; m public.messages; other uuid; blocked text;
begin
  select * into c from public.conversations where id = p_conversation and p_me in (user_a, user_b);
  if c.id is null then perform private.fail(404, 'not_found'); end if;
  other := case when c.user_a = p_me then c.user_b else c.user_a end;
  if private.is_blocked(p_me, other) then perform private.fail(403, 'blocked'); end if;
  if p_image is not null and p_image not like c.id || '/' || p_me || '/%' then
    perform private.fail(403, 'wrong_path');
  end if;
  perform private.rate_limit('message:' || p_me, 60, interval '10 minutes');
  blocked := private.guard_fields(p_me, 'message', jsonb_build_object('body', p_body));
  if blocked is not null then return private.blocked_result(blocked); end if;
  insert into public.messages (conversation_id, sender_id, body, image_path, review_state)
    values (c.id, p_me, coalesce(btrim(p_body), ''), p_image,
      case when private.under_watch(p_me) then 'pending'::public.review_state else 'clear' end)
    returning * into m;
  update public.conversations set last_message_at = m.created_at,
    a_read_at = case when user_a = p_me then m.created_at else a_read_at end,
    b_read_at = case when user_b = p_me then m.created_at else b_read_at end where id = c.id;
  if m.review_state = 'clear' then
    -- En avisering tills mottagaren har tittat i chatten, sedan högst en om dagen.
    perform private.notify(other, 'message', 'Nytt meddelande',
      (select display_name from public.profiles where id = p_me) || ' har skrivit till dig.',
      '/meddelanden/' || c.id,
      'message:' || c.id || ':' || extract(epoch from case when c.user_a = other then c.a_read_at else c.b_read_at end) || ':' || current_date);
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'conversation_id', c.id, 'review_state', m.review_state);
end $$;

-- Det som syns i chatten är sett, och behöver varken markeras eller mejlas.
create or replace function public.mark_conversation_read(p_conversation uuid) returns void
language sql security definer set search_path = '' as $$
  update public.conversations set
    a_read_at = case when user_a = auth.uid() then now() else a_read_at end,
    b_read_at = case when user_b = auth.uid() then now() else b_read_at end
  where id = p_conversation and auth.uid() in (user_a, user_b);
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and link = '/meddelanden/' || p_conversation;
$$;

create or replace function public.save_watch(p jsonb, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); w uuid; shape extensions.geometry;
begin
  if p_id is null and (select count(*) from public.watches where user_id = me) >= 25 then
    perform private.fail(422, 'too_many_watches');
  end if;
  if p -> 'area' is not null and jsonb_typeof(p -> 'area') = 'object' then
    shape := extensions.st_setsrid(extensions.st_geomfromgeojson((p -> 'area')::text), 4326);
    if extensions.geometrytype(shape) <> 'POLYGON' or not extensions.st_isvalid(shape)
      or extensions.st_npoints(shape) > 500 then
      perform private.fail(422, 'invalid_area', 'area');
    end if;
  end if;
  if p_id is null then
    insert into public.watches (user_id, name) values (me, coalesce(nullif(btrim(p ->> 'name'), ''), 'Min bevakning'))
      returning id into w;
  else
    select id into w from public.watches where id = p_id and user_id = me;
    if w is null then perform private.fail(404, 'not_found'); end if;
  end if;
  update public.watches set
    name = coalesce(nullif(btrim(p ->> 'name'), ''), name),
    kind = (p ->> 'kind')::public.listing_kind,
    category_ids = array(select x::int from jsonb_array_elements_text(coalesce(p -> 'category_ids', '[]')) x),
    keywords = array(select left(btrim(x), 40) from jsonb_array_elements_text(coalesce(p -> 'keywords', '[]')) x where btrim(x) <> ''),
    min_price = (p ->> 'min_price')::int,
    max_price = (p ->> 'max_price')::int,
    area = shape::extensions.geography,
    center = case when shape is null and p ->> 'lat' is not null then extensions.st_setsrid(extensions.st_makepoint(
      (p ->> 'lng')::float8, (p ->> 'lat')::float8), 4326)::extensions.geography end,
    radius_m = case when shape is null and p ->> 'lat' is not null then coalesce((p ->> 'radius_m')::int, 5000) end,
    cadence = coalesce((p ->> 'cadence')::public.watch_cadence, 'instant'),
    via_email = coalesce((p ->> 'via_email')::boolean, true),
    urgent_only = coalesce((p ->> 'urgent_only')::boolean, false),
    active = coalesce((p ->> 'active')::boolean, true)
  where id = w;
  return w;
end $$;

create or replace function private.match_watches(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.listings; hit record; cat public.categories;
begin
  select * into l from public.listings where id = p_listing;
  select * into cat from public.categories where id = l.category_id;
  for hit in
    select distinct on (w.user_id) w.* from public.watches w
    join public.profiles p on p.id = w.user_id and p.status = 'active'
    where w.active and w.user_id is distinct from l.owner_id
      and (w.kind is null or w.kind = l.kind)
      and (w.category_ids = '{}' or l.category_id = any (w.category_ids) or cat.parent_id = any (w.category_ids))
      and (w.min_price is null or l.price_amount >= w.min_price)
      and (w.max_price is null or l.price_amount <= w.max_price)
      and (not w.urgent_only or l.urgent)
      and (w.center is null or extensions.st_dwithin(w.center, l.public_point, w.radius_m))
      and (w.area is null or extensions.st_intersects(w.area, l.public_point))
      and (w.keywords = '{}' or exists (select 1 from unnest(w.keywords) k
        where l.search @@ plainto_tsquery('pg_catalog.swedish'::regconfig, k)))
      and (l.owner_id is null or not private.is_blocked(w.user_id, l.owner_id))
    order by w.user_id, w.cadence, w.created_at
  loop
    perform private.notify(hit.user_id, 'watch', case when l.urgent then 'Brådskande: ' else '' end || l.title,
      'Ny annons i ' || coalesce(l.city, 'ditt område') || ' som passar "' || hit.name || '".',
      case l.kind when 'seek' then '/uppdrag/' else '/erbjuds/' end
        || cat.slug || '/' || l.city_slug || '/' || l.slug || '-' || l.short_id,
      'watch:' || l.id, case when l.urgent then 'instant' else hit.cadence end, hit.via_email);
  end loop;
end $$;

-- Hämtar det som ska skickas, ett paket per person. Ryms inte alla går det viktigaste först.
drop function public.claim_deliveries(text, int);
drop function public.finish_deliveries(bigint[], text);
create function public.claim_mail(p_max int default 30) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare room int; result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('claim_mail', 0));
  -- Läst i appen, annons som inte längre finns, eller mejl avstängt sedan aviseringen skapades.
  update public.notification_deliveries d set sent_at = now(), last_error = 'skipped'
    from public.notifications n join public.notification_settings s on s.user_id = n.user_id
    where n.id = d.notification_id and d.sent_at is null and d.send_after <= now()
      and (n.read_at is not null or (not s.email_enabled and n.type <> 'moderation')
        or (n.type = 'watch' and not exists (select 1 from public.listings l
          where l.short_id = right(n.link, 8) and l.status = 'published' and l.review_state = 'clear')));
  room := least(p_max, private.mail_left());
  if room <= 0 then return '[]'; end if;
  with due as (
    select d.id, d.send_after, n.user_id, n.type, n.title, n.body, n.link, n.created_at,
      case n.type when 'moderation' then 0 when 'appointment' then 1 when 'interest' then 1 when 'interest_answer' then 1
        when 'message' then 2 when 'watch' then 4 else 3 end as rank
    from public.notification_deliveries d join public.notifications n on n.id = d.notification_id
    where d.sent_at is null and d.send_after <= now() and d.attempts < 6),
  people as (select user_id from due group by user_id order by min(rank), min(send_after) limit room),
  taken as (
    update public.notification_deliveries d set attempts = d.attempts + 1,
      send_after = now() + interval '5 minutes' * power(3, d.attempts)
    from due join people using (user_id) where d.id = due.id
    returning d.id, due.user_id, due.type, due.title, due.body, due.link, due.rank, due.created_at)
  select coalesce(jsonb_agg(q.mail), '[]') into result from (
    select jsonb_build_object('email', u.email, 'unsubscribe', s.unsubscribe_token, 'ids', jsonb_agg(t.id order by t.id),
      'items', jsonb_agg(jsonb_build_object('type', t.type, 'title', t.title, 'body', t.body, 'link', t.link) order by t.rank, t.created_at)) as mail
    from taken t join auth.users u on u.id = t.user_id join public.notification_settings s on s.user_id = t.user_id
    group by t.user_id, u.email, s.unsubscribe_token) q;
  return result;
end $$;

create function public.finish_mail(p_ids bigint[], p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_error is null then
    update public.notification_deliveries set sent_at = now(), last_error = null where id = any (p_ids);
    perform public.log_mail('notis');
  elsif p_error = 'quota' then
    -- Mejltjänstens gräns är nådd. Det är inget misslyckat försök.
    update public.notification_deliveries set attempts = greatest(attempts - 1, 0), send_after = now() + interval '1 hour', last_error = 'quota' where id = any (p_ids);
  else
    update public.notification_deliveries set last_error = left(p_error, 200) where id = any (p_ids);
  end if;
end $$;

-- Den ena adressen skickar bara vidare till den andra. Vilken som gäller väljs i Vercel, så båda provas.
create function private.call_site(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare site text; key text;
begin
  select token into key from private.mail_state;
  foreach site in array array['https://fixli.se', 'https://www.fixli.se'] loop
    perform net.http_post(url := site || p_path, body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || key), timeout_milliseconds := 60000);
  end loop;
end $$;
create function public.site_token_ok(p_token text) returns boolean
language sql security definer set search_path = '' as $$
  with hit as (update private.mail_state set last_call = now() where token = p_token returning 1) select exists (select 1 from hit);
$$;

-- Körs varje minut, men anropar bara webbplatsen när något faktiskt ska skickas.
create function private.dispatch_mail() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if private.mail_left() <= 0 or not exists (select 1 from public.notification_deliveries
      where sent_at is null and send_after <= now() and attempts < 6) then return false; end if;
  perform private.call_site('/api/utskick');
  return true;
end $$;

-- Bilder till annonser som varit avslutade i tre månader. Dolda annonser väntar tills tiden för överklagan gått ut.
create function public.old_images(p_limit int default 100) returns table (id uuid, upload_path text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.upload_path from public.listing_images m join public.listings l on l.id = m.listing_id
  where (l.status in ('completed', 'expired', 'removed') and coalesce(l.ended_at, l.updated_at) < now() - interval '90 days')
    or (l.status = 'hidden' and l.updated_at < now() - interval '200 days')
  order by l.updated_at limit p_limit;
$$;

drop function private.tell_staff(text, text, text, text);
create function private.tell_staff(p_type text, p_title text, p_body text, p_dedupe text, p_link text default '/admin/ko') returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  for u in select distinct user_id from public.user_roles where user_id is distinct from auth.uid() loop
    perform private.notify(u, p_type, p_title, p_body, p_link, p_dedupe);
  end loop;
end $$;

create function private.on_ticket() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.tell_staff('report', 'Nytt ärende ' || new.id, left(new.subject, 120), 'ticket:' || new.id, '/admin/arenden');
  return null;
end $$;
create trigger tell_staff after insert on public.support_tickets for each row execute function private.on_ticket();

-- Nya konton väntar på att deras bilder godkänns. Högst två påminnelser om dagen.
create function private.remind_staff() returns void
language plpgsql security definer set search_path = '' as $$
declare n int; t timestamp := now() at time zone 'Europe/Stockholm';
begin
  select (select count(*) from public.listings where review_state = 'pending' and status in ('published', 'paused', 'pending'))
    + (select count(*) from public.listing_images m join public.listings l on l.id = m.listing_id where m.review_state = 'pending' and l.status not in ('removed', 'hidden'))
    + (select count(*) from public.profile_images m join public.profiles p on p.id = m.user_id where m.review_state = 'pending' and p.status = 'active')
    + (select count(*) from public.profiles where review_state = 'pending' and status = 'active')
    + (select count(*) from public.messages where review_state = 'pending')
    + (select count(*) from public.interests where review_state = 'pending')
    + (select count(*) from public.reviews where review_state = 'pending') into n;
  if n = 0 then return; end if;
  perform private.tell_staff('report', case when n = 1 then 'En sak väntar på granskning' else n || ' saker väntar på granskning' end,
    'Det syns inte för andra förrän någon har tittat på det.', 'queue:' || t::date || case when t::time < '13:00' then ':fm' else ':em' end);
end $$;

create function public.admin_mail() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
  return jsonb_build_object(
    'day', (select count(*) from private.mail_log where created_at > now() - interval '24 hours'),
    'month', (select count(*) from private.mail_log where created_at > now() - interval '30 days'),
    'per_day', (select (value #>> '{}')::int from public.app_settings where key = 'mail_per_day'),
    'per_month', (select (value #>> '{}')::int from public.app_settings where key = 'mail_per_month'),
    'left', private.mail_left(),
    'waiting', (select count(*) from public.notification_deliveries where sent_at is null and send_after <= now() and attempts < 6),
    'given_up', (select count(*) from public.notification_deliveries where sent_at is null and attempts >= 6),
    'last_call', (select last_call from private.mail_state),
    'last_account', (select max(created_at) from private.mail_log where kind = 'konto'),
    'errors', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (select last_error as error, count(*) as n from public.notification_deliveries
      where sent_at is null and last_error is not null group by last_error order by 2 desc limit 5) q));
end $$;

-- Gallring. Raderar uppgifter som inte längre behövs, en gång per natt.
create or replace function private.purge_old_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.rate_events where created_at < now() - interval '2 days';
  delete from private.mail_log where created_at < now() - interval '40 days';
  delete from public.contact_views where viewed_at < now() - interval '90 days';
  delete from public.filter_hits where created_at < now() - interval '180 days';
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.guest_tokens where expires_at < now() - interval '30 days';
  delete from public.listings where status = 'pending' and created_at < now() - interval '7 days';
  delete from public.listings where owner_id is null and ended_at < now() - interval '180 days';
  delete from public.audit_log where created_at < now() - interval '2 years';
  -- Schemats egen logg växer annars tills gratisplanens utrymme är slut.
  if to_regclass('cron.job_run_details') is not null then
    execute 'delete from cron.job_run_details where end_time < now() - interval ''3 days''';
  end if;
end $$;

revoke all on private.mail_state, private.mail_log from public, anon, authenticated;
revoke execute on function private.mail_left(), private.notify(uuid, text, text, text, text, text, public.watch_cadence, boolean),
  private.call_site(text), private.dispatch_mail(), private.tell_staff(text, text, text, text, text), private.on_ticket(), private.remind_staff(),
  private.purge_old_data() from public, anon, authenticated;
revoke execute on function public.log_mail(text), public.claim_mail(int), public.finish_mail(bigint[], text), public.site_token_ok(text),
  public.old_images(int), public.admin_mail() from public, anon, authenticated;
grant execute on function public.log_mail(text), public.claim_mail(int), public.finish_mail(bigint[], text), public.site_token_ok(text),
  public.old_images(int) to service_role;
grant execute on function public.admin_mail() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('send-mail', '* * * * *', 'select private.dispatch_mail()');
    perform cron.schedule('clean-images', '40 2 * * *', 'select private.call_site(''/api/stadning'')');
    perform cron.schedule('remind-staff', '5 6-19 * * *', 'select private.remind_staff()');
    perform cron.schedule('purge-old-data', '30 2 * * *', 'select private.purge_old_data()');
  end if;
end $$;
