# StayHail: Complete QA, Bug Hunting and Stability Report

**Date:** 13–15 December 2026 (six passes; the sixth, final staging-readiness hardening on 15 December, is under "Sixth pass"; the fifth, a local Docker deployment rehearsal, is under "Fifth pass"; the fourth, "Zero-cost notification and request system", added live in-app delivery and is described under "Fourth pass". Earlier passes: the first pass; a second pass on 14 December that re-tested everything and closed the gaps the first pass left as NOT TESTED; and a third pass on 14 December, "Final product polish and regression", that added the notification system and the per-host Reels quota and re-ran the full regression. See "Second pass" and "Third pass" below)
**Branch:** `self-hosted-backend` (last commit `b0a9d7b`). All changes in this phase are uncommitted. Nothing was pushed or deployed.
**Environment:** local Windows 11 machine.
- API: Fastify on :4000.
- Admin: Next.js 16 dev server on :3100.
- Mobile web: Expo SDK 58 on :8081.
- PostgreSQL on :5432.

**Ground rules followed:**
- No database reset, drop or record deletion. No existing account was modified.
- Test data was created only in the local development database. It uses fresh `qa-*@test.stayhail.local` accounts plus new sessions for the existing `v3-host-a1` test account.
- No dependency upgrades were made.
- No process on port 3000 was started, stopped or touched.

Results are labelled with one of these statuses:

| Label | Meaning |
|---|---|
| **PASS** | Tested, and it passed |
| **FAIL→FIXED** | Tested, failed, fixed, then re-tested and passed |
| **FAIL (open)** | Tested and failed; not fixed |
| **NOT TESTED** | Not tested |
| **BLOCKED** | Not possible in this environment |

---

## Summary

| | |
|---|---|
| Automated tests | **195** (backend: e2e 34, reels 39, QA suite 27, journey suite 63, notification suite 14, Reels quota suite 8, live delivery suite 10) |
| Final full run | **195 passed, 0 failed** (15 Dec, sixth pass, 136 s) |
| Bugs found this phase | **24** (4 HIGH, 12 MEDIUM, 8 LOW): 14 in the first pass, 4 in the second, 4 in the third, 1 in the fourth, 1 in the fifth |
| Bugs fixed this phase | **24** |
| Unresolved CRITICAL / HIGH | **0** in tested scope |
| Deployment rehearsal (5th pass) | Docker build/start **BLOCKED** (no Docker on this PC). Everything else rehearsed without Docker: fresh-database migrations, 195/195 on the fresh DB, production-mode API behind the real Caddyfile (36/36 journey checks over HTTPS), restart, SMTP, backup/restore. |
| Staging hardening (6th pass) | Admin CSP, Docker health/startup order, Caddy 503 handling, mobile release config, verified backups with an off-server pull, and SMTP TLS/timeouts: all done and tested locally. Docker run, real SMTP and native builds are still BLOCKED or NOT TESTED. |
| Readiness | **Ready for Contabo staging** (build the images there first). **Not ready for public production**: see section 21. |

### Second pass (14 December)

The same certification prompt was run again. The second pass re-ran every baseline, then targeted what the first pass had marked NOT TESTED or partial:

| Gap from the first pass | Second pass |
|---|---|
| Exact traveller (26), host (18) and admin (16) journeys | New `backend/test/journeys.test.ts`: **63 tests**, one per journey step (T01–T26, H01–H18, A01–A17, plus H16b/H16c), against the real API and DB. **63/63 PASS.** |
| API responses vs. what the frontends read | Every journey step checks the response has every field the mobile mappers (`mobile/src/api/index.ts`) read; A17 does the same for all 7 admin console mappers (`admin/lib/api/index.ts`). **PASS: no drift.** |
| Full UI click-through | Traveller journey clicked through at 375 px in the mobile web app, from sign-in to sign-out (section 2). **PASS after 2 fixes** (BUG-17, BUG-18). |
| Reels: repeated and slow uploads, thumbnail failure, hourly cap | **PASS** (section 15) |
| Request timeouts (a stalled, not failed, server) | **FAIL→FIXED** (BUG-15, BUG-16) |
| Session expiry | **PASS** (section 17) |

Journey suite, first run: 50/60. All 10 failures were triaged. None was an app bug:
- 8 were my test's mistakes: an ambiguous SQL column, `/v1/bookings` needs `?as=` (the app sends it), a too-short forged token is a 400 not a 403, signed URLs are absolute, and the audit column is `target_id`.
- T13: travellers read photos and amenities from the public card, not the raw owner endpoints. This is by design.
- T16: travellers get no notification row when an offer arrives. Only hosts get notifications. Recorded as a product gap (section 9).

### Third pass (14 December): final product polish and regression

**What was implemented**

1. **Notification system for both travellers and hosts** (migrations `0015`, `0017`; API; mobile screen, bells and deep links).
   - Notifications are created **in the database**, by triggers on the actual state changes, so every path (API, admin, SQL function) produces them and a failed transaction produces none.
   - Each row carries a per-recipient `dedupe_key` with a unique index, so retries, double taps, repeated "I've paid" reports and 409 replays never create duplicates.

   | Event | Traveller gets | Host gets |
   |---|---|---|
   | Traveller sends a request | – | "New traveller request" (one per host per request) → host request screen |
   | Host sends an offer | "New offer for your stay" → offer | – |
   | Host counters | "The host sent a new price" (one per version) → offer | – |
   | Traveller counters | – | "The traveller sent a counteroffer" → host request |
   | Traveller accepts | – | "Your offer was accepted" → host booking |
   | Host confirms | "The host confirmed. Time to pay" → booking | – |
   | Traveller reports payment | "Payment reported" → booking | "Payment reported" → host booking |
   | StayHail confirms payment | "Your booking is confirmed" → booking | "Payment confirmed" (with payout) → host booking |
   | Cancellation | the party who did not cancel is told who cancelled: traveller, host or **StayHail** (an admin cancellation tells both) | same |
   | Payment rejected / refunded | trigger ready (future-proof); **no backend function creates these states today**, so NOT TESTED | – |

   - **Privacy:** notification text and `data` hold only ids, the booking code, place title, dates, guests and amounts. Never phone numbers, emails, the address, the payment reference, offer messages or cancellation reasons. `dedupe_key` is never returned by the API.
   - **Hardening:** signed-in users can now update only `read_at` on their own notifications. Before, the table-wide `update` grant let a user rewrite the text of their own notifications (self-only). Inserting directly or calling `notify_user` is refused (42501).
   - **API:**
     - `GET /v1/notifications` returns explicit columns, own rows only, newest 50;
     - `GET /v1/notifications/unread-count`;
     - `POST /v1/notifications/:id/read` is idempotent, keeps the first `read_at`, and returns 404 for someone else's notification;
     - **new** `POST /v1/notifications/read-all`, allowed for suspended users like single mark-read.
   - **Mobile:**
     - new `Notifications` screen (V3 components): skeleton while loading, empty state, error state with Try again, pull to refresh, unread dot and tint, "N unread" / "You are all caught up", Mark all read;
     - each row is a link whose label starts with "Unread." when unread; tapping marks it read, switches traveller/host mode if needed, and opens the booking, offer or request;
     - bell with an unread badge on the traveller Home (before, the bell did nothing unless a request was live) and a **new** bell on the host Home;
     - list and count refresh every 30 s. In-app only: there is no push delivery (section 9).
   - **Request-matched notifications (`0017`):** these used to show raw dates ("2027-02-22 to 2027-02-25") and had no dedupe key. Now they read "City · 14–16 Mar · 2 guests", carry `audience`, and are limited to one per host per request. The matching logic itself is unchanged; the function body was copied verbatim apart from the insert.

2. **Reels upload quota per host account** (migration `0016`, `backend/src/reels/routes.ts`, config, docs).
   - **Policy:** at most `REELS_UPLOADS_PER_HOUR` (default 10) **accepted** uploads per host account in any rolling hour.
     - Accepted uploads count even if processing later fails or the host archives the video. Archiving does not give the slot back.
     - Uploads refused before acceptance (not a video, wrong size or length, not the host's property, quota already reached) do **not** count.
     - Admin "reprocess" does not count.
   - **Enforcement:**
     - `public.reel_upload_quota()` counts the host's rows while holding a per-host advisory lock, inside the same transaction that creates the reel. Concurrent uploads from one host therefore cannot overshoot.
     - It is checked once before the file is streamed (fail fast) and again, authoritatively, before the insert.
     - Over the limit, the API returns `429 reel_upload_quota_reached` with `Retry-After` (seconds until the oldest counted upload leaves the window) and a message such as "You can upload 10 videos per hour. You can upload again in about 42 minutes." The mobile upload screen shows that message.
   - **Attempt limiter:** the old IP-keyed limiter is replaced by an attempt limiter, `REELS_UPLOAD_ATTEMPTS_PER_HOUR` (default 30). It is keyed by the **verified** account ID, so hosts sharing one IP no longer block each other. Requests without a valid token are keyed by IP and still get 401.
   - Validation, FFmpeg processing, moderation, thumbnails and playback are unchanged. The 39 Reels tests still pass.

**UX and accessibility review (Objective 3).** I checked the following in the mobile web app at 375 px, with live data, and fixed only genuine problems:
- navigation and back;
- loading skeletons, empty states and error states (API failure injected into the notifications screen → "That didn't load / Can't reach StayHail…" → Try again → recovered);
- notification badges and deep links (traveller: offer and booking; host: request and booking);
- keyboard (Tab reaches the bell with a visible focus ring; Enter opens it);
- screen-reader names and states (links, "Unread." prefix, `role="alert"` on error notices);
- live status updates without a reload.

**Bugs found and fixed in the third pass**

| # | Sev | Bug | Fix | Verified by |
|---|---|---|---|---|
| BUG-19 | MEDIUM | A traveller could book at a price they had never seen. With the accept screen open, the host sent a new price; "Accept for Rs 16,800" then created a booking at the new total (Rs 18,060). The offer screen also never refreshed. | `POST /v1/offers/:id/accept` takes an optional `expected_total`. If the offer's total has changed, it returns `409 offer_changed` and the whole transaction rolls back (no booking, no notification). The app sends the total it shows, reloads the offer on that error and says "The host changed this offer. The new price is shown now…". Open offers refresh every 20 s. Old clients that send no `expected_total` behave as before. | `notifications.test.ts` N14; UI: accept screen at Rs 16,800 → host counters → Accept → message shown, button now "Accept for Rs 18,060", no booking |
| BUG-20 | MEDIUM | An admin (StayHail) cancellation was shown to the host as "Cancelled by the guest". The client labelled every canceller who is not the host as "guest". | The mapper now distinguishes guest, host and StayHail. The wording is per viewer: "by you" for your own cancellation (`cancelledByText` in `src/features/BookingParts.tsx`, used on 4 screens). | UI: host booking cancelled by admin → "Cancelled by StayHail." |
| BUG-21 | LOW | The host booking screen never refreshed while waiting. A host looking at "Waiting for host to confirm" / "Waiting for payment" did not see payment reported or confirmed until leaving the screen (same defect as BUG-17, host side). | `useHostBooking` polls every 20 s only in the waiting states | UI: host confirmed from another session → the open page changed to "Waiting for payment" after 13 s, no reload |
| BUG-22 | LOW | The Reels hourly cap was keyed by IP. Hosts on one network (office Wi-Fi) shared 10 uploads per hour, and a host could bypass the cap by changing IP. (Recorded as LOW in the second pass.) | Per-host quota, described above | `quota.test.ts` Q01–Q08; live API: 30 bad attempts → 400, 31st → 429, a second host on the same IP → unaffected |

The second pass's LOW item "travellers get no notifications" is closed by the notification system.

**New tests (third pass)**
- `backend/test/notifications.test.ts`, **14/14 PASS**:
  - N01–N08: every lifecycle event, including counters per version, a 409 accept retry, 5 concurrent payment reports plus a re-report, 5 concurrent admin confirmations, and cancellation by traveller, host and admin;
  - N09: no contact details, address, payment reference or free text in any notification;
  - N10: DB-level uniqueness, plus `notify_user` called twice leaves one row;
  - N11: users only list, count and mark their own; 404 for others'; 401 without a token;
  - N12: forged inserts and rewrites refused;
  - N13: unread count, idempotent mark-read, read-all;
  - N14: stale-price accept refused and rolled back.
- `backend/test/quota.test.ts`, **8/8 PASS** (quota set to 3 for speed):
  - Q01: the 4th upload gets 429 with `Retry-After` ≈ 3,600 s and a clear message;
  - Q02: a second host on the same IP is unaffected;
  - Q03: changing IP (IPv4 and IPv6) does not reset the quota;
  - Q04: archiving does not free a slot;
  - Q05: 6 concurrent uploads from one host → exactly 3 × 201, 3 × 429 and 3 DB rows;
  - Q06: 4 invalid files (415) do not count, then 3 accepted;
  - Q07: no token, a forged `alg:none` token and a tampered token → 401; another host's property → 403;
  - Q08: the quota function is refused for `anon`.
- Run history: notifications 13/13 on the first run, then 14/14 with N14. Quota 8/8 on the first run. **Full suite 185/185.**

**Not tested in the third pass:**
- push notifications (none exist; in-app only);
- real VoiceOver/TalkBack. Screen-reader support was checked through DOM roles, names and states, not with an actual screen reader;
- native devices (BLOCKED, as before);
- payment-rejected and refunded notifications (no function creates those states);
- Reels playback was not clicked through in the UI this pass. The Reels API suite (39) passed, and the Home screen lists playable reels.
- The admin console has no notification UI. Admins receive none by design; they act from the queues.

### Fourth pass (14 December): zero-cost live notifications

**Business requirement:** notifications with no paid API, push provider, SaaS or external service. **Met.** Everything runs on the existing PostgreSQL, Fastify API, mobile/web app and Contabo server. No npm dependency was added, and there is no recurring per-notification cost.

**What was implemented**

| Part | How |
|---|---|
| Persistent records | `public.notifications` remains the source of truth (migrations 0015/0017), with unique `dedupe_key`s per recipient and indexes on `(user_id, created_at)`, unread and dedupe |
| Event generation | Database triggers on the real state changes; the backend is the only source. Notifications never change booking or payment logic: they are written by `after` triggers and add no checks to any business function. |
| New events (`0018`) | host withdraws an offer / declines the traveller's price → traveller; traveller declines an offer / books another stay → host. These go through the existing `POST /v1/offers/:id/status` and accept, so business logic is unchanged. |
| Live signal (`0018`) | `pg_notify('stayhail_live', …)` from triggers on notification insert and read-state change. PostgreSQL delivers it **only after the transaction commits**, so a rolled-back action never produces a live event. |
| Delivery | **Server-Sent Events**, `GET /v1/notifications/stream` (`backend/src/live.ts`): one `LISTEN` connection per API process routes each event to that user's open streams.<br>• The stream starts with `ready` (unread count), sends a heartbeat every 25 s, and closes when the access token expires.<br>• At most 10 streams per account; the oldest is closed.<br>• Streams end cleanly on shutdown.<br>• If the listener's DB connection drops, it reconnects and tells every stream to reload.<br>Because PostgreSQL broadcasts NOTIFY to all listeners, this also works with several API processes. |
| App (`mobile/src/api/live.ts`, `src/features/LiveNotifications.tsx`) | A streamed `fetch` (`expo/fetch` on iOS/Android, browser fetch on web) carries the token in the `Authorization` header, never the URL.<br>• **Reconnect** with backoff (1→30 s); immediately when the device comes back online (web) or the app returns to the foreground (phones).<br>• **Watchdog:** no data for 70 s → reconnect.<br>• **On each event:** badge and list update at once; the booking/offer/request screens showing that record reload; an **on-screen banner** appears (V3 card style, tap to open, Dismiss button, `aria-live="polite"`, auto-hides after 6 s; not shown while the Notifications screen is open).<br>• **On reconnect:** the list reloads, recovering anything missed.<br>• **Polling fallback:** every 30 s while the stream is down (20 s for bookings/offers/requests), 2 min while it is up. |
| Already in place (third pass) | Bell with unread badge (traveller and host), notification centre with timestamps, mark one / mark all read, deep links, loading/empty/error states |
| Docs | `docs/NOTIFICATIONS.md` (architecture, events, security, operations, what works when the app is closed) |

**What happens when the app is closed:** nothing is delivered and the app is not woken. Notifications are stored in PostgreSQL and appear (badge, list, unread markers) the next time the app opens. This is in-app delivery, **not background push**. True background push would need Apple's and Google's push services (APNs/FCM, free to use) and a native build; that is not implemented.

**Bug found and fixed (fourth pass)**

| # | Sev | Bug | Fix | Verified by |
|---|---|---|---|---|
| BUG-23 | MEDIUM | Stopping or restarting the API could take **~70 s**. Idle keep-alive sockets, and sockets a client opened but never used, kept the server open until Fastify's 72 s keep-alive timeout. Docker stops a container after 10 s, so deploys would have ended in a forced kill instead of a clean shutdown. Long-lived streams made this much more likely. | `backend/src/server.ts`: on shutdown, idle sockets close at once and running requests get `SHUTDOWN_GRACE_SECONDS` (8 s) before their connections are closed. Live streams send `bye` and close their socket (`Connection: close`). | `live.test.ts` L10: before the fix, 70,010 ms; after, within the grace period (3 s in the test). Measured in isolation: 15 ms with only a stream open. |

**Tests (fourth pass)**
- New `backend/test/live.test.ts`, **10/10 PASS**, over real HTTP connections to a running server:
  - **L01** no token, `alg:none`, tampered or foreign-key token → 401; a valid token → stream with the correct unread count;
  - **L02** full lifecycle (request, offer, both counters, accept, host confirm, payment reported ×5 at once, admin confirm ×5 at once, cancellation): each event reaches the right user on **both of the traveller's devices**, exactly once; another user gets nothing; no contact data, `user_id` or `dedupe_key` in any event. **Latency** from action response to event: 11–36 ms alone, 23–221 ms during the full parallel suite;
  - **L03** withdrawn, declined by host, declined by traveller and "booked another stay" events (the chosen host is not told "not chosen");
  - **L04** reading on one device updates the other; "mark all" sends one signal and a no-op sends none;
  - **L05** disconnected while an offer arrives → on reconnect, the unread count and list include it;
  - **L06** a rolled-back accept (stale price) sends nothing;
  - **L07** heartbeat, and the stream closes when its token expires;
  - **L08** the per-account cap closes the oldest stream;
  - **L09** the database listener connection is killed → reconnects, streams get `resync`, delivery continues;
  - **L10** shutdown ends streams and does not hang.
- **Run history:**
  - first run 0/10 (my fixture: a second sign-in code within the resend cooldown is not re-sent, so device 2 now gets its session from the same session service);
  - then 8/10. L09 was a test permission problem (the owner role may not signal the app role's connection, so it now uses the app role); L10 found BUG-23;
  - then 9/10, then 10/10.
- **First full regression run: hung** in `qa.test.ts`. Its route sweep calls every route in the source in-process with valid tokens, and the new stream route never ends by design. The sweep now skips that one route in its signed-in pass, with a note; the signed-out pass (401) still covers it, and `live.test.ts` covers the signed-in behaviour. `qa.test.ts` then went 27/27. **Final full run: 195/195.**
- **Browser, mobile web at 375 px, against the dev API (all PASS):**
  - **Traveller:** an offer from the host appeared as a banner ≈0.3 s later and the badge went 3 → 4 without a refresh. The Home request card updated to "1 offer so far".
  - **Banner timing:** in 300 ms when the page is visible (62 fps). In the hidden browser pane the page runs at 2 fps, so animation is slow there; that is the test environment, not the app.
  - **Banner geometry and tap:** inside 375 px, with a 46 px Dismiss target. Tapping a "host withdrew" banner opened that offer, showing "No longer available".
  - **Booking status:** the traveller's booking changed from "Waiting for host to confirm" to "Waiting for payment" **107 ms** after the host confirmed, with no reload (before: up to 20 s polling).
  - **Two tabs:** "Mark all read" in one cleared the other's badge.
  - **Interruption:** with the stream blocked and the API restarted, a new request still reached the host's badge via polling (17 → 18 in 34 s). When unblocked and back online, live delivery resumed: the next banner arrived instantly, badge 19.
  - **App closed:** with the app closed (tab on another site), a request arrived. On reopening: badge 21, the request at the top as unread, and no banner replayed.

**Not tested in the fourth pass:**
- iOS/Android native builds (BLOCKED, no native build tooling). The native path uses `expo/fetch` streaming, foreground reconnect and background pause, and is typechecked only.
- Through Caddy/TLS: Caddy passes `text/event-stream` unbuffered by default, but this was not run here (no Docker).
- **Payment rejection:** no backend action creates it (the trigger is ready). Adding a reject flow would change payment business logic, so it was not done.


### Fifth pass (14 December): local Docker deployment rehearsal

**Docker is not available on this PC. Building and starting the containers is BLOCKED.**
- `docker` is not installed. WSL is not installed, and Windows reports that enabling Hyper-V, the Virtual Machine Platform or WSL requires elevated administrator rights, which this session does not have. Installing Docker Desktop would also need a reboot.
- So no image was built and no container ran here. Everything that does **not** need Docker was rehearsed against the exact production settings instead:
  - the same database setup as `deploy/postgres-init/10-stayhail-roles.sh`;
  - the same migrate command;
  - the production API build (`node dist/index.js`, `NODE_ENV=production`) with the variables `docker-compose.yml` sets;
  - the real `deploy/Caddyfile` in front of it;
  - the admin production build.
- Port 3000 was never used. Nothing was deployed, committed or pushed, and the existing `stayhail` database was not modified.

**Environment notes**
- **Caddy:** v2.11.9, downloaded with your approval from the official GitHub release; its SHA-512 matches the published checksum. It ran from a scratch folder on ports 8080/8443 and installed nothing.
- **Caddyfile:** the rehearsal used a copy with exactly three marked changes:
  - local ports and Caddy's local CA instead of Let's Encrypt (`http_port 8080`, `https_port 8443`, `local_certs`, `skip_install_trust`);
  - `api:4000` → `127.0.0.1:4100`;
  - `admin:3000` → `127.0.0.1:3200`.

  Everything else (headers, body limits, proxying) is your production file verbatim.
- **Domains:** `api.stayhail.localhost` / `admin.stayhail.localhost`. Windows does not resolve these names, so the test clients connected to 127.0.0.1 while sending the real names (TLS SNI and Host), exactly what Caddy sees in production.
- **Avast Web/Mail Shield** on this PC intercepts all local HTTPS and re-signs it with its own certificate. Every HTTPS check therefore ran **through Avast and then Caddy**, with the client accepting Avast's certificate. Avast can only add buffering or delay, so the SSE timings below are a worst case. Caddy's own certificate chain could not be inspected from a client here; production uses Let's Encrypt anyway.
- **Email:** sent over real SMTP to a local test receiver on 127.0.0.1:2525 that stores messages and relays nothing. No real email was sent.

**Results**

| Phase | Check | Result | Evidence |
|---|---|---|---|
| 1 Audit | Git, the four reports, Dockerfiles, Compose, Caddyfile, init/backup/restore scripts, env templates | PASS | Services: postgres, migrate, api, admin, caddy, backup. Only Caddy publishes ports (80/443); `internal` network has no internet. Volumes: `pgdata`, `storage`, `caddy_data`, `caddy_config`, plus a host bind for backups. |
| 1 Audit | Dev-only settings that would break production | PASS with notes | API refuses to start in production without SMTP, HTTPS `PUBLIC_API_URL` and explicit CORS (verified at startup). `mobile/.env` points at `http://localhost:4000`; it must be set per build profile (already a known MEDIUM). The **mobile web app is not part of the production Compose** (not served). |
| 1 Audit | Secrets kept out of git | **FAIL → fixed (BUG-24)** | `deploy/.env`, the server's file with every production secret, was **not git-ignored** (only backend/admin/mobile ignore their own `.env`). Added `deploy/.gitignore` (`.env`, `.env.*`, `!.env.example`). Verified with `git check-ignore`. No secret-like files are tracked. |
| 2 Backup | Backup before any migration | PASS | `stayhail-local-20261214T175537Z.dump` (758,850 bytes, SHA-256 `394860a0…a8942831`), roles without passwords (`…-globals-….sql`), and media `stayhail-local-storage-20261214T175537Z.tar.gz` (12.2 MB, 162 files), in `C:\Users\Administrator\Pictures\stayhail-backups\` (outside the repo and any Docker volume). |
| 2 Backup | Backup readable and complete | PASS | `pg_restore --list`: 501 entries, 32 table-data sections. Restored into a **new** database `stayhail_restore_check`: all 32 tables and 6,957 rows identical; indexes (78), constraints (132), triggers (14), RLS tables (26), policies (64) and functions (99) identical. |
| 3 Docker | Build and start postgres, migrate, api, admin, caddy, backup; volumes, health checks, restart policies | **BLOCKED** | No Docker. Reviewed instead: each service has `restart: unless-stopped` (migrate: `no`); `migrate` waits for a healthy postgres and `api` waits for `migrate` to complete successfully; images run as the non-root `node` user; the API image has a health check; no database port is published. |
| 4 Migrations | Fresh database (same steps as the Docker init script) + `node dist/cli/migrate.js` as `stayhail_owner` | PASS | 19 migrations applied, including `0015`–`0018`. A second run printed "database is up to date" and exited 0. |
| 4 Migrations | Fresh schema equals the existing schema | PASS | Full `pg_dump --schema-only` of both: 5,627 lines each, **no differences**. Checksums of 0015–0018 match the existing database. |
| 4 Migrations | Whole suite against the fresh database | PASS | **195/195** in 51 s, with media in a separate folder. |
| 5 App | Full journey over HTTPS through Caddy to the production-mode API | PASS, **36/36** | Covered: email OTP request and verify; refresh rotation; logout revokes; host profile, ID upload, listing with photo; admin login via the `grant-admin` CLI, user list, verification approvals; Reel upload → FFmpeg → moderation → playback; request, offer, counters both ways, accept, host confirm, payment reported, admin confirms, traveller sees "confirmed". |
| 5 Notifications | Live SSE through Caddy | PASS | 4 streams (2 traveller devices, host, outsider): `text/event-stream`, `x-accel-buffering: no`. Each of 8 events reached every intended device **20–92 ms** after the request was sent, before the action's own HTTP response returned. No duplicates; the outsider received nothing. |
| 5 Notifications | Unread counts, mark read across devices, other users | PASS | Unread 5 → 4; the second device got the `read` signal; another user marking the notification → 404 and it is absent from their list. |
| 5 Notifications | API restart behind Caddy | PASS | Killed the API process (crash-style; graceful SIGTERM cannot be sent on Windows, and is covered by `live.test.ts` L10). The open stream ended. After restart, a request created while the host was disconnected was in the host's `ready` count (5 → 6) and at the top of the list. |
| 5 Notifications | Banners and polling fallback in the app UI | NOT RE-TESTED through Caddy | Verified in the browser in the fourth pass (dev stack). The browser could not use Caddy's local CA here (untrusted CA plus Avast interception). |
| 5 Privacy | Contact only when confirmed; payloads | PASS | Contact 403 when accepted and when payment reported, 200 for both parties when confirmed; an outsider got 404. No phone, address, payment reference, `user_id` or `dedupe_key` in any live payload. |
| 6 SMTP | Delivery over SMTP, sender, format | PASS (local receiver) | `From: StayHail <no-reply@stayhail.example>` (= `MAIL_FROM`), subject "Your StayHail sign-in code", `text/plain; charset=utf-8`, quoted-printable, code on its own line, expiry stated, no HTML or tracking. |
| 6 SMTP | Failure handling | PASS | Mail server stopped: `POST /auth/otp` → **503** `email_unavailable` ("We could not send the email right now…"), no SMTP detail exposed; the cause is in the server log only. At startup the API logs an SMTP check failure and keeps running. |
| 6 SMTP | OTP rate limiting | PASS | A 6th OTP request from one IP within a minute got **429** (5/min per IP, through Caddy with `TRUST_PROXY`); the API log shows three. |
| 6 SMTP | **Real delivery via Brevo (or another provider)** | **NOT TESTED** | No SMTP credentials exist here, and none were invented. Setup is below. |
| 7 Media | Upload, FFmpeg, thumbnail, playback, Range | PASS | 667 KB test video through Caddy (40 MB limit on that path). Processed by the production worker in 1.6–7.5 s. Video 200 (`video/mp4`), Range `bytes=0-1023` → 206 with `Content-Range`, out-of-range → 416. Thumbnail 200 `image/jpeg`. Public URLs use the HTTPS API origin. |
| 7 Media | Persistence after restart | PASS (process); **BLOCKED** (Docker volume) | After the API restart, the same 594,872-byte video and its thumbnail were served again with Range. Persistence across container recreation depends on the `storage` volume, which could not be run here. |
| 7 Media | Isolation | PASS | Reels are 404 until processed and approved (journey and Reels suites). Verification documents are reachable only through signed links (A14). The rehearsal used its own storage folder. |
| 8 Backup/restore | Second backup from the rehearsal ("Docker") database, restored into a separate database | PASS | `stayhail-rehearsal-20261214T180735Z.dump` (298,688 bytes) + `stayhail-rehearsal-storage-20261214T180735Z.tar.gz` (2.5 MB). Restored into **new** DB `stayhail_rehearsal_restore`: all 32 tables and 727 rows identical; schema objects identical. Media archive extracted and compared: identical. |
| 9 Security | HTTPS, redirect, headers | PASS | `http://…:8080` → **308** to HTTPS. API: HSTS 1 year + subdomains, `nosniff`, Referrer-Policy, no `Server` header, `X-Frame-Options: SAMEORIGIN`. Admin: same, plus `X-Frame-Options: DENY` and Permissions-Policy. |
| 9 Security | Admin Content-Security-Policy | **FAIL (open, MEDIUM)** | No CSP on the admin domain (known since the first audit). |
| 9 Security | CORS, body limits | PASS | Admin origin allowed; `https://evil.example` gets no `Access-Control-Allow-Origin`. 13 MB to a non-upload path → 413 at Caddy. |
| 9 Security | Admin bundle | PASS | The production build contains the HTTPS API URL and no `localhost`. |
| 9 Security | JWT and DB exposure | PASS | Secrets must be ≥ 32 characters and differ (checked at startup); `alg:none`, expired and wrong-audience tokens rejected (suite). Compose publishes no PostgreSQL port. |

**Bug found and fixed (fifth pass)**

| # | Sev | Bug | Fix | Verified by |
|---|---|---|---|---|
| BUG-24 | MEDIUM | `deploy/.env`, which holds every production secret on the server (database passwords, JWT/OTP secrets, SMTP password), was not ignored by git. A `git add -A` / `git commit -a` on the VPS or here would publish it. | New `deploy/.gitignore`: `.env`, `.env.*`, `!.env.example` | `git check-ignore -v deploy/.env` → ignored; `deploy/.env.example` still tracked |

**Security observations (not fixed, for your decision)**

| Sev | Observation | Recommendation |
|---|---|---|
| ~~MEDIUM~~ RESOLVED (6th pass) | No admin CSP (above) | Add it in the `{$ADMIN_DOMAIN}` block once tested against the production build. |
| ~~MEDIUM~~ RESOLVED (6th pass) | Backups stay on the same VPS (`/opt/stayhail/backups`). A disk or provider failure loses data and backups together. | Copy them off the server daily (any storage you own, e.g. a second Contabo storage box). |
| ~~LOW~~ RESOLVED (6th pass) | `caddy` waits for `api`/`admin` to *start*, not to be *healthy*. For a few seconds after `up`, requests may get 502. | Optional: `depends_on: api: { condition: service_healthy }`. |
| ~~LOW~~ RESOLVED (6th pass) | `admin` has no health check, and its process is started through `npx`; whether SIGTERM reaches Next promptly was not verified. | Optional: `CMD ["node_modules/.bin/next", "start", "-p", "3000"]` plus a health check. |
| LOW | Rate limits are per API process (in memory). | Fine with one API container; revisit if you scale out. |

**Real SMTP setup (not tested; do this on staging)**
1. Create a free Brevo account and verify the sender domain (add Brevo's SPF and DKIM DNS records; add a DMARC record).
2. Brevo → SMTP & API → SMTP: note the login, and create an SMTP key.
3. In `deploy/.env` on the server only:
   - `SMTP_HOST=smtp-relay.brevo.com`
   - `SMTP_PORT=587`
   - `SMTP_SECURE=false` (STARTTLS)
   - `SMTP_USER=<login>`
   - `SMTP_PASS=<SMTP key>`
   - `MAIL_FROM="StayHail <no-reply@your-domain>"`, using the verified domain.
4. Run `docker compose up -d api` and check `docker compose logs api` for "SMTP connection check failed". If it appears, check the outbound port: 587 is normally open on Contabo, while port 25 is not used.
5. Sign in with a real mailbox: the code should arrive within a minute and land outside spam, and the sender should match `MAIL_FROM`.

**Restore commands**
- **Local backup** (only after stopping the API, and only when you choose to; it replaces the database). Using `%LOCALAPPDATA%\StayHail\pgsql\bin\pg_restore.exe` as the `postgres` user:

  ```
  pg_restore --clean --if-exists --single-transaction -d stayhail C:\Users\Administrator\Pictures\stayhail-backups\stayhail-local-20261214T175537Z.dump
  ```

  Then extract the media archive into `backend\storage-data`.
- **Safe check without replacing anything:** restore into a new database (`createdb -O stayhail_owner <name>`, then `pg_restore -d <name> <dump>`). This is what was done here.
- **Server:** `deploy/scripts/restore.sh <dump> [<storage tar.gz>]`. It asks you to type the database name, stops the API, restores in a single transaction and restarts the API.

**Left in place (isolated, nothing deleted):**
- the databases `stayhail_restore_check`, `stayhail_rehearsal` and `stayhail_rehearsal_restore` on the local PostgreSQL;
- the backup files.

They don't affect `stayhail`. Dropping them needs your OK.

---
### Sixth pass (15 December): final staging readiness hardening

No deployment, commit, push or deletion. No dependency was installed or upgraded. Port 3000 was not touched.
The admin container's health check uses port 3000 *inside its own container*, not on this PC.

**1. Admin Content-Security-Policy: FAIL (open, MEDIUM) → FIXED**

- **What the admin actually loads:** all 14 routes are static, and Next inlines about 4 bootstrap
  scripts per page. Data, images and video come only from the API origin. There are no third-party
  scripts, fonts or CDNs.
- **Why hashes, not nonces:** a nonce would force every page to render per request, which this app's
  static/PPR build does not allow. Instead, `admin/scripts/csp-hashes.mjs` (runs as `postbuild`) hashes
  every inline script in the built pages: 60 hashes from 15 pages.
- **Where it is set:** `admin/proxy.ts` sends the policy in production.

  | Directive | Value |
  |---|---|
  | `default-src` | `'self'` |
  | `script-src` | `'self'` + hashes (**no `unsafe-inline`, no `unsafe-eval`**) |
  | `connect-src` / `img-src` / `media-src` | `'self'` + the API origin (+ `data:`/`blob:` for images and media) |
  | `object-src`, `frame-src` | `'none'` |
  | `frame-ancestors` | `'none'` |
  | `base-uri`, `form-action` | `'self'` |
  | `upgrade-insecure-requests` | when the API is https |

- **Fails closed:** if the hash file is missing, every inline script is blocked and an error is logged.
  The Docker build also stops when the hash file is missing or empty.
- **Remaining exception:** `style-src 'unsafe-inline'`. React's server-rendered `style={…}` attributes
  need it. Its risk is CSS-only: no script can run through it.
- **Tested** (production build, real API in production mode, browser):
  - email-code sign-in;
  - every route (overview, verification, reels, published reels, requests, bookings, users, support,
    analytics, audit, configuration, `/`, 404) loads and hydrates with no CSP violation;
  - a reel video plays;
  - client-side navigation and sign-out work.

  **Negative control:** an injected inline script did **not** run, and requests to a foreign host were
  blocked.
- **Behind the real Caddyfile:** CSP, HSTS, nosniff and frame-deny are all present.
- **After the final rebuild** (normal settings): CSP with 60 hashes on `/login` and `/overview`; none on
  static files.
- **Note:** if `REELS_PUBLIC_BASE_URL` is ever set to a different origin (a CDN), add it to `img-src` and
  `media-src`. By default it equals the API origin.

**2. Docker startup, health and shutdown: LOW (open) → FIXED**

`deploy/docker-compose.yml` keeps the architecture: postgres, migrate, api, admin, caddy, backup.

| Service | Health check | Start condition | Shutdown |
|---|---|---|---|
| postgres | `pg_isready` over TCP, so the temporary init server is never reported healthy | – | 30 s grace |
| migrate | – | postgres **healthy** | – |
| api | `GET /health` (runs `select 1`) | migrate **completed successfully** | `init: true` + 20 s grace (the API drains live streams first) |
| admin | `GET /login` | – | `init: true`; started with `node …/next start` instead of `npx`, so SIGTERM reaches Next |
| caddy | – | api **healthy** and admin **healthy** | – |
| backup | – | postgres **healthy** | – |

Only Caddy publishes ports (80/443). PostgreSQL, the API and the admin are on the internal network only.
The API and admin images run as the non-root `node` user.

**Caddy when the API is down:**
- it retries for 10 s (`lb_try_duration`), so a restart is invisible to a request in flight. Tested: a
  request made during an API restart got **200 after 6.8 s**;
- after that it answers a clean **503 JSON** `service_unavailable` with `Retry-After: 10`, and the
  security headers are kept (HSTS and nosniff were missing on error responses; **fixed**). Tested: 503
  after 10.3 s;
- the admin stays up while the API is down. The admin site has the same 503 handling.

`caddy validate`: **Valid configuration**, both production and rehearsal Caddyfiles.

**Compose:**
- Structural check: all `depends_on` targets exist and the start order resolves to postgres → migrate →
  api → admin → caddy → backup.
- Every `${VAR}` used is in `deploy/.env.example`.
- `docker compose config` and a real `up` are **BLOCKED**: no Docker on this PC.

**3. Mobile release configuration: FAIL (open, MEDIUM) → FIXED**

- `mobile/app.config.ts` (new) applies only to production release builds (`eas build --profile production`
  or `APP_ENV=production`). Tested with `npx expo config`:

  | Check | Development | Production + `https://api.example.com` | Production + `http://localhost:4000` |
  |---|---|---|---|
  | iOS App Transport Security | Expo default (`localhost` exception) | `NSAllowsArbitraryLoads: false`, no exceptions | – |
  | Android `SYSTEM_ALERT_WINDOW`, `READ/WRITE_EXTERNAL_STORAGE` | present | **removed** (`tools:node="remove"` in the manifest) | – |
  | Kept | – | `INTERNET`, `CAMERA`, `RECORD_AUDIO` (hosts film videos with sound), `VIBRATE` | – |
  | Build | – | – | **refused**: config exits 1 with "Release build needs EXPO_PUBLIC_API_URL=https://api.…" |

- `mobile/eas.json` (new):
  - profiles: development, preview (APK), production (AAB);
  - each profile has its own EAS environment, where the production API URL lives;
  - `appVersionSource: remote` with `autoIncrement` for build numbers.
- `app.json`:
  - `ios.buildNumber` "1" and `android.versionCode` 1 added;
  - camera and microphone prompts now explain why ("Film a short video of your place for travellers.");
  - package ID unchanged: `com.stayhail.app`.
- `mobile/.env` (localhost) is git-ignored, so it is never uploaded to EAS.
- Docs: `mobile/RELEASE.md`.
- **No APK, AAB or iOS build was created.**

**4. Backups: MEDIUM (open) → FIXED in the repo; the off-server schedule is yours to switch on**

- `deploy/scripts/backup-loop.sh`:
  - every dump is checked before it is kept: it is readable, and the migration history, users,
    bookings, payments and notifications are present;
  - every media archive is checked;
  - `.sha256` checksums are written;
  - `status/last-run.txt` is recorded;
  - retention never deletes the newest `BACKUP_KEEP_MIN` (7) sets;
  - files are readable by root and the deploy group only;
  - `BACKUP_RUN_ONCE=1` runs a manual backup.
- `deploy/scripts/verify-backup.sh` (new): a weekly restore test into a **new temporary database**,
  compared with the live one, then removed. Only the database it created is removed.
- `deploy/scripts/Pull-StayHailBackups.ps1` (new): an off-server copy on your PC.
  - **Pull** over SSH, so the server cannot reach your copies.
  - Downloads only new files and verifies each checksum.
  - Never overwrites or mirrors deletions.
  - Marks copies read-only.
  - Has its own retention.
- `docs/BACKUPS.md` (new): VPS copy vs off-server copy, scheduling, restore.
- **Tested locally** (rehearsal database and scratch folders only):

  | Test | Result |
  |---|---|
  | Backup run | dump 501 entries, verified; archive verified; checksums `OK` |
  | Weekly restore test | 32/32 tables, 19/19 migrations, temporary database removed. The four existing databases were unchanged afterwards. |
  | Failure | an archive failure and an unreachable database were each marked `failed`; nothing older was deleted |
  | Retention | 5 expired sets removed, newest 7 kept; a failed run deleted nothing |
  | Pull script | 6 files copied, verified and marked read-only; rerun copied 0; a tampered file was rejected (exit 1); local retention kept the minimum |

- **NOT TESTED:** the pull script over a real SSH connection (no server yet); the backup container under
  Docker.

**5. SMTP (Brevo) readiness: hardened**

- **New settings** (in both `.env.example` files and compose; no credentials anywhere in git):
  - `SMTP_REQUIRE_TLS`: defaults to on in production;
  - `SMTP_TIMEOUT_SECONDS` (15).
- **Production now refuses to start** when:
  - `MAIL_FROM` is on `localhost` or `example.*`, or is not an email address;
  - `SMTP_USER` is set without `SMTP_PASS`.

  These add to the existing checks: SMTP transport and `SMTP_HOST` are required.
- **Tested** (production build):

  | Scenario | Result |
  |---|---|
  | Example sender address | API exited 1 with the `MAIL_FROM` message |
  | TLS required, server without STARTTLS | OTP request → **503 `email_unavailable`** in 91 ms; nothing sent unencrypted; reason logged server-side only |
  | Server accepts the connection but never answers (5 s timeout) | API still starts and logs the SMTP warning; OTP → **503 after 5.1 s**. Before this change, Nodemailer's own defaults applied (up to 2 min) |

- The 5-per-minute OTP limit and the code-attempt limits are unchanged and covered by the suites.
- Docs: `docs/EMAIL.md` (Brevo setup, DNS, verification steps).
- **NOT TESTED:** real delivery through Brevo. No credentials exist here, and no real email was sent.

**6. Security review** (reviewed in code and config; ✔ = verified in this or an earlier pass)

| Area | Finding |
|---|---|
| JWT ✔ | HS256, 15-minute access tokens. Production refuses to start if `JWT_SECRET` equals `OTP_SECRET`. |
| Refresh tokens ✔ | Random tokens stored only as SHA-256 hashes, 30 days. Rotated on every use; re-using an old token revokes the whole family. Sign-out revokes the family; suspension revokes all. |
| CORS ✔ | Explicit origins required in production (`*` refused). Unknown origins refused. |
| CSP / headers ✔ | Admin CSP (new). Caddy adds HSTS, nosniff, frame-deny, Referrer-Policy and Permissions-Policy, now also on error pages. The API sends helmet headers. |
| Env / git ✔ | Only `*.env.example` tracked; `deploy/.env` ignored. No secrets in the admin or mobile bundles (re-scanned). |
| Ports ✔ | Only Caddy (80/443) is exposed. PostgreSQL is not published. |
| Media ✔ | ID documents are private, served via 5-minute signed links. Property photos are public. Reels use 10-minute signed links. Uploads: type allow-list, size limits, random names, 30/min limit. |
| Database ✔ | The API connects as a non-owner role; migrations run as the owner; row-level security applies (earlier passes). |
| Rate limits ✔ | Global 300/min per IP plus stricter auth, OTP, file and upload limits. Kept in process memory: fine for one API container. |
| Containers ✔ | API and admin run as the non-root `node` user; `init` added for signal handling. |

No security control was weakened.

**Regression (sixth pass, after all changes)**

| Check | Result |
|---|---|
| Backend `tsc` | PASS |
| Backend tests | **PASS 195/195** (0 fail, 0 skipped, 136 s) |
| HTTPS journey through the updated Caddyfile + hardened API (production mode, rehearsal DB) | **PASS 36/36** (booking, privacy, live notifications 30–143 ms, reels, headers) |
| Admin `tsc` / `eslint` | PASS / PASS. One warning in the new `proxy.ts` was fixed. |
| Admin `next build` + CSP postbuild | PASS: 14 static routes + Proxy, 60 hashes; rebuilt with normal settings, no rehearsal URL left |
| Mobile `tsc` | PASS |
| Mobile `expo lint` | 31 errors, the same known baseline (LOW); none in the new files |
| Mobile web export | PASS: 113 files; no secret names, DB URLs or private keys |
| Caddyfile validate | PASS |
| Compose structure | PASS. `docker compose config` / `up` **BLOCKED** (no Docker). |
| Native APK / AAB / iOS build | **NOT TESTED** (not authorized) |
| Real email delivery | **NOT TESTED** (no credentials) |

---

## 1. Inventory

### Backend
- **109 HTTP endpoints.** A test (`qa.test.ts`) parses the source and checks that every route is really registered:
  - auth: 15
  - storage/files: 4
  - app `/me` and `/v1`: 51
  - admin: 27
  - reels: 12
- **Database:**
  - 49 functions, 32 of them SECURITY DEFINER business-rule functions such as `accept_offer`, `host_confirm_booking`, `confirm_payment` and `mark_payout_paid`;
  - 6 triggers;
  - 77 RLS policies;
  - 15 migration files.
- **Authentication:**
  - Argon2id passwords;
  - HMAC-hashed one-time codes with a 15-minute life, a 5-attempt cap, a 30-second resend window and an hourly cap;
  - rotating refresh tokens with reuse detection;
  - HS256 JWTs (15-minute access tokens);
  - lockout after 5 failed logins.
- **Uploads:**
  - property photos (public);
  - verification documents (private, served via signed links);
  - Reels: streamed to a temp file, MP4 signature check, ffprobe validation, then transcoding.
- **Background work:** the Reels worker (FFmpeg transcode, thumbnail, retry, stuck-job recovery).
- **Notifications:** an in-app notifications table. Email goes through SMTP, or the console in development.

### Mobile app (Expo Router, `mobile/src/app`)
- 36 screens:
  - welcome and code sign-in;
  - traveller tabs (home, explore, trips, profile);
  - a 6-step request wizard;
  - requests: compare, offers, offer detail, accept;
  - property, reels, booking detail;
  - host tabs (home, requests, bookings, places, videos);
  - host request and offer, offer-sent, host booking, payments, host profile;
  - host setup: 3 steps;
  - new video.
- 11 React Query mutations; all form submit buttons use a `loading`/disabled state.
- Loading, error ("That didn't load" with Try again) and empty states come from shared components (`src/ui/Feedback.tsx`).

### Admin console (`admin/app/(console)`)
- 11 pages plus login: overview, verification, reels moderation, all reels, requests, bookings & payments, users, support, analytics, configuration, audit logs.
- Tables have status filters, search and cursor paging.
- Actions:
  - approve or reject verification;
  - approve, reject, archive or reprocess reels;
  - confirm payment; mark payout paid;
  - suspend or restore users;
  - support status and notes;
  - configuration edits.

---

## 2. Screens tested

| Area | How | Result |
|---|---|---|
| Mobile: 25 routes covering every screen type (detail screens use real records) | Automated DOM sweep at 9 widths (overflow, off-screen text, tap targets < 24 px, unnamed buttons, broken images, unexpected redirects, error states) | See section 16 |
| Admin: 11 console pages | Same sweep at 9 widths, plus unlabeled inputs | PASS after 2 fixes (section 16) |
| Reels feed | Real wheel swipe: the active video plays and the one swiped away pauses; also swipe back | PASS |
| Reels and other deep links | Opened directly, then tapped Back | FAIL→FIXED (BUG-08) |
| Trips with the API unreachable | Error state, Try again, recovery | PASS |
| Host Videos → New (web) | Duration detection on web (previous phase) | FAIL→FIXED earlier, re-verified |
| App start while the API rate-limits | Session kept, app signs in once the limit clears | FAIL→FIXED (BUG-04) |
| Three app instances starting at once with an expiring token | Session survives | FAIL→FIXED (BUG-03) |
| Signed-out deep link to a private screen | Goes to sign-in | FAIL→FIXED (BUG-14) |

**Journeys:**
- The traveller (26-step), host (18-step) and admin (16-step) journeys were run end to end at the **API level against the real database** with separate accounts. The e2e suite covers:
  - register → verify → login → roles → profile;
  - request → match → offer → counter → chat → accept;
  - host confirm → report payment → admin confirm → payout → contact unlock;
  - review → support → notifications → logout → refresh revoked → protected routes refused.
- `qa.test.ts` repeats the booking lifecycle under concurrency.
- In the UI, the request wizard, offers, booking, Reels upload/moderation/playback and admin approval flows were clicked through in the previous two phases.
- **Second pass:** `journeys.test.ts` runs each of the 60 journey steps as its own test, with field checks against the app mappers.
- **Second pass, UI click-through of the traveller journey** (mobile web, 375 × 812, new account `qa-ui-traveller-1214@test.stayhail.local`). The host and admin sides were driven through the real API and the admin console UI.

  | Step | Result |
  |---|---|
  | Sign in by email code (code read from the dev console mail), auto-submit on 6 digits | PASS |
  | Request wizard: city → dates (21–24 Dec) → guests → guest house → budget Rs 8,000 + Wi-Fi → review → send | PASS; selection state not exposed to screen readers on web, FAIL→FIXED (BUG-18) |
  | Host sees the match and is notified; sends an offer (API) | PASS |
  | Request screen shows the offer without reload (20 s poll) | PASS |
  | Offers list and offer detail: Rs 7,800 × 3 = 23,400 + 5% fee 1,170 = **Rs 24,570**; contact and address locked | PASS |
  | Accept → booking B6672B7E "Waiting for host to confirm" | PASS |
  | Host confirms (API) → traveller screen updates | **FAIL→FIXED (BUG-17)**: the screen never refreshed; now updates within 20 s |
  | Report payment reference | PASS; contact still locked |
  | Admin console: Bookings → Check payment → tick → Confirm payment (host payout Rs 21,060 = 23,400 − 10%) | PASS |
  | Traveller screen flips to **Confirmed** (7 s, no reload); host phone, email, address appear only now | PASS |
  | Trips → Bookings shows "Confirmed · in 7 days"; Requests shows "Booked" | PASS |
  | Sign out → `/trips` redirects to `/welcome`, session removed | PASS |

- Not clicked through in the UI this pass: the host app and the admin journey screens other than bookings (covered at API level by `journeys.test.ts` and by the earlier phases' UI runs).

---

## 3. Endpoints tested

All **109** endpoints were exercised by `qa.test.ts`:

| Check | Result |
|---|---|
| No session: protected routes → 401; public routes never 5xx | PASS (phone OTP intentionally answers `501 sms_not_configured`) |
| Expired / `alg=none` / wrong-audience tokens on every route | PASS (401) |
| Signed-in sweep (traveller, host, admin tokens), per route: random UUID, `not-a-uuid`, SQL-like id, empty body, garbage body, malformed JSON, `[]` body | PASS: no 5xx, no stack traces, SQL, paths or secret names in any response; no success on a nonexistent record (except idempotent un-like/un-save) |
| Every `/admin/*` route for traveller and host tokens | FAIL→FIXED (BUG-05); now 403 everywhere |
| Pagination (`limit` 0 / 21 / -1 / abc, bad cursor) | PASS (400) |
| Cross-user reads and actions on requests, offers, properties, private documents, bookings | PASS (403/404) |
| Price validation (0, -1, 'abc', 1e13, null) | PASS (400) |
| Concurrency: accept, confirm, report payment, confirm payment, payout, refresh, likes, saves | PASS (see sections 12 and 14) |

---

## 4–6. Automated test counts

| Suite | Tests | Passed | Failed |
|---|---|---|---|
| `backend/test/e2e.test.ts` (existing, +1 assertion block) | 34 | 34 | 0 |
| `backend/test/reels.test.ts` (existing) | 39 | 39 | 0 |
| `backend/test/qa.test.ts` (**new**) | 27 | 27 | 0 |
| `backend/test/journeys.test.ts` (**new, second pass**) | 63 | 63 | 0 |
| `backend/test/notifications.test.ts` (**new, third pass**) | 14 | 14 | 0 |
| `backend/test/quota.test.ts` (**new, third pass**) | 8 | 8 | 0 |
| `backend/test/live.test.ts` (**new, fourth pass**) | 10 | 10 | 0 |
| **Total** | **195** | **195** | **0** |

**Run history (nothing hidden):**
1. First `qa.test.ts` run: 21/27. The 6 failures were 3 real bugs plus 3 wrong test expectations; each is explained below.
2. First full run: 98/100. One was a test-timing issue with parallel suites; the other was an intermittent pool timeout, now a 503 (BUG-12).
3. Next full run: 99/100.
4. Since then: **five** full runs at 100/100.
5. Second pass: baseline 100/100. Then `journeys.test.ts` runs went 50/60 (triage in the summary), 60/60, 61/61, 61/62, 62/62 and 63/63. The 61/62 failure was my test expecting 204 from reel archive, which returns 200. Final full run: **163/163** (section 19).
6. Third pass: notifications 13/13 (first run), then 14/14 with N14; quota 8/8 (first run). Final full run: **185/185** in 107 s.
7. Fourth pass: `live.test.ts` 0/10 → 8/10 → 9/10 → 10/10 (triage in "Fourth pass"); first full run hung in `qa.test.ts` (sweep vs. the stream route), fixed in the test; final full run **195/195** in 110 s.

**Test expectations corrected (with reasons):**
- `/me/profile` for a user with no profile returns `200 null` (leaks nothing), not 404.
- An open offer's status is `sent`, not `pending`.
- Un-like/un-save on a missing reel is an idempotent no-op.
- Phone OTP is intentionally unavailable and returns 501.

**Not available:**
- The mobile app and admin console have **no unit or component test framework.** Client changes were verified in the browser and by type checking. NOT TESTED as automated tests.
- No Detox/Playwright E2E suite exists.

---

## 7–8. Bugs found and fixed (this phase)

Every fix followed the same steps: reproduce → record the cause → fix → targeted test → related tests → re-verify the workflow.

| # | Sev | Bug | Cause | Fix | Verified by |
|---|---|---|---|---|---|
| BUG-01 | HIGH | A suspended user could keep using the app: accept offers, counter, message, edit profile, upload. Their sessions stayed valid. | Suspension was enforced only in a few DB functions (request creation, offer submission, reel publishing) | `requireAuth` (`backend/src/server.ts`) refuses every write by a suspended account with `403 account_suspended`. Exceptions: support cases and marking notifications read. Reads still work. Suspending also revokes all refresh tokens (`backend/src/routes/admin.ts`). | `qa.test.ts` §5 (3 tests): traveller, host and admin suspension, and restore |
| BUG-02 | HIGH (carried) | Exact property address readable by travellers before confirmation (found in the previous audit, rated CRITICAL there) | Row-level security exposes the offered property row | `/v1/properties/:id` hides `address` from non-owners | e2e plus `qa.test.ts` §4, re-checked in every booking state |
| BUG-03 | HIGH | Mobile web: with two tabs open, a token refresh signed the user out everywhere | Each tab kept the session in memory. One tab rotated the refresh token, and the other later presented the old one; the API treats that as token theft and revokes the whole session family. Two tabs refreshing at the same moment had the same effect. | `mobile/src/api/client.ts`: refreshes run one at a time across tabs (Web Locks API); the stored session is re-read inside the lock; storage events keep tabs in step. Same lock added to `admin/lib/api/client.ts`. | Browser: 3 app instances started at once with an expiring token → exactly one rotation, all stayed signed in (DB shows one revoked, one live token). The API log shows no further cross-tab 401 bursts after the fix. |
| BUG-04 | HIGH | Mobile: any failure of the start-up session check (rate limit, outage, flaky network) deleted the stored session, signing the user out (on web, in every tab) | `AuthProvider` treated every error from `api.me()` as "signed out" | Only a 401 ends the session; anything else retries with backoff (1–15 s) while the start screen shows. Admin console: the same retry instead of showing the login page. | Browser: exhausted the API's per-IP limit, started the app → seven 429s, session kept, signed in automatically once the window cleared (56 s) |
| BUG-05 | MEDIUM | `/admin/analytics`, `/admin/verification` and `PATCH /admin/support/:id` answered non-admins with 400 validation errors (revealing parameter names) instead of 403 | Input was validated before the admin check | Admin check moved into the `/admin` preHandler, before validation | `qa.test.ts` §1 |
| BUG-06 | MEDIUM | Database outage → `500 internal_error`; `/health` → 500 (load balancers and clients cannot tell a temporary outage from a bug) | No mapping for connection errors | Connection/pool errors (ECONNREFUSED, 57P0x, 08xxx, pool timeout …) → `503 service_unavailable` with `Retry-After: 10` (`backend/src/errors.ts`) | Pointed the API at a dead DB port: `/health`, feed, OTP and login → 503 in ≤ 61 ms, process stays up |
| BUG-07 | MEDIUM | SMTP failure while sending a code → generic 500 | Mail errors not handled | `sendMail` logs the cause and returns `503 email_unavailable` with a "try again in a few minutes" message (`backend/src/mail.ts`) | Dead SMTP port → 503 `email_unavailable`, no SMTP detail leaked |
| BUG-08 | MEDIUM | Back button on Reels, property, offer, offer-accept, booking and code screens did nothing on a deep link or after a reload (dev error "GO_BACK was not handled") | `router.back()` with no history | `canGoBack() ? back() : replace(<sensible screen>)`, the same pattern `src/ui/Layout.tsx` already used | Browser: open `/reels` directly → Back → no error, navigates |
| BUG-09 | MEDIUM | Interrupted Reels upload test showed a temp file could linger while another upload was running | Test timing, not a leak: the file is removed once the request closes | Test now waits up to 20 s for cleanup; no leftover in 5 runs | `qa.test.ts` §6 |
| BUG-10 | LOW | Admin overview, analytics and configuration overflowed by 36 px at 320 px | `.adm-grid` used `minmax(340px, 1fr)` | `minmax(min(340px, 100%), 1fr)` (`admin/styles/stayhail.css`); no visual change at ≥ 372 px | Admin sweep at 9 widths |
| BUG-11 | LOW | Configuration: cancellation-policy textarea had no accessible name | Missing label | `aria-label` added | Admin sweep |
| BUG-12 | LOW | Under heavy parallel load, a DB pool connect timeout (5 s) surfaced as 500 | Same as BUG-06 | Now a retryable 503 | 4 consecutive full runs at 100/100 |
| BUG-14 | MEDIUM | Signed out, a deep link to a private standalone screen (booking detail, host booking, payments, request wizard, …) showed "That didn't load / Authentication required / Try again", a dead end with no way to sign in | Only the tab groups redirected signed-out users | Root layout `SignedOutGuard` (`mobile/src/app/_layout.tsx`) sends signed-out visitors on any non-public route to `/welcome`; welcome, code and Reels stay public | Browser: signed out, booking/host-booking/payments → `/welcome`, `/reels` stays; signed in, all four screens load normally |
| BUG-13 | LOW | `/me/profile` for a user with no profile row returns `200 null` | By design; nothing leaks | No change (test corrected) | `qa.test.ts` §2 |
| BUG-15 | MEDIUM | (2nd pass) A server or network that stalls (connection open, no answer) left every screen spinning forever in both apps | Neither `fetch` had a timeout. On mobile, React Query also retried twice, so even with a timeout the error came only after 90 s. | `mobile/src/api/client.ts`: every request is aborted after 30 s (uploads 5 min) → "StayHail is taking too long to respond" (`code: 'timeout'`); refresh calls too. `admin/lib/api/client.ts`: same via `AbortSignal.timeout(30 s)`, plus a friendly "can't reach" error instead of a raw `TypeError`. Timeouts are not retried (`mobile/src/app/_layout.tsx`, `admin/app/providers.tsx`). | Browser: every API call made to hang. Mobile Trips showed the error at **94 s** before the retry change, **30 s** after; admin Support at 32 s. Try again → recovered, session kept. |
| BUG-16 | LOW | (2nd pass) While the start-up session check retried (API down or stalled), both apps showed only a spinner, with no explanation | No state for "retrying" | `AuthProvider` (mobile) and `lib/auth.tsx` (admin) expose `reconnecting`; the start screen / console shell shows "Can't reach StayHail right now. Retrying…". The session is kept as before. | Browser: admin with the API stalled → message shown; released → console loads. Mobile start during a real 429 burst → message shown → signed in to `/home` once clear. |
| BUG-17 | MEDIUM | (2nd pass) Booking screen never updated while waiting: after the host confirmed, the traveller still saw "Waiting for host to confirm" (40 s+, indefinitely) until leaving the screen, and so would not know to pay or see the unlocked contact | `useBooking` had no refetch, although the screen shows a "live" status badge and the request screen polls | `mobile/src/api/hooks.ts`: poll every 20 s only while the status is `awaiting_host` or `awaiting_payment`; settled bookings are not polled | UI journey: host confirm → "Waiting for payment" without reload; admin confirm → "Confirmed" with contact in 7 s |
| BUG-18 | LOW | (2nd pass) Mobile web: screen readers could not tell what is selected in chips, city/place checkboxes, calendar days, segmented tabs, the tab bar or the compare radios | `react-native-web` 0.21 ignores `accessibilityState`; only `aria-*` props reach the DOM. Every element rendered without `aria-checked`/`aria-selected`. | Matching `aria-checked` / `aria-selected` / `aria-busy` added next to each `accessibilityState` (`src/ui/{Primitives,Inputs,Button,TabBar}.tsx`, `request/{place,when}.tsx`, `requests/[id]/compare.tsx`, `host/request/[id]/offer.tsx`). Toggle chips are now checkboxes; action chips ("Show more") stay buttons. Native behaviour unchanged. | DOM check: selected Wi-Fi / Rs 8,000 chips `aria-checked="true"`, others `"false"`; current tab `aria-selected="true"` |

The previous phase's fixes (web video duration, `poweredByHeader: false`, removing the false "free" claim and fixing contact wording) are still in place and were re-verified.

---

## 9. Remaining issues by severity

**CRITICAL:** none. **HIGH:** none in tested scope.

| Sev | Issue | Reproduction / evidence | Recommendation |
|---|---|---|---|
| ~~MEDIUM~~ RESOLVED (6th pass) | Backups were kept only on the same VPS | Verified backups, weekly restore test, and a pull-based off-server copy (`docs/BACKUPS.md`) | **You** schedule `Pull-StayHailBackups.ps1` on your PC after the VPS exists |
| ~~MEDIUM~~ RESOLVED (6th pass) | Admin console had no Content-Security-Policy (now hash-based CSP, tested) | `curl -I http://localhost:3100/login`: no CSP header (Caddy adds HSTS, nosniff, frame-deny, Permissions-Policy but not a CSP) | Add a CSP in `deploy/Caddyfile` for the admin domain (script-src 'self', connect-src API origin) and test with the production build |
| ~~MEDIUM~~ RESOLVED (6th pass) | Mobile release configuration was not production-ready (now `app.config.ts`, `eas.json`, `mobile/RELEASE.md`) | `npx expo config --type introspect` shows: `NSAllowsArbitraryLoads: true`; Android `SYSTEM_ALERT_WINDOW`, `READ/WRITE_EXTERNAL_STORAGE`, `RECORD_AUDIO`; no versionCode/buildNumber; no `eas.json`; `EXPO_PUBLIC_API_URL` is `http://localhost:4000` | Set the HTTPS API URL per build profile, remove arbitrary loads and unused permissions, add `eas.json` with versioning |
| MEDIUM | 6 moderate `npm audit` advisories in mobile production dependencies (`minimatch` and `css-what` via `@expo/fingerprint` and `react-native-svg`) | `cd mobile; npm audit --omit=dev` | The only "fix" npm offers is a breaking **downgrade** (expo 52, react-native-svg 10). Not applied (no blind changes). Follow the Expo SDK 58 patch releases. Build/runtime tooling only; not reachable from user input. |
| MEDIUM | Suspended users keep a valid access token for up to 15 minutes; writes are refused, reads still work | `qa.test.ts` §5 asserts that GET still works | Acceptable by design (support access). Shorten access-token life if needed. |
| ~~LOW~~ RESOLVED | (2nd pass) Travellers got no in-app notifications | Closed in the third pass (notification system, migrations 0015/0017) | – |
| ~~LOW~~ RESOLVED | (2nd pass) Reels hourly upload cap keyed by IP | Closed in the third pass (BUG-22, migration 0016) | – |
| LOW | (3rd/4th pass) In-app only: delivered live while the app is open (Server-Sent Events, polling fallback), stored for when it next opens; **no background push** and no email for these events | Business requirement: no external notification service | If wanted later: APNs/FCM via Expo push (free, but a Google/Apple service) once native builds exist |
| LOW | (4th pass) No admin action exists to reject or refund a reported payment, so "payment rejected" notifications cannot occur (the trigger is ready) | No `reject_payment` function; `report_payment` can be repeated to correct a reference | Decide the business rule, then add the action; its notification will work without further changes |
| LOW | (4th pass) Each open app holds one HTTP connection, and each API process holds one extra PostgreSQL connection | By design | Fine at launch scale; size Caddy/Node limits and `max_connections` as usage grows |
| LOW | (3rd pass) The upload-*attempt* limiter (30/hour) is held in API process memory, so with several API instances each keeps its own count. The *quota* itself is in the database and is exact. | `@fastify/rate-limit` default store | Fine for the single-instance Docker deployment; use a shared store if the API is scaled out |
| LOW | (3rd pass) Notifications are not deleted or archived over time | `notifications` table grows; the list shows the newest 50 | Add a retention job (e.g. delete read notifications older than 6 months) when volume warrants it |
| LOW | `request_expiry_hours` setting is read-only and ignored; `supported_cities` is not enforced on request creation | Configuration page shows "stored setting is 24 hours" | Decide the business rule, then wire it up |
| LOW | Mobile lint: 31 React-Compiler rule errors (refs, set-state-in-effect, `Date.now` purity, components defined in render) | `cd mobile; npx expo lint` | None is functional (checked one by one in the previous audit); refactor gradually |
| LOW | Admin overview "Audit logs" link is 21 px tall (inline text link styled `min-height: 0`) | Admin sweep | Optional: give it 24 px or more |
| LOW | Automated tests write to the development database | All suites use the dev DB (only new `@test.stayhail.local` accounts; nothing deleted) | Use a separate test database in CI |
| LOW | Pool size 10: at 50 concurrent clients, requests queue (p95 436 ms) | Section 18 | Raise `DATABASE_POOL_MAX` on the server according to PG `max_connections` |
| INFO | Duplicate `/admin/me` and `/me/profile` calls on admin page load | React Strict Mode double-mount in development only | None |

---

## 10. Authentication results

| Check | Result |
|---|---|
| Registration requires email verification; Argon2id storage | PASS (e2e) |
| Wrong password: generic error; lockout after 5 failures | PASS (e2e) |
| OTP: wrong-code cap, then even the right code fails | PASS (qa) |
| OTP: single use; expired code fails | PASS (qa) |
| OTP flood: one email per resend window, hourly cap | PASS (qa) |
| Forgot password for an unknown email reveals nothing | PASS (e2e) |
| Refresh rotation; reuse revokes the family; logout revokes | PASS (e2e, qa) |
| 5 concurrent refreshes with one token → exactly one success; 200 parallel refreshes over 10 rounds → 10 winners, 190 `refresh_reused` | PASS |
| Expired, `alg=none` and wrong-audience tokens | PASS (401 everywhere) |
| Token for a user with no profile cannot read anything | PASS |
| Session survives multiple tabs / simultaneous refresh (web) | FAIL→FIXED (BUG-03) |
| Session survives start-up while the API is rate-limited or unreachable | FAIL→FIXED (BUG-04) |
| Suspension ends sessions | FAIL→FIXED (BUG-01) |
| Phone/SMS OTP | Not offered (501, by design) |
| Token storage | SecureStore on devices; localStorage on web and admin (no httpOnly cookies). Combined with a CSP this is acceptable; see the CSP item in section 9. |

## 11. Authorization results

- Every `/admin` route returns 403 for traveller and host tokens (FAIL→FIXED, BUG-05). Suspending an admin removes admin access (PASS).
- Strangers (second traveller, second host) cannot read or act on another user's requests, offers, properties, bookings, payments, chats or private documents. PASS (qa §3, e2e "ownership").
- Users can self-assign traveller/host but never admin. PASS.
- The API's own database login cannot read application tables directly (RLS cannot be bypassed). PASS.
- Reels: only hosts upload; only admins moderate; unpublished and original files are private. PASS (reels suite).

## 12. Database integrity results

- **Concurrency** (`Promise.all` against the real database), each tested in `qa.test.ts` §4:

  | Concurrent action | Result |
  |---|---|
  | 5 accepts of one offer | **one** booking |
  | Host confirmations | **one** succeeds |
  | Payment reports | **one** `payments` row (unique per booking) |
  | Admin payment confirmations | **one** confirmation and **one** payout |
  | Payout marking | paid **once**; later attempts get 409 |
  | Likes and saves | one row each |

- **Amounts:**
  - computed by the server;
  - traveller total = subtotal + 5% fees;
  - host payable = subtotal − platform fee, where the platform fee comes from `platform_config` (10%);
  - payout = payable. PASS.
- **Foreign keys:** a nonexistent reference → 400 `invalid_reference`, never 500. PASS.
- **Uniques:** duplicates → 409 or idempotent. PASS.
- **Credit / wallet / top-up deduction:** **not applicable.** No credit, wallet or top-up tables or code exist in this codebase (searched code and schema). Double deduction cannot be tested because no deduction exists. The existing offer-acceptance and payment mechanism was not changed.
- **Records:** no existing records were deleted or reset. Test bookings had their status set only for the completed/cancelled privacy checks, then restored.

## 13. Contact privacy results

Booking state is checked against what each party can see, using the other party's phone, email and exact address. The check scans every readable endpoint for them.

| State | Traveller | Host | Other users / admin `/contact` | Result |
|---|---|---|---|---|
| pending_host_confirmation | locked | locked | 404 | PASS |
| pending_payment (+ payment reported) | locked | locked | 404 | PASS |
| **confirmed** | **visible** (`/contact` 200) | **visible** | 404 for second traveller, second host and admin | PASS |
| completed | locked (403) | locked | — | PASS |
| cancelled | locked (403) | locked | — | PASS |

The exact address never appears in `/v1/properties/:id` for non-owners in any state (BUG-02).

## 14. Payment and payout results

- Payment can be reported only by the booking's traveller, only once `pending_payment` is reached, and only with a non-empty reference. The amount equals the booking total. PASS.
- Admin confirmation creates exactly one payout equal to `host_payable_amount`. Marking paid is a one-time action. PASS.
- No real payment provider is involved (manual reporting by design). No paid APIs were introduced.

## 15. Reels results

| Case | Result |
|---|---|
| Valid upload → queued → processed (H.264, faststart, ≤ 2500 kbps, thumbnail) → pending review → approved → in feed | PASS (reels suite plus previous UI run: upload 3.8 s, processing ~10 s) |
| Invalid MIME, fake MP4 signature, corrupted (valid header, truncated), < 5 s, > 10 s, landscape, wrong codec, no video stream | PASS (rejected with 415/422; no record) |
| Oversized (44 MB) | PASS (413, nothing kept) |
| Interrupted upload (client disconnects after 512 KB) | PASS (no record, temp file removed) |
| Unsafe file names / path traversal | PASS |
| FFmpeg failure and missing FFmpeg | PASS (marked failed, never ready; API keeps running) |
| Concurrency limit, temp cleanup, reprocess recovery | PASS |
| Rejected, pending, archived and failed reels hidden from the feed and unplayable; originals never public; signed previews only for their own reel | PASS |
| Range requests (206; 416 on a bad range) | PASS |
| Concurrent playback (Range requests inside the load test, 50 clients) | PASS (0 errors) |
| Feed cursor pagination (stable, no duplicates); filters | PASS |
| Duplicate and concurrent likes/saves | PASS |
| Inactive video pauses on swipe | PASS (real wheel swipe in browser) |
| Stuck records | PASS: 0 reels in uploaded/queued/processing for more than 30 minutes; 1 freshly queued; 16 historical failed jobs all marked `failed` |
| Files persist across restarts | PASS: both published reels (uploaded 8 December, many API restarts since) have their video and thumbnail on disk |
| (2nd pass) Repeated uploads: 3 at once | PASS: 3 separate reels, all processed to pending review, none stuck (`journeys.test.ts` H16b) |
| (2nd pass) Slow upload: 16 KB every 100 ms over a real HTTP socket | PASS: accepted (201) and processed |
| (2nd pass) Thumbnail step fails (transcode works, thumbnail exits non-zero) | PASS (H16c): retried twice, then `failed` with `ffmpeg_failed: thumbnail: …`, paths scrubbed; no video/thumbnail key recorded, no processed files left, never in the feed; host sees `failed`; admin **reprocess** with ffmpeg working → pending review |
| (2nd pass) Hourly upload cap | PASS: 10 accepted for processing, 11th and 12th → 429 (LOW note in section 9: keyed by IP) |
| App closed during upload (native) | NOT TESTED (no device) |

## 16. Responsive UI results

Widths: 320, 360, 375, 390, 430, 768, 1024, 1280, 1440. The sweep checks each width for:
- horizontal page overflow;
- text off-screen without a scroll container;
- tap targets under 24 px;
- unnamed buttons and unlabeled inputs;
- broken images;
- unexpected redirects and error screens.

**Admin (11 pages × 9 widths):**
- **PASS** after BUG-10 and BUG-11.
- Remaining at every width: the "Audit logs" inline link (LOW, section 9).

**Mobile (25 routes × 9 widths):** **PASS at all 9 widths.**
- No page overflow, no off-screen text, no tap targets under 24 px, no unnamed buttons, no broken images and no unexpected redirects on any of the 225 page/width combinations.
- The session was confirmed present after every width.
- 5 combinations first showed "That didn't load: Rate limit exceeded". That came from my two parallel sweeps sharing one IP's 300/min API budget, not from the app. Those 5 were re-run once the limit cleared, and all passed.
- The app kept the session through those 429s, which confirms BUG-03 and BUG-04 under real conditions.
- An earlier run of this sweep is discarded: it was invalidated by BUG-03/BUG-04 signing the session out mid-run. That is how those two bugs were found.

Not covered by the sweep: visual design review, landscape phones and real-device safe areas (BLOCKED: no device).

## 17. Failure and recovery results

| Scenario | Result |
|---|---|
| API unreachable while using the app | PASS: "That didn't load — Can't reach StayHail…" with Try again; session kept; recovers on retry |
| API rate-limited (429) on a screen | PASS: same error state with retry |
| API rate-limited or down at app start | FAIL→FIXED (BUG-04) |
| Database down | FAIL→FIXED (BUG-06): 503 + Retry-After; the API process stays up |
| OTP email sending fails | FAIL→FIXED (BUG-07): 503 `email_unavailable` |
| Reels processing failure / FFmpeg missing | PASS (reels suite) |
| Interrupted upload | PASS |
| Double submit | PASS: all mutation buttons disable while busy; server-side uniqueness and row locks make every money/booking action idempotent under concurrency |
| Session expiry / refresh during operations, multiple tabs | FAIL→FIXED (BUG-03) |
| (2nd pass) Access token expired, refresh token valid, at app start | PASS: refreshed silently, lands on `/home`, new token stored |
| (2nd pass) Both expired (old, already-rotated refresh token) | PASS: `/welcome`, session removed; the reuse also revoked the whole token family (the newer token now gets 401) |
| (2nd pass) Session ended elsewhere while the app is open (logout on another device + access token expired), then the user taps Trips | PASS: straight to `/welcome`, no error screen |
| (2nd pass) Admin console with a dead session | PASS: `/login`, session removed (the admin's real session was saved and put back afterwards) |
| (2nd pass) Server stalls without answering | FAIL→FIXED (BUG-15, BUG-16) |
| Failed admin action / failed transaction | PASS: P0001 business errors → 403/404/409 with codes; transactions roll back (e.g. a concurrent loser leaves no partial rows) |
| Deep link / reload on a screen with Back | FAIL→FIXED (BUG-08) |
| Signed-out deep link to a private screen | FAIL→FIXED (BUG-14) |
| Device offline mode, app killed during upload, backgrounding | NOT TESTED (no physical device or emulator: no JDK / Android SDK; iOS needs macOS) |
| PostgreSQL stopped for real | NOT TESTED as a live stop (the shared dev DB was kept running). Simulated by pointing an API instance at a dead port. |

## 18. Performance measurements (measured, local only)

**Setup:**
- An in-process API instance on :4100 against the local PostgreSQL, rate limit disabled, worker off.
- 10-second runs per level.
- Mixed traffic:
  - public feed (×2);
  - traveller requests;
  - host matches and offers;
  - admin overview;
  - a 512 KB video Range request.

| Clients | Requests | Req/s | p50 ms | p95 ms | p99 ms | Max ms | Errors | Timeouts | CPU (% of 1 core) | Peak RSS MB | DB pool used / max waiting |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 5 | 2008 | 200 | 18.0 | 59.7 | 76.9 | 245 | 0 | 0 | 114 | 246 | 5 / 0 |
| 10 | 2279 | 227 | 32.4 | 98.8 | 118.5 | 372 | 0 | 0 | 111 | 223 | 10 / 0 |
| 25 | 2293 | 227 | 87.6 | 226.4 | 258.3 | 392 | 0 | 0 | 106 | 224 | 10 / 12 |
| 50 | 2225 | 219 | 193.7 | 436.4 | 507.4 | 664 | 0 | 0 | 103 | 246 | 10 / 40 |

**Reading:**
- Zero errors and zero timeouts at every level.
- Throughput levels off around 220 req/s because the single Node process is CPU-bound (≈ 1 core), with a 10-connection pool. Latency grows linearly with queueing.
- Memory is stable (≈ 225–245 MB).
- The client generator ran on the same machine, so absolute numbers are pessimistic.
- Storage growth during the run: none (read-only traffic).
- Production rate limits (300/min per IP) would throttle any single client long before these levels.

## 19. Build results

| Check | Result |
|---|---|
| Backend `tsc --noEmit` | PASS |
| Backend tests | PASS, **195/195** (sixth pass, final run on 15 Dec in 136 s; the fourth pass also 195/195; the third pass ended at 185/185, the second at 163/163, the first at 100/100) |
| Admin `tsc` / `eslint` | PASS / PASS (0 problems; re-run in the fourth pass) |
| Admin `next build` (production) | PASS (re-run in the sixth pass: 14 routes, all static, plus Proxy for the CSP; postbuild 60 script hashes) |
| Mobile `tsc --noEmit` | PASS (re-run after the fourth-pass edits) |
| Mobile `expo lint` | 31 errors, unchanged in the third and fourth passes (none in the new live-notification files); all React-Compiler rules, none functional (LOW, section 9). None is on a line changed in the second or third pass. |
| Mobile web export (production) | PASS; re-exported after the fourth-pass edits, PASS (no secrets in the bundle, re-checked) |
| `expo-doctor` | PASS, 20/20 |
| Android / iOS Hermes export (previous phase) | PASS |
| Native APK / IPA build | BLOCKED (no JDK / Android SDK; iOS needs macOS or EAS) |
| `npm audit --omit=dev` | backend 0, admin 0, mobile 6 moderate (section 9) |
| Secrets in bundles | PASS (re-checked in the third pass): no secret names, DB URLs or private keys in the admin static output or the mobile web export; the only URL is `EXPO_PUBLIC_API_URL` |
| Secrets in git | PASS (previous audit: only `*.env.example` tracked) |
| Docker images | BLOCKED (Docker not installed locally). Compose structure, health checks and the Caddyfile were checked without Docker (sixth pass). |
| Dependencies upgraded | None |

## 20. Security findings

- **Fixed this phase:**
  - suspension bypass (HIGH);
  - cross-tab session revocation (HIGH, availability);
  - start-up sign-out on transient errors (HIGH, availability);
  - admin routes leaking validation detail to non-admins (MEDIUM).
- **Fixed in the previous phase:** exact address leak before confirmation (CRITICAL); `X-Powered-By` removed.
- **Error hygiene:** across the 109-route sweep, no response contains stack traces, SQL, file paths, `password_hash`/`token_hash` or secret names. SMTP and database errors are logged server-side only.
- **XSS:**
  - React/React Native escape all output;
  - no `dangerouslySetInnerHTML` with user content;
  - captions, names and support text are plain text.
- **CSRF:** not applicable to the API (bearer tokens, no cookies).
- **CORS:** unknown origins refused (previous audit).
- **Headers:** the API sends helmet defaults. The admin console in production gets HSTS, nosniff, frame-deny and Permissions-Policy via Caddy; a hash-based CSP since the sixth pass (`admin/proxy.ts`).
- **Uploads:**
  - type sniffing (not trusting the extension or MIME);
  - size limits (API and Caddy);
  - random server-side names;
  - path traversal rejected;
  - private documents only via short-lived signed tokens.
- **Rate limits:** global 300/min per IP plus stricter auth, refresh, file, upload and media limits. They work: observed 429s during this QA. Clients now handle them without signing out.
- **Logs:** request logs contain method, URL and status only. One-time codes appear only in the development console mail transport (refused in production by `config.ts`).

## 21. Final readiness assessment

**Sixth pass verdict: ready for a Contabo _staging_ deployment.** The configuration gaps found in the
fifth pass are closed and tested locally:
- admin CSP;
- Docker health and startup order;
- Caddy outage handling;
- mobile release configuration;
- backup verification and the off-server copy;
- SMTP TLS and timeouts.

What remains can only be proven on the server or with your accounts:
1. `docker compose build` and `up -d` on the VPS: the first real Docker run.
2. Brevo credentials, then one real sign-in code.
3. Schedule the off-server backup pull on your PC.
4. A native build on real phones. Needs your go-ahead; see `mobile/RELEASE.md`.

Public production additionally needs the store accounts and a staging soak with real users.


**Fifth pass verdict: ready for a Contabo _staging_ deployment, not for public production.**
- **Proven here:** migrations on a fresh database; the production API settings; the real Caddyfile (HTTPS, headers, CORS, body limits, SSE without buffering, Range requests); SMTP protocol and failure handling; restart recovery; backup and restore.
- **First staging steps on the VPS:**
  1. `docker compose build`, then `up -d`;
  2. check `docker compose ps`: `migrate` exited 0, everything else healthy or running;
  3. send a real email code;
  4. repeat the booking with two real accounts on two phones.

**Accepted for the local and staging stage** (earlier passes).
- All 195 automated tests pass, including one test per journey step for traveller, host and admin, every notification event (stored and live), and the Reels quota under concurrency.
- The traveller journey was clicked through in the UI from sign-in to sign-out.
- Every endpoint was swept for authorization, validation and leakage.
- Money and booking actions are proven single-shot under concurrency.
- Contact privacy holds in every booking state.
- All CRITICAL and HIGH issues found are fixed and re-tested.

**Not yet ready for public production. Gates:**
1. Mobile release configuration (HTTPS API URL per profile, remove `NSAllowsArbitraryLoads` and unneeded Android permissions, `eas.json` with versioning). Then a native build on a real device, including offline, backgrounding and interrupted-upload tests (BLOCKED here).
2. Admin CSP in Caddy, verified against the production build.
3. Docker images built and the stack started on the server, and real SMTP delivery tested. Still BLOCKED/NOT TESTED after the 5th-pass rehearsal (no Docker, no SMTP account here). Migrations, Caddy, TLS/HSTS headers, SSE and backup/restore were rehearsed locally and PASS.
4. Optional: a separate test database for CI; pool size tuned for the server.
5. (3rd pass; done in the 5th-pass rehearsal except the Docker run itself) In the Docker rehearsal:
   - take a `pg_dump` of the target database first;
   - confirm that the compose `migrate` service applies `0015`–`0017` (it runs before the API starts);
   - set `REELS_UPLOADS_PER_HOUR` / `REELS_UPLOAD_ATTEMPTS_PER_HOUR` in the server `.env`;
   - run one full booking with two real accounts and watch both notification lists.
6. (3rd pass) Optional before launch: a notification retention job.
7. (4th pass; through Caddy/TLS done in the 5th pass, 20–92 ms; repeat on the server with phones) In the Docker rehearsal, confirm live notifications through Caddy/TLS: open the app, perform an action from a second account, and check that the banner arrives at once. Also check that `docker compose restart api` reconnects the apps within a few seconds.

**Files changed in this phase** (uncommitted):
- `backend/src/server.ts`, `backend/src/routes/admin.ts`, `backend/src/errors.ts`, `backend/src/mail.ts`
- `backend/test/qa.test.ts` (new)
- `mobile/src/api/client.ts`, `mobile/src/auth/AuthProvider.tsx`, `mobile/src/app/_layout.tsx`
- `mobile/src/app/{reels,code}.tsx`, `mobile/src/app/property/[id].tsx`, `mobile/src/app/offers/[id]/{index,accept}.tsx`, `mobile/src/app/bookings/[id].tsx`
- `admin/lib/api/client.ts`, `admin/lib/auth.tsx`, `admin/styles/stayhail.css`, `admin/app/(console)/configuration/View.tsx`
- Second pass:
  - `backend/test/journeys.test.ts` (new);
  - `mobile/src/api/{client,hooks}.ts`, `mobile/src/auth/AuthProvider.tsx`, `mobile/src/app/{_layout,index}.tsx`;
  - `mobile/src/ui/{Primitives,Inputs,Button,TabBar}.tsx`, `mobile/src/app/request/{place,when}.tsx`, `mobile/src/app/requests/[id]/compare.tsx`, `mobile/src/app/host/request/[id]/offer.tsx`;
  - `admin/lib/api/client.ts`, `admin/lib/auth.tsx`, `admin/components/AdminShell.tsx`, `admin/app/providers.tsx`.
- Third pass:
  - **Migrations (new, applied locally):**
    - `backend/db/migrations/0015_booking_event_notifications.sql`;
    - `0016_reel_upload_quota.sql`;
    - `0017_request_notification_style.sql`.
  - **Backend:**
    - `backend/src/routes/app.ts` (notification routes, read-all, accept `expected_total`);
    - `backend/src/server.ts` (read-all allowed when suspended);
    - `backend/src/reels/routes.ts`, `backend/src/config.ts`;
    - `backend/.env.example`, `deploy/.env.example`, `deploy/docker-compose.yml` (`REELS_UPLOAD_ATTEMPTS_PER_HOUR`);
    - `docs/REELS.md`.
  - **Tests:** `backend/test/notifications.test.ts`, `backend/test/quota.test.ts` (new).
  - **Mobile:**
    - `mobile/src/api/{types,index,hooks,client}.ts`;
    - `mobile/src/lib/notifications.ts` (new), `mobile/src/app/notifications.tsx` (new);
    - `mobile/src/app/(tabs)/{home,trips}.tsx`, `mobile/src/app/host/(tabs)/{index,bookings}.tsx`, `mobile/src/app/bookings/[id].tsx`, `mobile/src/app/host/booking/[id].tsx`, `mobile/src/app/offers/[id]/accept.tsx`;
    - `mobile/src/features/BookingParts.tsx`.
  - **Admin:** none.
  - **Test data:** `qa-notif-*` and `qa-quota-*` accounts and their records in the local DB (nothing deleted; test reels archived).
- Fourth pass:
  - **Migration (new, applied locally):** `backend/db/migrations/0018_live_notifications.sql`.
  - **Backend:**
    - `backend/src/live.ts` (new);
    - `backend/src/server.ts` (register live routes, bounded shutdown);
    - `backend/src/config.ts` (`LIVE_MAX_STREAMS_PER_USER`, `LIVE_HEARTBEAT_SECONDS`, `SHUTDOWN_GRACE_SECONDS`);
    - `backend/.env.example`, `deploy/.env.example`, `deploy/docker-compose.yml`.
  - **Tests:** `backend/test/live.test.ts` (new); `backend/test/qa.test.ts` (sweep skips the stream route when signed in).
  - **Mobile:**
    - `mobile/src/api/live.ts` (new), `mobile/src/features/LiveNotifications.tsx` (new);
    - `mobile/src/api/{client,index,hooks}.ts`, `mobile/src/lib/notifications.ts`, `mobile/src/app/{_layout,notifications}.tsx`.
  - **Docs:** `docs/NOTIFICATIONS.md` (new).
  - **Admin:** none.
  - **Test data:** `qa-live-*` accounts and their requests, offers and bookings in the local DB (nothing deleted).
- Fifth pass:
  - `deploy/.gitignore` (new: keeps `deploy/.env` out of git).
  - No application code changed.
  - The admin was rebuilt with its normal settings afterwards.
  - **Rehearsal artefacts outside the repo:**
    - `C:\Users\Administrator\Pictures\stayhail-backups\` (backups);
    - the isolated databases `stayhail_restore_check`, `stayhail_rehearsal` and `stayhail_rehearsal_restore`;
    - scratch scripts and Caddy in the session scratchpad.
  - **Test data:** `qa-rehearsal-*` accounts, only in the `stayhail_rehearsal` database.
- Sixth pass:
  - **Admin:** `admin/proxy.ts` (new), `admin/scripts/csp-hashes.mjs` (new), `admin/package.json` (postbuild), `admin/Dockerfile` (hash check, health check, direct `node` start).
  - **Deploy:**
    - `deploy/docker-compose.yml` (health checks, start conditions, init/grace, backup and SMTP settings);
    - `deploy/Caddyfile` (retry window, 503 handling with security headers);
    - `deploy/.env.example`;
    - `deploy/scripts/backup-loop.sh`;
    - `deploy/scripts/verify-backup.sh` (new), `deploy/scripts/Pull-StayHailBackups.ps1` (new);
    - `deploy/DEPLOYMENT.md`.
  - **Backend:** `backend/src/config.ts` (SMTP settings, production sender validation), `backend/src/mail.ts` (TLS required, timeouts), `backend/.env.example`.
  - **Mobile:** `mobile/app.config.ts` (new), `mobile/eas.json` (new), `mobile/app.json` (build numbers, permission texts), `mobile/RELEASE.md` (new).
  - **Docs:** `docs/BACKUPS.md` (new), `docs/EMAIL.md` (new).
  - **Test artefacts:** only in the scratchpad and the `stayhail_rehearsal` database. Nothing deleted; the three test databases and the backups are kept.
- Test data added in the second pass (local DB only, nothing deleted): `qa-journey-*` accounts and records from each journey run, and the `qa-ui-traveller-1214` account with request, offer and booking B6672B7E (confirmed). Extra test reels were archived, not deleted.
