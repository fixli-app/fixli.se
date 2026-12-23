-- Rättigheter, storage, realtid och schemalagda jobb.

-- Eget konto. Statusfälten är inte läsbara för andra.
create function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'display_name', p.display_name, 'avatar_path', p.avatar_path,
    'status', p.status, 'review_state', p.review_state, 'email_confirmed', p.confirmed_at is not null,
    'age_confirmed', p.age_confirmed_at is not null, 'verified', private.is_verified(),
    'roles', (select coalesce(jsonb_agg(role), '[]') from public.user_roles where user_id = p.id))
  from public.profiles p where p.id = auth.uid();
$$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
grant execute on all functions in schema private to service_role;

grant execute on function private.is_verified(), private.is_staff(), private.is_admin(), private.owns_listing(uuid)
  to anon, authenticated;
-- Körs av triggern på filter_terms, som admin skriver till direkt.
grant execute on function private.normalize_text(text), private.tokenize(text), private.fail(int, text, text)
  to authenticated;

grant select on public.categories, public.feature_flags, public.app_settings, public.listings,
  public.listing_images, public.reviews to anon, authenticated;
grant select (id, display_name, city, bio, skills, avatar_path, availability, bankid_verified_at, created_at)
  on public.profiles to anon, authenticated;

grant select on public.user_roles, public.notification_settings, public.filter_terms, public.filter_hits,
  public.listing_private, public.listing_contacts, public.contact_views, public.interests, public.conversations,
  public.messages, public.notifications, public.watches, public.reports, public.moderation_actions, public.audit_log
  to authenticated;
grant select, insert, delete on public.user_blocks, public.favorites, public.push_subscriptions to authenticated;
grant delete on public.watches, public.notifications, public.listing_images to authenticated;
grant update (alt, sort) on public.listing_images to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant update (email_enabled, push_enabled, quiet_from, quiet_to) on public.notification_settings to authenticated;
grant insert, delete on public.user_roles to authenticated;
grant insert, update on public.categories to authenticated;
grant update (enabled) on public.feature_flags to authenticated;
grant update (value) on public.app_settings to authenticated;
grant insert, update, delete on public.filter_terms to authenticated;

grant execute on function
  public.precheck_content(jsonb), public.listing_state(text), public.unsubscribe(uuid),
  public.search_listings(text, public.listing_kind, int[], text, float8, float8, int, float8[],
    public.price_type[], int, public.listing_timing[], boolean, boolean, text, int, int)
  to anon, authenticated;
grant execute on function
  public.my_account(), public.confirm_age(), public.update_profile(jsonb), public.save_listing(jsonb, uuid),
  public.set_listing_status(uuid, text), public.add_listing_image(uuid, text, text, int),
  public.get_listing_contacts(uuid), public.claim_guest_listings(), public.start_conversation(uuid, text),
  public.send_message(uuid, text, text), public.mark_conversation_read(uuid),
  public.send_interest(uuid, text, int), public.answer_interest(uuid, boolean), public.withdraw_interest(uuid),
  public.confirm_done(uuid), public.write_review(uuid, int, text), public.save_watch(jsonb, uuid),
  public.report_content(public.content_type, uuid, text, text), public.appeal_decision(uuid, text),
  public.answer_appeal(uuid, text), public.moderate(public.content_type, uuid, text, text),
  public.my_decisions(), public.export_my_data()
  to authenticated;

-- uploads: original i egen mapp, aldrig publika. media: rensade och godkända, skrivs bara av servern.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('uploads', 'uploads', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic']),
  ('media', 'media', true, 5242880, array['image/webp', 'image/avif', 'image/jpeg']),
  ('chat', 'chat', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

create policy "Ladda upp i egen mapp" on storage.objects for insert to authenticated
  with check (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_verified()));
create policy "Läs egen mapp" on storage.objects for select to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Rensa egen mapp" on storage.objects for delete to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Skicka bild i egen chatt" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (select 1 from public.conversations c where c.id::text = (storage.foldername(name))[1]));
create policy "Se bilder i egen chatt" on storage.objects for select to authenticated
  using (bucket_id = 'chat'
    and exists (select 1 from public.conversations c where c.id::text = (storage.foldername(name))[1]));

alter publication supabase_realtime add table public.messages, public.notifications;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-listings', '*/5 * * * *', 'select private.expire_listings()');
    perform cron.schedule('remind-owners', '15 7 * * *', 'select private.remind_owners()');
    perform cron.schedule('publish-reviews', '10 * * * *', 'select private.publish_reviews()');
  end if;
end $$;
