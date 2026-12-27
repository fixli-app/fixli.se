-- Pågående uppdrag. När någon blivit vald syns innehållet bara för de två det gäller, och när båda sagt klart försvinner det.
-- Gäller bara den som söker hjälp. Den som erbjuder hjälp kan bli vald av flera.

alter table public.listings add column taken_at timestamptz;
create index listings_taken_idx on public.listings (taken_at desc) where taken_at is not null and status = 'published';

create function private.is_chosen(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.interests where listing_id = p_listing and sender_id = auth.uid() and status = 'accepted');
$$;
revoke execute on function private.is_chosen(uuid) from public;
grant execute on function private.is_chosen(uuid) to anon, authenticated, service_role;

alter policy "Publicerade annonser är publika" on public.listings
  using ((status = 'published' and review_state = 'clear' and expires_at > now() and (taken_at is null or private.is_chosen(id)))
    or owner_id = (select auth.uid()) or (select private.is_staff()));
create or replace function public.search_listings(
  p_q text default null, p_kind public.listing_kind default null, p_categories int[] default null,
  p_city text default null, p_lat float8 default null, p_lng float8 default null, p_radius_m int default null,
  p_bbox float8[] default null, p_price_types public.price_type[] default null, p_max_price int default null,
  p_timing public.listing_timing[] default null, p_with_image boolean default false,
  p_verified boolean default false, p_sort text default 'newest', p_limit int default 24, p_offset int default 0)
returns table (
  id uuid, short_id text, slug text, kind public.listing_kind, title text, excerpt text, category_id int,
  price_type public.price_type, price_amount int, timing public.listing_timing, starts_on date, urgent boolean,
  city text, city_slug text, lat float8, lng float8, published_at timestamptz, image text, distance_m float8, total bigint)
language sql stable security invoker set search_path = '' as $$
  with origin as (
    select case when p_lat is not null and p_lng is not null
      then extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography end as pt,
      nullif(btrim(p_q), '') as q),
  hits as (
    select l.*, extensions.st_distance(l.public_point, o.pt) as dist
    from public.listings l cross join origin o
    where l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and l.taken_at is null
      and (o.q is null or l.search @@ websearch_to_tsquery('pg_catalog.swedish'::regconfig, o.q)
        or o.q operator(extensions.<%) l.title)
      and (p_kind is null or l.kind = p_kind)
      and (p_categories is null or l.category_id in (
        select c.id from public.categories c where c.id = any (p_categories) or c.parent_id = any (p_categories)))
      and (p_city is null or l.city_slug = p_city)
      and (o.pt is null or p_radius_m is null or extensions.st_dwithin(l.public_point, o.pt, least(p_radius_m, 200000)))
      and (p_bbox is null or extensions.st_intersects(l.public_point,
        extensions.st_makeenvelope(p_bbox[1], p_bbox[2], p_bbox[3], p_bbox[4], 4326)::extensions.geography))
      and (p_price_types is null or l.price_type = any (p_price_types))
      and (p_max_price is null or l.price_amount <= p_max_price)
      and (p_timing is null or l.timing = any (p_timing))
      and (not p_with_image or exists (select 1 from public.listing_images i
        where i.listing_id = l.id and i.review_state = 'clear' and i.media_path is not null))
      and (not p_verified or l.owner_id is not null))
  select h.id, h.short_id, h.slug, h.kind, h.title, left(h.description, 160), h.category_id, h.price_type,
    h.price_amount, h.timing, h.starts_on, h.urgent, h.city, h.city_slug,
    extensions.st_y(h.public_point::extensions.geometry), extensions.st_x(h.public_point::extensions.geometry),
    h.published_at,
    (select i.media_path from public.listing_images i where i.listing_id = h.id and i.review_state = 'clear'
      and i.media_path is not null order by i.sort limit 1),
    h.dist, count(*) over ()
  from hits h
  order by case when p_sort = 'nearest' then h.dist end asc nulls last, h.published_at desc, h.id
  limit least(greatest(p_limit, 1), 300) offset greatest(p_offset, 0);
$$;

create or replace function public.landing_counts() returns table (category text, city text, city_slug text, n bigint, latest timestamptz)
language sql stable security invoker set search_path = '' as $$
  select coalesce(p.slug, c.slug), min(l.city), l.city_slug, count(*), max(l.published_at)
  from public.listings l join public.categories c on c.id = l.category_id left join public.categories p on p.id = c.parent_id
  where l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and l.taken_at is null
  group by 1, l.city_slug;
$$;

create or replace function public.profile_listings(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.card(l) order by l.published_at desc), '[]')
  from public.listings l where l.owner_id = p_id and private.is_live(l) and l.taken_at is null and private.person(p_id) is not null;
$$;

create or replace function public.get_listing(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'short_id', l.short_id, 'slug', l.slug, 'kind', l.kind, 'status', l.status,
    'review_state', l.review_state, 'title', l.title, 'description', l.description, 'category_id', l.category_id,
    'price_type', l.price_type, 'price_amount', l.price_amount, 'swap_offer', l.swap_offer, 'timing', l.timing,
    'starts_on', l.starts_on, 'recurrence', l.recurrence, 'urgent', l.urgent, 'city', l.city, 'city_slug', l.city_slug,
    'lat', extensions.st_y(l.public_point::extensions.geometry), 'lng', extensions.st_x(l.public_point::extensions.geometry),
    'published_at', l.published_at, 'expires_at', l.expires_at, 'updated_at', l.updated_at,
    'taken', l.taken_at is not null, 'is_owner', coalesce(l.owner_id = auth.uid(), false),
    'owner', private.person(l.owner_id),
    'my_interest', (select i.status from public.interests i where i.listing_id = l.id and i.sender_id = auth.uid()),
    'images', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'path', m.media_path, 'alt', m.alt, 'width', m.width,
      'height', m.height, 'state', m.review_state) order by m.sort, m.created_at), '[]') from public.listing_images m
      where m.listing_id = l.id and ((m.review_state = 'clear' and m.media_path is not null) or l.owner_id = auth.uid())),
    -- Vilka kontaktvägar som finns, aldrig själva uppgifterna.
    'channels', to_jsonb(array_remove(array[
      case when c.show_phone and c.phone is not null then 'phone' end,
      case when c.show_email and c.email is not null then 'email' end,
      case when c.show_other and c.other is not null then 'other' end,
      case when x.share_address and x.address is not null then 'address' end], null)))
  from public.listings l
  left join public.listing_contacts c on c.listing_id = l.id
  left join public.listing_private x on x.listing_id = l.id
  where l.short_id = p_short_id
    and ((l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and (l.taken_at is null or private.is_chosen(l.id) or private.is_staff())) or l.owner_id = auth.uid());
$$;

create or replace function public.listing_state(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state', case
      when l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and l.taken_at is not null then 'taken'
      when l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() then 'active'
      when l.status = 'paused' then 'paused'
      when l.status in ('draft', 'pending') or (l.status = 'published' and l.review_state = 'pending') then 'unavailable'
      else 'gone' end,
    'kind', l.kind, 'category', c.slug, 'city', l.city_slug)
  from public.listings l left join public.categories c on c.id = l.category_id
  where l.short_id = p_short_id and l.status not in ('draft', 'pending');
$$;

create or replace function public.get_listing_contacts(p_listing uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); l public.listings; cap int;
begin
  select * into l from public.listings where id = p_listing;
  if l.id is null or (l.owner_id is distinct from me and not private.is_staff()
    and not (l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and (l.taken_at is null or private.is_chosen(l.id)))) then
    perform private.fail(404, 'not_found');
  end if;
  if l.owner_id is distinct from me and not private.is_staff() then
    perform pg_advisory_xact_lock(hashtextextended('contacts:' || me, 0));
    select (value #>> '{}')::int into cap from public.app_settings where key = 'contact_views_per_day';
    if not exists (select 1 from public.contact_views
        where viewer_id = me and listing_id = p_listing and viewed_at > now() - interval '1 day')
      and (select count(*) from public.contact_views
        where viewer_id = me and viewed_at > now() - interval '1 day') >= cap then
      perform private.fail(429, 'contact_limit');
    end if;
    insert into public.contact_views (viewer_id, listing_id) values (me, p_listing)
      on conflict (viewer_id, listing_id) do update set viewed_at = now();
  end if;
  return (select jsonb_strip_nulls(jsonb_build_object(
      'phone', case when c.show_phone then c.phone end,
      'email', case when c.show_email then c.email end,
      'other', case when c.show_other then c.other end,
      'address', case when p.share_address then p.address end))
    from public.listing_contacts c join public.listing_private p using (listing_id) where c.listing_id = p_listing);
end $$;

create or replace function public.start_conversation(p_listing uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); owner uuid; c uuid; res jsonb;
begin
  select owner_id into owner from public.listings
    where id = p_listing and status = 'published' and review_state = 'clear' and expires_at > now() and (taken_at is null or private.is_chosen(id));
  if not found then perform private.fail(404, 'not_found'); end if;
  perform private.rate_limit('conversation:' || me, 30, interval '1 day');
  c := private.open_conversation(p_listing, me, owner);
  return private.post_message(c, me, p_body, null);
end $$;

create or replace function public.send_interest(p_listing uuid, p_message text, p_price int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); l public.listings; i public.interests; blocked text;
begin
  select * into l from public.listings
    where id = p_listing and status = 'published' and review_state = 'clear' and expires_at > now() and taken_at is null;
  if l.id is null then perform private.fail(404, 'not_found'); end if;
  if l.owner_id is null or l.owner_id = me then perform private.fail(422, 'no_recipient'); end if;
  if private.is_blocked(me, l.owner_id) then perform private.fail(403, 'blocked'); end if;
  perform private.rate_limit('interest:' || me, 30, interval '1 day');
  blocked := private.guard_fields(me, 'interest', jsonb_build_object('message', p_message));
  if blocked is not null then return private.blocked_result(blocked); end if;
  insert into public.interests (listing_id, sender_id, message, price_amount, review_state)
    values (p_listing, me, btrim(p_message), p_price,
      case when private.under_watch(me) then 'pending'::public.review_state else 'clear' end)
    on conflict (listing_id, sender_id) do nothing returning * into i;
  if i.id is null then perform private.fail(409, 'already_sent'); end if;
  if i.review_state = 'clear' then
    perform private.notify(l.owner_id, 'interest', 'Någon är intresserad',
      'Du har fått ett svar på "' || l.title || '".', '/mina-annonser/' || l.id, 'interest:' || i.id);
  end if;
  return jsonb_build_object('ok', true, 'id', i.id, 'review_state', i.review_state);
end $$;

create or replace function private.interest_json(i public.interests, p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', i.id, 'message', i.message, 'price_amount', i.price_amount, 'status', i.status, 'created_at', i.created_at,
    'review_state', i.review_state, 'role', case when l.owner_id = p_me then 'owner' else 'sender' end,
    'other', private.person(case when l.owner_id = p_me then i.sender_id else l.owner_id end),
    'my_done', case when l.owner_id = p_me then i.owner_done_at else i.sender_done_at end is not null,
    'other_done', case when l.owner_id = p_me then i.sender_done_at else i.owner_done_at end is not null,
    'review_until', greatest(i.owner_done_at, i.sender_done_at) + interval '14 days',
    'reviewed', exists (select 1 from public.reviews r where r.interest_id = i.id and r.reviewer_id = p_me),
    'conversation_id', (select c.id from public.conversations c where c.listing_id = l.id
      and c.user_a = least(l.owner_id, i.sender_id) and c.user_b = greatest(l.owner_id, i.sender_id)),
    'listing', jsonb_build_object('id', l.id, 'short_id', l.short_id, 'slug', l.slug, 'kind', l.kind, 'title', l.title,
      'category_id', l.category_id, 'city', l.city, 'city_slug', l.city_slug, 'price_type', l.price_type,
      'price_amount', l.price_amount, 'status', l.status, 'taken', l.taken_at is not null))
  from public.listings l where l.id = i.listing_id;
$$;

create or replace function private.remind_owners() returns void
language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  for l in update public.listings set reminded_at = now()
    where status = 'published' and owner_id is not null and reminded_at is null and taken_at is null
      and expires_at between now() and now() + interval '5 days'
    returning id, owner_id, title, expires_at loop
    perform private.notify(l.owner_id, 'expiry', 'Din annons går snart ut',
      '"' || l.title || '" försvinner om några dagar. Du kan förlänga den.', '/mina-annonser/' || l.id,
      'expiry:' || l.id || ':' || l.expires_at::date);
  end loop;
end $$;

create or replace function private.expire_listings() returns void
language sql security definer set search_path = '' as $$
  update public.listings set status = case when taken_at is null then 'expired' else 'completed' end::public.listing_status, ended_at = now()
  where status in ('published', 'paused') and expires_at <= now();
$$;

create or replace function public.answer_interest(p_interest uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); i public.interests; l public.listings; c uuid;
begin
  select * into i from public.interests where id = p_interest for update;
  select * into l from public.listings where id = i.listing_id and owner_id = me;
  if l.id is null or i.review_state <> 'clear' then perform private.fail(404, 'not_found'); end if;
  if i.status <> 'sent' then perform private.fail(409, 'invalid_transition'); end if;
  update public.interests set status = case when p_accept then 'accepted' else 'declined' end::public.interest_status
    where id = i.id;
  if p_accept then
    c := private.open_conversation(l.id, me, i.sender_id);
    if l.kind = 'seek' and l.taken_at is null then
      update public.listings set taken_at = now() where id = l.id;
      -- Den som bevakar området behöver inte få tips om något som redan är löst.
      update public.notifications set read_at = now() where type = 'watch' and dedupe_key = 'watch:' || l.id and read_at is null;
    end if;
  end if;
  perform private.notify(i.sender_id, 'interest_answer',
    case when p_accept then 'Du blev vald' else 'Den här gången blev det någon annan' end,
    'Det gäller "' || l.title || '".',
    case when p_accept then '/meddelanden/' || c else '/mina-intressen' end, 'answer:' || i.id);
  return jsonb_build_object('ok', true, 'conversation_id', c);
end $$;

-- Avslutar uppdraget och svarar dem som fortfarande väntar. De får ingen e-post, bara en rad i appen.
create function private.complete_taken(p_listing uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.listings; i record;
begin
  update public.listings set status = 'completed', ended_at = now()
    where id = p_listing and kind = 'seek' and status in ('published', 'paused') returning * into l;
  if l.id is null then return; end if;
  for i in update public.interests set status = 'declined' where listing_id = l.id and status = 'sent' returning id, sender_id loop
    perform private.notify(i.sender_id, 'interest_answer', 'Den här gången blev det någon annan', 'Det gäller "' || l.title || '".',
      '/mina-intressen', 'answer:' || i.id, p_email => false);
  end loop;
end $$;
create or replace function public.confirm_done(p_interest uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); i public.interests; owner uuid;
begin
  select * into i from public.interests where id = p_interest for update;
  select owner_id into owner from public.listings where id = i.listing_id;
  if i.id is null or me not in (owner, i.sender_id) then perform private.fail(404, 'not_found'); end if;
  if i.status <> 'accepted' then perform private.fail(409, 'invalid_transition'); end if;
  update public.interests set
    owner_done_at = case when me = owner then coalesce(owner_done_at, now()) else owner_done_at end,
    sender_done_at = case when me = sender_id then coalesce(sender_done_at, now()) else sender_done_at end
  where id = i.id returning * into i;
  perform private.notify(case when me = owner then i.sender_id else owner end, 'done', 'Uppdraget är markerat som klart',
    case when i.owner_done_at is not null and i.sender_done_at is not null
      then 'Ni har båda bekräftat. Nu kan ni lämna omdömen.' else 'Bekräfta att du håller med.' end,
    '/omdomen/' || i.id, 'done:' || i.id || ':' || me);
  -- Klart när alla som valts är överens med ägaren.
  if i.owner_done_at is not null and i.sender_done_at is not null and not exists (select 1 from public.interests x
      where x.listing_id = i.listing_id and x.status = 'accepted' and (x.owner_done_at is null or x.sender_done_at is null)) then
    perform private.complete_taken(i.listing_id);
  end if;
  return jsonb_build_object('ok', true, 'both', i.owner_done_at is not null and i.sender_done_at is not null);
end $$;

-- Det blev inget av. Uppdraget öppnas för alla igen.
create function public.release_interest(p_interest uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); i public.interests; l public.listings;
begin
  select * into i from public.interests where id = p_interest for update;
  select * into l from public.listings where id = i.listing_id for update;
  if i.id is null or me not in (coalesce(l.owner_id, i.sender_id), i.sender_id) then perform private.fail(404, 'not_found'); end if;
  if i.status <> 'accepted' or (i.owner_done_at is not null and i.sender_done_at is not null) then perform private.fail(409, 'invalid_transition'); end if;
  update public.interests set status = case when me = l.owner_id then 'declined' else 'withdrawn' end::public.interest_status,
    owner_done_at = null, sender_done_at = null where id = i.id;
  update public.appointments a set status = 'cancelled', answered_at = now() from public.conversations c
    where c.id = a.conversation_id and c.listing_id = l.id and i.sender_id in (c.user_a, c.user_b)
      and a.status in ('proposed', 'accepted') and a.starts_at > now();
  if not exists (select 1 from public.interests where listing_id = l.id and status = 'accepted') then
    update public.listings set taken_at = null where id = l.id;
  end if;
  if me = l.owner_id then
    perform private.notify(i.sender_id, 'interest_answer', 'Du är inte längre vald', '"' || l.title || '" är öppet för andra igen.', '/mina-intressen', 'release:' || i.id);
  elsif l.owner_id is not null then
    perform private.notify(l.owner_id, 'interest', (select display_name from public.profiles where id = me) || ' kan inte hjälpa till',
      '"' || l.title || '" syns för alla igen, så att du kan välja någon annan.', '/mina-annonser/' || l.id, 'release:' || i.id);
  end if;
end $$;

-- Pågående uppdrag för listan och kartan. Andra får bara veta ungefär var och inom vilket område, aldrig vad eller vem.
create function private.taken_card(l public.listings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('key', md5(l.id::text), 'category_id', coalesce(c.parent_id, c.id), 'city', l.city,
    'lat', extensions.st_y(l.public_point::extensions.geometry), 'lng', extensions.st_x(l.public_point::extensions.geometry),
    'listing', case when l.owner_id = auth.uid() or private.is_chosen(l.id) then private.card(l) end)
  from public.categories c where c.id = l.category_id;
$$;
create function public.ongoing_listings(p_categories int[] default null, p_city text default null, p_lat float8 default null,
  p_lng float8 default null, p_radius_m int default null, p_bbox float8[] default null, p_limit int default 24) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.taken_card(l) order by l.taken_at desc), '[]') from (
    select l.* from public.listings l
    where private.is_live(l) and l.taken_at > now() - interval '30 days'
      and (p_categories is null or l.category_id in (
        select c.id from public.categories c where c.id = any (p_categories) or c.parent_id = any (p_categories)))
      and (p_city is null or l.city_slug = p_city)
      and (p_lat is null or p_lng is null or p_radius_m is null or extensions.st_dwithin(l.public_point,
        extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography, least(p_radius_m, 200000)))
      and (p_bbox is null or extensions.st_intersects(l.public_point,
        extensions.st_makeenvelope(p_bbox[1], p_bbox[2], p_bbox[3], p_bbox[4], 4326)::extensions.geography))
    order by l.taken_at desc limit least(greatest(p_limit, 1), 50)) l;
$$;

create or replace function public.my_favorites() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listings', coalesce(jsonb_agg(private.card(l) order by f.created_at desc) filter (where private.is_live(l) and l.taken_at is null), '[]'),
    'ongoing', coalesce(jsonb_agg(private.taken_card(l) order by f.created_at desc) filter (where private.is_live(l) and l.taken_at is not null), '[]'),
    'ended', coalesce(jsonb_agg(l.id) filter (where not private.is_live(l)), '[]'))
  from public.favorites f join public.listings l on l.id = f.listing_id where f.user_id = auth.uid();
$$;

-- Det jag har på gång som ägare, med den jag valt.
create function public.my_ongoing() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.interest_json(i, auth.uid()) order by l.taken_at desc), '[]')
  from public.interests i join public.listings l on l.id = i.listing_id
  where l.owner_id = auth.uid() and l.taken_at is not null and l.status in ('published', 'paused') and i.status = 'accepted';
$$;

-- Frågar en gång om det är klart: dagen efter bestämd tid, annars efter en vecka.
-- Har den ena sagt klart och den andra inte svarat på en vecka tas uppdraget bort från listan ändå.
create function private.follow_up_taken() returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in
    select i.*, l.owner_id, l.title, c.id as chat, coalesce(
      (select max(a.starts_at) + interval '18 hours' from public.appointments a where a.conversation_id = c.id and a.status = 'accepted'), l.taken_at + interval '7 days') as due
    from public.interests i join public.listings l on l.id = i.listing_id
    left join public.conversations c on c.listing_id = l.id and c.user_a = least(l.owner_id, i.sender_id) and c.user_b = greatest(l.owner_id, i.sender_id)
    where l.taken_at is not null and l.status = 'published' and i.status = 'accepted' and (i.owner_done_at is null or i.sender_done_at is null)
  loop
    if least(r.owner_done_at, r.sender_done_at) < now() - interval '7 days' then
      perform private.complete_taken(r.listing_id);
    elsif r.due < now() then
      if r.owner_done_at is null then
        perform private.notify(r.owner_id, 'done', 'Är uppdraget klart?', 'Markera "' || r.title || '" som klart, eller öppna det igen om det inte blev av.',
          coalesce('/meddelanden/' || r.chat, '/mina-annonser'), 'ask-done:' || r.id);
      end if;
      if r.sender_done_at is null then
        perform private.notify(r.sender_id, 'done', 'Är uppdraget klart?', 'Markera "' || r.title || '" som klart, eller säg till om det inte blev av.',
          coalesce('/meddelanden/' || r.chat, '/mina-intressen'), 'ask-done:' || r.id);
      end if;
    end if;
  end loop;
end $$;

revoke execute on function private.complete_taken(uuid), private.taken_card(public.listings), private.follow_up_taken() from public, anon, authenticated;
revoke execute on function public.release_interest(uuid), public.my_ongoing(),
  public.ongoing_listings(int[], text, float8, float8, int, float8[], int) from public, anon, authenticated;
grant execute on function public.release_interest(uuid), public.my_ongoing() to authenticated, service_role;
grant execute on function public.ongoing_listings(int[], text, float8, float8, int, float8[], int) to anon, authenticated, service_role;

do $$
begin
  -- Uppdrag där någon redan är vald.
  update public.listings l set taken_at = now() where l.kind = 'seek' and l.status = 'published'
    and exists (select 1 from public.interests i where i.listing_id = l.id and i.status = 'accepted' and (i.owner_done_at is null or i.sender_done_at is null));
  update public.listings l set status = 'completed', ended_at = now() where l.kind = 'seek' and l.status = 'published' and l.taken_at is null
    and exists (select 1 from public.interests i where i.listing_id = l.id and i.status = 'accepted');
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('follow-up-taken', '20 15 * * *', 'select private.follow_up_taken()');
  end if;
end $$;