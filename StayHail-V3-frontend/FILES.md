# Files in this delivery

250 files, all new: there was no existing frontend code in this workspace to change.
Not included: `node_modules/`, build output (`dist/`, `.next/`) and Git folders. Run `npm install` in `mobile/` and `admin/`.

## (root) · Delivery docs (2 files)

- `FILES.md`
- `README.md`

## mobile · Expo / React Native app (Traveller + Host) (94 files)

- `mobile/.env.example`
- `mobile/.gitignore`
- `mobile/README.md`
- `mobile/app.json`
- `mobile/assets/android-icon-background.png`
- `mobile/assets/android-icon-foreground.png`
- `mobile/assets/android-icon-monochrome.png`
- `mobile/assets/demo/CREDITS.md`
- `mobile/assets/favicon.png`
- `mobile/assets/icon.png`
- `mobile/assets/splash-icon.png`
- `mobile/package-lock.json`
- `mobile/package.json`
- `mobile/src/api/client.ts`
- `mobile/src/api/demo/demoApi.ts`
- `mobile/src/api/endpoints.ts`
- `mobile/src/api/hooks.ts`
- `mobile/src/api/index.ts`
- `mobile/src/api/types.ts`
- `mobile/src/app/(tabs)/_layout.tsx`
- `mobile/src/app/(tabs)/explore.tsx`
- `mobile/src/app/(tabs)/home.tsx`
- `mobile/src/app/(tabs)/profile.tsx`
- `mobile/src/app/(tabs)/trips.tsx`
- `mobile/src/app/_layout.tsx`
- `mobile/src/app/bookings/[id].tsx`
- `mobile/src/app/code.tsx`
- `mobile/src/app/host/(tabs)/_layout.tsx`
- `mobile/src/app/host/(tabs)/bookings.tsx`
- `mobile/src/app/host/(tabs)/index.tsx`
- `mobile/src/app/host/(tabs)/places.tsx`
- `mobile/src/app/host/(tabs)/requests.tsx`
- `mobile/src/app/host/(tabs)/videos.tsx`
- `mobile/src/app/host/booking/[id].tsx`
- `mobile/src/app/host/offer-sent.tsx`
- `mobile/src/app/host/payments.tsx`
- `mobile/src/app/host/profile.tsx`
- `mobile/src/app/host/request/[id]/index.tsx`
- `mobile/src/app/host/request/[id]/offer.tsx`
- `mobile/src/app/host/setup/index.tsx`
- `mobile/src/app/host/setup/place.tsx`
- `mobile/src/app/host/setup/verify.tsx`
- `mobile/src/app/host/videos/new.tsx`
- `mobile/src/app/index.tsx`
- `mobile/src/app/offers/[id]/accept.tsx`
- `mobile/src/app/offers/[id]/index.tsx`
- `mobile/src/app/property/[id].tsx`
- `mobile/src/app/reels.tsx`
- `mobile/src/app/request/budget.tsx`
- `mobile/src/app/request/place.tsx`
- `mobile/src/app/request/review.tsx`
- `mobile/src/app/request/when.tsx`
- `mobile/src/app/request/where.tsx`
- `mobile/src/app/request/who.tsx`
- `mobile/src/app/requests/[id]/compare.tsx`
- `mobile/src/app/requests/[id]/index.tsx`
- `mobile/src/app/requests/[id]/offers.tsx`
- `mobile/src/app/welcome.tsx`
- `mobile/src/auth/AuthProvider.tsx`
- `mobile/src/features/OfferCard.tsx`
- `mobile/src/features/PropertyBody.tsx`
- `mobile/src/features/RequestStep.tsx`
- `mobile/src/features/requestDraft.tsx`
- `mobile/src/lib/format.ts`
- `mobile/src/theme/tokens.ts`
- `mobile/src/ui/Button.tsx`
- `mobile/src/ui/Feedback.tsx`
- `mobile/src/ui/Icon.tsx`
- `mobile/src/ui/Inputs.tsx`
- `mobile/src/ui/Layout.tsx`
- `mobile/src/ui/Photo.tsx`
- `mobile/src/ui/Primitives.tsx`
- `mobile/src/ui/TabBar.tsx`
- `mobile/src/ui/Text.tsx`
- `mobile/src/ui/index.ts`
- `mobile/tsconfig.json`
- `mobile/assets/demo/*.webp`: 18 demo photos (aframe-view, bedroom-city, bedroom-view, bedroom-warm, cabin-tall, dining-tall, forest, lake-tall, lodge-left, lodge-right, lodge-tall, lodge-wide, lounge, peaks-tall, peaks, trail-tall, trail, valley)

## admin · Next.js admin dashboard (56 files)

- `admin/.env.example`
- `admin/.gitignore`
- `admin/README.md`
- `admin/eslint.config.mjs`
- `admin/next.config.ts`
- `admin/package-lock.json`
- `admin/package.json`
- `admin/src/app/(console)/analytics/page.tsx`
- `admin/src/app/(console)/audit/page.tsx`
- `admin/src/app/(console)/bookings/page.tsx`
- `admin/src/app/(console)/configuration/page.tsx`
- `admin/src/app/(console)/layout.tsx`
- `admin/src/app/(console)/overview/page.tsx`
- `admin/src/app/(console)/reels/page.tsx`
- `admin/src/app/(console)/reels/published/page.tsx`
- `admin/src/app/(console)/requests/page.tsx`
- `admin/src/app/(console)/support/page.tsx`
- `admin/src/app/(console)/users/page.tsx`
- `admin/src/app/(console)/verification/page.tsx`
- `admin/src/app/globals.css`
- `admin/src/app/icon.svg`
- `admin/src/app/layout.tsx`
- `admin/src/app/login/page.tsx`
- `admin/src/app/page.tsx`
- `admin/src/app/providers.tsx`
- `admin/src/components/AdminShell.tsx`
- `admin/src/components/Icon.tsx`
- `admin/src/components/ui.tsx`
- `admin/src/lib/api/client.ts`
- `admin/src/lib/api/demo.ts`
- `admin/src/lib/api/endpoints.ts`
- `admin/src/lib/api/hooks.ts`
- `admin/src/lib/api/index.ts`
- `admin/src/lib/api/types.ts`
- `admin/src/lib/auth.tsx`
- `admin/src/lib/format.ts`
- `admin/src/styles/stayhail.css`
- `admin/tsconfig.json`
- `admin/public/demo/*.webp`: 18 demo photos (aframe-view, bedroom-city, bedroom-view, bedroom-warm, cabin-tall, dining-tall, forest, lake-tall, lodge-left, lodge-right, lodge-tall, lodge-wide, lounge, peaks-tall, peaks, trail-tall, trail, valley)

## design-system · Tokens, web CSS and sync script (5 files)

- `design-system/README.md`
- `design-system/sync.mjs`
- `design-system/tokens.json`
- `design-system/tokens.ts`
- `design-system/web/stayhail.css`

## assets · Brand, icons, fonts and demo photos (93 files)

- `assets/brand/android-icon-background.png`
- `assets/brand/android-icon-foreground.png`
- `assets/brand/android-icon-monochrome.png`
- `assets/brand/favicon.png`
- `assets/brand/icon.png`
- `assets/brand/icon.svg`
- `assets/brand/mark.svg`
- `assets/brand/splash-icon.png`
- `assets/demo-photos/CREDITS.md`
- `assets/fonts/Inter_400Regular.ttf`
- `assets/fonts/Inter_500Medium.ttf`
- `assets/fonts/Inter_600SemiBold.ttf`
- `assets/fonts/Newsreader_400Regular.ttf`
- `assets/fonts/Newsreader_500Medium.ttf`
- `assets/fonts/OFL-Inter.txt`
- `assets/fonts/OFL-Newsreader.txt`
- `assets/icons/*.svg`: 59 icons (addVideo, alert, back, bed, bell, bookings, bookmark, calendar, camera, car, chart, check, clock, close, coffee, doc, down, drop, edit, explore, external, eye, filter, forward, globe, grid, guests, heart, heat, help, home, info, kitchen, lock, logout, message, minus, muted, pause, phone, pin, places, play, plus, profile, search, send, share, shield, sliders, sound, swap, trash, trips, up, upload, users, videos, wifi)
- `assets/demo-photos/*.webp`: 18 demo photos (aframe-view, bedroom-city, bedroom-view, bedroom-warm, cabin-tall, dining-tall, forest, lake-tall, lodge-left, lodge-right, lodge-tall, lodge-wide, lounge, peaks-tall, peaks, trail-tall, trail, valley)
