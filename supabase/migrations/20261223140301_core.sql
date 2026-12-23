-- Grund: tillägg, typer, profiler, roller, kategorier och inställningar.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists postgis with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

-- Inget nytt blir åtkomligt via API:et utan ett uttryckligt grant.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;

create type public.listing_kind as enum ('seek', 'offer');
create type public.listing_status as enum
  ('draft', 'pending', 'published', 'paused', 'completed', 'expired', 'removed', 'hidden');
create type public.price_type as enum ('fixed', 'hourly', 'offers', 'swap');
create type public.listing_timing as enum ('date', 'flexible', 'asap', 'recurring');
create type public.review_state as enum ('clear', 'pending', 'rejected');
create type public.profile_status as enum ('active', 'suspended');
create type public.app_role as enum ('moderator', 'admin');
create type public.interest_status as enum ('sent', 'accepted', 'declined', 'withdrawn');
create type public.watch_cadence as enum ('instant', 'daily', 'weekly');
create type public.filter_level as enum ('allow', 'review', 'block');
create type public.content_type as enum ('listing', 'image', 'profile', 'message', 'interest', 'review');

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create function private.slugify(p text) returns text
language sql immutable set search_path = '' as $$
  select trim(both '-' from regexp_replace(
    translate(lower(translate(coalesce(p, ''), 'ÅÄÖÉÜ', 'åäöéü')), 'åäöéèüáàæø', 'aaoeeuaaao'),
    '[^a-z0-9]+', '-', 'g'));
$$;

-- Teckenuppsättning utan tecken som lätt förväxlas.
create function private.short_id() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('23456789abcdefghjkmnpqrstuvwxyz', 1 + get_byte(b, i) % 31, 1), '')
  from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 40),
  city text check (char_length(city) <= 80),
  bio text check (char_length(bio) <= 1000),
  skills text[] not null default '{}' check (cardinality(skills) <= 20),
  avatar_path text,
  availability jsonb not null default '{}',
  status public.profile_status not null default 'active',
  review_state public.review_state not null default 'clear',
  confirmed_at timestamptz,
  age_confirmed_at timestamptz,
  bankid_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.notification_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email_enabled boolean not null default true,
  push_enabled boolean not null default false,
  quiet_from time,
  quiet_to time,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  check ((quiet_from is null) = (quiet_to is null))
);

-- Verifierat konto: bekräftad e-post, bekräftad ålder och inte avstängt.
create function private.is_verified() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active'
      and confirmed_at is not null and age_confirmed_at is not null);
$$;

-- Personal måste ha loggat in med tvåstegsverifiering (aal2).
create function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' and private.is_verified()
    and exists (select 1 from public.user_roles where user_id = auth.uid());
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_staff()
    and exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;

-- PostgREST gör om SQLSTATE PTxyz till HTTP-status xyz.
create function private.fail(p_status int, p_message text, p_detail text default '') returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using errcode = 'PT' || p_status, message = p_message, detail = p_detail;
end $$;

create function private.require_verified() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then perform private.fail(401, 'not_signed_in'); end if;
  if not private.is_verified() then perform private.fail(403, 'not_verified'); end if;
  return auth.uid();
end $$;

create table private.rate_events (
  key text not null,
  created_at timestamptz not null default now()
);
create index rate_events_idx on private.rate_events (key, created_at);

create function private.rate_limit(p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_key, 0));
  if (select count(*) from private.rate_events
      where key = p_key and created_at > now() - p_window) >= p_max then
    perform private.fail(429, 'rate_limited');
  end if;
  insert into private.rate_events (key) values (p_key);
end $$;

create table public.categories (
  id int generated always as identity primary key,
  parent_id int references public.categories (id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  description text not null default '',
  keywords text[] not null default '{}',
  image text,
  requires_license boolean not null default false,
  sort int not null default 0,
  active boolean not null default true
);
create index categories_parent_idx on public.categories (parent_id, sort);

create table public.feature_flags (
  key text primary key,
  enabled boolean not null default false,
  description text not null default ''
);
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  description text not null default ''
);
insert into public.feature_flags values
  ('job_posting', false, 'JobPosting på annonser som söker hjälp. Kräver kontroll av Googles riktlinjer.'),
  ('bankid', false, 'BankID-verifiering. Kräver avtal med leverantör.');
insert into public.app_settings values
  ('min_listings_for_index', '3', 'Landningssidor med färre annonser får noindex.'),
  ('contact_views_per_day', '20', 'Antal annonser per dygn där ett konto kan visa kontaktuppgifter.');

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.notification_settings enable row level security;
alter table public.categories enable row level security;
alter table public.feature_flags enable row level security;
alter table public.app_settings enable row level security;
alter table private.rate_events enable row level security;

create policy "Bekräftade profiler är publika" on public.profiles for select to anon, authenticated
  using ((status = 'active' and review_state = 'clear' and confirmed_at is not null)
    or id = (select auth.uid()) or (select private.is_staff()));
create policy "Egna roller" on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "Admin ger roller" on public.user_roles for insert to authenticated
  with check ((select private.is_admin()));
create policy "Admin tar bort roller" on public.user_roles for delete to authenticated
  using ((select private.is_admin()));
create policy "Läs egna aviseringsval" on public.notification_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Ändra egna aviseringsval" on public.notification_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "Kategorier är publika" on public.categories for select to anon, authenticated using (true);
create policy "Admin skapar kategorier" on public.categories for insert to authenticated
  with check ((select private.is_admin()));
create policy "Admin ändrar kategorier" on public.categories for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Flaggor är publika" on public.feature_flags for select to anon, authenticated using (true);
create policy "Admin ändrar flaggor" on public.feature_flags for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Inställningar är publika" on public.app_settings for select to anon, authenticated using (true);
create policy "Admin ändrar inställningar" on public.app_settings for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
