-- Läsfunktioner för intresse, chatt, omdömen och profiler.

create function private.person(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'city', p.city, 'created_at', p.created_at,
    'rating', r.rating, 'reviews', r.reviews)
  from public.profiles p, lateral (
    select round(avg(rating), 1) as rating, count(*) as reviews from public.reviews
    where reviewee_id = p.id and published_at <= now() and review_state = 'clear') r
  where p.id = p_id and p.status = 'active' and p.review_state = 'clear' and p.confirmed_at is not null;
$$;

create function private.interest_json(i public.interests, p_me uuid) returns jsonb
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
      'price_amount', l.price_amount, 'status', l.status))
  from public.listings l where l.id = i.listing_id;
$$;

create function public.listing_interests(p_listing uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_owner(p_listing);
begin
  return (select coalesce(jsonb_agg(private.interest_json(i, me) order by i.status = 'accepted' desc, i.created_at), '[]')
    from public.interests i where i.listing_id = p_listing and i.review_state = 'clear' and i.status <> 'withdrawn');
end $$;

create function public.my_interests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_verified();
begin
  return (select coalesce(jsonb_agg(private.interest_json(i, me) order by i.created_at desc), '[]')
    from (select * from public.interests where sender_id = me order by created_at desc limit 100) i);
end $$;

create function public.get_interest(p_interest uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_verified();
begin
  return (select private.interest_json(i, me) from public.interests i join public.listings l on l.id = i.listing_id
    where i.id = p_interest and (i.sender_id = me or (l.owner_id = me and i.review_state = 'clear')));
end $$;

-- Antal nya intressen per annons, för sidan med egna annonser.
create function public.my_interest_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(listing_id, n), '{}') from (
    select i.listing_id, count(*) as n from public.interests i join public.listings l on l.id = i.listing_id
    where l.owner_id = auth.uid() and i.review_state = 'clear' and i.status <> 'withdrawn' group by i.listing_id) q;
$$;

create function public.my_conversations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_verified();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'last_message_at', c.last_message_at, 'title', l.title,
      'other', private.person(case when c.user_a = me then c.user_b else c.user_a end),
      'last', (select jsonb_build_object('body', left(m.body, 120), 'mine', m.sender_id = me)
        from public.messages m where m.conversation_id = c.id and (m.review_state = 'clear' or m.sender_id = me)
        order by m.created_at desc limit 1),
      'unread', (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id <> me
        and m.review_state = 'clear' and m.created_at > case when c.user_a = me then c.a_read_at else c.b_read_at end))
      order by c.last_message_at desc), '[]')
    from (select * from public.conversations where me in (user_a, user_b) order by last_message_at desc limit 100) c
    left join public.listings l on l.id = c.listing_id);
end $$;

create function public.get_conversation(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := private.require_verified();
begin
  return (select jsonb_build_object('id', c.id, 'other_id', o.id, 'other', private.person(o.id),
      'blocked', private.is_blocked(me, o.id),
      'blocked_by_me', exists (select 1 from public.user_blocks b where b.blocker_id = me and b.blocked_id = o.id),
      'listing', case when l.id is not null then jsonb_build_object('id', l.id, 'short_id', l.short_id, 'slug', l.slug,
        'kind', l.kind, 'title', l.title, 'category_id', l.category_id, 'city', l.city, 'city_slug', l.city_slug,
        'price_type', l.price_type, 'price_amount', l.price_amount, 'status', l.status) end,
      'interest', (select private.interest_json(i, me) from public.interests i
        where i.listing_id = c.listing_id and i.sender_id in (c.user_a, c.user_b) and l.owner_id in (c.user_a, c.user_b)
          and i.review_state = 'clear' limit 1))
    from public.conversations c
    cross join lateral (select case when c.user_a = me then c.user_b else c.user_a end as id) o
    left join public.listings l on l.id = c.listing_id
    where c.id = p_id and me in (c.user_a, c.user_b));
end $$;

create function public.unread_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'messages', (select count(*) from public.conversations c where auth.uid() in (c.user_a, c.user_b)
      and exists (select 1 from public.messages m where m.conversation_id = c.id and m.sender_id <> auth.uid()
        and m.review_state = 'clear'
        and m.created_at > case when c.user_a = auth.uid() then c.a_read_at else c.b_read_at end)),
    'notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null and type <> 'message'));
$$;

create function public.get_profile(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.person(p_id) || jsonb_build_object('bio', p.bio, 'skills', p.skills,
    'latest', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
      select r.id, r.rating, r.body, r.published_at, private.person(r.reviewer_id) ->> 'display_name' as author
      from public.reviews r where r.reviewee_id = p.id and r.published_at <= now() and r.review_state = 'clear'
      order by r.published_at desc limit 50) q))
  from public.profiles p where p.id = p_id;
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

revoke execute on function private.person(uuid), private.interest_json(public.interests, uuid) from public, anon, authenticated;
revoke execute on function public.listing_interests(uuid), public.my_interests(), public.get_interest(uuid),
  public.my_interest_counts(), public.my_conversations(), public.get_conversation(uuid), public.unread_counts(),
  public.get_profile(uuid) from public, anon, authenticated;
grant execute on function public.listing_interests(uuid), public.my_interests(), public.get_interest(uuid),
  public.my_interest_counts(), public.my_conversations(), public.get_conversation(uuid), public.unread_counts()
  to authenticated, service_role;
grant execute on function public.get_profile(uuid) to anon, authenticated, service_role;
