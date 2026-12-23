-- Profilbilder, tidigare jobb, ledig tid, tidsförslag, sparade annonser och att fråga samma person igen.

-- Ledig tid är publik, så bara kända dagar och tider släpps in. Annars kunde fältet användas för fri text.
create function private.valid_availability(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) d(day, parts)
    where d.day not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') or jsonb_typeof(d.parts) <> 'array'
      or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d.parts) = 'array' then d.parts else '[]'::jsonb end) x
        where x not in ('"morning"'::jsonb, '"afternoon"'::jsonb, '"evening"'::jsonb)));
$$;
alter table public.profiles add constraint profiles_availability_check check (private.valid_availability(availability));
alter table public.listings add constraint listings_availability_check check (private.valid_availability(availability));

create table public.profile_images (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('avatar', 'portfolio')),
  upload_path text not null unique,
  media_path text,
  caption text not null default '' check (char_length(caption) <= 120),
  review_state public.review_state not null default 'pending',
  created_at timestamptz not null default now()
);
create index profile_images_user_idx on public.profile_images (user_id, kind, created_at);
create trigger content_filter before insert or update on public.profile_images
  for each row execute function private.enforce_filter('caption');

-- Profilen pekar alltid på en godkänd bild, eller ingen alls.
create function private.sync_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.profiles set avatar_path = null where id = old.user_id and avatar_path = old.media_path;
  elsif new.kind = 'avatar' and new.review_state = 'clear' and new.media_path is not null then
    update public.profiles set avatar_path = new.media_path where id = new.user_id;
  elsif new.kind = 'avatar' then
    update public.profiles set avatar_path = null where id = new.user_id and avatar_path = old.media_path;
  end if;
  return null;
end $$;
create trigger sync_avatar after update or delete on public.profile_images
  for each row execute function private.sync_avatar();

create function public.add_profile_image(p_kind text, p_upload_path text, p_caption text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); blocked text; new_id uuid;
begin
  if p_upload_path not like me || '/%' then perform private.fail(403, 'wrong_path'); end if;
  perform private.rate_limit('profile_image:' || me, 40, interval '1 day');
  if p_kind = 'portfolio' and (select count(*) from public.profile_images where user_id = me and kind = 'portfolio') >= 12 then
    perform private.fail(422, 'too_many_images');
  end if;
  blocked := private.guard_fields(me, 'profile', jsonb_build_object('caption', p_caption));
  if blocked is not null then return private.blocked_result(blocked); end if;
  insert into public.profile_images (user_id, kind, upload_path, caption)
    values (me, p_kind, p_upload_path, coalesce(btrim(p_caption), '')) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id);
end $$;

-- Förslag på tid i chatten. Bara ett förslag i taget kan vänta på svar.
create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  proposer_id uuid not null references public.profiles (id) on delete cascade,
  starts_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'cancelled')),
  answered_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now()
);
create index appointments_conversation_idx on public.appointments (conversation_id, created_at);
create index appointments_proposer_idx on public.appointments (proposer_id);
create index appointments_upcoming_idx on public.appointments (starts_at) where status = 'accepted' and reminded_at is null;

create function private.time_text(p timestamptz) returns text
language sql stable set search_path = '' as $$
  select to_char(p at time zone 'Europe/Stockholm', 'FMDD/FMMM "kl." HH24:MI');
$$;

create function public.propose_time(p_conversation uuid, p_starts_at timestamptz, p_note text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); c public.conversations; other uuid; new_id uuid;
begin
  select * into c from public.conversations where id = p_conversation and me in (user_a, user_b) for update;
  if c.id is null then perform private.fail(404, 'not_found'); end if;
  other := case when c.user_a = me then c.user_b else c.user_a end;
  if private.is_blocked(me, other) then perform private.fail(403, 'blocked'); end if;
  if p_starts_at is null or p_starts_at not between now() and now() + interval '1 year' then
    perform private.fail(422, 'invalid_time', 'time');
  end if;
  perform private.rate_limit('appointment:' || me, 30, interval '1 day');
  if private.guard_fields(me, 'message', jsonb_build_object('note', p_note)) is not null
    or private.text_level(coalesce(p_note, '')) <> 'allow' then
    return private.blocked_result('note');
  end if;
  update public.appointments set status = 'cancelled', answered_at = now()
    where conversation_id = c.id and status = 'proposed';
  insert into public.appointments (conversation_id, proposer_id, starts_at, note)
    values (c.id, me, p_starts_at, coalesce(btrim(p_note), '')) returning id into new_id;
  update public.conversations set last_message_at = now() where id = c.id;
  perform private.notify(other, 'appointment', 'Förslag på tid',
    (select display_name from public.profiles where id = me) || ' föreslår ' || private.time_text(p_starts_at) || '.',
    '/meddelanden/' || c.id, 'time:' || new_id);
  return jsonb_build_object('ok', true, 'id', new_id);
end $$;

-- p_action: accept och decline av den som fått förslaget, cancel av båda.
create function public.answer_time(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); a public.appointments; c public.conversations; other uuid; name text;
begin
  select * into a from public.appointments where id = p_id for update;
  select * into c from public.conversations where id = a.conversation_id and me in (user_a, user_b);
  if c.id is null then perform private.fail(404, 'not_found'); end if;
  other := case when c.user_a = me then c.user_b else c.user_a end;
  if private.is_blocked(me, other) then perform private.fail(403, 'blocked'); end if;
  if not ((p_action in ('accept', 'decline') and a.status = 'proposed' and a.proposer_id <> me and a.starts_at > now())
    or (p_action = 'cancel' and a.status in ('proposed', 'accepted'))) then
    perform private.fail(409, 'invalid_transition');
  end if;
  update public.appointments set answered_at = now(),
    status = case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'cancelled' end where id = a.id;
  select display_name into name from public.profiles where id = me;
  if p_action <> 'cancel' or a.status = 'accepted' then
    perform private.notify(other, 'appointment',
      case p_action when 'accept' then 'Tiden är bestämd' when 'decline' then 'Tiden passade inte' else 'Tiden är avbokad' end,
      name || case p_action when 'accept' then ' har sagt ja till ' when 'decline' then ' kan inte ' else ' har avbokat ' end
        || private.time_text(a.starts_at) || '.',
      '/meddelanden/' || c.id, 'time:' || a.id || ':' || p_action);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create function private.remind_appointments() returns void
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  for a in update public.appointments t set reminded_at = now() from public.conversations c
    where c.id = t.conversation_id and t.status = 'accepted' and t.reminded_at is null
      and t.starts_at between now() and now() + interval '24 hours' and t.answered_at < now() - interval '2 hours'
    returning t.id, t.starts_at, c.id as conversation_id, c.user_a, c.user_b loop
    perform private.notify(a.user_a, 'appointment', 'Ni ses snart', 'Bestämd tid: ' || private.time_text(a.starts_at) || '.',
      '/meddelanden/' || a.conversation_id, 'remind:' || a.id);
    perform private.notify(a.user_b, 'appointment', 'Ni ses snart', 'Bestämd tid: ' || private.time_text(a.starts_at) || '.',
      '/meddelanden/' || a.conversation_id, 'remind:' || a.id);
  end loop;
end $$;

-- Samma fält som i sökresultatet, för kort på andra sidor.
create function private.card(l public.listings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'short_id', l.short_id, 'slug', l.slug, 'kind', l.kind, 'title', l.title,
    'excerpt', left(l.description, 160), 'category_id', l.category_id, 'price_type', l.price_type, 'price_amount', l.price_amount,
    'timing', l.timing, 'starts_on', l.starts_on, 'urgent', l.urgent, 'city', l.city, 'city_slug', l.city_slug,
    'lat', extensions.st_y(l.public_point::extensions.geometry), 'lng', extensions.st_x(l.public_point::extensions.geometry),
    'published_at', l.published_at, 'distance_m', null,
    'image', (select i.media_path from public.listing_images i where i.listing_id = l.id and i.review_state = 'clear'
      and i.media_path is not null order by i.sort limit 1));
$$;
create function private.is_live(l public.listings) returns boolean
language sql stable set search_path = '' as $$
  select l.status = 'published' and l.review_state = 'clear' and l.expires_at > now();
$$;

create function public.my_favorites() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listings', coalesce(jsonb_agg(private.card(l) order by f.created_at desc) filter (where private.is_live(l)), '[]'),
    'ended', coalesce(jsonb_agg(l.id) filter (where not private.is_live(l)), '[]'))
  from public.favorites f join public.listings l on l.id = f.listing_id where f.user_id = auth.uid();
$$;

create function public.profile_listings(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.card(l) order by l.published_at desc), '[]')
  from public.listings l where l.owner_id = p_id and private.is_live(l) and private.person(p_id) is not null;
$$;

-- Medianen av hur lång tid det tar till första svaret. Obesvarade räknas med, annars blir siffran för snäll.
create function private.reply_minutes(p_user uuid) returns int
language sql stable security definer set search_path = '' as $$
  with asked as (
    select m.conversation_id, min(m.created_at) as at
    from public.messages m join public.conversations c on c.id = m.conversation_id
    where p_user in (c.user_a, c.user_b) and m.sender_id <> p_user and m.review_state = 'clear'
      and m.created_at > now() - interval '90 days'
    group by m.conversation_id)
  select (percentile_cont(0.5) within group (order by extract(epoch from coalesce(r.at, now()) - a.at) / 60))::int
  from asked a left join lateral (select min(created_at) as at from public.messages
    where conversation_id = a.conversation_id and sender_id = p_user and created_at > a.at) r on true
  having count(*) >= 3;
$$;

create or replace function public.get_profile(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.person(p_id) || jsonb_build_object('bio', p.bio, 'skills', p.skills, 'availability', p.availability,
    'reply_minutes', private.reply_minutes(p.id),
    'jobs', (select count(*) from public.interests i join public.listings l on l.id = i.listing_id
      where p.id in (i.sender_id, l.owner_id) and i.owner_done_at is not null and i.sender_done_at is not null),
    'portfolio', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'path', m.media_path, 'alt', m.caption,
        'width', 1600, 'height', 1200, 'state', m.review_state) order by m.created_at desc), '[]')
      from public.profile_images m where m.user_id = p.id and m.kind = 'portfolio' and m.review_state = 'clear' and m.media_path is not null),
    'latest', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
      select r.id, r.rating, r.body, r.published_at, private.person(r.reviewer_id) ->> 'display_name' as author
      from public.reviews r where r.reviewee_id = p.id and r.published_at <= now() and r.review_state = 'clear'
      order by r.published_at desc limit 50) q))
  from public.profiles p where p.id = p_id;
$$;

-- Frågar någon man redan gjort klart ett uppdrag med. Ingen annan kan få en sådan fråga.
create function public.invite_helper(p_listing uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_owner(p_listing); l public.listings;
begin
  select * into l from public.listings where id = p_listing;
  if not private.is_live(l) then perform private.fail(409, 'invalid_transition'); end if;
  if not exists (select 1 from public.interests i join public.listings x on x.id = i.listing_id
    where i.owner_done_at is not null and i.sender_done_at is not null
      and ((x.owner_id = me and i.sender_id = p_user) or (x.owner_id = p_user and i.sender_id = me))) then
    perform private.fail(403, 'not_worked_together');
  end if;
  if private.is_blocked(me, p_user) then perform private.fail(403, 'blocked'); end if;
  perform private.rate_limit('invite:' || me, 20, interval '1 day');
  perform private.notify(p_user, 'invite', (select display_name from public.profiles where id = me) || ' frågar dig igen',
    'Det gäller "' || l.title || '". Svara om du kan.',
    case l.kind when 'seek' then '/uppdrag/' else '/erbjuds/' end || (select slug from public.categories where id = l.category_id)
      || '/' || l.city_slug || '/' || l.slug || '-' || l.short_id, 'invite:' || l.id);
  return jsonb_build_object('ok', true);
end $$;

-- Granskningen omfattar nu även profilbilder, och bilder i chatten som rapporterats.
create or replace function public.moderate(p_type public.content_type, p_target uuid, p_action text, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare affected uuid; state public.review_state; a uuid; n int;
begin
  if not private.is_staff() then perform private.fail(403, 'forbidden'); end if;
  state := case p_action when 'approve' then 'clear' when 'restore' then 'clear' when 'reject' then 'rejected' end;
  if p_action = 'suspend' and p_type <> 'profile' or p_action not in ('approve', 'reject', 'suspend', 'restore') then
    perform private.fail(422, 'invalid_action');
  end if;
  if p_type = 'listing' then
    update public.listings set review_state = state,
      status = case when p_action = 'reject' then 'hidden'
        when p_action = 'restore' and status = 'hidden' then 'published' else status end
      where id = p_target returning owner_id into affected;
  elsif p_type = 'image' then
    update public.listing_images i set review_state = state from public.listings l
      where i.id = p_target and l.id = i.listing_id returning l.owner_id into affected;
    if not found then
      update public.profile_images set review_state = state where id = p_target returning user_id into affected;
    end if;
  elsif p_type = 'profile' then
    if p_action = 'suspend' and exists (select 1 from public.user_roles where user_id = p_target)
      and not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
    update public.profiles set review_state = coalesce(state, review_state),
      status = case p_action when 'suspend' then 'suspended' when 'restore' then 'active' else status::text end::public.profile_status
      where id = p_target returning id into affected;
    if affected is null then perform private.fail(404, 'not_found'); end if;
    if p_action = 'suspend' then
      update public.listings set status = 'hidden' where owner_id = p_target and status in ('published', 'paused');
    end if;
  elsif p_type = 'message' then
    update public.messages set review_state = state where id = p_target returning sender_id into affected;
  elsif p_type = 'interest' then
    update public.interests set review_state = state where id = p_target returning sender_id into affected;
  else
    update public.reviews set review_state = state where id = p_target returning reviewer_id into affected;
  end if;
  get diagnostics n = row_count;
  if n = 0 and affected is null then
    perform private.fail(404, 'not_found');
  end if;
  insert into public.moderation_actions (moderator_id, affected_id, target_type, target_id, action, reason)
    values (auth.uid(), affected, p_type, p_target, p_action, p_reason) returning id into a;
  update public.reports set resolved_at = now() where target_type = p_type and target_id = p_target and resolved_at is null;
  insert into public.audit_log (actor_id, action, target, data) values
    (auth.uid(), 'moderate:' || p_action, p_type || ':' || p_target, jsonb_build_object('reason', p_reason));
  if affected is not null then
    perform private.notify(affected, 'moderation', 'Beslut från Fixli', p_reason, '/beslut/' || a, 'moderation:' || a);
  end if;
  return a;
end $$;

create or replace function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'content', (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at), '[]') from (
      select 'listing' as type, l.id, l.title as heading, l.description as body, l.owner_id as user_id, l.updated_at as created_at, null as path
        from public.listings l where l.review_state = 'pending' and l.status in ('published', 'paused', 'pending')
      union all select 'image', m.id, l.title, m.alt, l.owner_id, m.created_at, m.upload_path
        from public.listing_images m join public.listings l on l.id = m.listing_id where m.review_state = 'pending' and l.status <> 'removed'
      union all select 'image', m.id, p.display_name || case m.kind when 'avatar' then ', profilbild' else ', tidigare jobb' end,
          m.caption, m.user_id, m.created_at, m.upload_path
        from public.profile_images m join public.profiles p on p.id = m.user_id where m.review_state = 'pending'
      union all select 'profile', p.id, p.display_name, p.bio, p.id, p.updated_at, null
        from public.profiles p where p.review_state = 'pending'
      union all select 'message', m.id, 'Meddelande', m.body, m.sender_id, m.created_at, m.image_path
        from public.messages m where m.review_state = 'pending'
      union all select 'interest', i.id, 'Svar på annons', i.message, i.sender_id, i.created_at, null
        from public.interests i where i.review_state = 'pending'
      union all select 'review', r.id, 'Omdöme, ' || r.rating || ' av 5', r.body, r.reviewer_id, r.created_at, null
        from public.reviews r where r.review_state = 'pending'
      order by 6 limit 100) q),
    'reports', (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at), '[]') from (
      select r.id, r.target_type as type, r.target_id, r.reason, r.details, r.created_at,
        case r.target_type
          when 'listing' then (select jsonb_build_object('heading', l.title, 'body', l.description, 'user_id', l.owner_id, 'state', l.status) from public.listings l where l.id = r.target_id)
          when 'profile' then (select jsonb_build_object('heading', p.display_name, 'body', p.bio, 'user_id', p.id, 'state', p.status) from public.profiles p where p.id = r.target_id)
          when 'message' then (select jsonb_build_object('heading', 'Meddelande i chatten', 'body', m.body, 'user_id', m.sender_id, 'state', m.review_state, 'path', m.image_path) from public.messages m where m.id = r.target_id)
        end as target
      from public.reports r where r.resolved_at is null order by r.created_at limit 100) q),
    'appeals', (select coalesce(jsonb_agg(to_jsonb(q) order by q.appealed_at), '[]') from (
      select a.id, a.target_type as type, a.target_id, a.action, a.reason, a.appeal, a.appealed_at, p.display_name
      from public.moderation_actions a left join public.profiles p on p.id = a.affected_id
      where a.appealed_at is not null and a.appeal_answered_at is null limit 100) q));
end $$;

alter table public.profile_images enable row level security;
alter table public.appointments enable row level security;
create policy "Godkända profilbilder är publika" on public.profile_images for select to anon, authenticated
  using ((review_state = 'clear' and media_path is not null and exists (select 1 from public.profiles p where p.id = user_id))
    or user_id = (select auth.uid()) or (select private.is_staff()));
create policy "Ta bort egna profilbilder" on public.profile_images for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "Deltagare ser tidsförslag" on public.appointments for select to authenticated
  using ((select private.is_verified()) and exists (select 1 from public.conversations c where c.id = conversation_id));

revoke all on public.profile_images, public.appointments from anon, authenticated;
grant select on public.profile_images to anon, authenticated;
grant delete on public.profile_images to authenticated;
grant select on public.appointments to authenticated;
grant all on public.profile_images, public.appointments to service_role;

revoke execute on function private.valid_availability(jsonb), private.sync_avatar(), private.time_text(timestamptz),
  private.remind_appointments(), private.card(public.listings), private.is_live(public.listings), private.reply_minutes(uuid)
  from public, anon, authenticated;
revoke execute on function public.add_profile_image(text, text, text), public.propose_time(uuid, timestamptz, text),
  public.answer_time(uuid, text), public.my_favorites(), public.profile_listings(uuid), public.invite_helper(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.add_profile_image(text, text, text), public.propose_time(uuid, timestamptz, text),
  public.answer_time(uuid, text), public.my_favorites(), public.invite_helper(uuid, uuid) to authenticated, service_role;
grant execute on function public.profile_listings(uuid) to anon, authenticated, service_role;

alter publication supabase_realtime add table public.appointments;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('remind-appointments', '*/15 * * * *', 'select private.remind_appointments()');
  end if;
end $$;
