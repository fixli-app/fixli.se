-- Adminpanel, bilder och läsning av bevakningar.

create function private.require_staff() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_staff() then perform private.fail(403, 'forbidden'); end if;
end $$;

create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'active_listings', (select count(*) from public.listings where status = 'published' and review_state = 'clear' and expires_at > now()),
    'listings_week', (select count(*) from public.listings where published_at > now() - interval '7 days'),
    'completed', (select count(*) from public.listings where status = 'completed'),
    'ended', (select count(*) from public.listings where status in ('completed', 'expired', 'removed') and published_at is not null),
    'hours_to_reply', (select round((percentile_cont(0.5) within group (order by extract(epoch from first_at - published_at)) / 3600)::numeric, 1)
      from (select l.published_at, min(i.created_at) as first_at from public.listings l join public.interests i on i.listing_id = l.id
        where l.published_at > now() - interval '90 days' group by l.id) q),
    'blocked_texts_week', (select count(*) from public.filter_hits where level = 'block' and created_at > now() - interval '7 days'),
    'emails_waiting', (select count(*) from public.notification_deliveries where sent_at is null and send_after <= now()),
    'per_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'listings', (select count(*) from public.listings
        where (published_at at time zone 'Europe/Stockholm')::date = d::date)) order by d)
      from generate_series(date_trunc('day', now() at time zone 'Europe/Stockholm') - interval '13 days',
        date_trunc('day', now() at time zone 'Europe/Stockholm'), interval '1 day') d));
end $$;

-- Allt som väntar på ett beslut, äldst först.
create function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'content', (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at), '[]') from (
      select 'listing' as type, l.id, l.title as heading, l.description as body, l.owner_id as user_id, l.updated_at as created_at, null as path
        from public.listings l where l.review_state = 'pending' and l.status in ('published', 'paused', 'pending')
      union all select 'image', m.id, l.title, m.alt, l.owner_id, m.created_at, m.upload_path
        from public.listing_images m join public.listings l on l.id = m.listing_id where m.review_state = 'pending' and l.status <> 'removed'
      union all select 'profile', p.id, p.display_name, p.bio, p.id, p.updated_at, null
        from public.profiles p where p.review_state = 'pending'
      union all select 'message', m.id, 'Meddelande', m.body, m.sender_id, m.created_at, null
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
        end as target
      from public.reports r where r.resolved_at is null order by r.created_at limit 100) q),
    'appeals', (select coalesce(jsonb_agg(to_jsonb(q) order by q.appealed_at), '[]') from (
      select a.id, a.target_type as type, a.target_id, a.action, a.reason, a.appeal, a.appealed_at, p.display_name
      from public.moderation_actions a left join public.profiles p on p.id = a.affected_id
      where a.appealed_at is not null and a.appeal_answered_at is null limit 100) q));
end $$;

create function public.admin_users(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
    select p.id, p.display_name, u.email, p.city, p.status, p.review_state, p.created_at, p.confirmed_at is not null as confirmed,
      (select count(*) from public.listings l where l.owner_id = p.id) as listings,
      (select count(*) from public.reports r where r.target_type = 'profile' and r.target_id = p.id) as reports,
      (select count(*) from public.filter_hits h where h.user_id = p.id and h.level = 'block') as blocked,
      (select coalesce(jsonb_agg(role), '[]') from public.user_roles r where r.user_id = p.id) as roles
    from public.profiles p join auth.users u on u.id = p.id
    where nullif(btrim(p_q), '') is null or position(lower(btrim(p_q)) in lower(p.display_name || ' ' || u.email)) > 0
    order by p.created_at desc limit 100) q);
end $$;

create function public.close_report(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  update public.reports set resolved_at = now() where id = p_report and resolved_at is null;
  insert into public.audit_log (actor_id, action, target) values (auth.uid(), 'close_report', 'report:' || p_report);
end $$;

-- Svar och meddelanden som godkänts i efterhand ska också aviseras.
create function private.on_content_cleared() returns trigger
language plpgsql security definer set search_path = '' as $$
declare other uuid; l public.listings;
begin
  if tg_table_name = 'interests' then
    select * into l from public.listings where id = new.listing_id;
    perform private.notify(l.owner_id, 'interest', 'Någon är intresserad', 'Du har fått ett svar på "' || l.title || '".',
      '/mina-annonser/' || l.id, 'interest:' || new.id);
  else
    select case when c.user_a = new.sender_id then c.user_b else c.user_a end into other from public.conversations c where c.id = new.conversation_id;
    perform private.notify(other, 'message', 'Nytt meddelande', 'Du har fått ett meddelande.', '/meddelanden/' || new.conversation_id, 'message:' || new.id);
  end if;
  return null;
end $$;
create trigger notify_cleared after update of review_state on public.interests for each row
  when (old.review_state = 'pending' and new.review_state = 'clear') execute function private.on_content_cleared();
create trigger notify_cleared after update of review_state on public.messages for each row
  when (old.review_state = 'pending' and new.review_state = 'clear') execute function private.on_content_cleared();

-- Bilder från nya konton granskas. Den som haft konto i en vecka och fått en bild godkänd slipper vänta.
create function public.image_trusted(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = p_user)
    or (not private.under_watch(p_user)
      and exists (select 1 from public.profiles where id = p_user and created_at < now() - interval '7 days')
      and exists (select 1 from public.listing_images m join public.listings l on l.id = m.listing_id
        where l.owner_id = p_user and m.review_state = 'clear'));
$$;

create function public.my_watches() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg((to_jsonb(w) - 'user_id' - 'unsubscribe_token' - 'center' - 'area') || jsonb_build_object(
    'lat', extensions.st_y(w.center::extensions.geometry), 'lng', extensions.st_x(w.center::extensions.geometry),
    'area', extensions.st_asgeojson(w.area)::jsonb) order by w.created_at desc), '[]')
  from public.watches w where w.user_id = auth.uid();
$$;
create or replace function private.person(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'avatar', p.avatar_path, 'city', p.city, 'created_at', p.created_at,
    'rating', r.rating, 'reviews', r.reviews)
  from public.profiles p, lateral (
    select round(avg(rating), 1) as rating, count(*) as reviews from public.reviews
    where reviewee_id = p.id and published_at <= now() and review_state = 'clear') r
  where p.id = p_id and p.status = 'active' and p.review_state = 'clear' and p.confirmed_at is not null;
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
    'is_owner', coalesce(l.owner_id = auth.uid(), false),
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
    and ((l.status = 'published' and l.review_state = 'clear' and l.expires_at > now()) or l.owner_id = auth.uid());
$$;

revoke execute on function private.require_staff(), private.on_content_cleared() from public, anon, authenticated;
revoke execute on function public.admin_overview(), public.admin_queue(), public.admin_users(text), public.close_report(uuid),
  public.image_trusted(uuid), public.my_watches() from public, anon, authenticated;
grant execute on function public.admin_overview(), public.admin_queue(), public.admin_users(text), public.close_report(uuid),
  public.my_watches() to authenticated, service_role;
grant execute on function public.image_trusted(uuid) to service_role;
