# Migration off Supabase

StayHail no longer depends on Supabase. This records what Supabase was doing, what replaced each
piece, and how every Row Level Security (RLS) policy was carried over.

## Approach in one paragraph

All of StayHail's business rules live in PostgreSQL: 30+ RLS policies and ~20 `security definer`
functions written against Supabase's `auth.uid()`. Rewriting them in application code would mean
re-deriving and re-testing every rule. Instead, migration `0000_platform_compat.sql` recreates the
small surface Supabase provided (`auth.uid()`, `auth.role()`, the `anon`/`authenticated` roles, the
`storage.objects` table) on a plain PostgreSQL 17 server. The original migrations 0001-0010 then run
**unchanged**, and the new API (`backend/`) runs every request inside a transaction as
`SET LOCAL ROLE authenticated` with `auth.uid()` = the verified JWT subject. So the database keeps
enforcing every rule, and the API adds a second layer of checks: input validation, owner ids taken
from the token, admin gates.

## Inventory: what Supabase provided, and its replacement

| Supabase feature | Where it was used | Replacement |
|---|---|---|
| `@supabase/supabase-js` client | `mobile/lib/supabase.ts`, `admin/lib/supabase.ts`, 26 files | `mobile/lib/api/client.ts`, `admin/lib/api.ts`: plain `fetch` REST clients. **SDK uninstalled from both apps.** |
| PostgREST table queries (`.from().select/insert/update/upsert`) | ~60 call sites | Explicit REST endpoints in `backend/src/routes/app.ts` and `admin.ts`. Each one uses parameterized SQL and runs under RLS. |
| RPC (`.rpc(...)`) | 18 SQL functions | `POST /v1/...` endpoints that call the same SQL functions |
| GoTrue auth: password signUp/signIn, email OTP, phone OTP, sessions | `lib/api/auth.ts`, both auth contexts, admin login | `backend/src/auth/*`. Argon2id password hashing, HS256 JWT access tokens (15 min), rotating refresh tokens with reuse detection, email verification, email OTP, forgot/reset password, lockout after 5 failed logins. |
| `auth.users` + `handle_new_user` trigger | 0001 | `auth.users` table (0000); the original trigger is unchanged |
| `auth.uid()`, `auth.role()` | every policy | Functions in 0000 that read per-transaction settings set by the API |
| Storage buckets `property-media` (public) and `verification-docs` (private) | `lib/api/storage.ts`, 0009 | `backend/src/storage.ts`. Files live on the VPS disk (Docker volume) and metadata lives in `storage.objects`, guarded by the **original 0009 policies**. Private files are served only through 5-minute signed URLs. |
| Supabase Studio, used to view private verification documents | admin verification page | A **View document** button that requests a signed URL (`POST /files/sign`, admin or owner only) |
| Supabase SMTP / SMS | OTP delivery | SMTP via nodemailer. SMS is **not** replaced: no provider is configured, and `/auth/phone/*` returns `501 sms_not_configured`. The UI uses email. |
| Realtime | not used | n/a |
| Edge functions | not used | n/a |
| `supabase/config.toml` | CLI only | Kept for reference at `docs/legacy-supabase/config.toml` |

No Supabase code, SDK or service remains at runtime. Searching for `supabase` now only finds comments
and documentation.

## Pre-existing bugs found and fixed during the migration

1. **RLS infinite recursion (critical).** The policies added in 0010 formed a cycle
   (`traveller_requests` → `matches` → `traveller_requests`, and via `offers` for properties, media,
   amenities and host profiles). PostgreSQL rejects these with *"infinite recursion detected in
   policy"* for every normal user, so requests, offers and host onboarding all failed. It looked fine
   only when tested as a superuser, which bypasses RLS. Fixed in `0012_fix_rls_recursion.sql` using
   `security definer` membership helpers. The policies keep exactly the same meaning.
2. **Admin dashboard showed empty Users and Requests pages.** No admin SELECT policies existed on
   `profiles`, `user_roles`, `traveller_requests`, `offers`, `host_profiles`, `properties` or
   `matches`. Fixed in `0011_admin_read_policies.sql`, which adds read-only policies gated on
   `is_admin()`.
3. `admin/.gitignore` ignored `.env*`, so `admin/.env.example` (referenced by the README) was never
   committed. That file is now un-ignored and added.
4. Missing React `key` on the admin Requests table fragments.

## RLS policy migration map

**Kept** means the original policy runs unchanged in PostgreSQL. **Fixed** means it was recreated in
0012 with identical meaning. Every row is also exercised by `backend/test/e2e.test.ts`.

| Table | Policy (original name) | Status | API-layer check on top |
|---|---|---|---|
| profiles | owner can read / update | Kept | `/me/profile` always targets `auth.uid()` and `.strict()` rejects extra fields |
| profiles | admin can read all | **New (0011)** | `/admin/users` also requires `is_admin()` |
| user_roles | owner can read; self-assign traveller/host | Kept | `/me/roles` accepts only `traveller`/`host` (admin → 400) |
| user_roles | admin can read all | **New (0011)** | admin gate |
| host_profiles | owner full access | Kept | `user_id` taken from token |
| host_profiles | traveller can read a host who offered | **Fixed (0012)** | n/a |
| properties | owner full access | Kept | `host_id` taken from token |
| properties | traveller can read properties offered to them | **Fixed (0012)** | n/a |
| property_media / property_amenities / availability | owner full access | **Fixed (0012)** (same rule, helper `owns_property`) | media path must be a file **the caller uploaded** |
| property_media / property_amenities | traveller can read for an offered property | **Fixed (0012)** | n/a |
| traveller_requests | traveller full access to own | Kept | `traveller_id` and `expires_at` are set server-side |
| traveller_requests | host can read matched requests | **Fixed (0012)** | n/a |
| matches | traveller (own requests) / host (own) can read | **Fixed** / Kept | n/a |
| notifications | owner read / mark read | Kept | n/a |
| offers | traveller (own requests) / host (own) can read | **Fixed** / Kept | writes only via `host_submit_offer`, `propose_offer_change`, `set_offer_status`, `accept_offer` |
| offer_versions | visible to offer's traveller or host | **Fixed (0012)** | n/a |
| messages | visible to / send by request's traveller or offering host | **Fixed (0012)** | `sender_id` taken from token |
| bookings | traveller / host / admin can read | Kept | writes only via the lifecycle functions |
| payments, payouts | party can read; admin manages | Kept | admin endpoints add an `is_admin()` gate |
| platform_config | authenticated can read; admin writes | Kept | writes only via `update_platform_config` (audit-logged) |
| verification_cases | owner can read; admin manages | Kept | document path must be the caller's own private upload |
| support_cases | opener reads/creates; admin manages | Kept | `opened_by` taken from token |
| audit_logs | admin only | Kept | n/a |
| reviews | reviewer/reviewee read; admin moderates | Kept | writes only via `submit_review` |
| storage.objects | property-media public read; owner upload/delete in own folder; verification-docs owner + admin read | Kept (0009 unchanged) | server-generated names `<uid>/<uuid>.<ext>`, magic-byte type check, 10 MB limit, path regex blocks traversal |

### Why RLS can't be bypassed through the API

- The API connects as `stayhail_app`, which has **no privileges on any application table**. It can
  only `SET ROLE` to `anon`/`authenticated` (`NOINHERIT`). The e2e test asserts that
  `select * from bookings` fails with "permission denied" for the raw login.
- `auth.uid()` comes only from a verified JWT (HS256, issuer + audience checked). The secret never
  leaves the server.
- Migrations run as the separate `stayhail_owner` role. The superuser is used only for the one-time
  bootstrap.
- PostgreSQL is not published to the network: it binds to `127.0.0.1` locally and sits on an
  `internal: true` Docker network in production.
