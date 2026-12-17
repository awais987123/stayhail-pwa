-- Milestone 1: Foundation
-- Profiles, roles, and the supply-side schema (host profiles, properties, media,
-- amenities, availability) from the product spec's suggested core data model (section 9).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type public.app_role as enum ('traveller', 'host', 'admin');
create type public.role_status as enum ('active', 'suspended');
create type public.host_type as enum ('individual', 'property_manager', 'hotel_company');
create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.property_type as enum (
  'apartment', 'hotel', 'guest_house', 'villa', 'resort', 'holiday_home', 'hostel', 'other'
);
create type public.property_status as enum ('draft', 'active', 'inactive');
create type public.moderation_status as enum ('pending', 'approved', 'rejected');
create type public.availability_status as enum ('available', 'unavailable', 'tentative');

-- ---------------------------------------------------------------------------
-- profiles — one row per auth.users row, created on sign-up (see handle_new_user below)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  phone text,
  email text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ur', 'ur-roman')),
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, phone, email)
  values (new.id, new.phone, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- user_roles — a profile may hold traveller and/or host (admin is granted manually)
-- ---------------------------------------------------------------------------

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  status public.role_status not null default 'active',
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- ---------------------------------------------------------------------------
-- host_profiles — lightweight "supply profile", not a public listing
-- ---------------------------------------------------------------------------

create table public.host_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  host_type public.host_type not null default 'individual',
  business_name text,
  operating_cities text[] not null default '{}',
  verification_status public.verification_status not null default 'unverified',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- properties
-- ---------------------------------------------------------------------------

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  type public.property_type not null,
  title text not null,
  address text,
  city text not null,
  country_code text not null,
  capacity int not null check (capacity >= 1),
  status public.property_status not null default 'draft',
  verification_status public.verification_status not null default 'unverified',
  created_at timestamptz not null default now()
);

create index properties_host_id_idx on public.properties (host_id);
create index properties_city_country_idx on public.properties (city, country_code);

create table public.property_media (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  media_url text not null,
  sort_order int not null default 0,
  moderation_status public.moderation_status not null default 'pending'
);

create index property_media_property_id_idx on public.property_media (property_id);

create table public.property_amenities (
  property_id uuid not null references public.properties (id) on delete cascade,
  amenity text not null,
  primary key (property_id, amenity)
);

create table public.availability (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties (id) on delete cascade,
  date date not null,
  status public.availability_status not null default 'available',
  source text not null default 'host',
  last_confirmed_at timestamptz,
  unique (property_id, date)
);

create index availability_property_id_date_idx on public.availability (property_id, date);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.host_profiles enable row level security;
alter table public.properties enable row level security;
alter table public.property_media enable row level security;
alter table public.property_amenities enable row level security;
alter table public.availability enable row level security;

create policy "profiles: owner can read" on public.profiles
  for select using (auth.uid() = id);
create policy "profiles: owner can update" on public.profiles
  for update using (auth.uid() = id);

create policy "user_roles: owner can read" on public.user_roles
  for select using (auth.uid() = user_id);
create policy "user_roles: owner can self-assign traveller/host" on public.user_roles
  for insert with check (auth.uid() = user_id and role in ('traveller', 'host'));

create policy "host_profiles: owner full access" on public.host_profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "properties: owner full access" on public.properties
  for all using (auth.uid() = host_id) with check (auth.uid() = host_id);

create policy "property_media: owner full access" on public.property_media
  for all using (exists (
    select 1 from public.properties p where p.id = property_media.property_id and p.host_id = auth.uid()
  )) with check (exists (
    select 1 from public.properties p where p.id = property_media.property_id and p.host_id = auth.uid()
  ));

create policy "property_amenities: owner full access" on public.property_amenities
  for all using (exists (
    select 1 from public.properties p where p.id = property_amenities.property_id and p.host_id = auth.uid()
  )) with check (exists (
    select 1 from public.properties p where p.id = property_amenities.property_id and p.host_id = auth.uid()
  ));

create policy "availability: owner full access" on public.availability
  for all using (exists (
    select 1 from public.properties p where p.id = availability.property_id and p.host_id = auth.uid()
  )) with check (exists (
    select 1 from public.properties p where p.id = availability.property_id and p.host_id = auth.uid()
  ));
