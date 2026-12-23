-- Gallring. Raderar uppgifter som inte längre behövs, en gång per natt.

create function private.purge_old_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.rate_events where created_at < now() - interval '2 days';
  delete from public.contact_views where viewed_at < now() - interval '90 days';
  delete from public.filter_hits where created_at < now() - interval '180 days';
  delete from public.notifications where created_at < now() - interval '180 days';
  delete from public.guest_tokens where expires_at < now() - interval '30 days';
  delete from public.listings where status = 'pending' and created_at < now() - interval '7 days';
  delete from public.listings where owner_id is null and ended_at < now() - interval '180 days';
  delete from public.audit_log where created_at < now() - interval '2 years';
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('purge-old-data', '30 2 * * *', 'select private.purge_old_data()');
  end if;
end $$;
