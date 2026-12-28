-- Annonssidor för sökmotorer: inga namn eller kontaktuppgifter för utloggade, avslutade uppdrag som anonyma exempel i sex månader.

-- 1. Kontaktuppgifter hör hemma i de skyddade fälten, inte i texten som alla kan läsa. Samma regler finns i src/lib/contact-text.ts.
create function private.contact_in_text(p text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    p ~ '(?<!\d)(?:\+46|0046|0)[ /()-]*[1-9](?:[ /()-]*\d){6,10}(?!\d)'
    or p ~ '(?<!\d)07\d(?:[ ./-]*\d){7}(?!\d)'
    or p ~ '(?<!\d)(?:19|20)?\d{6}[-+]\d{4}(?!\d)'
    or p ~ '[^\s@]+@[^\s@]+\.[A-Za-zÅÄÖåäö]{2,}'
    or p ~* '(?<![a-z0-9])@[a-z0-9_.]{3,}'
    or p ~* 'https?://|www\.|(?<![a-z0-9@._-])[a-z0-9-]{2,}\.(?:se|com|nu|net|org|io)(?![a-z0-9])'
    or p ~* '(?:portkod|dörrkod|låskod)[^\d]{0,15}\d{3,}'
    or p ~ '[A-ZÅÄÖ][a-zåäöéü]+(?:gatan|gata|vägen|väg|gränden|gränd|stigen|stig|allén|allé|torget|torg|leden) \d{1,3}[A-Za-z]?(?![0-9A-Za-zåäö])(?! ?(?:km|kvm|m|meter|mil|min|minuter|tim|timmar|st|kr|kronor|kg|%))'
    or p ~ '[A-ZÅÄÖ][a-zåäöéü]+ (?:gatan|gata|vägen|väg|gränd|torg|allé) \d{1,3}[A-Za-z]?(?![0-9A-Za-zåäö])(?! ?(?:km|kvm|m|meter|mil|min|minuter|tim|timmar|st|kr|kronor|kg|%))'
    or p ~ '(?<!\d)[1-9]\d{2} \d{2} [A-ZÅÄÖ][a-zåäö]', false);
$$;

create function private.no_contacts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  doc jsonb := to_jsonb(new);
  prev jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}' end;
begin
  for i in 0..tg_nargs - 1 loop
    if doc -> tg_argv[i] is distinct from prev -> tg_argv[i] and private.contact_in_text(doc ->> tg_argv[i]) then
      perform private.fail(422, 'contact_in_text', tg_argv[i]);
    end if;
  end loop;
  return new;
end $$;
create trigger no_contacts before insert or update on public.listings
  for each row execute function private.no_contacts('title', 'description', 'swap_offer', 'recurrence', 'city');
create trigger no_contacts before insert or update on public.listing_images
  for each row execute function private.no_contacts('alt');

-- 2. Korta annonser ska inte in i sökmotorerna.
alter table public.listings add column indexable boolean
  generated always as (char_length(regexp_replace(btrim(description), '\s+', ' ', 'g')) >= 80) stored;

-- 3. Den som är utloggad får inte veta vem någon är, varken på sidan eller genom att fråga databasen direkt.
revoke select on public.profiles, public.profile_images, public.reviews from anon;
revoke execute on function public.get_profile(uuid), public.profile_listings(uuid) from anon;
-- Annonser läses bara genom funktioner som väljer ut vad som får synas. Då följer inte ägarens id eller interna fält med.
alter function public.search_listings(text, public.listing_kind, int[], text, float8, float8, int, float8[], public.price_type[], int,
  public.listing_timing[], boolean, boolean, text, int, int) security definer;
alter function public.landing_counts() security definer;
revoke select on public.listings, public.listing_images from anon;

create or replace function public.get_listing(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', l.id, 'short_id', l.short_id, 'slug', l.slug, 'kind', l.kind, 'status', l.status,
    'review_state', l.review_state, 'title', l.title, 'description', l.description, 'category_id', l.category_id,
    'price_type', l.price_type, 'price_amount', l.price_amount, 'swap_offer', l.swap_offer, 'timing', l.timing,
    'starts_on', l.starts_on, 'recurrence', l.recurrence, 'urgent', l.urgent, 'city', l.city, 'city_slug', l.city_slug,
    'lat', extensions.st_y(l.public_point::extensions.geometry), 'lng', extensions.st_x(l.public_point::extensions.geometry),
    'published_at', l.published_at, 'expires_at', l.expires_at, 'updated_at', l.updated_at, 'indexable', l.indexable,
    'taken', l.taken_at is not null, 'is_owner', coalesce(l.owner_id = auth.uid(), false),
    'owner', case when auth.uid() is not null then private.person(l.owner_id) end,
    -- Det en utloggad får veta om personen bakom annonsen.
    'poster', (select jsonb_build_object('rating', p.doc -> 'rating', 'reviews', p.doc -> 'reviews', 'reply_minutes', private.reply_minutes(l.owner_id))
      from (select private.person(l.owner_id) as doc) p where p.doc is not null),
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

-- 4. Avslutade uppdrag. Exemplet är en egen, rensad kopia. Originalet ser bara ägaren.
create table public.listing_examples (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  short_id text not null unique,
  slug text not null,
  title text not null,
  description text not null default '',
  category_id int references public.categories (id),
  price_type public.price_type not null,
  price_amount int,
  city text not null,
  city_slug text not null,
  ended_at timestamptz not null,
  indexable boolean generated always as (char_length(description) >= 80) stored
);
create index listing_examples_ended_idx on public.listing_examples (ended_at desc);
create index listing_examples_category_idx on public.listing_examples (category_id);
alter table public.listing_examples enable row level security;
revoke all on public.listing_examples from anon, authenticated;
grant all on public.listing_examples to service_role;

-- Förnamn som avslöjar vem det gäller. Namn som också är vanliga ord fångas av regeln om stor bokstav mitt i en mening.
create function private.first_names() returns text[]
language sql immutable set search_path = '' as $$
  select string_to_array('greta bosse kalle lasse pelle nisse berra kicki lotta lena lisbeth maj majken nellie wille ella lilly leia astor sixten svea tyra zlatan adam agneta ahmed albin alexander alexandra ali alice alma alva amanda amina amir anders andreas anette anita anna anneli annika anton arne arvid astrid august axel barbro bengt berit birgitta britt börje camilla carina carl carolina caroline cecilia charlotte christer christian christina christoffer daniel david ebba elin elina elisabeth elliot elsa emelie emil emilia emma erica erik erika ester eva fatima felix filip fredrik frida gabriel gerd gunilla gunnar gustav göran hampus hanna hans harald hassan hedda helena henrik hugo håkan ibrahim ida inga inger ingrid irene isabella isak jakob jesper jessica joakim johan johanna johannes john jonas jonathan josefin josefine julia karin karl katarina kerstin kjell klara kristian kristina kristoffer lars lena lennart leo linda linus lisa louise lovisa lucas ludvig lukas maja malin marcus margareta maria marianne marie markus martin mathias matilda mats mattias mehmet melker micael michael mikael moa mohammed mohamed mona monica monika nathalie niklas nils oliver olivia olle olof oscar oskar patrik paul per-erik peter petra philip pia pontus rasmus rebecka richard robert robin roger roland rolf ronja sara sebastian selma signe simon siv sofia sofie stefan stina susanne sven svante sven-erik theo therese thomas tobias tomas torbjörn tove ulf ulla ulrika vera veronica victor victoria vilma viktor viktoria vincent wilhelm william wilma yusuf yvonne åke åsa örjan', ' ');
$$;

-- Är meningen fri från sådant som pekar ut någon? Hellre en mening för lite än ett namn för mycket.
create function private.is_anonymous(p text, p_city text, p_known text[]) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  low text := lower(translate(p, 'ÅÄÖÉÜ', 'åäöéü'));
  town text[] := string_to_array(lower(translate(coalesce(p_city, ''), 'ÅÄÖÉÜ', 'åäöéü')), ' ');
  names text[] := private.first_names() || coalesce(p_known, '{}');
  fine text[] := array['ikea', 'billy', 'pax', 'besta', 'kallax', 'malm', 'volvo', 'saab', 'audi', 'toyota', 'volkswagen', 'ford', 'tesla', 'kia', 'iphone',
    'ipad', 'mac', 'macbook', 'imac', 'android', 'samsung', 'google', 'chrome', 'windows', 'word', 'excel', 'apple', 'wifi', 'netflix', 'spotify', 'bosch',
    'makita', 'elgiganten', 'jula', 'biltema', 'bauhaus', 'hornbach', 'swish', 'sverige', 'stockholm', 'göteborg', 'malmö', 'uppsala', 'jag', 'du', 'vi',
    'det', 'den', 'har', 'är', 'kan', 'ska', 'behöver', 'hjälp', 'ta', 'om', 'bra', 'hej', 'och', 'en', 'ett', 'jul', 'påsk', 'midsommar'];
  w record;
  word text;
begin
  if private.contact_in_text(p) or p ~ '\d{6,}'
    -- Bokstäver som inte finns i svenskan står nästan alltid i ett namn.
    or translate(p, 'ÅÄÖÉÜåäöéü', '') ~ '[À-ÖØ-öø-ÿĀ-žА-яء-ي]'
    or low ~ '(mvh|hälsning|hälsar|jag heter|mitt namn|kalla mig|snapchat|insta|facebook|messenger|whatsapp|telegram|swisha|ring mig|nyckel|portkod|larmkod|personnummer)'
    or low ~ '(diagnos|cancer|demens|alzheimer|sjuk|opererad|operation|handikapp|funktionsneds|rullstol|rollator|missbruk|avlid|dödsbo|skild|gravid|deprim|adhd|autis|flykting)' then
    return false;
  end if;
  for w in select m[1] as t, o from regexp_matches(p, '([A-Za-zÅÄÖåäöÉéÜü]+)', 'g') with ordinality as x(m, o) loop
    word := lower(translate(w.t, 'ÅÄÖÉÜ', 'åäöéü'));
    if word = any (names) or (right(word, 1) = 's' and left(word, -1) = any (names)) then return false; end if;
    if w.o > 1 and w.t ~ '^([A-ZÅÄÖÉÜ][a-zåäöéü]|[A-ZÅÄÖÉÜ]{4})' and not word = any (fine || town) then return false; end if;
    -- Först i en mening har alla ord stor bokstav. Ett ord som gör något och inte är böjt som en sak, till exempel soffan, kan vara ett namn.
    if w.o = 1 and w.t ~ '^[A-ZÅÄÖÉÜ]' and p ~ ('^[^A-Za-zÅÄÖåäö]*' || w.t || ' (är|var|har|hade|kan|ska|vill|behöver|bor|kommer|heter|öppnar|möter|hjälper|visar|fyller|fick|får|säger|sitter|väntar)\M')
      and not word = any (fine || array['de', 'ni', 'man', 'någon', 'ingen', 'alla', 'allt', 'inget', 'detta', 'dessa', 'här', 'där', 'nu', 'som', 'vad', 'vem', 'hiss', 'parkering', 'material', 'verktyg', 'bil', 'mat'])
      and word !~ '(en|et|an|na|ar|or|er)$' then return false; end if;
  end loop;
  return true;
end $$;

create function private.anonymize(p text, p_city text, p_known text[]) returns text
language sql immutable set search_path = '' as $$
  select coalesce(left(string_agg(btrim(s), ' ' order by o), 800), '')
  from regexp_split_to_table(p, '(?<=[.!?])\s+|\s*\n+\s*') with ordinality as t(s, o)
  where btrim(s) <> '' and private.is_anonymous(btrim(s), p_city, p_known);
$$;

create function private.sync_example() returns trigger
language plpgsql security definer set search_path = '' as $$
declare known text[]; heading text;
begin
  if new.kind = 'seek' and new.status in ('completed', 'expired') and new.review_state = 'clear' and new.published_at is not null then
    -- Namnen på dem som var med, så att de inte blir kvar i texten.
    select array_agg(distinct part) into known from (
      select unnest(regexp_split_to_array(lower(translate(p.display_name, 'ÅÄÖÉÜ', 'åäöéü')), '[^a-zåäöéü]+')) as part
      from public.profiles p where p.id = new.owner_id
        or p.id in (select i.sender_id from public.interests i where i.listing_id = new.id and i.status = 'accepted')) q
      where char_length(part) > 2 and part not in ('medlem', 'hjälp', 'och');
    heading := case when private.is_anonymous(new.title, new.city, known) then new.title
      else (select c.name from public.categories c where c.id = new.category_id) end;
    insert into public.listing_examples (listing_id, short_id, slug, title, description, category_id, price_type, price_amount, city, city_slug, ended_at)
      values (new.id, new.short_id, private.slugify(heading), heading, private.anonymize(new.description, new.city, known),
        new.category_id, new.price_type, new.price_amount, new.city, new.city_slug, coalesce(new.ended_at, now()))
      on conflict (listing_id) do nothing;
  else
    delete from public.listing_examples where listing_id = new.id;
  end if;
  return null;
end $$;
create trigger sync_example after update of status, review_state on public.listings
  for each row execute function private.sync_example();

create function public.get_example(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('short_id', e.short_id, 'slug', e.slug, 'kind', 'seek', 'title', e.title, 'description', e.description,
    'category_id', e.category_id, 'price_type', e.price_type, 'price_amount', e.price_amount, 'city', e.city, 'city_slug', e.city_slug,
    -- Bara månaden. Den exakta dagen behöver ingen veta.
    'ended_month', to_char(e.ended_at at time zone 'Europe/Stockholm', 'YYYY-MM'), 'indexable', e.indexable)
  from public.listing_examples e where e.short_id = p_short_id and e.ended_at > now() - interval '6 months';
$$;
create function public.sitemap_examples() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'seek', 'short_id', e.short_id, 'slug', e.slug, 'category_id', e.category_id, 'city_slug', e.city_slug, 'ended_at', e.ended_at)), '[]')
  from (select * from public.listing_examples where indexable and ended_at > now() - interval '6 months' order by ended_at desc limit 10000) e;
$$;

-- 5. Raderade annonser ska svara att de är borta för gott, även när raden inte finns kvar. Sparar bara adressens kod.
create table private.gone_listings (
  short_id text primary key,
  category text,
  gone_at timestamptz not null default now()
);
alter table private.gone_listings enable row level security;
revoke all on private.gone_listings from public, anon, authenticated;

create function private.remember_gone() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.published_at is not null then
    insert into private.gone_listings (short_id, category)
      values (old.short_id, (select c.slug from public.categories c where c.id = old.category_id)) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger remember_gone after delete on public.listings for each row execute function private.remember_gone();

create or replace function public.listing_state(p_short_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object(
      'state', case
        when l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() and l.taken_at is not null then 'taken'
        when l.status = 'published' and l.review_state = 'clear' and l.expires_at > now() then 'active'
        when l.status = 'paused' then 'paused'
        when l.status in ('draft', 'pending') or (l.status = 'published' and l.review_state = 'pending') then 'unavailable'
        when exists (select 1 from public.listing_examples e where e.listing_id = l.id and e.ended_at > now() - interval '6 months') then 'ended'
        else 'gone' end,
      'kind', l.kind, 'category', c.slug, 'city', l.city_slug)
    from public.listings l left join public.categories c on c.id = l.category_id
    where l.short_id = p_short_id and l.status not in ('draft', 'pending')),
    (select jsonb_build_object('state', 'gone', 'category', g.category) from private.gone_listings g where g.short_id = p_short_id));
$$;

-- 6. Bilder visas aldrig efter avslut. Filerna raderas inom en timme när uppdraget är klart, och efter två veckor när annonsen gått ut,
-- så att den går att lägga upp igen. Är annonsen rapporterad väntar bilderna tills någon har tittat på den.
create or replace function public.old_images(p_limit int default 100) returns table (id uuid, upload_path text)
language sql stable security definer set search_path = '' as $$
  select m.id, m.upload_path from public.listing_images m join public.listings l on l.id = m.listing_id
  where (l.status = 'completed' and not exists (select 1 from public.reports r where r.target_id = l.id and r.resolved_at is null))
    or (l.status = 'expired' and coalesce(l.ended_at, l.updated_at) < now() - interval '14 days')
    or (l.status in ('completed', 'removed') and coalesce(l.ended_at, l.updated_at) < now() - interval '90 days')
    or (l.status = 'hidden' and l.updated_at < now() - interval '200 days')
  order by l.updated_at limit p_limit;
$$;

create or replace function private.purge_old_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.rate_events where created_at < now() - interval '2 days';
  delete from private.mail_log where created_at < now() - interval '40 days';
  delete from public.contact_views where viewed_at < now() - interval '90 days';
  delete from public.filter_hits where created_at < now() - interval '180 days';
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.guest_tokens where expires_at < now() - interval '30 days';
  delete from public.listing_examples where ended_at < now() - interval '6 months';
  delete from public.listings where status = 'pending' and created_at < now() - interval '7 days';
  delete from public.listings where owner_id is null and ended_at < now() - interval '6 months';
  delete from private.gone_listings where gone_at < now() - interval '2 years';
  delete from public.audit_log where created_at < now() - interval '2 years';
  -- Schemats egen logg växer annars tills gratisplanens utrymme är slut.
  if to_regclass('cron.job_run_details') is not null then
    execute 'delete from cron.job_run_details where end_time < now() - interval ''3 days''';
  end if;
end $$;

revoke execute on function private.contact_in_text(text), private.no_contacts(), private.first_names(), private.is_anonymous(text, text, text[]),
  private.anonymize(text, text, text[]), private.sync_example(), private.remember_gone() from public, anon, authenticated;
revoke execute on function public.get_example(text), public.sitemap_examples() from public, anon, authenticated;
grant execute on function public.get_example(text) to anon, authenticated, service_role;
grant execute on function public.sitemap_examples() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('clean-ended-images', '10 * * * *', 'select private.call_site(''/api/stadning'') where exists (select 1 from public.old_images(1))');
  end if;
end $$;
