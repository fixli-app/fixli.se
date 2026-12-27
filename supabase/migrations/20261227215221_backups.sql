-- Säkerhetskopior. Tas varje natt från ett privat förråd på GitHub med ett konto som bara kan läsa.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'backup_reader') then
    -- Lösenordet sätts för hand och finns aldrig i koden. Utan det går det inte att logga in.
    create role backup_reader login bypassrls connection limit 3;
  end if;
end $$;
grant pg_read_all_data to backup_reader;
alter role backup_reader set default_transaction_read_only = on;
alter role backup_reader set statement_timeout = '10min';

create table private.backup_state (
  id boolean primary key default true check (id),
  last_backup timestamptz,
  bytes bigint,
  alerted_at timestamptz
);
insert into private.backup_state default values;
alter table private.backup_state enable row level security;
revoke all on private.backup_state from public, anon, authenticated;

-- Det enda kontot får göra utöver att läsa: berätta att kopian är sparad.
create function private.backup_done(p_bytes bigint) returns void
language sql security definer set search_path = '' as $$
  update private.backup_state set last_backup = now(), bytes = p_bytes, alerted_at = null;
$$;

-- Säger till om det inte har kommit någon kopia på tre dygn. Tyst tills den första har tagits.
create function private.check_backup() returns void
language plpgsql security definer set search_path = '' as $$
declare s private.backup_state;
begin
  select * into s from private.backup_state for update;
  if s.last_backup > now() - interval '3 days' or s.last_backup is null or s.alerted_at > now() - interval '7 days' then return; end if;
  if private.send_alert('Säkerhetskopian av Fixli har slutat fungera', 'Den senaste kopian togs '
      || to_char(s.last_backup at time zone 'Europe/Stockholm', 'YYYY-MM-DD') || E'. Sidan fungerar som vanligt, men inget nytt sparas.\n\n'
      || 'Öppna fixli-backup på GitHub och fliken Actions. Där syns vad som gick fel. Tryck på Run workflow för att försöka igen.') is not null then
    update private.backup_state set alerted_at = now();
  end if;
end $$;

revoke execute on function private.backup_done(bigint), private.check_backup() from public, anon, authenticated;
grant usage on schema private to backup_reader;
grant execute on function private.backup_done(bigint) to backup_reader;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('check-backup', '30 8 * * *', 'select private.check_backup()');
  end if;
end $$;
