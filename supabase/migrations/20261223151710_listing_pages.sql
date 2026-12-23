-- Underlag för annonssidan och redigering. Sökningen får lämna fler träffar åt kartan.

create function public.get_listing(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'short_id', l.short_id, 'slug', l.slug, 'kind', l.kind, 'status', l.status,
    'review_state', l.review_state, 'title', l.title, 'description', l.description, 'category_id', l.category_id,
    'price_type', l.price_type, 'price_amount', l.price_amount, 'swap_offer', l.swap_offer, 'timing', l.timing,
    'starts_on', l.starts_on, 'recurrence', l.recurrence, 'urgent', l.urgent, 'city', l.city, 'city_slug', l.city_slug,
    'lat', extensions.st_y(l.public_point::extensions.geometry), 'lng', extensions.st_x(l.public_point::extensions.geometry),
    'published_at', l.published_at, 'expires_at', l.expires_at, 'updated_at', l.updated_at,
    'is_owner', coalesce(l.owner_id = auth.uid(), false),
    'owner', case when p.status = 'active' and p.review_state = 'clear' then jsonb_build_object(
      'display_name', p.display_name, 'city', p.city, 'created_at', p.created_at) end,
    -- Vilka kontaktvägar som finns, aldrig själva uppgifterna.
    'channels', to_jsonb(array_remove(array[
      case when c.show_phone and c.phone is not null then 'phone' end,
      case when c.show_email and c.email is not null then 'email' end,
      case when c.show_other and c.other is not null then 'other' end,
      case when x.share_address and x.address is not null then 'address' end], null)))
  from public.listings l
  left join public.profiles p on p.id = l.owner_id
  left join public.listing_contacts c on c.listing_id = l.id
  left join public.listing_private x on x.listing_id = l.id
  where l.short_id = p_short_id
    and ((l.status = 'published' and l.review_state = 'clear' and l.expires_at > now()) or l.owner_id = auth.uid());
$$;

create function public.get_my_listing(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_owner(p_id);
  return (select (to_jsonb(l) - 'search' - 'public_point') || jsonb_build_object(
      'address', p.address, 'share_address', p.share_address, 'contact', to_jsonb(c) - 'listing_id',
      'lat', extensions.st_y(p.exact_point::extensions.geometry),
      'lng', extensions.st_x(p.exact_point::extensions.geometry))
    from public.listings l join public.listing_private p on p.listing_id = l.id
    join public.listing_contacts c on c.listing_id = l.id where l.id = p_id);
end $$;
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
  limit least(greatest(p_limit, 1), 300) offset greatest(p_offset, 0);
$$;

revoke execute on function public.get_listing(text), public.get_my_listing(uuid) from public, anon, authenticated;
grant execute on function public.get_listing(text) to anon, authenticated, service_role;
grant execute on function public.get_my_listing(uuid) to authenticated, service_role;
