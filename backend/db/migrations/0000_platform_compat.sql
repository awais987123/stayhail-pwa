-- Self-hosted platform layer.
--
-- StayHail's original migrations (0001-0010) were written for Supabase, which
-- provides an `auth` schema (auth.users, auth.uid(), auth.role()), a `storage`
-- schema (storage.buckets, storage.objects, storage.foldername()) and the
-- `anon` / `authenticated` database roles that Row Level Security policies
-- are evaluated as.
--
-- This migration recreates exactly that surface on a plain PostgreSQL 17
-- server so 0001-0010 run unchanged and every RLS policy and security-definer
-- function keeps its original meaning. The StayHail API (backend/src) is the
-- only thing that connects to the database. For each authenticated request it
-- opens a transaction, runs `SET LOCAL ROLE authenticated` and sets
-- `request.jwt.claim.sub` to the verified JWT subject, so auth.uid() returns
-- the caller's id and RLS filters every row exactly as it did on Supabase.
--
-- Prerequisite (done by backend/scripts/db-bootstrap.ts or the Docker init
-- script, as a superuser): the NOLOGIN roles `anon` and `authenticated`, the
-- LOGIN roles `stayhail_owner` (runs migrations, owns all objects) and
-- `stayhail_app` (the API's runtime login; may SET ROLE to anon/authenticated).

-- ---------------------------------------------------------------------------
-- auth schema
-- ---------------------------------------------------------------------------

create extension if not exists "pgcrypto";

create schema if not exists auth;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique check (email = lower(email)),
  phone text unique,
  password_hash text,                      -- Argon2id PHC string; null for OTP-only accounts
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  failed_login_count int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Refresh tokens: only a SHA-256 hash is stored. Each refresh rotates the
-- token; presenting an already-rotated token revokes the whole family
-- (refresh-token reuse detection).
create table auth.refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  family_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  replaced_by uuid references auth.refresh_tokens (id) on delete set null,
  user_agent text,
  ip text,
  created_at timestamptz not null default now()
);

create index refresh_tokens_user_id_idx on auth.refresh_tokens (user_id);
create index refresh_tokens_family_id_idx on auth.refresh_tokens (family_id);

-- One-time codes for email verification, passwordless login and password
-- reset. Only an HMAC of the code is stored.
create table auth.one_time_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('email_verification', 'login_otp', 'password_reset')),
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index one_time_codes_lookup_idx on auth.one_time_codes (user_id, purpose, created_at desc);

-- Same contract as Supabase's helpers: read the claims the API sets per request.
create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create function auth.role()
returns text
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon');
$$;

create function auth.email()
returns text
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.email', true), '');
$$;

-- RLS roles can call the helpers but can never read the auth tables.
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid(), auth.role(), auth.email() to anon, authenticated;
revoke all on all tables in schema auth from anon, authenticated, public;

-- The API's own login manages credentials directly (outside of RLS roles).
grant usage on schema auth to stayhail_app;
grant select, insert, update, delete on auth.users, auth.refresh_tokens, auth.one_time_codes to stayhail_app;

-- ---------------------------------------------------------------------------
-- storage schema — metadata only; file bytes live on the VPS disk
-- (STORAGE_DIR/<bucket>/<name>). RLS on storage.objects decides who may
-- upload / read / delete, using the original policies from 0009.
-- ---------------------------------------------------------------------------

create schema if not exists storage;

create table storage.buckets (
  id text primary key,
  name text not null unique,
  public boolean not null default false,
  created_at timestamptz not null default now()
);

create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets (id),
  name text not null,
  owner uuid default auth.uid(),
  mime_type text not null,
  size_bytes bigint not null,
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);

alter table storage.objects enable row level security;

-- "<owner_user_id>/<file>" -> {"<owner_user_id>"}; same semantics as Supabase's helper.
create function storage.foldername(name text)
returns text[]
language sql
immutable
as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1];
$$;

grant usage on schema storage to anon, authenticated;
grant select on storage.buckets to anon, authenticated;
grant select on storage.objects to anon, authenticated;
grant insert, delete on storage.objects to authenticated;

-- ---------------------------------------------------------------------------
-- public schema: same table-level grants Supabase gives `authenticated`.
-- Row Level Security (enabled on every table in 0001-0010) is what actually
-- restricts which rows each user can see or change.
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;
