-- Bevakningar, rapporter, moderering, export och schemalagt underhåll.

create table public.watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind public.listing_kind,
  category_ids int[] not null default '{}',
  keywords text[] not null default '{}' check (cardinality(keywords) <= 10),
  min_price int,
  max_price int,
  center extensions.geography(Point, 4326),
  radius_m int check (radius_m between 100 and 200000),
  area extensions.geography(Polygon, 4326),
  cadence public.watch_cadence not null default 'instant',
  via_email boolean not null default true,
  via_push boolean not null default false,
  urgent_only boolean not null default false,
  active boolean not null default true,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  check ((center is null) = (radius_m is null)),
  check (center is null or area is null)
);
create index watches_user_idx on public.watches (user_id);
create index watches_center_idx on public.watches using gist (center) where active;
create index watches_area_idx on public.watches using gist (area) where active;

create function public.save_watch(p jsonb, p_id uuid default null) returns uuid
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
    via_push = coalesce((p ->> 'via_push')::boolean, false),
    urgent_only = coalesce((p ->> 'urgent_only')::boolean, false),
    active = coalesce((p ->> 'active')::boolean, true)
  where id = w;
  return w;
end $$;

-- Matchar mot den ungefärliga punkten, så att bevakningar inte kan användas för att ringa in en adress.
create function private.match_watches(p_listing uuid) returns void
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
      'watch:' || l.id, case when l.urgent then 'instant' else hit.cadence end, hit.via_email, hit.via_push);
  end loop;
end $$;

create function private.on_listing_visible() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'published' and new.review_state = 'clear' and new.public_point is not null
    and not (old.status = 'published' and old.review_state = 'clear') then
    perform private.match_watches(new.id);
  end if;
  return null;
end $$;
create trigger notify_watchers after update of status, review_state on public.listings
  for each row execute function private.on_listing_visible();

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reporter_email text check (char_length(reporter_email) <= 254),
  target_type public.content_type not null,
  target_id uuid not null,
  reason text not null check (reason in ('illegal', 'sex', 'drugs', 'violence', 'fraud', 'harassment', 'spam', 'license', 'other')),
  details text not null default '' check (char_length(details) <= 2000),
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index reports_open_idx on public.reports (created_at) where resolved_at is null;
create index reports_reporter_idx on public.reports (reporter_id);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid references public.profiles (id) on delete set null,
  affected_id uuid references public.profiles (id) on delete cascade,
  target_type public.content_type not null,
  target_id uuid not null,
  action text not null check (action in ('approve', 'reject', 'suspend', 'restore')),
  reason text not null check (char_length(reason) between 3 and 1000),
  appeal text check (char_length(appeal) <= 2000),
  appealed_at timestamptz,
  appeal_answer text,
  appeal_answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index moderation_affected_idx on public.moderation_actions (affected_id, created_at desc);
create index moderation_moderator_idx on public.moderation_actions (moderator_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_log_created_idx on public.audit_log (created_at desc);
create index audit_log_actor_idx on public.audit_log (actor_id);

create function private.audit_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare doc jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  insert into public.audit_log (actor_id, action, target, data)
    select (select id from public.profiles where id = auth.uid()), lower(tg_op), tg_table_name, doc;
  return null;
end $$;
create trigger audit after insert or update or delete on public.user_roles for each row execute function private.audit_change();
create trigger audit after insert or update or delete on public.categories for each row execute function private.audit_change();
create trigger audit after insert or update or delete on public.filter_terms for each row execute function private.audit_change();
create trigger audit after update on public.feature_flags for each row execute function private.audit_change();
create trigger audit after update on public.app_settings for each row execute function private.audit_change();

create function public.report_content(p_type public.content_type, p_target uuid, p_reason text, p_details text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); r uuid;
begin
  perform private.rate_limit('report:' || me, 20, interval '1 day');
  insert into public.reports (reporter_id, target_type, target_id, reason, details)
    values (me, p_type, p_target, p_reason, coalesce(p_details, '')) returning id into r;
  return r;
end $$;

create function public.moderate(p_type public.content_type, p_target uuid, p_action text, p_reason text) returns uuid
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

-- Avstängda konton måste också kunna överklaga, därför krävs bara inloggning.
create function public.appeal_decision(p_action uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.moderation_actions set appeal = btrim(p_text), appealed_at = now()
    where id = p_action and affected_id = auth.uid() and appealed_at is null
      and created_at > now() - interval '6 months' and action in ('reject', 'suspend');
  if not found then perform private.fail(404, 'not_found'); end if;
end $$;

create function public.answer_appeal(p_action uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if not private.is_staff() then perform private.fail(403, 'forbidden'); end if;
  update public.moderation_actions set appeal_answer = btrim(p_answer), appeal_answered_at = now()
    where id = p_action and appealed_at is not null and appeal_answered_at is null returning affected_id into who;
  if who is null then perform private.fail(404, 'not_found'); end if;
  perform private.notify(who, 'moderation', 'Svar på din överklagan', left(p_answer, 300), '/beslut/' || p_action, 'appeal:' || p_action);
end $$;

create function public.unsubscribe(p_token uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.watches set via_email = false where unsubscribe_token = p_token;
  if found then return true; end if;
  update public.notification_settings set email_enabled = false where unsubscribe_token = p_token;
  return found;
end $$;

create function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then perform private.fail(401, 'not_signed_in'); end if;
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('email', email, 'created_at', created_at) from auth.users where id = me),
    'profile', (select to_jsonb(p) from public.profiles p where id = me),
    'settings', (select to_jsonb(s) - 'unsubscribe_token' from public.notification_settings s where user_id = me),
    'listings', (select jsonb_agg((to_jsonb(l) - 'search') || jsonb_build_object('address', p.address, 'contact', to_jsonb(c)))
      from public.listings l join public.listing_private p on p.listing_id = l.id
      join public.listing_contacts c on c.listing_id = l.id where l.owner_id = me),
    'interests', (select jsonb_agg(to_jsonb(i)) from public.interests i where sender_id = me),
    'messages', (select jsonb_agg(to_jsonb(m)) from public.messages m where sender_id = me),
    'reviews_written', (select jsonb_agg(to_jsonb(r)) from public.reviews r where reviewer_id = me),
    'reviews_received', (select jsonb_agg(to_jsonb(r) - 'reviewer_id') from public.reviews r where reviewee_id = me and published_at <= now()),
    'watches', (select jsonb_agg(to_jsonb(w) - 'unsubscribe_token') from public.watches w where user_id = me),
    'favorites', (select jsonb_agg(to_jsonb(f)) from public.favorites f where user_id = me),
    'reports', (select jsonb_agg(to_jsonb(r)) from public.reports r where reporter_id = me),
    'decisions', (select jsonb_agg(to_jsonb(a) - 'moderator_id') from public.moderation_actions a where affected_id = me));
end $$;

create function private.expire_listings() returns void
language sql security definer set search_path = '' as $$
  update public.listings set status = 'expired', ended_at = now()
  where status in ('published', 'paused') and expires_at <= now();
$$;

create function private.remind_owners() returns void
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  for l in update public.listings set reminded_at = now()
    where status = 'published' and owner_id is not null and reminded_at is null
      and expires_at between now() and now() + interval '5 days'
    returning id, owner_id, title, expires_at loop
    perform private.notify(l.owner_id, 'expiry', 'Din annons går snart ut',
      '"' || l.title || '" försvinner om några dagar. Du kan förlänga den.', '/mina-annonser/' || l.id,
      'expiry:' || l.id || ':' || l.expires_at::date);
  end loop;
end $$;

create function private.publish_reviews() returns void
language sql security definer set search_path = '' as $$
  update public.reviews r set published_at = now() from public.interests i
  where i.id = r.interest_id and r.published_at is null
    and greatest(i.owner_done_at, i.sender_done_at) < now() - interval '14 days';
$$;

alter table public.watches enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.audit_log enable row level security;
create policy "Egna bevakningar" on public.watches for select to authenticated using (user_id = (select auth.uid()));
create policy "Ta bort egna bevakningar" on public.watches for delete to authenticated using (user_id = (select auth.uid()));
create policy "Egna rapporter" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_staff()));
create policy "Personal läser beslut" on public.moderation_actions for select to authenticated
  using ((select private.is_staff()));
create policy "Admin läser loggen" on public.audit_log for select to authenticated using ((select private.is_admin()));

-- Den berörda ser beslutet men inte vem som fattade det.
create function public.my_decisions() returns table (id uuid, target_type public.content_type, target_id uuid,
  action text, reason text, appeal text, appealed_at timestamptz, appeal_answer text, appeal_answered_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.target_type, a.target_id, a.action, a.reason, a.appeal, a.appealed_at, a.appeal_answer, a.appeal_answered_at, a.created_at
  from public.moderation_actions a where a.affected_id = auth.uid() order by a.created_at desc;
$$;
