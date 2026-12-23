-- Annonser, exakt plats, kontaktuppgifter, bilder, gästflöde och sökning.

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  short_id text not null unique default private.short_id(),
  owner_id uuid references public.profiles (id) on delete cascade,
  kind public.listing_kind not null,
  status public.listing_status not null default 'draft',
  review_state public.review_state not null default 'clear',
  title text not null default '' check (char_length(title) <= 80),
  slug text not null default '',
  description text not null default '' check (char_length(description) <= 4000),
  category_id int references public.categories (id),
  price_type public.price_type not null default 'offers',
  price_amount int check (price_amount between 1 and 1000000),
  swap_offer text check (char_length(swap_offer) <= 300),
  timing public.listing_timing not null default 'flexible',
  starts_on date,
  recurrence text check (char_length(recurrence) <= 120),
  urgent boolean not null default false,
  availability jsonb not null default '{}',
  city text check (char_length(city) <= 80),
  city_slug text,
  public_point extensions.geography(Point, 4326),
  published_at timestamptz,
  expires_at timestamptz,
  ended_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('pg_catalog.swedish'::regconfig, title), 'A') ||
    setweight(to_tsvector('pg_catalog.swedish'::regconfig, description), 'B')) stored,
  check (price_type not in ('fixed', 'hourly') or price_amount is not null or status = 'draft'),
  check (timing <> 'date' or starts_on is not null or status = 'draft')
);
create index listings_owner_idx on public.listings (owner_id, status);
create index listings_category_idx on public.listings (category_id, published_at desc) where status = 'published';
create index listings_city_idx on public.listings (city_slug, published_at desc) where status = 'published';
create index listings_recent_idx on public.listings (published_at desc) where status = 'published';
create index listings_expiry_idx on public.listings (expires_at) where status in ('published', 'paused');
create index listings_point_idx on public.listings using gist (public_point);
create index listings_search_idx on public.listings using gin (search);
create index listings_title_trgm_idx on public.listings using gin (title extensions.gin_trgm_ops);

create trigger touch before update on public.listings
  for each row execute function private.touch_updated_at();
create trigger content_filter before insert or update on public.listings
  for each row execute function private.enforce_filter('title', 'description', 'swap_offer', 'recurrence', 'city');

create table public.listing_private (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  exact_point extensions.geography(Point, 4326),
  address text check (char_length(address) <= 200),
  share_address boolean not null default false,
  guest_email text check (guest_email = lower(guest_email) and char_length(guest_email) <= 254)
);
create index listing_private_guest_idx on public.listing_private (guest_email) where guest_email is not null;

create table public.listing_contacts (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  phone text check (char_length(phone) <= 30),
  email text check (char_length(email) <= 254),
  other text check (char_length(other) <= 120),
  show_phone boolean not null default false,
  show_email boolean not null default false,
  show_other boolean not null default false
);

create table public.contact_views (
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (viewer_id, listing_id)
);
create index contact_views_listing_idx on public.contact_views (listing_id);

create table public.listing_images (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  upload_path text not null unique,
  -- Sätts av servern när bilden är rensad på metadata och godkänd.
  media_path text,
  alt text not null default '' check (char_length(alt) <= 200),
  width int,
  height int,
  sort int not null default 0,
  review_state public.review_state not null default 'pending',
  created_at timestamptz not null default now()
);
create index listing_images_listing_idx on public.listing_images (listing_id, sort);

create function private.limit_images() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.listings where id = new.listing_id for update;
  if (select count(*) from public.listing_images where listing_id = new.listing_id) >= 8 then
    perform private.fail(422, 'too_many_images');
  end if;
  return new;
end $$;
create trigger limit_images before insert on public.listing_images
  for each row execute function private.limit_images();
create trigger content_filter before insert or update on public.listing_images
  for each row execute function private.enforce_filter('alt');

create table public.guest_tokens (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  purpose text not null check (purpose in ('confirm', 'manage')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index guest_tokens_listing_idx on public.guest_tokens (listing_id);

-- Slumpad förskjutning 300 till 500 meter. Sparas, så att upprepade anrop inte avslöjar något.
create function private.blur_point(p extensions.geography) returns extensions.geography
language sql volatile set search_path = '' as $$
  select extensions.st_project(p, 300 + 200 * random(), 2 * pi() * random());
$$;

create function private.set_location(p_listing uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lat float8 := (p ->> 'lat')::float8;
  lng float8 := (p ->> 'lng')::float8;
  pt extensions.geography;
  prev extensions.geography;
begin
  if lat is null or lng is null then return; end if;
  if lat not between 55 and 70 or lng not between 10 and 25 then
    perform private.fail(422, 'outside_sweden', 'location');
  end if;
  pt := extensions.st_setsrid(extensions.st_makepoint(lng, lat), 4326)::extensions.geography;
  select exact_point into prev from public.listing_private where listing_id = p_listing;
  if prev is null or extensions.st_distance(prev, pt) > 1 then
    update public.listing_private set exact_point = pt where listing_id = p_listing;
    update public.listings set public_point = private.blur_point(pt) where id = p_listing;
  end if;
end $$;

create function private.write_listing(p_id uuid, p_owner uuid, p_guest_email text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.listings;
  c jsonb := coalesce(p -> 'contact', '{}');
  blocked text;
begin
  blocked := private.guard_fields(p_owner, 'listing', jsonb_build_object(
    'title', p ->> 'title', 'description', p ->> 'description', 'swap_offer', p ->> 'swap_offer',
    'recurrence', p ->> 'recurrence', 'city', p ->> 'city', 'contact', c ->> 'other'));
  if blocked is not null then return private.blocked_result(blocked); end if;

  if p_id is null then
    insert into public.listings (owner_id, kind) values (p_owner, (p ->> 'kind')::public.listing_kind) returning * into l;
    insert into public.listing_private (listing_id, guest_email) values (l.id, p_guest_email);
    insert into public.listing_contacts (listing_id) values (l.id);
  else
    select * into l from public.listings where id = p_id for update;
    if l.status in ('completed', 'removed', 'hidden') then perform private.fail(409, 'listing_closed'); end if;
  end if;

  update public.listings set
    kind = coalesce((p ->> 'kind')::public.listing_kind, kind),
    title = coalesce(btrim(p ->> 'title'), title),
    slug = coalesce(private.slugify(p ->> 'title'), slug),
    description = coalesce(btrim(p ->> 'description'), description),
    category_id = coalesce((p ->> 'category_id')::int, category_id),
    price_type = coalesce((p ->> 'price_type')::public.price_type, price_type),
    price_amount = case when p ? 'price_amount' then (p ->> 'price_amount')::int else price_amount end,
    swap_offer = case when p ? 'swap_offer' then nullif(btrim(p ->> 'swap_offer'), '') else swap_offer end,
    timing = coalesce((p ->> 'timing')::public.listing_timing, timing),
    starts_on = case when p ? 'starts_on' then (p ->> 'starts_on')::date else starts_on end,
    recurrence = case when p ? 'recurrence' then nullif(btrim(p ->> 'recurrence'), '') else recurrence end,
    urgent = coalesce((p ->> 'urgent')::boolean, urgent),
    availability = coalesce(p -> 'availability', availability),
    city = coalesce(nullif(btrim(p ->> 'city'), ''), city),
    city_slug = coalesce(nullif(private.slugify(p ->> 'city'), ''), city_slug),
    review_state = case when p_owner is not null and private.under_watch(p_owner) then 'pending' else review_state end
  where id = l.id;
  if p ? 'title' then
    update public.listings set slug = private.slugify(title) where id = l.id;
  end if;

  perform private.set_location(l.id, p);
  update public.listing_private set
    address = case when p ? 'address' then nullif(btrim(p ->> 'address'), '') else address end,
    share_address = coalesce((p ->> 'share_address')::boolean, share_address)
  where listing_id = l.id;
  update public.listing_contacts set
    phone = case when c ? 'phone' then nullif(btrim(c ->> 'phone'), '') else phone end,
    email = case when c ? 'email' then nullif(btrim(c ->> 'email'), '') else email end,
    other = case when c ? 'other' then nullif(btrim(c ->> 'other'), '') else other end,
    show_phone = coalesce((c ->> 'show_phone')::boolean, show_phone),
    show_email = coalesce((c ->> 'show_email')::boolean, show_email),
    show_other = coalesce((c ->> 'show_other')::boolean, show_other)
  where listing_id = l.id;

  select * into l from public.listings where id = l.id;
  if l.status in ('pending', 'published', 'paused') then perform private.require_complete(l.id); end if;
  return jsonb_build_object('ok', true, 'id', l.id, 'short_id', l.short_id, 'slug', l.slug,
    'status', l.status, 'review_state', l.review_state);
end $$;

create function private.require_complete(p_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare l public.listings; missing text;
begin
  select * into l from public.listings where id = p_id;
  missing := case
    when char_length(l.title) < 5 then 'title'
    when char_length(l.description) < 20 then 'description'
    when l.category_id is null then 'category_id'
    when l.price_type in ('fixed', 'hourly') and l.price_amount is null then 'price_amount'
    when l.price_type = 'swap' and l.swap_offer is null then 'swap_offer'
    when l.timing = 'date' and l.starts_on is null then 'starts_on'
    when l.city_slug is null or l.public_point is null then 'location' end;
  if missing is not null then perform private.fail(422, 'incomplete', missing); end if;
end $$;

create function private.change_status(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.listings; target public.listing_status;
begin
  select * into l from public.listings where id = p_id for update;
  target := case
    when p_action = 'publish' and l.status in ('draft', 'pending', 'paused', 'expired') then 'published'
    when p_action = 'extend' and l.status in ('published', 'expired') then 'published'
    when p_action = 'pause' and l.status = 'published' then 'paused'
    when p_action = 'complete' and l.status in ('published', 'paused', 'expired') then 'completed'
    when p_action = 'remove' and l.status not in ('removed', 'hidden') then 'removed' end;
  if target is null then perform private.fail(409, 'invalid_transition'); end if;
  if target = 'published' then perform private.require_complete(p_id); end if;
  update public.listings set
    status = target,
    published_at = case when target = 'published' then coalesce(published_at, now()) else published_at end,
    expires_at = case when target = 'published' and (p_action = 'extend' or expires_at is null or expires_at < now())
      then now() + interval '60 days' else expires_at end,
    reminded_at = case when target = 'published' then null else reminded_at end,
    ended_at = case when target in ('completed', 'removed') then now() end
  where id = p_id returning * into l;
  return jsonb_build_object('ok', true, 'id', l.id, 'status', l.status, 'review_state', l.review_state,
    'expires_at', l.expires_at);
end $$;

create function private.require_owner(p_listing uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_verified();
begin
  if not exists (select 1 from public.listings where id = p_listing and owner_id = me) then
    perform private.fail(404, 'not_found');
  end if;
  return me;
end $$;

create function public.save_listing(p jsonb, p_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  if p_id is null then
    me := private.require_verified();
    perform private.rate_limit('listing:' || me, 20, interval '1 day');
  else
    me := private.require_owner(p_id);
  end if;
  return private.write_listing(p_id, me, null, p);
end $$;

create function public.set_listing_status(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_owner(p_id);
  return private.change_status(p_id, p_action);
end $$;

create function public.add_listing_image(p_listing uuid, p_upload_path text, p_alt text default '', p_sort int default 0)
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_owner(p_listing); new_id uuid;
begin
  if p_upload_path not like me || '/%' then perform private.fail(403, 'wrong_path'); end if;
  insert into public.listing_images (listing_id, upload_path, alt, sort)
    values (p_listing, p_upload_path, coalesce(p_alt, ''), p_sort) returning id into new_id;
  return new_id;
end $$;

-- Kontaktuppgifter: bara verifierade konton, bara det ägaren valt att visa, med dagsgräns.
create function public.get_listing_contacts(p_listing uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); l public.listings; cap int;
begin
  select * into l from public.listings where id = p_listing;
  if l.id is null or (l.owner_id is distinct from me and not private.is_staff()
    and not (l.status = 'published' and l.review_state = 'clear' and l.expires_at > now())) then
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

-- Låter webbservern välja rätt HTTP-status utan att lämna ut avslutat innehåll.
create function public.listing_state(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'state', case
      when l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() then 'active'
      when l.status = 'paused' then 'paused'
      when l.status in ('draft', 'pending') or (l.status = 'published' and l.review_state = 'pending') then 'unavailable'
      else 'gone' end,
    'kind', l.kind, 'category', c.slug, 'city', l.city_slug)
  from public.listings l left join public.categories c on c.id = l.category_id
  where l.short_id = p_short_id and l.status not in ('draft', 'pending');
$$;

-- Gästflödet. Anropas bara av servern, som skickar en hash av hemligheten i länken.
create function private.guest_listing(p_hash text, p_purpose text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare found_id uuid;
begin
  select t.listing_id into found_id from public.guest_tokens t join public.listings l on l.id = t.listing_id
    where t.token_hash = p_hash and t.purpose = p_purpose and t.expires_at > now()
      and l.owner_id is null and (p_purpose = 'manage' or t.used_at is null);
  if found_id is null then perform private.fail(404, 'invalid_token'); end if;
  return found_id;
end $$;

create function public.guest_create_listing(p jsonb, p_email text, p_confirm_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare res jsonb; mail text := lower(btrim(p_email));
begin
  if mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then perform private.fail(422, 'invalid_email', 'email'); end if;
  perform private.rate_limit('guest:' || mail, 5, interval '1 day');
  res := private.write_listing(null, null, mail, p);
  if not (res ->> 'ok')::boolean then return res; end if;
  perform private.require_complete((res ->> 'id')::uuid);
  update public.listings set status = 'pending' where id = (res ->> 'id')::uuid;
  insert into public.guest_tokens (listing_id, token_hash, purpose, expires_at)
    values ((res ->> 'id')::uuid, p_confirm_hash, 'confirm', now() + interval '48 hours');
  return res || '{"status": "pending"}';
end $$;

create function public.guest_confirm(p_confirm_hash text, p_manage_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare target uuid := private.guest_listing(p_confirm_hash, 'confirm'); res jsonb;
begin
  res := private.change_status(target, 'publish');
  update public.guest_tokens set used_at = now() where token_hash = p_confirm_hash;
  insert into public.guest_tokens (listing_id, token_hash, purpose, expires_at)
    values (target, p_manage_hash, 'manage', now() + interval '90 days');
  return res;
end $$;

create function public.guest_get(p_manage_hash text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare target uuid := private.guest_listing(p_manage_hash, 'manage');
begin
  return (select (to_jsonb(l) - 'search' - 'public_point') || jsonb_build_object(
      'address', p.address, 'share_address', p.share_address, 'contact', to_jsonb(c) - 'listing_id',
      'lat', extensions.st_y(p.exact_point::extensions.geometry),
      'lng', extensions.st_x(p.exact_point::extensions.geometry))
    from public.listings l join public.listing_private p on p.listing_id = l.id
    join public.listing_contacts c on c.listing_id = l.id where l.id = target);
end $$;

create function public.guest_update(p_manage_hash text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.write_listing(private.guest_listing(p_manage_hash, 'manage'), null, null, p);
end $$;

create function public.guest_set_status(p_manage_hash text, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.change_status(private.guest_listing(p_manage_hash, 'manage'), p_action);
end $$;

-- Ny hanteringslänk. Gamla länkar slutar gälla.
create function public.guest_renew_token(p_short_id text, p_email text, p_manage_hash text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  perform private.rate_limit('renew:' || lower(btrim(p_email)), 5, interval '1 day');
  select l.id into target from public.listings l join public.listing_private p on p.listing_id = l.id
    where l.short_id = p_short_id and l.owner_id is null and p.guest_email = lower(btrim(p_email))
      and l.status not in ('pending', 'removed', 'hidden');
  if target is null then return false; end if;
  update public.guest_tokens set expires_at = now() where listing_id = target and purpose = 'manage' and expires_at > now();
  insert into public.guest_tokens (listing_id, token_hash, purpose, expires_at)
    values (target, p_manage_hash, 'manage', now() + interval '90 days');
  return true;
end $$;

-- Kopplar gästannonser till kontot med samma bekräftade e-postadress.
create function public.claim_guest_listings() returns int
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); moved int;
begin
  with mine as (
    update public.listing_private p set guest_email = null
    from auth.users u where u.id = me and u.email_confirmed_at is not null and p.guest_email = lower(u.email)
    returning p.listing_id)
  update public.listings l set owner_id = me from mine where l.id = mine.listing_id and l.owner_id is null
    and l.status <> 'pending';
  get diagnostics moved = row_count;
  return moved;
end $$;

create function public.search_listings(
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
    where l.status = 'published' and l.review_state = 'clear' and l.expires_at > now()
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
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

alter table public.listings enable row level security;
alter table public.listing_private enable row level security;
alter table public.listing_contacts enable row level security;
alter table public.contact_views enable row level security;
alter table public.listing_images enable row level security;
alter table public.guest_tokens enable row level security;

create policy "Publicerade annonser är publika" on public.listings for select to anon, authenticated
  using ((status = 'published' and review_state = 'clear' and expires_at > now())
    or owner_id = (select auth.uid()) or (select private.is_staff()));

create function private.owns_listing(p_listing uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.listings where id = p_listing and owner_id = auth.uid());
$$;
create policy "Ägaren ser exakt plats" on public.listing_private for select to authenticated
  using (private.owns_listing(listing_id) and (select private.is_verified()));
create policy "Ägaren ser sina kontaktuppgifter" on public.listing_contacts for select to authenticated
  using (private.owns_listing(listing_id) and (select private.is_verified()));
create policy "Egna visningar" on public.contact_views for select to authenticated
  using (viewer_id = (select auth.uid()));
create policy "Godkända bilder är publika" on public.listing_images for select to anon, authenticated
  using ((review_state = 'clear' and media_path is not null
      and exists (select 1 from public.listings l where l.id = listing_id))
    or private.owns_listing(listing_id) or (select private.is_staff()));
create policy "Ägaren sorterar bilder" on public.listing_images for update to authenticated
  using (private.owns_listing(listing_id) and (select private.is_verified()))
  with check (private.owns_listing(listing_id) and (select private.is_verified()));
create policy "Ägaren tar bort bilder" on public.listing_images for delete to authenticated
  using (private.owns_listing(listing_id) and (select private.is_verified()));
