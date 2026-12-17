# StayHail V3 integration — status report (13 Dec 2026)

Branch `self-hosted-backend`. Last commit `b0a9d7b` (checkpoint made before the V3 work).
**Everything below is uncommitted** in the working tree. Nothing has been pushed or deployed.

## Summary

| Area | Status |
|---|---|
| Mobile (`mobile/`, Expo SDK 58) | Integrated and tested in the browser (Expo web, 375×812). `tsc` is clean and the web export builds. 31 lint errors remain, all inherited unchanged from the V3 source. |
| Admin (`admin/`, Next 16.4.6) | V3 design integrated on real admin APIs. `tsc` and `eslint` are clean, `next build` passes, and all 11 pages were tested. |
| Backend (`backend/`) | Additive changes only. **73/73 tests pass.** |
| Ports | API 4000, admin 3100, mobile web 8081, PostgreSQL 5432. Port 3000 was not touched. |

## Auth
- **Mobile:** email plus a 6-digit code (`/auth/otp`, `/auth/otp/verify`). There are no phone-login assumptions.
  - The session is kept in SecureStore on devices and localStorage on web.
  - Tokens refresh automatically (deduplicated) and requests retry after a 401.
  - The session is restored on reload; a startup race on deep links was fixed.
  - Logout revokes the refresh token on the server (204) and clears the stored session.
  - Errors are shown as readable messages.
- **Admin:** keeps the existing email-code sign-in and session (`stayhail.admin.session`).
  - Access is decided by `GET /admin/me`.
  - A non-admin account is signed straight out with a clear message.

## Fees (all amounts come from the API; the apps only format them)
- Traveller service fee: 5% (`offers.fees_amount`). Host commission: 10% (`platform_fee`).
- Example from testing: Rs 7,500 × 3 nights = Rs 22,500.
  - Traveller pays Rs 23,625 (service fee Rs 1,125).
  - Host payout Rs 20,250 (commission Rs 2,250).
- False "free" / "no fee" claims were removed from mobile and admin:
  - "StayHail is free to use"
  - "StayHail doesn't take payments… no fee"
  - "Fees are not configurable: StayHail is free"
- The remaining "free" wording is accurate: joining and sending offers cost nothing.

## Booking workflow (tested end to end through the real UIs)
1. Traveller creates a request in the 6-step flow. ✅
2. The host receives it through matching and sends an offer from the app. ✅
3. Traveller negotiates with "Suggest a different price" (new, uses `/v1/offers/:id/counter`; the backend allows up to 6 versions). ✅
4. Traveller accepts the offer. ✅
5. Host confirms the booking. ✅
6. Traveller reports payment with a reference. ✅
7. Admin confirms the payment in Bookings & payments, then marks the host payout as paid. ✅

There is no payment gateway: payment is a manual reference that an admin checks.

## Contact privacy
- Contact appears only when the booking status is exactly `confirmed`, via `GET /v1/bookings/:id/contact`.
  - The apps don't request it before that.
  - The server returns 403 `contact_locked` for any other status.
- Tested states:

| Booking state | Result |
|---|---|
| Awaiting host | Locked |
| Awaiting payment | Locked |
| Payment reported | Locked |
| Admin confirms the payment | Contact unlocks for both sides, with Call/WhatsApp when a phone exists, otherwise Email |

- No other endpoint exposes contact details:
  - Admin lists add names only.
  - The property card never includes the address, phone or email.
  - Tests assert both.
- Copy now says contact is shared on confirmation, not when an offer is accepted. Two screens claimed otherwise and were fixed.

## Reels
- **Mobile:** tested with real data:
  - feed loads;
  - video plays (HTTP 206 range requests);
  - thumbnail;
  - one view per reel;
  - like and save (200);
  - "View this stay" goes to the property.
- **Mobile, not tested:** host video upload through the UI. A file picker can't be driven here; the backend upload path is covered by the reels tests.
- **Admin:**
  - Reels moderation: approve, or reject with a reason; the length limit comes from the server.
  - All reels: live (views/likes/saves), rejected, processing, failed ("Process again"), archived. Archive asks for confirmation, because it can't be undone in the API.
  - Storage usage and limits.

## Admin pages (all on existing `/admin/*` routes, with no mock data)

| Page | What it does |
|---|---|
| Overview | Live counts, plus an "attention" list: reported payments, documents, videos, support, bookings awaiting the host |
| Verification | One case per document. Private documents open through short-lived signed URLs. Checklist before approve; reject requires a reason |
| Users | Search and filters; suspend/restore with confirmation (the backend stores no reason) |
| Requests | Request list with offer counts |
| Bookings & payments | Real amounts, payment reference, confirm payment, payout reference |
| Support | Assign, resolution notes, resolve/close/reopen. There are no message threads in the backend |
| Analytics | `get_funnel_metrics` only. Untracked metrics are labelled "Not tracked yet" |
| Configuration | Cities, reels limits, default policy, commission (with a warning) |
| Audit | Readable action names |

- The old admin pages are kept unchanged in `admin/legacy-v2/`, excluded from the build and lint, and also present in commit `b0a9d7b`.

## Backend changes (all additive; nothing removed)
- Migration `0014_v3_contact_and_property_card.sql` (applied): adds `booking_contact()` and `public_property_card()`.
- New routes:
  - `GET /v1/config/public`
  - `GET /v1/host/offers`
  - `GET /v1/properties/:id/card`
  - `GET /v1/bookings/:id/contact`
- `PATCH /me/profile` accepts `phone`, validated as E.164.
- Error code mapping: `contact_locked` → 403; `booking_not_found` and `property_not_found` → 404.
- This session added read-only, admin-only fields to existing routes; no business logic changed:
  - **overview:** counts;
  - **users:** host verification, property, counts;
  - **verification:** host name/email, property summary;
  - **requests:** traveller name;
  - **bookings:** property, host and traveller names;
  - **support:** opener and assignee names;
  - **audit:** actor name.
- **Tests:** 73/73 pass, including:
  - the phone asserts (`03001234567` → 400; `+923001234567` saved and returned by the contact endpoint);
  - a new "V3 admin console read-only fields" test, which also checks 403 for non-admins.

## Builds and checks

| Check | Result |
|---|---|
| `backend: npm test` | 73/73 |
| `admin: next build` | 14 routes, OK |
| `admin: tsc --noEmit` and `eslint .` | Clean (ignore stale `.next/dev/types`) |
| `mobile: tsc --noEmit` | Clean |
| `mobile: expo export --platform web` | OK, output in `.run/mobile-web-export` (git-ignored) |
| `mobile: expo lint` | 31 errors, the same rules as the untouched V3 originals (React-compiler `refs`/`purity`/`immutability` in animation and video code) |
| Secret scan of both bundles | No server secret names or values found |

## Not supported by the backend (handled in the UI, not faked)
- **Mobile — not offered in the UI:**
  - recently viewed;
  - property view tracking;
  - host declining a request;
  - editing a property (price, house rules, pause);
  - host notification/pause toggles;
  - per-offer photo selection.
- **Mobile — accepted, but not stored or not used for matching:**
  - Request note: the field was removed because the API has nowhere to store it.
  - Family flag and bedrooms: not stored.
  - Several place kinds in one request: sent as "any kind".
- **Admin:**
  - Support has no message threads (no reply endpoint).
  - No payment rejection.
  - Suspension stores no reason.
  - No weekly or per-city analytics.
- **Request expiry:** the API gives every request a fixed 24 hours and ignores the `request_expiry_hours` setting. Admin shows it read-only and explains why.
- `supported_cities` only drives the app's city list; it isn't checked by the server.
- Phone numbers are not SMS-verified.
- Hosts don't see the traveller's name before confirmation.

## Other things to know
- **Bundled V3 images:** the city and place photos in the mobile request flow are labelled "Demo photo" in the UI. These are decorative images that ship with V3, not fake records.
- **Admin page structure:** console pages are now a server `page.tsx`, which sets `instant = false`, wrapping a client `View.tsx`. This silences Next 16 dev-only instant-navigation errors for these client-only pages.
- **Test data in the local database:** all accounts end in `@test.stayhail.local`.
  - Accounts: `v3-admin-a1`, `v3-host-a1` (Ayesha Khan), `v3-traveller-a1` (Bilal Ahmed).
  - The test property "Pine View Guest House", plus several requests, offers and bookings.
  - One booking has a confirmed payment, and its payout is marked paid with reference `TEST-PAYOUT-V3-1`.
  - The reels smoke-test reel is still published.
  - No existing accounts were modified.

## Next steps
1. Review the diff, then commit (not done; waiting for your approval).
2. Decide whether to make the API honour `request_expiry_hours` and enforce `supported_cities` (small backend changes).
3. Optionally fix the 31 inherited V3 lint errors and remove `admin/legacy-v2/` once the new admin is accepted.
4. Test on a real device or emulator (a development build is needed for expo-video and secure-store).
