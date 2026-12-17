# StayHail

A request-first accommodation marketplace: travellers post the stay they need, verified hosts
send priced offers back. See `accommodation_marketplace_product_specification.pdf` for the full
product spec and `StayHail mobile app.pdf` for the design reference these screens were built from.

This repo implements all **5 milestones** of the
[roadmap](https://claude.ai/artifact/EX34ATxHfU9CrM5EvQNaDC) — with Milestone 5 split into what's
actually code (reviews, issue reporting, admin analytics) versus what's an operational pilot
("recruit real hosts") that no one can code for you. See "Milestone 5" below.

## Layout

- `mobile/` — the Expo (React Native) app: traveller + host
- `admin/` — the Next.js admin dashboard: verification, bookings/payments, support, config, analytics
- `backend/` — the self-hosted API (Node.js + Fastify + PostgreSQL 17): auth, REST API, file storage,
  email. `backend/db/migrations/` holds the schema and Row Level Security policies (the original 10
  migrations, unchanged, plus a platform layer and two fixes)
- `deploy/` — production stack for a single Ubuntu VPS: Docker Compose, Caddy (HTTPS via Let's
  Encrypt), daily backups, hardening script

**No Supabase.** StayHail runs on its own infrastructure. See
[docs/SUPABASE_MIGRATION.md](docs/SUPABASE_MIGRATION.md) for what replaced each Supabase feature and how
every RLS policy was carried over.

**Reels** (short property videos: upload, FFmpeg processing, moderation, public feed) are documented in
[docs/REELS.md](docs/REELS.md). They need FFmpeg installed locally (`winget install --id Gyan.FFmpeg.Essentials -e`).

```
 Mobile app (Expo)  ─┐                    ┌─ PostgreSQL 17 (RLS enforced, private network)
                     ├─ HTTPS ─ Caddy ─ API ┼─ File storage (VPS volume)
 Admin (Next.js)  ───┘                    └─ SMTP (OTP, verification, password reset)
```

## What's built

**Milestone 1 — Foundation.** Phone OTP + email sign-in, `user_roles` (traveller/host/admin with a
role switch), the full schema, the Ocean Teal design system, both nav shells.

**Milestone 2 — Traveller request & matching.** The request wizard, a deterministic Postgres
matching trigger (city/country, type, capacity — no AI, fully auditable), the request status
screen, in-app match notifications, and a 10-requests/24h rate limit.

**Milestone 3 — Host experience & offers.** Host quick registration (`app/(host)/onboarding.tsx`),
property creation with photo upload to the API's file storage (`app/(host)/properties/`), the real
request inbox (`app/(host)/requests/`), offer submission, and in-app chat
(`components/ChatThread.tsx`) tied to a request/offer.

**Milestone 4 — Booking, verification, payments & admin.** Counteroffers capped at 6 rounds
(`propose_offer_change`), offer accept/decline, a verification gate — **an offer can't become a
booking unless both the host and the property are admin-verified** (the spec's "trust before
transaction" principle, `accept_offer` in `0005_bookings_payments.sql`) — host booking
reconfirmation, a manual payment workflow (traveller reports a reference, admin confirms against
their bank/wallet statement, host gets a payout), and the full `admin/` dashboard: overview, users,
verification queue, requests/offers, bookings + payment/payout actions, disputes & reports,
platform fee/config, audit log.

**Milestone 5 — Pilot launch.** What's actually buildable is built:
- Reviews after a completed stay, both directions (`submit_review`)
- Issue reporting (`app/(traveller)/support.tsx` → `support_cases`, visible in `admin/`)
- Funnel analytics (`get_funnel_metrics` → `admin/app/(dashboard)/analytics`): match coverage, offer
  coverage, multi-offer rate, time to first offer, offer-to-booking conversion, host response rate,
  cancellation rate. `request_publish_rate` is explicitly **not** shown — it needs a client-side
  "form started" event that doesn't exist, and the admin UI says so instead of faking a number.

**What Milestone 5 is NOT, and never will be, code:** recruiting ~30 real hosts in a launch city,
collecting 50 genuine traveller requests, and interviewing people after their stay. That's a
pilot your team runs using the finished product above, not something to build. Once you're
running it, the two numbers worth tracking from the spec are: ≥60% of requests get 2+ offers, and
10 real bookings complete with clean payment/cancellation handling.

**Not built (explicit scope cuts, not oversights):**
- Real push notifications / SMS delivery — needs a provider account (Twilio, etc.); matches show up
  in-app only. Email (OTP, verification, password reset) is delivered over SMTP.
- A real payment gateway — manual reconciliation was the product-owner decision for this pass (see
  `admin/app/(dashboard)/config`'s platform fee note)
- Native app-store builds — runs via Expo Go / `expo-dev-client` today
- Full web support for the mobile app: `npx expo start --web` runs, but the request wizard's date
  picker (`@react-native-community/datetimepicker`) is native-only, so publishing a request needs
  iOS/Android (Expo Go).

## Setup

**Local development on Windows** (no admin rights, no Docker), one time only:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-stayhail.ps1
```

Then every day:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-stayhail.ps1
```

```powershell
powershell -ExecutionPolicy Bypass -File .\stop-stayhail.ps1
```

| Service | URL |
|---|---|
| API | http://localhost:4000 (health: `/health`) |
| Admin dashboard | http://localhost:3100 |
| Mobile (Expo) | http://localhost:8081: press `w` for web, or scan the QR code with Expo Go |
| PostgreSQL | 127.0.0.1:5432, database `stayhail` |

In development, emails (sign-up codes, sign-in codes, password reset) are **printed in the "StayHail
api" window** instead of being sent. Grant yourself admin after signing in once:

```powershell
cd backend; npm run grant-admin -- you@example.com
```

Run the end-to-end test suite (32 tests: auth, authorization, full booking loop):

```powershell
cd backend; npm test
```

Full details: [SETUP_GUIDE.md](SETUP_GUIDE.md) · problems: [TROUBLESHOOTING.md](TROUBLESHOOTING.md) ·
production on a VPS: [deploy/DEPLOYMENT.md](deploy/DEPLOYMENT.md).

### Trying the full loop yourself

1. Sign up as a traveller in the mobile app, publish a request.
2. Sign up as a second account, switch to host mode (Profile → "I'm a host"), complete onboarding,
   add a property in the same city/type/capacity as your request.
3. Back in the host's **Requests** tab, submit an offer on the matched request.
4. As the admin, go to **Verification** and approve both the host and the property — offers can't
   become bookings otherwise (see Milestone 4 above).
5. As the traveller, accept the offer → you land on the booking screen.
6. As the host, confirm the booking (re-checks capacity).
7. As the traveller, report a payment reference.
8. As the admin, confirm the payment in **Bookings** → a payout is created → mark it paid.
9. To see the "completed" state without waiting for real dates to pass, update the booking's
   `check_out` to a past date in SQL (`psql` as `stayhail_owner`) and reload — both apps call `complete_past_bookings()`
   opportunistically when listing bookings.
10. As either side, leave a review.
