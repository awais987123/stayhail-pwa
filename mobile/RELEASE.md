# StayHail mobile: release builds

Package / bundle ID: `com.stayhail.app` (Android and iOS). Builds run on EAS (Expo's build service).
Nothing here creates or publishes a build by itself; every command below is run by you.

## What a release build is

`eas build --profile production` (or `APP_ENV=production` for a local check). `app.config.ts` then:

| Setting | Development / preview | Production release |
|---|---|---|
| API URL (`EXPO_PUBLIC_API_URL`) | anything, e.g. `http://localhost:4000` from `mobile/.env` | **must** be `https://…` and not a local address, or the build stops |
| iOS App Transport Security | Expo default (allows `http://localhost` for development) | `NSAllowsArbitraryLoads: false`: HTTPS only |
| Android permissions | library defaults | `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` removed. Kept: `INTERNET`, `CAMERA`, `RECORD_AUDIO` (hosts film videos with sound), `VIBRATE` |
| Version | `version` in `app.json` (1.0.0) | same; build numbers are managed by EAS (`appVersionSource: remote`, `autoIncrement`) |

`mobile/.env` is git-ignored and is **not** uploaded to EAS, so a release never picks up the local
`localhost` URL by accident. The URL is not a secret (it is visible inside the app), but it must be right.

## One-time setup

1. Expo account (free tier is enough to start): `npx eas-cli@latest login`.
2. Link the project: `cd mobile; npx eas-cli@latest init` (adds the EAS project ID to the config).
3. Set the API URL for production builds (replace the domain with yours; it must match `API_DOMAIN`
   in `deploy/.env`):
   ```powershell
   npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.your-domain --visibility plaintext
   ```
   Optionally the same for `preview` (e.g. the staging server).
4. Build numbers: the first remote build starts from `ios.buildNumber` "1" / `android.versionCode` 1 in
   `app.json` and EAS increases them on every production build. Change the user-facing `version`
   (`1.0.0`) in `app.json` yourself for each store release.
5. iOS needs an Apple Developer account (paid, Apple's fee); Android needs a Google Play developer
   account (one-off fee). EAS can create and store the signing credentials.

## Building (only when you decide to)

```powershell
cd mobile
npx eas-cli@latest build --profile preview --platform android      # installable APK for testers
npx eas-cli@latest build --profile production --platform android   # AAB for Google Play
npx eas-cli@latest build --profile production --platform ios       # for TestFlight / App Store
```

`development` builds (`developmentClient: true`) additionally need `npx expo install expo-dev-client`;
it is not installed yet.

## Before submitting to the stores

- Install the production build on a real phone and check:
  - sign-in by email code;
  - a full booking;
  - live notifications;
  - filming a video (camera and microphone prompts appear with StayHail's texts);
  - choosing photos and videos from the gallery on an old Android (≤ 12) **and** a new one. Storage
    permissions were removed on the basis that the system photo picker needs none; confirm it.
- Check there is no `localhost` in the build: the build log prints the resolved config.
- Not covered yet: push notifications (the app shows notifications while it is open; see
  `docs/NOTIFICATIONS.md`).

## Check the release config without building

```powershell
cd mobile
$env:APP_ENV="production"; $env:EXPO_PUBLIC_API_URL="https://api.your-domain"; npx expo config --type introspect; Remove-Item Env:APP_ENV, Env:EXPO_PUBLIC_API_URL
```
