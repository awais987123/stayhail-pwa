# StayHail Admin

The third surface from the product spec ("Mobile app + host experience + admin dashboard") — a
browser tool for support/ops staff. Talks to the same Supabase project as `../mobile/`.

## What's here

- **Overview** (`/`) — active requests, open offers, confirmed bookings, active hosts, pending
  verification, open support cases.
- **Users** (`/users`) — search travellers/hosts; suspend or restore an account.
- **Verification** (`/verification`) — approve/reject host and property identity documents.
- **Requests & offers** (`/requests`) — inspect matching and offer/negotiation history.
- **Bookings** (`/bookings`) — the manual payment workflow: confirm a traveller's reported
  payment against your bank/wallet statement, then release the host payout.
- **Disputes & reports** (`/support`) — safety reports, payment issues, disputes.
- **Payments & fees** (`/config`) — platform fee %, supported cities/currencies, cancellation
  policy text.
- **Audit log** (`/audit`) — every admin action, read-only.
- **Analytics** (`/analytics`) — the funnel metrics from the product spec's success-measures
  section, computed live from the database.

## Setup

```bash
cp .env.example .env.local
# fill in the same Supabase project URL + anon key the mobile app uses
npm install
npm run dev
```

### Becoming an admin

There's no self-service admin signup. Sign in once through this app (or the mobile app) with
the email/phone you want as an admin so a `profiles` row exists, then in the Supabase SQL editor:

```sql
insert into public.user_roles (user_id, role, status)
values ('<your-user-id>', 'admin', 'active');
```

Sign out and back in here — `is_admin()` is checked right after verifying the login code, and a
non-admin session is signed out immediately rather than shown any page.

## Notes / deviations from the brief

- **Suspend/restore acts on the whole account, not a single role.** The underlying RPC
  (`set_user_role_status`, in `supabase/migrations/0006_admin_ops.sql`) flips every role row for
  a user together — there's no per-role suspend in the schema. The Users page reflects that: one
  toggle per user, not per role.
- **Disputes & reports uses a plain `.update()`**, not an RPC — `support_cases` already has an
  admin-all RLS policy (`for all using (public.is_admin())`), so a direct update from an admin
  session works without needing a new function.
- **Request expiry hours in Payments & Fees is informational only right now.** The value saves
  to `platform_config` fine, but the mobile app's request-creation code has its own hardcoded
  24-hour constant (`mobile/lib/api/requests.ts`) rather than reading this config row. Wire that
  up before relying on this setting changing real behavior. (The platform fee %, by contrast,
  *is* live — `accept_offer()` reads it from `platform_config` on every booking.)
- **Verification documents have no inline preview.** `verification-docs` is a private bucket;
  the page shows the stored path and tells the reviewer to open it via Supabase Studio rather
  than wiring up a signed-URL fetch, to keep this pass scoped.
- **No charting library.** Analytics renders as a stat-tile grid, not graphs — fine for nine
  numbers, but revisit if the metric list grows.

## Validation

`npx tsc --noEmit`, `npx eslint .`, and `npm run build` are all clean as of this writing. One
real gotcha hit while wiring up `types/database.ts` (same file shared conceptually with the
mobile app): a Row/Insert/Update type declared with `interface` instead of `type` silently
breaks postgrest-js's conditional type resolution — every `.from().select()/.update()/.insert()`
and `.rpc()` call ends up typed `never` with no obvious error pointing at the cause. Keep every
domain type in `types/database.ts` as a `type` alias, and keep `Views: { [_ in never]: never }`
rather than `Record<string, never>` (same underlying issue — an index-signature `Views` type
poisons the `Tables & Views` intersection postgrest-js builds internally).
