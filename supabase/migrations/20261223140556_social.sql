-- Intresseanmälan, chatt, blockering, omdömen, sparade annonser.

create table public.user_blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_id);

create function private.is_blocked(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

create table public.favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
create index favorites_listing_idx on public.favorites (listing_id);

create table public.interests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 1 and 1000),
  price_amount int check (price_amount between 1 and 1000000),
  status public.interest_status not null default 'sent',
  review_state public.review_state not null default 'clear',
  owner_done_at timestamptz,
  sender_done_at timestamptz,
  created_at timestamptz not null default now(),
  unique (listing_id, sender_id)
);
create index interests_sender_idx on public.interests (sender_id);
create trigger content_filter before insert or update on public.interests
  for each row execute function private.enforce_filter('message');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings (id) on delete set null,
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  a_read_at timestamptz not null default now(),
  b_read_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique nulls not distinct (listing_id, user_a, user_b)
);
create index conversations_a_idx on public.conversations (user_a, last_message_at desc);
create index conversations_b_idx on public.conversations (user_b, last_message_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  image_path text,
  review_state public.review_state not null default 'clear',
  created_at timestamptz not null default now(),
  check (body <> '' or image_path is not null)
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);
create index messages_sender_idx on public.messages (sender_id);
create trigger content_filter before insert or update on public.messages
  for each row execute function private.enforce_filter('body');

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  interest_id uuid not null references public.interests (id) on delete cascade,
  reviewer_id uuid references public.profiles (id) on delete set null,
  reviewee_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 1000),
  review_state public.review_state not null default 'clear',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (interest_id, reviewer_id)
);
create index reviews_reviewee_idx on public.reviews (reviewee_id, published_at desc);
create index reviews_reviewer_idx on public.reviews (reviewer_id);
create trigger content_filter before insert or update on public.reviews
  for each row execute function private.enforce_filter('body');

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text not null default '',
  link text not null check (link like '/%' and link not like '//%'),
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Kö för e-post och push. Läses bara av servern.
create table public.notification_deliveries (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications (id) on delete cascade,
  channel text not null check (channel in ('email', 'push')),
  digest boolean not null default false,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  attempts int not null default 0,
  last_error text,
  unique (notification_id, channel)
);
create index deliveries_due_idx on public.notification_deliveries (send_after) where sent_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

create function private.delivery_time(p_user uuid, p_cadence public.watch_cadence) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  t timestamp := now() at time zone 'Europe/Stockholm';
  morning timestamp := date_trunc('day', t) + interval '8 hours';
  s public.notification_settings;
begin
  if p_cadence = 'daily' then
    if morning <= t then morning := morning + interval '1 day'; end if;
    return morning at time zone 'Europe/Stockholm';
  elsif p_cadence = 'weekly' then
    morning := date_trunc('week', t) + interval '8 hours';
    if morning <= t then morning := morning + interval '7 days'; end if;
    return morning at time zone 'Europe/Stockholm';
  end if;
  select * into s from public.notification_settings where user_id = p_user;
  if s.quiet_from is null or s.quiet_from = s.quiet_to then return now(); end if;
  if s.quiet_from < s.quiet_to and t::time >= s.quiet_from and t::time < s.quiet_to then
    return (date_trunc('day', t) + s.quiet_to) at time zone 'Europe/Stockholm';
  elsif s.quiet_from > s.quiet_to and t::time >= s.quiet_from then
    return (date_trunc('day', t) + interval '1 day' + s.quiet_to) at time zone 'Europe/Stockholm';
  elsif s.quiet_from > s.quiet_to and t::time < s.quiet_to then
    return (date_trunc('day', t) + s.quiet_to) at time zone 'Europe/Stockholm';
  end if;
  return now();
end $$;

create function private.notify(p_user uuid, p_type text, p_title text, p_body text, p_link text, p_dedupe text,
  p_cadence public.watch_cadence default 'instant', p_email boolean default true, p_push boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare n uuid; s public.notification_settings; due timestamptz;
begin
  insert into public.notifications (user_id, type, title, body, link, dedupe_key)
    values (p_user, p_type, p_title, p_body, p_link, p_dedupe)
    on conflict (user_id, dedupe_key) do nothing returning id into n;
  if n is null then return; end if;
  select * into s from public.notification_settings where user_id = p_user;
  due := private.delivery_time(p_user, p_cadence);
  if p_email and s.email_enabled then
    insert into public.notification_deliveries (notification_id, channel, digest, send_after)
      values (n, 'email', p_cadence <> 'instant', due);
  end if;
  if p_push and s.push_enabled then
    insert into public.notification_deliveries (notification_id, channel, digest, send_after)
      values (n, 'push', p_cadence <> 'instant', due);
  end if;
end $$;

create function private.open_conversation(p_listing uuid, p_me uuid, p_other uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if p_other is null or p_other = p_me then perform private.fail(422, 'no_recipient'); end if;
  if private.is_blocked(p_me, p_other) then perform private.fail(403, 'blocked'); end if;
  insert into public.conversations (listing_id, user_a, user_b)
    values (p_listing, least(p_me, p_other), greatest(p_me, p_other))
    on conflict (listing_id, user_a, user_b) do update set listing_id = excluded.listing_id
    returning id into c;
  return c;
end $$;

create function private.post_message(p_conversation uuid, p_me uuid, p_body text, p_image text) returns jsonb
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
    -- Högst en avisering per konversation och kvart.
    perform private.notify(other, 'message', 'Nytt meddelande',
      (select display_name from public.profiles where id = p_me) || ' har skrivit till dig.',
      '/meddelanden/' || c.id,
      'message:' || c.id || ':' || floor(extract(epoch from now()) / 900));
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'conversation_id', c.id, 'review_state', m.review_state);
end $$;

create function public.start_conversation(p_listing uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); owner uuid; c uuid; res jsonb;
begin
  select owner_id into owner from public.listings
    where id = p_listing and status = 'published' and review_state = 'clear' and expires_at > now();
  if not found then perform private.fail(404, 'not_found'); end if;
  perform private.rate_limit('conversation:' || me, 30, interval '1 day');
  c := private.open_conversation(p_listing, me, owner);
  return private.post_message(c, me, p_body, null);
end $$;

create function public.send_message(p_conversation uuid, p_body text, p_image_path text default null) returns jsonb
language sql security definer set search_path = '' as $$
  select private.post_message(p_conversation, private.require_verified(), p_body, p_image_path);
$$;

create function public.mark_conversation_read(p_conversation uuid) returns void
language sql security definer set search_path = '' as $$
  update public.conversations set
    a_read_at = case when user_a = auth.uid() then now() else a_read_at end,
    b_read_at = case when user_b = auth.uid() then now() else b_read_at end
  where id = p_conversation and auth.uid() in (user_a, user_b);
$$;

create function public.send_interest(p_listing uuid, p_message text, p_price int default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); l public.listings; i public.interests; blocked text;
begin
  select * into l from public.listings
    where id = p_listing and status = 'published' and review_state = 'clear' and expires_at > now();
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

create function public.answer_interest(p_interest uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); i public.interests; l public.listings; c uuid;
begin
  select * into i from public.interests where id = p_interest for update;
  select * into l from public.listings where id = i.listing_id and owner_id = me;
  if l.id is null or i.review_state <> 'clear' then perform private.fail(404, 'not_found'); end if;
  if i.status <> 'sent' then perform private.fail(409, 'invalid_transition'); end if;
  update public.interests set status = case when p_accept then 'accepted' else 'declined' end::public.interest_status
    where id = i.id;
  if p_accept then c := private.open_conversation(l.id, me, i.sender_id); end if;
  perform private.notify(i.sender_id, 'interest_answer',
    case when p_accept then 'Du blev vald' else 'Den här gången blev det någon annan' end,
    'Det gäller "' || l.title || '".',
    case when p_accept then '/meddelanden/' || c else '/mina-intressen' end, 'answer:' || i.id);
  return jsonb_build_object('ok', true, 'conversation_id', c);
end $$;

create function public.withdraw_interest(p_interest uuid) returns void
language sql security definer set search_path = '' as $$
  update public.interests set status = 'withdrawn'
  where id = p_interest and sender_id = auth.uid() and status = 'sent';
$$;

create function public.confirm_done(p_interest uuid) returns jsonb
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
  return jsonb_build_object('ok', true, 'both', i.owner_done_at is not null and i.sender_done_at is not null);
end $$;

-- Omdömen visas samtidigt när båda skrivit, annars efter 14 dagar.
create function public.write_review(p_interest uuid, p_rating int, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); i public.interests; owner uuid; blocked text; r public.reviews;
begin
  select * into i from public.interests where id = p_interest for update;
  select owner_id into owner from public.listings where id = i.listing_id;
  if i.id is null or me not in (owner, i.sender_id) then perform private.fail(404, 'not_found'); end if;
  if i.owner_done_at is null or i.sender_done_at is null then perform private.fail(409, 'not_done'); end if;
  if greatest(i.owner_done_at, i.sender_done_at) < now() - interval '14 days' then
    perform private.fail(409, 'review_closed');
  end if;
  blocked := private.guard_fields(me, 'review', jsonb_build_object('body', p_body));
  if blocked is not null then return private.blocked_result(blocked); end if;
  insert into public.reviews (interest_id, reviewer_id, reviewee_id, rating, body)
    values (i.id, me, case when me = owner then i.sender_id else owner end, p_rating, coalesce(btrim(p_body), ''))
    on conflict (interest_id, reviewer_id) do nothing returning * into r;
  if r.id is null then perform private.fail(409, 'already_sent'); end if;
  if (select count(*) from public.reviews where interest_id = i.id) = 2 then
    update public.reviews set published_at = now() where interest_id = i.id;
  end if;
  return jsonb_build_object('ok', true, 'review_state', r.review_state);
end $$;

alter table public.user_blocks enable row level security;
alter table public.favorites enable row level security;
alter table public.interests enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "Egna blockeringar" on public.user_blocks for all to authenticated
  using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));
create policy "Egna sparade" on public.favorites for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select private.is_verified()));
create policy "Avsändare och ägare ser intresse" on public.interests for select to authenticated
  using (sender_id = (select auth.uid()) or (review_state = 'clear' and private.owns_listing(listing_id))
    or (select private.is_staff()));
create policy "Deltagare ser konversationen" on public.conversations for select to authenticated
  using ((select auth.uid()) in (user_a, user_b) and (select private.is_verified()));
create policy "Deltagare ser meddelanden" on public.messages for select to authenticated
  using ((select private.is_verified())
    and (review_state = 'clear' or sender_id = (select auth.uid()))
    and exists (select 1 from public.conversations c where c.id = conversation_id));
create policy "Personal ser meddelanden som granskas" on public.messages for select to authenticated
  using (review_state <> 'clear' and (select private.is_staff()));
create policy "Publicerade omdömen är publika" on public.reviews for select to anon, authenticated
  using ((published_at <= now() and review_state = 'clear') or reviewer_id = (select auth.uid())
    or (select private.is_staff()));
create policy "Egna aviseringar" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Markera egna aviseringar" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Ta bort egna aviseringar" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));
create policy "Egna pushenheter" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (select private.is_verified()));
