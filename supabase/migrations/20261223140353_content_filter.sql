-- Innehållsfilter. Matchar hela ord och fraser efter normalisering, aldrig delsträngar i vanlig text.

create table public.filter_terms (
  id bigint generated always as identity primary key,
  term text not null unique,
  level public.filter_level not null,
  topic text not null check (topic in ('sex', 'drugs', 'violence', 'other')),
  literal boolean not null default false,
  -- Ordet räknas bara om nästa ord finns här, eller om texten slutar.
  next_words text[],
  -- Ordet räknas inte om föregående ord finns här.
  not_after text[],
  active boolean not null default true,
  tokens text[] not null default '{}',
  squeezed text,
  created_at timestamptz not null default now()
);

create table public.filter_hits (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  context text not null,
  field text not null,
  level public.filter_level not null,
  term_id bigint references public.filter_terms (id) on delete set null,
  created_at timestamptz not null default now()
);
create index filter_hits_user_idx on public.filter_hits (user_id, created_at desc);
create index filter_hits_term_idx on public.filter_hits (term_id);

create function private.normalize_text(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  s := normalize(lower(normalize(coalesce(p, ''), NFKC)), NFC);
  s := regexp_replace(s, '[\u00AD\u0300-\u036F\u200B-\u200F\u2060\uFE0F\uFEFF]', '', 'g');
  s := translate(s, 'ÅÄÖ', 'åäö');
  s := translate(s, 'àáâãèéêëìíîïòóôõùúûüýÿçñøæı', 'aaaaeeeeiiiioooouuuuyycnöäi');
  s := translate(s, 'аеорсухіјѕԁһкмтвн', 'aeopcyxijsdhkmtbh');
  s := translate(s, 'АЕОРСУХІЈЅКМТВН', 'aeopcyxijskmtbh');
  s := translate(s, 'αερουικτχν', 'aepouiktxv');
  s := translate(s, 'ΑΕΟΡΥΙΚΤΧΝΒΗΜ', 'aeopyiktxnbhm');
  return s;
end $$;

create function private.tokenize(p_normalized text) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(t order by o), '{}') from (
    select btrim(m[1], '@$!|') as t, o
    from regexp_matches(p_normalized, '[a-z0-9åäö@$!|]+', 'g') with ordinality as x(m, o)) q
  where t <> '';
$$;

-- Möjliga läsningar av ett ord: siffror som bokstäver, och dubblerade vokaler.
create function private.token_variants(p text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare v text[] := array[p];
begin
  if p !~ '[a-zåäö]' then return v; end if;
  if p ~ '[0-9@$!|]' then
    v := v || translate(p, '0134578@$!|', 'oieastbasil') || translate(p, '0134578@$!|', 'oleastbasli');
  end if;
  return v || array(select regexp_replace(x, '([aeiouyåäö])\1+', '\1', 'g') from unnest(v) x);
end $$;

create function private.prepare_term() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.tokens := case when new.literal then '{}' else private.tokenize(private.normalize_text(new.term)) end;
  if not new.literal and cardinality(new.tokens) = 0 then
    perform private.fail(422, 'empty_term');
  end if;
  new.squeezed := case when cardinality(new.tokens) = 1
    then regexp_replace(new.tokens[1], '(.)\1+', '\1', 'g') end;
  return new;
end $$;
create trigger prepare before insert or update on public.filter_terms
  for each row execute function private.prepare_term();
create index filter_terms_first_idx on public.filter_terms ((tokens[1])) where active;

create function private.scan_text(p text)
returns table (hit_level public.filter_level, hit_term bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  norm text := private.normalize_text(p);
  toks text[] := private.tokenize(norm);
  n int := cardinality(toks);
  masked int[] := '{}';
  v text[];
  sq text[];
  rec record;
  len int;
  disguised boolean;
  piece text;
  letters text := '';
begin
  return query select t.level, t.id from public.filter_terms t
    where t.active and t.literal and t.level <> 'allow' and position(t.term in coalesce(p, '')) > 0;

  for i in 1..n loop
    for rec in select t.tokens from public.filter_terms t
      where t.active and t.level = 'allow' and t.tokens[1] = toks[i] loop
      len := cardinality(rec.tokens);
      if toks[i:i + len - 1] = rec.tokens then
        masked := masked || array(select generate_series(i, i + len - 1));
      end if;
    end loop;
  end loop;

  for i in 1..n loop
    continue when i = any (masked);
    v := private.token_variants(toks[i]);
    sq := case when toks[i] ~ '[a-zåäö]' and toks[i] ~ '(.)\1\1'
      then array(select regexp_replace(x, '(.)\1+', '\1', 'g') from unnest(v) x) else '{}' end;
    for rec in select * from public.filter_terms t
      where t.active and t.level <> 'allow' and not t.literal
        and (t.tokens[1] = any (v) or t.squeezed = any (sq)) loop
      len := cardinality(rec.tokens);
      disguised := rec.tokens[1] <> toks[i];
      if len > 1 then
        continue when toks[i + 1:i + len - 1] is distinct from rec.tokens[2:len];
      end if;
      if not disguised then
        continue when rec.next_words is not null and i + len <= n
          and not (toks[i + len] = any (rec.next_words));
        continue when rec.not_after is not null and i > 1 and toks[i - 1] = any (rec.not_after);
      end if;
      hit_level := case when disguised then 'block'::public.filter_level else rec.level end;
      hit_term := rec.id;
      return next;
    end loop;
  end loop;

  -- Skiljetecken inuti ett ord, till exempel "ko.kain".
  for piece in select btrim(c, '.,;:!?()"''-_*/ ') from regexp_split_to_table(norm, '\s+') c loop
    continue when piece !~ '[a-z0-9åäö][^a-z0-9åäö]+[a-z0-9åäö]' or char_length(piece) > 60;
    return query select 'block'::public.filter_level, t.id from public.filter_terms t
      where t.active and t.level <> 'allow' and cardinality(t.tokens) = 1
        and t.tokens[1] = any (private.token_variants(regexp_replace(piece, '[^a-z0-9åäö]+', '', 'g')));
  end loop;

  -- Bokstäver en och en, till exempel "k o k a i n".
  for i in 1..n + 1 loop
    if i <= n and char_length(toks[i]) = 1 then
      letters := letters || toks[i];
    else
      if char_length(letters) >= 3 and letters ~ '[a-zåäö].*[a-zåäö]' then
        return query select 'block'::public.filter_level, t.id
          from public.filter_terms t, unnest(private.token_variants(letters)) x
          where t.active and t.level <> 'allow' and cardinality(t.tokens) = 1
            and char_length(t.tokens[1]) >= 3 and position(t.tokens[1] in x) > 0;
      end if;
      letters := '';
    end if;
  end loop;
end $$;

create function private.text_level(p text) returns public.filter_level
language sql stable security definer set search_path = '' as $$
  select coalesce(max(hit_level), 'allow') from private.scan_text(p);
$$;

-- Kontrollerar flera fält. Loggar träffar och returnerar första blockerade fältet.
create function private.guard_fields(p_user uuid, p_context text, p_fields jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare f record; blocked text;
begin
  for f in select key, value from jsonb_each_text(p_fields) where value is not null loop
    insert into public.filter_hits (user_id, context, field, level, term_id)
      select distinct p_user, p_context, f.key, s.hit_level, s.hit_term from private.scan_text(f.value) s;
    if blocked is null and private.text_level(f.value) = 'block' then blocked := f.key; end if;
  end loop;
  return blocked;
end $$;

-- Tre stoppade försök på ett dygn gör att nästa innehåll granskas.
create function private.under_watch(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(distinct created_at) >= 3 from public.filter_hits
  where user_id = p_user and level = 'block' and created_at > now() - interval '24 hours';
$$;

create function private.blocked_result(p_field text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'error', 'content_blocked', 'field', p_field);
$$;

-- Förhandskontroll för formulär. Avslöjar bara vilket fält det gäller.
create function public.precheck_content(p_fields jsonb) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if pg_column_size(p_fields) > 20000 then perform private.fail(413, 'too_large'); end if;
  return array(select key from jsonb_each_text(p_fields) where private.text_level(value) = 'block');
end $$;

-- Skyddsnät på tabellnivå. Argument: namnen på de textfält som ska kontrolleras.
create function private.enforce_filter() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  doc jsonb := to_jsonb(new);
  prev jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}' end;
  lvl public.filter_level;
begin
  for i in 0..tg_nargs - 1 loop
    continue when doc ->> tg_argv[i] is null or doc -> tg_argv[i] is not distinct from prev -> tg_argv[i];
    lvl := private.text_level(doc ->> tg_argv[i]);
    if lvl = 'block' then perform private.fail(422, 'content_blocked', tg_argv[i]); end if;
    if lvl = 'review' then new.review_state := 'pending'; end if;
  end loop;
  return new;
end $$;

create trigger content_filter before insert or update on public.profiles
  for each row execute function private.enforce_filter('display_name', 'city', 'bio', 'skills');

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare wanted text := left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 40);
begin
  if char_length(wanted) < 2 or private.text_level(wanted) <> 'allow' then wanted := 'Ny medlem'; end if;
  insert into public.profiles (id, display_name, confirmed_at, age_confirmed_at)
    values (new.id, wanted, new.email_confirmed_at,
      case when new.raw_user_meta_data ->> 'age_confirmed' = 'true' then now() end);
  insert into public.notification_settings (user_id) values (new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_confirmed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set confirmed_at = new.email_confirmed_at where id = new.id;
  return new;
end $$;
create trigger on_auth_user_confirmed after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is distinct from new.email_confirmed_at)
  execute function private.handle_user_confirmed();

create function public.confirm_age() returns void
language sql security definer set search_path = '' as $$
  update public.profiles set age_confirmed_at = coalesce(age_confirmed_at, now()) where id = auth.uid();
$$;

create function public.update_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.require_verified(); blocked text;
begin
  perform private.rate_limit('profile:' || me, 30, interval '1 hour');
  blocked := private.guard_fields(me, 'profile', jsonb_build_object(
    'display_name', p ->> 'display_name', 'city', p ->> 'city', 'bio', p ->> 'bio', 'skills', p ->> 'skills'));
  if blocked is not null then return private.blocked_result(blocked); end if;
  update public.profiles set
    display_name = coalesce(btrim(p ->> 'display_name'), display_name),
    city = case when p ? 'city' then nullif(btrim(p ->> 'city'), '') else city end,
    bio = case when p ? 'bio' then nullif(btrim(p ->> 'bio'), '') else bio end,
    skills = case when p ? 'skills'
      then array(select left(btrim(x), 40) from jsonb_array_elements_text(p -> 'skills') x where btrim(x) <> '')
      else skills end,
    availability = coalesce(p -> 'availability', availability)
  where id = me;
  return jsonb_build_object('ok', true);
end $$;

alter table public.filter_terms enable row level security;
alter table public.filter_hits enable row level security;
create policy "Personal läser ordlistan" on public.filter_terms for select to authenticated
  using ((select private.is_staff()));
create policy "Admin lägger till ord" on public.filter_terms for insert to authenticated
  with check ((select private.is_admin()));
create policy "Admin ändrar ord" on public.filter_terms for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admin tar bort ord" on public.filter_terms for delete to authenticated
  using ((select private.is_admin()));
create policy "Personal läser träffar" on public.filter_hits for select to authenticated
  using ((select private.is_staff()));

insert into public.filter_terms (term, level, topic)
select unnest(string_to_array(words, ' ')), lvl::public.filter_level, topic from (values
  ('block', 'sex', 'porr porrfilm porrfilmer porn porno hora horor horan prostituerad prostituerade prostitution fitta fittor fittan kuk kukar kuken knulla knullar knullade knull avsugning avsugningar blowjob blowjobs oralsex analsex telefonsex gruppsex sexköp sexjobb sexjobbare sexarbete sexarbetare sexmassage sexträff sexträffar sexdejt sexchatt sexcam erotik erotisk erotiska erotiskt eskortflicka eskorttjänst eskorttjänster bordell nudes dildo runka runkar onani gangbang trekant swingers bdsm sugardaddy sugardejting sugarbaby fuck fucking pussy whore våldta våldtar våldtäkt våldtäkter'),
  ('review', 'sex', 'sexuell sexuella sexuellt sexig sexiga sexigt eskort eskorter escort escorts naken nakna nakenbilder nakenmodell onlyfans fetisch kinky intimmassage'),
  ('block', 'drugs', 'knark knarket knarka knarklangare narkotika kokain kokainet cocaine heroin amfetamin amfetaminet metamfetamin mdma ecstasy lsd cannabis marijuana hasch haschet haschisch tjack ketamin ghb fentanyl langare droghandel knarkhandel anabola'),
  ('review', 'drugs', 'drog droger drogerna weed ganja braj tramadol subutex xanax oxycontin benzo spice kat lustgas steroider joint'),
  ('block', 'violence', 'mörda mördar mörd lönnmord lönnmörda lönnmördare hitman yrkesmördare misshandla misshandlar misshandel terrorattack sprängdeg sprängmedel dynamit skjutvapen automatvapen handgranat handgranater'),
  ('review', 'violence', 'mord vapen vapnet pistol pistoler revolver ammunition bomb bomber torped indrivare hämnas hämnd slagsmål utpressning kidnappa kidnappning tortera')
) as t(lvl, topic, words);

insert into public.filter_terms (term, level, topic) values
  ('happy ending', 'block', 'sex'), ('sexuella tjänster', 'block', 'sex'), ('sex mot betalning', 'block', 'sex'),
  ('sex mot ersättning', 'block', 'sex'), ('sex för pengar', 'block', 'sex'), ('betala för sex', 'block', 'sex'),
  ('sugar daddy', 'block', 'sex'), ('sugar baby', 'block', 'sex'), ('ligga med mig', 'review', 'sex'),
  ('röka på', 'review', 'drugs'), ('röka gräs', 'block', 'drugs'), ('röker gräs', 'block', 'drugs'),
  ('sälja gräs', 'review', 'drugs'), ('säljer gräs', 'review', 'drugs'), ('magic mushrooms', 'block', 'drugs'),
  ('slå ihjäl', 'block', 'violence'), ('slår ihjäl', 'block', 'violence'), ('skjuta ihjäl', 'block', 'violence'),
  ('slå ner någon', 'block', 'violence'), ('slå ner honom', 'block', 'violence'), ('slå ner henne', 'block', 'violence'),
  ('skjuta någon', 'block', 'violence'), ('skjuta honom', 'block', 'violence'), ('skjuta henne', 'block', 'violence'),
  ('skada någon', 'review', 'violence'), ('hota någon', 'block', 'violence'), ('bryta benen', 'review', 'violence'),
  ('ford escort', 'allow', 'other'), ('naken katt', 'allow', 'other'), ('kat katt', 'allow', 'other'),
  ('inga droger', 'allow', 'other'), ('utan droger', 'allow', 'other'), ('old spice', 'allow', 'other');

-- "sex" är oftast ett räkneord. Räknas bara när ordet står utan substantiv efter sig.
insert into public.filter_terms (term, level, topic, next_words, not_after) values
  ('sex', 'review', 'sex',
    array['mot', 'för', 'med', 'ikväll', 'inatt', 'nu', 'utan', 'tjänst', 'tjänster', 'köpes', 'säljes', 'sökes', 'erbjudes'],
    array['klockan', 'kl', 'vid', 'till', 'från', 'före', 'efter', 'innan', 'runt', 'omkring', 'ca', 'cirka', 'typ',
      'fem', 'alla', 'är', 'blir', 'på', 'av', 'och', 'eller', 'minst', 'max', 'högst', 'nummer', 'våning', 'halv']),
  ('döda', 'review', 'violence',
    array['honom', 'henne', 'någon', 'dem', 'människor', 'folk', 'personer', 'min', 'mitt', 'grannen', 'exet'], null);

insert into public.filter_terms (term, level, topic, literal) values
  (U&'\+01F346', 'review', 'sex', true), (U&'\+01F351\+01F4A6', 'review', 'sex', true),
  (U&'\+01F51E', 'review', 'sex', true), (U&'\+01F52B', 'review', 'violence', true),
  (U&'\+01F489', 'review', 'drugs', true);
