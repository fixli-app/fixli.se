-- Larm via mejl när webbplatsen ligger nere eller kraschar.
-- Databasen vaktar webbplatsen utifrån, eftersom en sida som ligger nere inte kan larma om sig själv.

create table private.site_watch (
  id boolean primary key default true check (id),
  email text not null default 'info@fixli.se',
  request_id bigint,
  fails int not null default 0,
  down_since timestamptz,
  last_ok timestamptz,
  last_error text,
  alerted_at timestamptz,
  mail_id bigint
);
insert into private.site_watch default values;

-- En rad per sorts fel, utan koppling till någon användare.
create table private.crashes (
  key text primary key,
  source text not null check (source in ('server', 'browser')),
  place text not null,
  message text not null,
  n int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  tried_at timestamptz,
  mailed_at timestamptz
);
create index crashes_last_idx on private.crashes (last_at desc);
alter table private.site_watch enable row level security;
alter table private.crashes enable row level security;

-- Webbplatsen lämnar över mejlnyckeln, så att databasen kan larma när webbplatsen inte svarar. Den ligger krypterad i valvet.
create function public.save_alert_key(p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare old record;
begin
  if coalesce(p_key, '') = '' then return; end if;
  select id, decrypted_secret into old from vault.decrypted_secrets where name = 'alert_mail_key';
  if old.id is null then perform vault.create_secret(p_key, 'alert_mail_key');
  elsif old.decrypted_secret is distinct from p_key then perform vault.update_secret(old.id, p_key); end if;
end $$;

-- Skickar direkt till mejltjänsten, förbi webbplatsen. Ger null om nyckeln saknas.
create function private.send_alert(p_subject text, p_text text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare secret text; request bigint;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'alert_mail_key';
  if secret is null then return null; end if;
  request := net.http_post(url := 'https://api.resend.com/emails',
    body := jsonb_build_object('from', 'Fixli larm <larm@fixli.se>', 'subject', p_subject, 'text', p_text,
      'to', jsonb_build_array((select email from private.site_watch))),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret), timeout_milliseconds := 15000);
  perform public.log_mail('larm');
  return request;
end $$;

create function private.watch_site() returns void
language plpgsql security definer set search_path = '' as $$
declare s private.site_watch; r record; mail record; since text; lasted int;
begin
  select * into s from private.site_watch for update;
  select status_code, timed_out, error_msg, content into r from net._http_response where id = s.request_id;
  -- Saknas svaret är det databasens utgående anrop som släpar. Det säger inget om webbplatsen.
  if found then
    if r.status_code = 200 and r.content like '%"ok":true%' then
      if s.alerted_at is not null then
        lasted := greatest(1, round(extract(epoch from now() - s.down_since) / 60));
        perform private.send_alert('Fixli är igång igen', 'Sidan svarar som den ska igen. Avbrottet varade i ungefär '
          || case when lasted < 120 then lasted || ' minuter.' else round(lasted / 60.0) || ' timmar.' end);
      end if;
      update private.site_watch set fails = 0, down_since = null, last_ok = now(), last_error = null, alerted_at = null, mail_id = null;
    else
      s.last_error := case
        when r.timed_out then 'Sidan svarar inte i tid.'
        when r.status_code = 503 and r.content like '%"ok":false%' then 'Sidan är igång men når inte databasen.'
        when r.status_code is not null then 'Sidan svarar med fel ' || r.status_code || '.'
        else 'Det går inte att ansluta till sidan.' end;
      -- Kom larmet inte iväg görs ett nytt försök.
      if s.mail_id is not null then
        select status_code into mail from net._http_response where id = s.mail_id;
        if found and coalesce(mail.status_code, 0) not between 200 and 299 then s.alerted_at := null; end if;
      end if;
      update private.site_watch set fails = s.fails + 1, down_since = coalesce(s.down_since, now()), last_error = s.last_error, alerted_at = s.alerted_at
        returning * into s;
      -- Tre missar i rad, så att ett enstaka hack inte väcker någon. Sedan en påminnelse om dygnet.
      if s.fails >= 3 and (s.alerted_at is null or s.alerted_at < now() - interval '24 hours') then
        since := to_char(s.down_since at time zone 'Europe/Stockholm', 'HH24:MI');
        s.mail_id := private.send_alert('Fixli ligger nere', 'Sidan har inte fungerat sedan klockan ' || since || '. ' || s.last_error || E'\n\n'
          || E'Gör så här:\n1. Öppna www.fixli.se och se om det stämmer.\n2. Titta i Vercel under Deployments. Har du nyss publicerat något kan du gå tillbaka till versionen innan med Instant Rollback.\n'
          || E'3. Se om Vercel har driftstörningar: www.vercel-status.com\n\nDu får ett nytt mejl när sidan är igång igen.');
        update private.site_watch set mail_id = s.mail_id, alerted_at = case when s.mail_id is not null then now() end;
      end if;
    end if;
  end if;
  update private.site_watch set request_id = net.http_get(url := 'https://www.fixli.se/api/health', timeout_milliseconds := 20000);
end $$;

-- Tar emot ett fel och svarar med om det ska mejlas. Samma fel mejlas en gång om dygnet, och högst några olika per dygn.
create function public.report_crash(p_source text, p_place text, p_message text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.crashes; k text; mails int; send boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('report_crash', 0));
  delete from private.crashes where last_at < now() - interval '30 days';
  k := md5(p_source || '|' || p_place || '|' || regexp_replace(p_message, '[0-9]+', '#', 'g'));
  update private.crashes set n = n + 1, last_at = now(), message = left(p_message, 500) where key = k returning * into c;
  if c.key is null then
    if (select count(*) from private.crashes) >= 500 then return jsonb_build_object('mail', false); end if;
    insert into private.crashes (key, source, place, message) values (k, p_source, left(p_place, 200), left(p_message, 500)) returning * into c;
  end if;
  select count(*) into mails from private.crashes where source = p_source and mailed_at > now() - interval '24 hours';
  -- Kommer flera rapporter samtidigt mejlar bara den första. Misslyckas mejlet får nästa försöka efter fem minuter.
  send := (c.mailed_at is null or c.mailed_at < now() - interval '24 hours') and (c.tried_at is null or c.tried_at < now() - interval '5 minutes')
    and mails < case p_source when 'server' then 8 else 3 end;
  if send then update private.crashes set tried_at = now() where key = k; end if;
  return jsonb_build_object('key', c.key, 'n', c.n, 'mail', send);
end $$;
create function public.crash_mailed(p_key text) returns void
language sql security definer set search_path = '' as $$
  update private.crashes set mailed_at = now() where key = p_key;
$$;

create function public.admin_alerts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
  return (select jsonb_build_object('last_ok', w.last_ok, 'down_since', w.down_since, 'last_error', w.last_error,
      'ready', exists (select 1 from vault.decrypted_secrets where name = 'alert_mail_key'),
      'email', w.email,
      'crashes', (select coalesce(jsonb_agg(to_jsonb(q)), '[]') from
        (select source, place, message, n, last_at from private.crashes order by last_at desc limit 10) q))
    from private.site_watch w);
end $$;
create function public.admin_test_alert() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then perform private.fail(403, 'forbidden'); end if;
  perform private.rate_limit('test_alert:' || auth.uid(), 10, interval '1 hour');
  return private.send_alert('Provlarm från Fixli', 'Det här är bara ett prov. Så här kommer larmet om sidan ligger nere. Du behöver inte göra något.') is not null;
end $$;

revoke all on private.site_watch, private.crashes from public, anon, authenticated;
revoke execute on function private.send_alert(text, text), private.watch_site() from public, anon, authenticated;
revoke execute on function public.save_alert_key(text), public.report_crash(text, text, text), public.crash_mailed(text),
  public.admin_alerts(), public.admin_test_alert() from public, anon, authenticated;
grant execute on function public.save_alert_key(text), public.report_crash(text, text, text), public.crash_mailed(text) to service_role;
grant execute on function public.admin_alerts(), public.admin_test_alert() to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('watch-site', '*/2 * * * *', 'select private.watch_site()');
  end if;
end $$;
