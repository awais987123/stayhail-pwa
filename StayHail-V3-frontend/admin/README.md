# StayHail Admin (Next.js)

Setup, environment variables and the API routes this dashboard calls are in the main
[README](../README.md#4-admin-dashboard).

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_API_URL
npm run dev
```

- Pages: `src/app/(console)/*/page.tsx` (sign-in is `src/app/login`).
- API layer: `src/lib/api/` (`endpoints.ts` for paths, `types.ts` for shapes, `demo.ts` for demo data).
- Shared UI: `src/components/` and `src/styles/stayhail.css` (copied from `design-system/web/`).
