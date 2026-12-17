# StayHail V3 frontend

Production frontend source for the approved StayHail V3 design:

- **`mobile/`**: the Traveller and Host app. Expo SDK 58, React Native 0.88, TypeScript, expo-router.
- **`admin/`**: the Admin dashboard. Next.js 16 (App Router), React 19, TypeScript.
- **`design-system/`**: tokens (TS + JSON), the web CSS, and a sync script.
- **`assets/`**: app icons, brand mark, 59 SVG icons, fonts (OFL), demo photos with credits.

Both apps talk to your existing **Node.js/Fastify + PostgreSQL** API over HTTP with a Bearer token.
There is no second backend, no Supabase, no paid API and no business logic duplicated in the frontend:
prices, offers, bookings, verification and moderation decisions all come from the API.

StayHail stays **free for travellers and hosts**. The code has no fees, wallets, payment SDKs or subscriptions.

---

## 1. Requirements

| Tool | Version |
| --- | --- |
| Node.js | 20.19+ or 22 (built and tested on 22.23) |
| npm | 10+ |
| Phone testing | Expo Go for SDK 58, or a development build (`npx expo run:android` / `run:ios`) or EAS Build |

## 2. Put it into your project

The ZIP keeps the same top-level names, so it can sit next to your backend:

```
your-stayhail/
├─ api/              ← your existing Fastify backend (unchanged)
├─ mobile/           ← from this ZIP
├─ admin/            ← from this ZIP
├─ design-system/    ← from this ZIP
└─ assets/           ← from this ZIP
```

If you already have `mobile/` or `admin/` folders with work in them, **don't overwrite them**. Unzip into a
new folder, commit or stash your own changes first, then copy across and review the diff in Git.
Nothing here touches database migrations, the API, or booking logic.

## 3. Mobile app (Traveller + Host)

```bash
cd mobile
npm install
cp .env.example .env          # then set EXPO_PUBLIC_API_URL
npx expo start                # press w for web, or run a dev build on a phone
```

Other commands:

```bash
npm run typecheck             # tsc --noEmit
npx expo export --platform web            # static web build in dist/
npx expo export --platform android --platform ios   # checks the native bundles compile
npx expo run:android          # dev build on a device or emulator (needs Android Studio)
npx expo run:ios              # dev build (needs Xcode on macOS)
```

| Variable | Required | Example | Meaning |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_API_URL` | yes | `http://192.168.1.20:4000` | Your Fastify API. On a phone use your computer's LAN IP, not `localhost`. |
| `EXPO_PUBLIC_API_MODE` | no | `live` | `live` (default) or `demo` (built-in sample data, with a "Demo data" banner). |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | no | `support@stayhail.pk` | Where "Contact support" opens an email. |

**Demo mode:** `EXPO_PUBLIC_API_MODE=demo npx expo start --web`. Sign in with any Pakistani mobile
number; the code is **482159**. Every screen shows "Demo data: not connected to the StayHail API".

## 4. Admin dashboard

```bash
cd admin
npm install
cp .env.example .env.local    # then set NEXT_PUBLIC_API_URL
npm run dev                   # http://localhost:3000
npm run build && npm start    # production
npm run lint
```

| Variable | Required | Example | Meaning |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | yes | `http://localhost:4000` | Your Fastify API. Allow this origin in your API's CORS settings. |
| `NEXT_PUBLIC_API_MODE` | no | `live` | `live` (default) or `demo`. |

Admins sign in with the same phone + one-time code as the apps. Only users whose `roles` include
`"admin"` get in. Demo mode code: **482159**.

## 5. Connecting to your API

All network calls go through two small folders, so matching your real routes is a one-place change:

| | Paths and methods | Response shapes | Field-name mapping |
| --- | --- | --- | --- |
| Mobile | `mobile/src/api/endpoints.ts` | `mobile/src/api/types.ts` | `adapt()` in `mobile/src/api/client.ts` |
| Admin | `admin/src/lib/api/endpoints.ts` | `admin/src/lib/api/types.ts` | `adapt()` in `admin/src/lib/api/client.ts` |

Screens never build URLs. If a route in your API has a different path, change it in `endpoints.ts`.
If a field has a different name (say `price_per_night` instead of `pricePerNight`), map it in `adapt()`.

**I didn't have access to your backend code**, so these paths and shapes follow the V3 design and
common REST naming. Please compare them with your Fastify routes before going live, or send me the
route files / OpenAPI spec and I'll align them exactly.

What the client expects from every route:

- Auth: `Authorization: Bearer <token>`; `POST /auth/otp/verify` returns `{ token, user }`.
- Errors: a non-2xx status with JSON `{ message, code? }`. A `401` signs the user out.
- Lists: `{ items: [...], nextCursor: string | null }` (admin lists may add `total`).
- Uploads: `multipart/form-data` (`front`/`back` for CNIC, `photo` for property photos, `video` + `propertyId` + `caption` for reels).

### Mobile routes

| Area | Calls |
| --- | --- |
| Sign-in | `POST /auth/otp/request`, `POST /auth/otp/verify`, `GET /me`, `PATCH /me`, `POST /auth/logout` |
| Shared | `GET /config/public` (cities, request time limit, video length), `GET /properties/:id`, `POST /properties/:id/views` |
| Traveller | `POST /requests`, `GET /requests`, `GET /requests/:id`, `POST /requests/:id/close`, `GET /requests/:id/offers`, `GET /offers/:id`, `POST /offers/:id/accept`, `GET /bookings`, `GET /bookings/:id`, `GET /me/recently-viewed`, `GET /me/saved` |
| Reels | `GET /reels?cursor=&city=`, `POST`/`DELETE /reels/:id/like`, `POST`/`DELETE /reels/:id/save` |
| Host | `POST`/`GET`/`PATCH /host/profile`, `POST /host/verification`, `GET /host/requests`, `GET /host/requests/:id`, `POST /host/requests/:id/offers`, `POST /host/requests/:id/decline`, `GET /host/offers`, `PATCH /host/offers/:id`, `GET /host/bookings`, `GET /host/bookings/:id`, `GET`/`POST /host/properties`, `PATCH /host/properties/:id`, `POST /host/properties/:id/photos`, `GET`/`POST /host/reels`, `DELETE /host/reels/:id` |

### Admin routes

| Page | Calls |
| --- | --- |
| Overview | `GET /admin/overview`, `GET /admin/audit?limit=5` |
| Property verification | `GET /admin/verifications?status=pending&city=`, `POST /admin/verifications/:id/approve`, `POST /admin/verifications/:id/reject` `{ reason }` |
| Reels moderation / Published | `GET /admin/reels?status=pending\|published\|rejected&city=`, `POST /admin/reels/:id/approve`, `POST /admin/reels/:id/reject` `{ reason }`, `PATCH /admin/reels/:id` `{ hidden }` |
| Users | `GET /admin/users?q=&role=&needsIdCheck=`, `PATCH /admin/users/:id` `{ status, reason? }` |
| Requests · Bookings | `GET /admin/requests?q=&status=`, `GET /admin/bookings?q=&status=` |
| Support | `GET /admin/support?q=&status=`, `GET`/`POST /admin/support/:id/messages`, `PATCH /admin/support/:id` `{ status }` |
| Analytics | `GET /admin/analytics?range=6w\|3m\|all` |
| Configuration | `GET /admin/config`, `PATCH /admin/config` |
| Audit logs | `GET /admin/audit?q=&actor=` |

If one of these routes doesn't exist yet, that page shows "Your API doesn't have this route yet"
instead of breaking or inventing data.

## 6. What's in the apps

**Traveller:** welcome and phone sign-in → code → Home (search card, live request, reels row,
destinations, recently viewed / saved) → 6-step request (where, when, who, kind of place, budget,
review) → request status → offers list with filters → compare two offers → offer details → accept →
booking confirmed (host's number and WhatsApp link) → Trips (requests and bookings) → Explore →
Reels (full-screen vertical videos, like, save, share, "View this stay") → property page → Profile.

**Host:** setup (about you, your place, CNIC upload or later) → Home (top request, stats) →
Requests → request details → make an offer (price per night, availability, photos, optional
cancellation note) → offer sent → Bookings → booking details → Places (photos, starting price,
rules, pause listing, preview as guest) → Videos (in progress, not approved with reason, live) →
add a video (5–10 s by default, checked by a person) → Fees and payments (free, pay directly) → Profile.

**Admin:** sign-in, Overview, Property verification (CNIC check with three ticks, verify or
send a reason), Reels moderation (preview, approve, reject with reason), Published reels (show or
hide on Explore, rejected list), Users (suspend / restore with reason), Requests, Bookings, Support
inbox, Analytics, Configuration (cities, reply time limit, offers per request, video length; fees
fixed at "None"), Audit logs.

Lists and detail screens have loading, empty and error states. The app works from 375 px phones up, and
the admin collapses its sidebar into a top strip under 900 px.

## 7. Honesty rules (built into the code)

- No mandatory charges, fees, wallets, deductions or payment integrations. Guests pay hosts directly.
- No ratings or reviews are shown, because the API has none.
- "Host ID verified" appears only when the API says `verificationStatus: "verified"`.
- Countdowns appear only if the API sends a time limit (`closesAt` / `requestTimeLimitMinutes`).
- Starting prices and cancellation terms appear only when a host set them.
- Photos without a real URL show an openly licensed demo image with a visible **Demo photo** tag.
- Features StayHail doesn't offer (in-app payments, payouts) show an honest "not available yet" state. No screen promises push notifications.

## 8. Dependencies

All free and open source. No paid services.

**mobile:** expo ~58.1, react-native 0.88.2, react 19.3, expo-router, expo-video, expo-image,
expo-image-picker, expo-secure-store, expo-linear-gradient, expo-haptics, expo-font, expo-status-bar,
react-native-svg, react-native-safe-area-context, react-native-screens, react-native-web,
@tanstack/react-query 5, @expo-google-fonts/inter, @expo-google-fonts/newsreader, TypeScript 6.

**admin:** next 16.5.1, react 19.3.1, @tanstack/react-query 5, @fontsource/inter,
@fontsource/newsreader, TypeScript 5, ESLint 10 with eslint-config-next.

## 9. What was checked before delivery

- Mobile: `tsc --noEmit` passes; web export builds; **iOS and Android Hermes bundles compile**
  (`expo export --platform android --platform ios`); every traveller and host screen was opened in a
  browser at 390 px in demo mode and screenshotted, with a sample at 375 and 430 px; the full request flow (Home → 6 steps →
  request sent) and the host offer flow (request → offer → sent → tabs) were clicked through end to end.
- Admin: `tsc`, `eslint` and `next build` pass (all 14 routes prerender); every page was opened at
  1440 px and key pages at 1024 and 390 px; sign-in, approve and reject a video, verify a host, hide a published video,
  save configuration, reply to support, suspend a user and sign out were clicked through, with no
  console errors.
- Not checked here: running on a physical phone or simulator, and calls against your real API
  (I don't have it). Please run both apps against your API on staging first.

## 10. Design system

See `design-system/README.md`. After changing a token, run `node design-system/sync.mjs`.

## 11. Files

`FILES.md` lists every file in this delivery.
