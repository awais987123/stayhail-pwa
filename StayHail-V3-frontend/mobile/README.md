# StayHail mobile app (Traveller + Host)

Setup, environment variables and the API routes this app calls are in the main
[README](../README.md#3-mobile-app-traveller--host).

```bash
npm install
cp .env.example .env   # set EXPO_PUBLIC_API_URL
npx expo start
```

- Screens: `src/app/` (expo-router). Traveller tabs in `src/app/(tabs)`, host in `src/app/host`.
- API layer: `src/api/` (`endpoints.ts` for paths, `types.ts` for shapes, `demo/demoApi.ts` for demo data).
- Shared UI: `src/ui/`. Tokens: `src/theme/tokens.ts` (copied from `design-system/tokens.ts`).
