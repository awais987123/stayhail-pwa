# StayHail: production readiness audit (13 Dec 2026)

**Scope:** local Windows machine, branch `self-hosted-backend`. Nothing was committed, pushed, deployed or deleted. Port 3000 was never touched.

## Verdict

**StayHail is not yet ready for a public production launch.**

It is ready to deploy to Contabo as a **staging / private soft launch** once the changes are committed. The remaining gaps are listed under [Remaining blockers](#remaining-blockers).

This audit found one critical privacy bug: a traveller could read a host's exact address before the booking was confirmed. It is fixed and covered by a test. No other critical security issue was found.

---

## 1. Startup (`run-stayhail.ps1`): PASS

**How it was tested:** a cold start. I stopped every StayHail service, including PostgreSQL (via `stop-stayhail.ps1`), then ran the script.

| Step | Result |
|---|---|
| PostgreSQL | Started on 127.0.0.1:5432 (localhost only) |
| Migrations | "database is up to date" |
| API | Healthy on 127.0.0.1:4000 (`/health` 200) |
| Admin | 200 on :3100 |
| Mobile web | 200 on :8081 |
| Exit code | 0, after 27 s |

The mobile dev server became reachable about 45 s after the script finished. The script doesn't wait for it, so open :8081 a little later on a cold start. This is cosmetic.

**Dev-only exposure:** the admin and Expo dev servers listen on all interfaces (0.0.0.0), so other devices on your Wi-Fi can reach them. The API and PostgreSQL listen on localhost only.

## 2. Reels upload end to end: PASS (through the actual UI)

**How it was tested:**
- Host account `v3-host-a1`, property "Pine View Guest House", using the mobile web upload screen.
- Test files were made with ffmpeg.
- On web, a native file dialog can't be automated, so each file was handed to the picker's own `<input type=file>`. Everything after that ran through the real UI code: preview, duration check, submit, upload, processing and moderation.

**Upload validation (server):**

| File | Result |
|---|---|
| Text file renamed `.mp4` | 415 "not an MP4 file" |
| 14 s video | 422 "must be at most 10 seconds" |
| Landscape video | 422 "must be vertical" |
| 44 MB video | 413 "Max 30 MB", rejected in 2.3 s |

**The valid video:** 8 s, 1080×1920, 4 MB.

| Stage | Result |
|---|---|
| Upload | Took 3.8 s |
| Processing | Ready in about 10 s (H.264, 2.86 MB output) |
| Thumbnail | 30 KB JPEG generated |
| Host status | "Processing" → "Waiting for approval" |
| Admin moderation | Thumbnail and player shown → **Approved** |
| Traveller feed | Appears first in the Explore feed |
| Playback | Played to 7.06 s of 8 at 1080×1920 |

**HTTP Range requests:**
- A partial request returns `206` with `Content-Range: bytes 0-1023/2857452` and `Accept-Ranges: bytes`.
- An out-of-range request returns `416`.
- Only approved reels are public. Unapproved reels need a signed token, and originals are never public (both are also covered by tests).

**Bug found and fixed:** on web, the upload screen showed "0 seconds" with a tick for every file, so the in-app 5–10 s check never worked on web. The cause is that expo-image-picker reports *seconds* on web and *milliseconds* on native. The app now handles both units, and falls back to reading the file's metadata when the picker reports nothing. Re-tested on web: 14 s, 8 s and 0 s are shown correctly, and too-long videos are blocked before upload.

**Not tested:**
- Native camera recording.
- An upload from a real phone.

## 3. Native mobile builds: partially verified

**Environment:** Expo SDK 58.1, React Native 0.88.2, React 19.3.

| Check | Result |
|---|---|
| `expo-doctor` | 20/20 checks passed |
| `expo export --platform android` | OK: Hermes bytecode, 3.3 MB, 1,448 modules |
| `expo export --platform ios` | OK: Hermes bytecode, 3.3 MB |
| Android APK/AAB | **Not built.** This PC has no JDK and no Android SDK |
| iOS binary | **Cannot be built on Windows.** Xcode needs macOS |

**Supported build routes (no paid services required for Android):**

1. **Android, local:**
   - Install JDK 17 and the Android SDK (free, several GB).
   - Run `npx expo prebuild`, then `npx expo run:android --variant release`.
   - Alternatively, run Gradle `bundleRelease` to produce an AAB.
2. **Android/iOS, EAS Build:**
   - The free tier has a queue; it needs an Expo account and an `eas.json`, and neither exists yet.
   - An iOS store build also needs an Apple Developer account, which costs USD 99/year. This is the only way to produce iOS binaries from Windows.

**Must fix before any release build:**
- **API URL:** `EXPO_PUBLIC_API_URL` is baked in at build time, and `mobile/.env` currently says `http://localhost:4000`. A release build made now would not work. Build with `EXPO_PUBLIC_API_URL=https://<api-domain>`.
- **Android HTTP:** release builds block plain HTTP. That's correct, but it means the API must be HTTPS (Caddy already provides this).
- **iOS App Transport Security:** the generated config sets `NSAllowsArbitraryLoads: true`. Set it to `false` for store builds, keeping the localhost exception for development only.
- **Android permissions:** the generated manifest requests `SYSTEM_ALERT_WINDOW` and `WRITE_EXTERNAL_STORAGE`, which the app doesn't need. Add them to `android.blockedPermissions` in `app.json`. `RECORD_AUDIO` is needed for filming videos with sound.
- **Version numbers:** none are set (`ios.buildNumber`, `android.versionCode`). The stores require them.

## 4. Security findings

### Fixed in this audit

| Severity | Finding | Fix |
|---|---|---|
| **Critical** | `GET /v1/properties/:id` returned the full property row, including the **exact address**, to any traveller who had received an offer, before confirmation. The apps don't call this route, but anyone with a token could. | Only the owning host now gets `address`; everyone else gets `address: null`. The address reaches a traveller only through `/v1/bookings/:id/contact` once the booking is `confirmed`. A regression test was added. |
| Low | The admin sent `X-Powered-By: Next.js` | `poweredByHeader: false` |

### Verified secure

- **Contact privacy:**
  - A live probe of every traveller and host endpoint found the counterpart's phone, email and address **only** in `/v1/bookings/:id/contact`, and only for `confirmed` bookings.
  - That endpoint returns 403 `contact_locked` for `pending_host_confirmation` and `pending_payment`. Tests also cover payment reported, `completed` and `cancelled`.
  - Strangers and admins get 404 from it.
  - The check runs inside a SECURITY DEFINER database function, which reads the booking's current status at call time.
- **JWT:**
  - HS256 is pinned, with issuer and audience checks.
  - Access tokens last 15 minutes.
  - Secrets must be at least 32 characters, and production refuses to start if `JWT_SECRET` equals `OTP_SECRET`.
  - File tokens use a separate audience.
- **Refresh tokens:**
  - Tokens are random 256-bit values, stored only as SHA-256 hashes, and rotated on every use.
  - Reusing an old token revokes the whole session family.
  - Logout and password reset revoke sessions.
  - All of this is tested.
- **Passwords and codes:**
  - Passwords use Argon2id with OWASP parameters, with equal timing for unknown emails.
  - Sign-in codes are HMAC-hashed and limited per attempt, per resend and per hour (the hourly limit triggered during this audit).
  - Accounts lock out after repeated failed logins.
- **Roles and admin access:**
  - Users can't grant themselves admin.
  - Every `/admin/*` route goes through `is_admin()` under row-level security (RLS).
  - The API database login can't bypass RLS (tested).
  - Non-admins get 403 on all admin routes (tested).
- **File uploads:**
  - The server checks a file's actual bytes, not the name or MIME type the client sends.
  - Filenames must match a strict pattern, which blocks path traversal.
  - Size limits apply to normal uploads (10 MB) and Reels (30 MB); Caddy also caps request bodies at 12 MB and 40 MB.
  - Reels are re-validated with ffprobe.
- **Private documents:** a document can only be read through a 5-minute signed URL, which is issued only if RLS lets the caller see the file and is served `no-store`.
- **Secrets:**
  - No `.env` file is tracked, and no secret value appears anywhere in git history.
  - The admin and mobile bundles contain no server secret names or values.
  - The logger redacts authorization headers, passwords, refresh tokens and codes.
- **Rate limiting:**
  - Global: 300/min per IP.
  - Auth: 5–10/min.
  - Refresh: 30/min.
  - File uploads: 30/min.
  - Reels: uploads per hour and per day.
  - Media: 1,200/min.
  - Production sets `TRUST_PROXY=true` so these limits use the real client IP behind Caddy.
- **CORS and headers:**
  - Unknown origins are refused, and production refuses to start with `*` or an empty allowlist.
  - The API sets HSTS, nosniff, `X-Frame-Options`, `Referrer-Policy` and COOP.
  - Caddy adds `X-Frame-Options: DENY` and a Permissions-Policy to the admin.
  - PostgreSQL is never published in Docker (port 5432 is closed on the VPS).

### Open (not fixed; business decisions or larger changes)

| Severity | Finding | Recommendation |
|---|---|---|
| Medium | **Suspending a user doesn't end their sessions or block every action.** Suspension blocks new requests, offers and publishing, and hides their reels. But the person stays signed in and can still accept offers, report payments, message and confirm bookings. | Revoke refresh tokens on suspension and check status in the remaining booking functions. |
| Medium | The admin has no Content-Security-Policy, and it keeps tokens in `localStorage`, so any XSS would expose the session. React escapes output, so the risk is low. | Add a CSP in Caddy for the admin domain after testing it against Next's scripts. |
| Low | `request_expiry_hours` is ignored (the API hard-codes 24 h), and `supported_cities` isn't checked by the server. | A small backend change, if you want them enforced. |

## 5. Database and test data (nothing was deleted)

The local database contains almost only test data:

| Who | Accounts | Notes |
|---|---|---|
| Automated test runs (`*-<8-char tag>@test.stayhail.local`) | 86 | `npm test` writes to **the same local database** every run |
| V3 manual testing (`v3-admin-a1`, `v3-host-a1`, `v3-traveller-a1` `@test.stayhail.local`) | 3 | Created during the integration and this audit |
| Local demo seed (`admin@stayhail.local`, `demo.traveller@stayhail.local`) | 2 | From `setup-stayhail.ps1` |
| Your own account | 1 | **Keep** |

**Records owned by test accounts:**

| Records | Count |
|---|---|
| Properties | 32 of 32 |
| Requests | 14 of 14 |
| Offers | 14 of 14 |
| Bookings | 13 of 13 |
| Payments | 12 (11 confirmed) |
| Payouts | 11 |
| Reviews | 9 |
| Messages | 18 |
| Reels | 74, including 2 still published: "Smoke test reel" and "Audit test video…" |
| Reel processing jobs | 82 |
| Stored files | 41 |
| Audit log entries | 145 of 147 |
| Support cases | 11 |

Files for these live in `backend/storage-data/`.

The `platform_fee` setting (10%) was last saved by a test admin. The value is correct, but its `updated_by` points to a test account.

**Recommended approach for production:** don't copy this database to Contabo. Production starts empty from the migrations (`deploy/docker-compose.yml`). Then:
- create the real admin with the CLI;
- check `platform_config`;
- never run `npm test` against the production database. The tests use `MIGRATION_DATABASE_URL` and create real rows.

**If you want to clean the local database:** the database blocks deleting an account that still has bookings, payments, reviews, support cases or audit entries (`NO ACTION` foreign keys). A safe order is below. Run it only after a backup (`pg_dump`), inside a transaction, and after first running each step as a `select count(*)` preview.

1. `support_cases`, then `reviews`, then `bookings` (deleting bookings also deletes their payments and payouts) for test users.
2. `audit_logs` where the actor is a test user.
3. Reset `platform_config.updated_by` if it points to a test user.
4. `delete from auth.users where email like '%@test.stayhail.local'`. This cascades to profiles, properties, requests, offers, reels and so on.
5. Remove the matching files under `backend/storage-data/` (property media, verification documents, reels).

I can prepare this as a reviewed script if you want it. I won't run it without your approval.

## 6. Performance and quality

**API**, measured over HTTP (5 runs each):

| Endpoints | Median |
|---|---|
| App endpoints | 8–13 ms |
| Admin lists | 10–38 ms |
| `/admin/overview` (slowest) | 38 ms |

Payloads are at most 45 KB. Admin lists are capped at the newest 200 rows.

**Admin console:**
- All 11 pages render with real data in 0.6–0.8 s on the dev server.
- No console errors and no error states.

**Mobile web:**
- Every traveller and host screen loads in about 2–3 s on the dev server (each test booted the whole app in a fresh frame).
- No console errors, no failed requests, no broken images.

**Production builds:**
- Admin `next build` takes 12 s and produces 14 routes and 1.8 MB of static assets.
- Mobile web export takes 11 s: a 1.15 MB entry bundle, before compression, with screens split into 1–9 KB chunks.

**Images:** all load. Test properties use 1×1 placeholder images, and places without photos are labelled "Demo photo".

**Reels playback:**
- Transcoded to at most 2.5 Mbit/s H.264 with faststart, so an 8 s clip is about 2.9 MB.
- Range requests work.
- Public videos are cached for 5 minutes.

**Large uploads:** rejected early with 413. Caddy also caps the request body at 40 MB.

**TypeScript:** backend, admin and mobile are all clean.

**Tests:** backend **73/73 pass**, including the new address-privacy assertions.

**The 31 mobile lint errors:** none is a functional bug.

| Count | Rule | What it is | Verdict |
|---|---|---|---|
| 17 | `react-hooks/refs` | The standard React Native `Animated` pattern (`useRef(new Animated.Value()).current`) and the FlatList viewability callback | React Compiler warning; works correctly |
| 1 | `react-hooks/immutability` | `player.muted = …`, the expo-video API | False positive |
| 4 | `set-state-in-effect` | Default property and price chosen once data loads | One extra render; harmless |
| 3 | `react-hooks/purity` | `Date.now()` during render (days-to-trip, request countdown) | Values can be slightly stale until the next render; harmless |
| 6 | `static-components` | `Stat` (host home) and `Slot` (ID upload) defined inside the parent's render | They remount on every render. No state is lost today; low-priority clean-up |

**Admin:** ESLint clean.

## Remaining blockers

1. **Commit the work.** Nothing is committed yet: the V3 integration plus this audit's fixes.
2. **Docker images were not built here.** Docker isn't installed on this PC. The Dockerfiles look correct: Node 22, which satisfies Next 16's Node ≥ 20.9; ffmpeg is installed in the API image; containers run as a non-root user; and the API has a healthcheck. Still, build and smoke-test them on the VPS (staging) before inviting users.
3. **Production email is untested.** Production requires real SMTP, and every sign-in depends on it. Send a real code from the server before launch.
4. **No mobile release binaries yet.** Before store submission:
   - build against the HTTPS API URL;
   - fix iOS ATS, the extra Android permissions and the version numbers;
   - get an Apple account for iOS.
5. **Suspension gaps** (medium security), described in section 4.
6. **Admin CSP** (medium, defence in depth), described in section 4.

**Not blocking:**
- request expiry and city enforcement;
- support message threads;
- payment rejection;
- the lint clean-ups;
- removing `admin/legacy-v2/`.

## Files changed in this audit (uncommitted)

| File | Change |
|---|---|
| `backend/src/routes/app.ts` | Address hidden from non-owners on `GET /v1/properties/:id` |
| `backend/test/e2e.test.ts` | Regression assertions for that |
| `mobile/src/app/host/videos/new.tsx` | Correct video duration on web, with a metadata fallback |
| `admin/next.config.ts` | `poweredByHeader: false` |
| `PRODUCTION-READINESS-AUDIT.md` | This report |

**Local test data added during the audit:**
- the published reel "Audit test video, valley view from the balcony";
- one request and one offer from the earlier UI journey.
