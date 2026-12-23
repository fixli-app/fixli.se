-- Moderering med spårbarhet: vem som gjort vad, vem som får avgöra vad, och överklagan för alla.

alter table public.reports add column outcome text check (outcome in ('action', 'none'));
alter table public.moderation_actions add column appeal_granted boolean;
-- Vad annonsen hade för status innan den doldes, så att den kan återställas rätt.
alter table public.listings add column hidden_from public.listing_status;
create index reports_target_idx on public.reports (target_type, target_id) where resolved_at is null;
create index moderation_target_idx on public.moderation_actions (target_type, target_id, created_at desc);
create index moderation_appeals_idx on public.moderation_actions (appealed_at) where appealed_at is not null and appeal_answered_at is null;

-- Avstängda adresser sparas bara som kontrollsumma, så att avstängningen inte går att kringgå med ett nytt konto.
create table private.banned_emails (
  mail_key text primary key,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table private.banned_emails enable row level security;

create function private.mail_key(p_email text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(
    case when host in ('gmail.com', 'googlemail.com') then replace(split_part(name, '+', 1), '.', '') || '@gmail.com'
      else split_part(name, '+', 1) || '@' || host end, 'utf8')), 'hex')
  from (select split_part(lower(btrim(p_email)), '@', 1) as name, split_part(lower(btrim(p_email)), '@', 2) as host) m;
$$;
create function private.is_banned(p_email text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.banned_emails where mail_key = private.mail_key(p_email) and active);
$$;

-- Avstängda ska få veta det, inte uppmanas att bekräfta sin e-post.
create or replace function private.require_verified() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail(401, 'not_signed_in'); end if;
  if exists (select 1 from public.profiles where id = auth.uid() and status = 'suspended') then
    perform private.fail(403, 'suspended');
  end if;
  if not private.is_verified() then perform private.fail(403, 'not_verified'); end if;
  return auth.uid();
end $$;

create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare wanted text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
  banned boolean := private.is_banned(new.email);
begin
  if char_length(wanted) < 2 or private.text_level(wanted) <> 'allow' then wanted := 'Ny medlem'; end if;
  insert into public.profiles (id, display_name, confirmed_at, age_confirmed_at, status)
    values (new.id, wanted, new.email_confirmed_at,
      case when new.raw_user_meta_data ->> 'age_confirmed' = 'true' then now() end,
      case when banned then 'suspended'::public.profile_status else 'active' end);
  insert into public.notification_settings (user_id) values (new.id);
  if banned then
    insert into public.moderation_actions (affected_id, target_type, target_id, action, reason)
      values (new.id, 'profile', new.id, 'suspend', 'E-postadressen hör till ett konto som tidigare har stängts av.');
  end if;
  return new;
end $$;

create function private.check_guest_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.guest_email is not null and private.is_banned(new.guest_email) then perform private.fail(403, 'suspended'); end if;
  return new;
end $$;
create trigger banned_guest before insert on public.listing_private for each row execute function private.check_guest_email();

-- En gemensam beskrivning av det som rapporteras, granskas och loggas.
create function private.content_ref(p_type public.content_type, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case p_type
    when 'listing' then (select jsonb_build_object('user_id', l.owner_id, 'heading', coalesce(nullif(l.title, ''), 'Utan rubrik'), 'body', l.description,
        'state', l.status, 'guest', l.owner_id is null,
        'link', case when l.status = 'published' and l.review_state = 'clear' then case l.kind when 'seek' then '/uppdrag/' else '/erbjuds/' end
          || c.slug || '/' || l.city_slug || '/' || l.slug || '-' || l.short_id end,
        'images', (select coalesce(jsonb_agg(i.upload_path), '[]') from (
          select upload_path from public.listing_images where listing_id = l.id order by sort, created_at limit 4) i))
      from public.listings l left join public.categories c on c.id = l.category_id where l.id = p_id)
    when 'image' then coalesce(
      (select jsonb_build_object('user_id', l.owner_id, 'heading', 'Bild till ' || l.title, 'body', m.alt, 'state', m.review_state, 'images', jsonb_build_array(m.upload_path))
        from public.listing_images m join public.listings l on l.id = m.listing_id where m.id = p_id),
      (select jsonb_build_object('user_id', m.user_id, 'heading', p.display_name || case m.kind when 'avatar' then ', profilbild' else ', tidigare jobb' end,
          'body', m.caption, 'state', m.review_state, 'images', jsonb_build_array(m.upload_path))
        from public.profile_images m join public.profiles p on p.id = m.user_id where m.id = p_id))
    when 'profile' then (select jsonb_build_object('user_id', p.id, 'heading', p.display_name, 'body', p.bio,
        'state', case when p.status = 'suspended' then 'suspended' else p.review_state::text end) from public.profiles p where p.id = p_id)
    when 'message' then (select jsonb_build_object('user_id', m.sender_id, 'heading', 'Meddelande i chatten', 'body', m.body, 'state', m.review_state, 'path', m.image_path)
      from public.messages m where m.id = p_id)
    when 'interest' then (select jsonb_build_object('user_id', i.sender_id, 'heading', 'Svar på annons', 'body', i.message, 'state', i.review_state)
      from public.interests i where i.id = p_id)
    when 'review' then (select jsonb_build_object('user_id', r.reviewer_id, 'heading', 'Omdöme, ' || r.rating || ' av 5', 'body', r.body, 'state', r.review_state)
      from public.reviews r where r.id = p_id)
  end;
$$;

-- Varför en moderator inte får avgöra något. Admin får alltid. p_by är den som fattat beslutet som prövas.
create function private.judge_problem(p_affected uuid, p_by uuid default null) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when private.is_admin() then null
    when p_affected = auth.uid() then 'own_content'
    when exists (select 1 from public.user_roles where user_id = p_affected) then 'staff_protected'
    when p_by = auth.uid() then 'own_decision'
    when exists (select 1 from public.user_roles where user_id = p_by and role = 'admin') then 'admin_decision' end;
$$;

create function private.tell_staff(p_type text, p_title text, p_body text, p_dedupe text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  for u in select distinct user_id from public.user_roles where user_id is distinct from auth.uid() loop
    perform private.notify(u, p_type, p_title, p_body, '/admin/ko', p_dedupe);
  end loop;
end $$;

-- Den som rapporterat får veta hur det gick, men inte vem som avgjorde det.
create function private.resolve_reports(p_type public.content_type, p_target uuid, p_acted boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare r public.reports; n int := 0;
begin
  for r in update public.reports set resolved_at = now(), outcome = case when p_acted then 'action' else 'none' end
    where resolved_at is null and target_type = p_type and target_id = p_target returning * loop
    n := n + 1;
    if r.reporter_id is not null then
      perform private.notify(r.reporter_id, 'report', 'Tack för din rapport',
        case when p_acted then 'Vi har granskat det du rapporterade och åtgärdat det.'
          else 'Vi har granskat det du rapporterade. Det bryter inte mot våra regler.' end,
        '/regler', 'report-answer:' || r.id);
    end if;
  end loop;
  return n;
end $$;

create or replace function public.report_content(p_type public.content_type, p_target uuid, p_reason text, p_details text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); r uuid; ref jsonb := private.content_ref(p_type, p_target); first boolean;
begin
  if ref is null then perform private.fail(404, 'not_found'); end if;
  if (ref ->> 'user_id')::uuid = me then perform private.fail(422, 'own_report'); end if;
  -- Privata texter går bara att rapportera för den som kan läsa dem.
  if p_type = 'message' and not exists (select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
      where m.id = p_target and me in (c.user_a, c.user_b))
    or p_type = 'interest' and not exists (select 1 from public.interests i join public.listings l on l.id = i.listing_id
      where i.id = p_target and l.owner_id = me) then
    perform private.fail(404, 'not_found');
  end if;
  update public.reports set reason = p_reason, details = coalesce(p_details, '')
    where reporter_id = me and target_type = p_type and target_id = p_target and resolved_at is null returning id into r;
  if r is not null then return r; end if;
  perform private.rate_limit('report:' || me, 20, interval '1 day');
  first := not exists (select 1 from public.reports where target_type = p_type and target_id = p_target and resolved_at is null);
  insert into public.reports (reporter_id, target_type, target_id, reason, details)
    values (me, p_type, p_target, p_reason, coalesce(p_details, '')) returning id into r;
  if first then perform private.tell_staff('report', 'Ny rapport', left(ref ->> 'heading', 120), 'report:' || r); end if;
  return r;
end $$;

-- Själva ändringen, utan behörighetskontroll. Används av beslut och av bifallna överklaganden.
create function private.apply_decision(p_type public.content_type, p_target uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare state public.review_state := case p_action when 'reject' then 'rejected' when 'suspend' then null else 'clear' end; mail text;
begin
  if p_type = 'listing' then
    update public.listings l set review_state = state,
      hidden_from = case when p_action = 'reject' and l.status <> 'hidden' then l.status else l.hidden_from end,
      status = case when p_action = 'reject' then 'hidden'
        when p_action = 'restore' and l.status = 'hidden'
          and not exists (select 1 from public.profiles where id = l.owner_id and status = 'suspended') then coalesce(l.hidden_from, 'published')
        else l.status end
      where l.id = p_target;
  elsif p_type = 'image' then
    update public.listing_images set review_state = state where id = p_target;
    update public.profile_images set review_state = state where id = p_target;
  elsif p_type = 'profile' then
    select email into mail from auth.users where id = p_target;
    update public.profiles set review_state = coalesce(state, review_state),
      status = case p_action when 'suspend' then 'suspended' when 'restore' then 'active' else status::text end::public.profile_status
      where id = p_target;
    if p_action = 'suspend' then
      update public.listings set hidden_from = status, status = 'hidden' where owner_id = p_target and status in ('published', 'paused');
      if mail is not null then
        insert into private.banned_emails (mail_key) values (private.mail_key(mail)) on conflict (mail_key) do update set active = true;
      end if;
    elsif p_action = 'restore' then
      -- Annonser som togs bort var för sig ligger kvar som borttagna.
      update public.listings set status = coalesce(hidden_from, 'published') where owner_id = p_target and status = 'hidden' and review_state <> 'rejected';
      update private.banned_emails set active = false where mail_key = private.mail_key(mail);
    end if;
  elsif p_type = 'message' then
    update public.messages set review_state = state where id = p_target;
  elsif p_type = 'interest' then
    update public.interests set review_state = state where id = p_target;
  else
    update public.reviews set review_state = state where id = p_target;
  end if;
end $$;

create function private.log_decision(p_action text, p_type public.content_type, p_target uuid, p_ref jsonb, p_more jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, target, data) values (auth.uid(), p_action, p_type || ':' || p_target,
    jsonb_build_object('type', p_type, 'target_id', p_target, 'heading', p_ref ->> 'heading', 'body', left(p_ref ->> 'body', 1000), 'user_id', p_ref ->> 'user_id',
      'user_name', (select display_name from public.profiles where id = (p_ref ->> 'user_id')::uuid)) || p_more);
$$;

create or replace function public.moderate(p_type public.content_type, p_target uuid, p_action text, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ref jsonb; affected uuid; by_whom uuid; problem text; a uuid; r record;
begin
  perform private.require_staff();
  if p_action is null or p_action not in ('approve', 'reject', 'suspend', 'restore') or (p_action = 'suspend' and p_type <> 'profile') then
    perform private.fail(422, 'invalid_action');
  end if;
  ref := private.content_ref(p_type, p_target);
  if ref is null then perform private.fail(404, 'not_found'); end if;
  affected := (ref ->> 'user_id')::uuid;
  if p_action = 'suspend' and affected = auth.uid() then perform private.fail(403, 'own_content'); end if;
  if p_action in ('approve', 'restore') then
    select moderator_id into by_whom from public.moderation_actions
      where target_type = p_type and target_id = p_target and action in ('reject', 'suspend') order by created_at desc limit 1;
  end if;
  problem := private.judge_problem(affected, nullif(by_whom, auth.uid()));
  if problem is not null then perform private.fail(403, problem); end if;

  perform private.apply_decision(p_type, p_target, p_action);
  insert into public.moderation_actions (moderator_id, affected_id, target_type, target_id, action, reason)
    values (auth.uid(), affected, p_type, p_target, p_action, p_reason) returning id into a;
  perform private.log_decision('moderate:' || p_action, p_type, p_target, ref, jsonb_build_object('reason', p_reason, 'decision', a));
  perform private.resolve_reports(p_type, p_target, p_action in ('reject', 'suspend'));
  if p_action = 'suspend' then
    -- Rapporter om personens annonser och meddelanden är också besvarade.
    for r in select distinct target_type, target_id from public.reports
      where resolved_at is null and (private.content_ref(target_type, target_id) ->> 'user_id')::uuid = p_target loop
      perform private.resolve_reports(r.target_type, r.target_id, true);
    end loop;
  end if;
  if affected is not null then
    perform private.notify(affected, 'moderation',
      case p_action when 'suspend' then 'Ditt konto är avstängt' when 'reject' then case p_type when 'listing' then 'Din annons är borttagen' else 'Beslut från Fixli' end
        when 'restore' then 'Ett beslut är ändrat' else 'Beslut från Fixli' end,
      p_reason, '/beslut/' || a, 'moderation:' || a);
  end if;
  return a;
end $$;

create or replace function public.close_report(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports; ref jsonb; problem text;
begin
  perform private.require_staff();
  select * into r from public.reports where id = p_report and resolved_at is null;
  if r.id is null then perform private.fail(404, 'not_found'); end if;
  ref := private.content_ref(r.target_type, r.target_id);
  problem := private.judge_problem((ref ->> 'user_id')::uuid);
  if problem is not null then perform private.fail(403, problem); end if;
  perform private.log_decision('close_report', r.target_type, r.target_id, ref, jsonb_build_object('reason', r.reason, 'details', r.details));
  perform private.resolve_reports(r.target_type, r.target_id, false);
end $$;

create or replace function public.appeal_decision(p_action uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if char_length(btrim(coalesce(p_text, ''))) not between 10 and 2000 then perform private.fail(422, 'appeal_length'); end if;
  update public.moderation_actions set appeal = btrim(p_text), appealed_at = now()
    where id = p_action and affected_id = auth.uid() and appealed_at is null
      and created_at > now() - interval '6 months' and action in ('reject', 'suspend');
  if not found then perform private.fail(404, 'not_found'); end if;
  perform private.tell_staff('report', 'Ny överklagan', left(p_text, 120), 'new-appeal:' || p_action);
end $$;

-- Den som lagt upp en annons utan konto når samma sak via sin hanteringslänk.
create function public.guest_decision(p_manage_hash text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'reason', a.reason, 'appeal', a.appeal, 'appeal_answer', a.appeal_answer, 'granted', a.appeal_granted, 'created_at', a.created_at)
  from public.moderation_actions a where a.target_type = 'listing' and a.target_id = private.guest_listing(p_manage_hash, 'manage') and a.action = 'reject'
  order by a.created_at desc limit 1;
$$;
create function public.guest_appeal(p_manage_hash text, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare target uuid := private.guest_listing(p_manage_hash, 'manage'); a uuid;
begin
  if char_length(btrim(coalesce(p_text, ''))) not between 10 and 2000 then perform private.fail(422, 'appeal_length'); end if;
  select id into a from public.moderation_actions where target_type = 'listing' and target_id = target and action = 'reject' order by created_at desc limit 1;
  update public.moderation_actions set appeal = btrim(p_text), appealed_at = now()
    where id = a and appealed_at is null and created_at > now() - interval '6 months';
  if not found then perform private.fail(404, 'not_found'); end if;
  perform private.tell_staff('report', 'Ny överklagan', left(p_text, 120), 'new-appeal:' || a);
end $$;

-- Flyttas annonsen till ett konto ska beslutet följa med.
create function private.on_listing_claimed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.moderation_actions set affected_id = new.owner_id where target_type = 'listing' and target_id = new.id and affected_id is null;
  return null;
end $$;
create trigger claim_decisions after update of owner_id on public.listings
  for each row when (old.owner_id is null and new.owner_id is not null) execute function private.on_listing_claimed();

drop function public.answer_appeal(uuid, text);
create function public.answer_appeal(p_action uuid, p_answer text, p_grant boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.moderation_actions; problem text; ref jsonb;
begin
  perform private.require_staff();
  select * into a from public.moderation_actions where id = p_action and appealed_at is not null and appeal_answered_at is null for update;
  if a.id is null then perform private.fail(404, 'not_found'); end if;
  problem := private.judge_problem(a.affected_id, a.moderator_id);
  if problem is not null then perform private.fail(403, problem); end if;
  ref := private.content_ref(a.target_type, a.target_id);
  update public.moderation_actions set appeal_answer = btrim(p_answer), appeal_answered_at = now(), appeal_granted = coalesce(p_grant, false) where id = p_action;
  if p_grant and ref is not null then perform private.apply_decision(a.target_type, a.target_id, 'restore'); end if;
  perform private.log_decision(case when p_grant then 'appeal:granted' else 'appeal:denied' end, a.target_type, a.target_id,
    coalesce(ref, jsonb_build_object('user_id', a.affected_id)), jsonb_build_object('reason', btrim(p_answer), 'appeal', a.appeal, 'decision', a.id));
  if a.affected_id is not null then
    perform private.notify(a.affected_id, 'moderation', case when p_grant then 'Du fick rätt' else 'Svar på din överklagan' end,
      left(p_answer, 300), '/beslut/' || p_action, 'appeal:' || p_action);
  end if;
end $$;

drop function public.my_decisions();
create function public.my_decisions() returns table (id uuid, target_type public.content_type, target_id uuid, heading text,
  action text, reason text, appeal text, appealed_at timestamptz, appeal_answer text, appeal_answered_at timestamptz, appeal_granted boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id, a.target_type, a.target_id, private.content_ref(a.target_type, a.target_id) ->> 'heading', a.action, a.reason, a.appeal, a.appealed_at,
    a.appeal_answer, a.appeal_answered_at, a.appeal_granted, a.created_at
  from public.moderation_actions a where a.affected_id = auth.uid() order by a.created_at desc;
$$;

create or replace function public.unread_counts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'messages', (select count(*) from public.conversations c where auth.uid() in (c.user_a, c.user_b)
      and exists (select 1 from public.messages m where m.conversation_id = c.id and m.sender_id <> auth.uid()
        and m.review_state = 'clear'
        and m.created_at > case when c.user_a = auth.uid() then c.a_read_at else c.b_read_at end)),
    'notifications', (select count(*) from public.notifications where user_id = auth.uid() and read_at is null and type <> 'message'),
    'suspended', (select status = 'suspended' from public.profiles where id = auth.uid()),
    'suspension', (select a.id from public.moderation_actions a join public.profiles p on p.id = a.affected_id
      where a.affected_id = auth.uid() and p.status = 'suspended' and a.action = 'suspend' order by a.created_at desc limit 1),
    'staff', exists (select 1 from public.user_roles where user_id = auth.uid()));
$$;

create or replace function public.admin_queue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'content', (select coalesce(jsonb_agg(to_jsonb(q) || jsonb_build_object('locked', private.judge_problem(q.user_id)) order by q.created_at), '[]') from (
      select 'listing' as type, l.id, l.title as heading, l.description as body, l.owner_id as user_id, l.updated_at as created_at, null as path
        from public.listings l where l.review_state = 'pending' and l.status in ('published', 'paused', 'pending')
      union all select 'image', m.id, l.title, m.alt, l.owner_id, m.created_at, m.upload_path
        from public.listing_images m join public.listings l on l.id = m.listing_id where m.review_state = 'pending' and l.status not in ('removed', 'hidden')
      union all select 'image', m.id, p.display_name || case m.kind when 'avatar' then ', profilbild' else ', tidigare jobb' end,
          m.caption, m.user_id, m.created_at, m.upload_path
        from public.profile_images m join public.profiles p on p.id = m.user_id where m.review_state = 'pending' and p.status = 'active'
      union all select 'profile', p.id, p.display_name, p.bio, p.id, p.updated_at, null
        from public.profiles p where p.review_state = 'pending' and p.status = 'active'
      union all select 'message', m.id, 'Meddelande', m.body, m.sender_id, m.created_at, m.image_path
        from public.messages m where m.review_state = 'pending'
      union all select 'interest', i.id, 'Svar på annons', i.message, i.sender_id, i.created_at, null
        from public.interests i where i.review_state = 'pending'
      union all select 'review', r.id, 'Omdöme, ' || r.rating || ' av 5', r.body, r.reviewer_id, r.created_at, null
        from public.reviews r where r.review_state = 'pending'
      order by 6 limit 100) q),
    -- Flera rapporter om samma sak blir ett ärende.
    'reports', (select coalesce(jsonb_agg(to_jsonb(q) || jsonb_build_object('locked', private.judge_problem((q.target ->> 'user_id')::uuid),
        'user_name', (select display_name from public.profiles where id = (q.target ->> 'user_id')::uuid)) order by q.created_at), '[]') from (
      select r.target_type as type, r.target_id, min(r.created_at) as created_at, private.content_ref(r.target_type, r.target_id) as target,
        jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'created_at', r.created_at, 'by', p.display_name, 'by_id', p.id) order by r.created_at) as reports
      from public.reports r left join public.profiles p on p.id = r.reporter_id where r.resolved_at is null
      group by r.target_type, r.target_id order by 3 limit 100) q),
    'appeals', (select coalesce(jsonb_agg(to_jsonb(q) order by q.appealed_at), '[]') from (
      select a.id, a.target_type as type, a.target_id, a.action, a.reason, a.appeal, a.appealed_at, a.created_at, p.display_name, a.affected_id as user_id,
        private.content_ref(a.target_type, a.target_id) as target, private.judge_problem(a.affected_id, a.moderator_id) as locked,
        case when private.is_admin() then (select display_name from public.profiles where id = a.moderator_id) end as decided_by
      from public.moderation_actions a left join public.profiles p on p.id = a.affected_id
      where a.appealed_at is not null and a.appeal_answered_at is null order by a.appealed_at limit 100) q));
end $$;

-- E-postadresser visas bara för admin. En moderator behöver dem inte.
create or replace function public.admin_users(p_q text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare boss boolean;
begin
  perform private.require_staff();
  boss := private.is_admin();
  return (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from (
    select p.id, p.display_name, case when boss then u.email end as email, p.city, p.status, p.review_state, p.created_at, p.confirmed_at is not null as confirmed,
      (select count(*) from public.listings l where l.owner_id = p.id) as listings,
      (select count(*) from public.reports r where r.target_type = 'profile' and r.target_id = p.id
        or r.target_type = 'listing' and r.target_id in (select l.id from public.listings l where l.owner_id = p.id)) as reports,
      (select count(*) from public.filter_hits h where h.user_id = p.id and h.level = 'block') as blocked,
      (select count(*) from public.moderation_actions a where a.affected_id = p.id and a.action in ('reject', 'suspend') and a.appeal_granted is not true) as decisions,
      private.judge_problem(p.id, (select nullif(a.moderator_id, auth.uid()) from public.moderation_actions a
        where p.status = 'suspended' and a.target_type = 'profile' and a.target_id = p.id and a.action = 'suspend' order by a.created_at desc limit 1)) as locked,
      case when p.status = 'suspended' then (select a.reason from public.moderation_actions a
        where a.target_type = 'profile' and a.target_id = p.id and a.action = 'suspend' order by a.created_at desc limit 1) end as suspended_reason,
      (select coalesce(jsonb_agg(role), '[]') from public.user_roles r where r.user_id = p.id) as roles
    from public.profiles p join auth.users u on u.id = p.id
    where nullif(btrim(p_q), '') is null or position(lower(btrim(p_q)) in lower(p.display_name || case when boss then ' ' || u.email else '' end)) > 0
    order by p.created_at desc limit 100) q);
end $$;

-- Bara admin: vilka som har behörighet och vad de har gjort.
create function public.admin_staff() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.role desc, q.display_name), '[]') from (
    select p.id, p.display_name, u.email, max(r.role) as role, min(r.created_at) as since, p.status,
      (select count(*) from public.audit_log l where l.actor_id = p.id and l.created_at > now() - interval '30 days'
        and (l.action like 'moderate:%' or l.action like 'appeal:%' or l.action = 'close_report')) as decisions,
      (select count(*) from public.moderation_actions a where a.moderator_id = p.id and a.appeal_granted) as overturned,
      (select max(l.created_at) from public.audit_log l where l.actor_id = p.id) as latest
    from public.user_roles r join public.profiles p on p.id = r.user_id join auth.users u on u.id = p.id
    group by p.id, u.email) q);
end $$;

create function public.admin_log(p_actor uuid default null, p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
  return (select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc), '[]') from (
    select l.id, l.action, l.target, l.data, l.created_at, l.actor_id, p.display_name as actor,
      (select display_name from public.profiles where id = (l.data ->> 'user_id')::uuid) as user_name,
      l.action in ('moderate:reject', 'moderate:suspend')
        and private.content_ref((l.data ->> 'type')::public.content_type, (l.data ->> 'target_id')::uuid) ->> 'state' in ('hidden', 'rejected', 'suspended')
        and not exists (select 1 from public.moderation_actions a, public.moderation_actions b where a.id = (l.data ->> 'decision')::uuid
          and b.target_type = a.target_type and b.target_id = a.target_id and b.created_at > a.created_at) as undo
    from public.audit_log l left join public.profiles p on p.id = l.actor_id
    where (p_actor is null or l.actor_id = p_actor)
      and (p_all or l.target = 'user_roles' or l.action like 'moderate:%' or l.action like 'appeal:%' or l.action in ('close_report', 'close_ticket'))
    order by l.created_at desc, l.id desc limit 200) q);
end $$;

create function private.on_role_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who uuid := case when tg_op = 'DELETE' then old.user_id else new.user_id end; what text := case when tg_op = 'DELETE' then old.role else new.role end::text;
begin
  if not exists (select 1 from public.profiles where id = who) then return null; end if;
  perform private.notify(who, 'role', case when tg_op = 'DELETE' then 'Du är inte längre ' || what else 'Du är nu ' || what end,
    case when tg_op = 'DELETE' then 'Du har inte längre tillgång till adminpanelen.'
      else 'Du kan granska rapporter, ta bort annonser och stänga av konton. Första gången behöver du slå på tvåstegsinloggning.' end,
    case when tg_op = 'DELETE' then '/konto' else '/admin' end, 'role:' || tg_op || ':' || what || ':' || extract(epoch from now()));
  return null;
end $$;
create trigger notify_role after insert or delete on public.user_roles for each row execute function private.on_role_change();

-- En roll kräver ett aktivt och bekräftat konto. Gäller inte när databasen sätts upp för hand.
create function private.check_role() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not exists (select 1 from public.profiles
      where id = new.user_id and status = 'active' and confirmed_at is not null and age_confirmed_at is not null) then
    perform private.fail(422, 'role_needs_account');
  end if;
  return new;
end $$;
create trigger check_role before insert on public.user_roles for each row execute function private.check_role();

create function private.audit_ticket() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_log (actor_id, action, target, data)
    values ((select id from public.profiles where id = auth.uid()), 'close_ticket', 'ticket:' || new.id, jsonb_build_object('heading', new.subject));
  return null;
end $$;
create trigger audit after update of closed_at on public.support_tickets
  for each row when (old.closed_at is null and new.closed_at is not null) execute function private.audit_ticket();

-- Loggen läses bara via admin_log, som kontrollerar behörigheten.
revoke all on private.banned_emails from public, anon, authenticated;
grant all on private.banned_emails to service_role;
revoke execute on function private.mail_key(text), private.is_banned(text), private.check_guest_email(), private.content_ref(public.content_type, uuid),
  private.judge_problem(uuid, uuid), private.tell_staff(text, text, text, text), private.resolve_reports(public.content_type, uuid, boolean),
  private.apply_decision(public.content_type, uuid, text), private.log_decision(text, public.content_type, uuid, jsonb, jsonb),
  private.on_listing_claimed(), private.on_role_change(), private.check_role(), private.audit_ticket() from public, anon, authenticated;
revoke execute on function public.guest_decision(text), public.guest_appeal(text, text), public.answer_appeal(uuid, text, boolean), public.my_decisions(),
  public.admin_staff(), public.admin_log(uuid, boolean) from public, anon, authenticated;
grant execute on function public.guest_decision(text), public.guest_appeal(text, text) to service_role;
grant execute on function public.answer_appeal(uuid, text, boolean), public.my_decisions(), public.admin_staff(), public.admin_log(uuid, boolean)
  to authenticated, service_role;
