# StayHail — Local Setup Guide (Windows)

## Technology stack

| Part | Technology |
|---|---|
| Mobile app | Expo SDK 52 / React Native 0.76, Expo Router, TypeScript |
| Admin dashboard | Next.js 16, React 19, Tailwind CSS 4 |
| API | Node.js 22, Fastify 5, TypeScript, `pg`, `jose` (JWT), `@node-rs/argon2`, `nodemailer`, `zod` |
| Database | PostgreSQL 17 with Row Level Security |
| File storage | Local disk (`backend/storage-data`, a Docker volume in production) |
| Production | Docker Compose, Caddy (automatic Let's Encrypt HTTPS), Ubuntu VPS |

## Required software

| Software | Version | Notes |
|---|---|---|
| Node.js | 20+ (tested on 24.14) | https://nodejs.org |
| Git | any | |
| PostgreSQL | 17 | **Installed automatically** by `setup-stayhail.ps1`: the official portable binaries go into `%LOCALAPPDATA%\StayHail`. You don't need admin rights or Docker. |
| Expo Go (phone, optional) | SDK 52 | to run the mobile app on a real device |

## Project structure

```
stayhail/
├── backend/                 API service
│   ├── src/auth/            registration, login, OTP, reset, JWT + refresh tokens
│   ├── src/routes/app.ts    traveller/host REST API
│   ├── src/routes/admin.ts  admin REST API
│   ├── src/storage.ts       uploads, public/signed file access
│   ├── src/cli/             db-bootstrap, migrate, grant-admin
│   ├── db/migrations/       0000-0012 SQL migrations (schema + RLS)
│   └── test/e2e.test.ts     end-to-end tests
├── mobile/                  Expo app (lib/api/* talks to the API)
├── admin/                   Next.js admin (lib/api.ts talks to the API)
├── deploy/                  docker-compose.yml, Caddyfile, backup/restore/VPS scripts
├── docs/                    SUPABASE_MIGRATION.md (+ legacy config)
├── setup-stayhail.ps1       one-time local setup
├── start-stayhail.ps1       start everything
└── stop-stayhail.ps1        stop everything
```

## 1. One-time setup

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-stayhail.ps1
```

The script is idempotent, so re-running it is safe. It:

1. downloads PostgreSQL 17.12 and creates a local cluster on `127.0.0.1:5432` with SCRAM passwords
2. writes `backend/.env` with freshly generated random secrets and database passwords
3. writes `mobile/.env` and `admin/.env.local` (they contain only the API URL)
4. runs `npm ci` in `backend`, `admin` and `mobile`
5. creates the database roles (`anon`, `authenticated`, `stayhail_owner`, `stayhail_app`) and the
   `stayhail` database, then applies all migrations

## 2. Environment configuration

| File | Purpose | Committed? |
|---|---|---|
| `backend/.env.example` | Documents every API setting | yes |
| `backend/.env` | Your local values (DB passwords, JWT/OTP secrets) | **never** |
| `mobile/.env` | `EXPO_PUBLIC_API_URL` only (public) | never |
| `admin/.env.local` | `NEXT_PUBLIC_API_URL` only (public) | never |
| `deploy/.env.example` | Production settings template | yes |

Key API settings:

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Runtime login `stayhail_app`. It can only act as `anon`/`authenticated`, so RLS always applies. |
| `MIGRATION_DATABASE_URL` | Schema owner `stayhail_owner`. Used for migrations and `grant-admin` only. |
| `SUPERUSER_DATABASE_URL` | Local `postgres` superuser. Used by `db:bootstrap` only. |
| `JWT_SECRET`, `OTP_SECRET` | 32+ random characters each, and different from each other |
| `CORS_ORIGINS` | Browser origins allowed to call the API (`http://localhost:3100,http://localhost:8081`) |
| `MAIL_TRANSPORT` | `console` prints emails in the API window (dev). `smtp` sends real email (required in production). |
| `SMTP_*`, `MAIL_FROM` | Your SMTP provider's settings |

No secret is ever placed in the frontends: `EXPO_PUBLIC_*` and `NEXT_PUBLIC_*` hold only the API URL.

## 3. Database

- Local data directory: `%LOCALAPPDATA%\StayHail\pgdata`. Log: `%LOCALAPPDATA%\StayHail\postgres.log`.
- Apply new migrations: `cd backend; npm run db:migrate`. `start-stayhail.ps1` also does this
  automatically. Applied files are tracked in `_migrations.applied` with checksums.
- Open a SQL shell as the schema owner (the password is in `backend/.env`, `MIGRATION_DATABASE_URL`):

  ```powershell
  & "$env:LOCALAPPDATA\StayHail\pgsql\bin\psql.exe" -h 127.0.0.1 -U stayhail_owner -d stayhail
  ```

## 4. Start / stop

```powershell
powershell -ExecutionPolicy Bypass -File .\start-stayhail.ps1
```

```powershell
powershell -ExecutionPolicy Bypass -File .\stop-stayhail.ps1
```

`start` launches, in order: PostgreSQL → pending migrations → API (it waits for `/health`) →
admin → Expo. Each service gets its own window titled "StayHail …", where you can read its logs.
Options: `-NoMobile`, `-NoAdmin`, `-Lan` (see "Running on a phone" below).

| URL | |
|---|---|
| http://localhost:4000/health | API health (checks the database) |
| http://localhost:3100 | Admin dashboard |
| http://localhost:8081 | Expo dev server (`w` = web) |

## 5. First accounts

1. In the mobile app (web or Expo Go), choose **Sign up** with an email and password (8+
   characters). A 6-digit code appears in the **StayHail api** window. Enter it.
2. Admin: open http://localhost:3100/login, enter your email and use the code from the API window.
   The first time, you will see "This account is not an admin". Grant the role, then sign in again:

   ```powershell
   cd backend; npm run grant-admin -- you@example.com
   ```

## 6. Running on a phone (Expo Go)

1. Find your PC's Wi-Fi IP with `ipconfig`, for example `192.168.1.20`.
2. Set `EXPO_PUBLIC_API_URL=http://192.168.1.20:4000` in `mobile/.env`.
3. Add `http://192.168.1.20:8081` to `CORS_ORIGINS` in `backend/.env`. This is only needed for web,
   because native apps send no Origin header.
4. Run `.\start-stayhail.ps1 -Lan` and scan the QR code in the "StayHail mobile" window. Allow Node
   through Windows Firewall when prompted.

## 7. Tests

```powershell
cd backend; npm test
```

The suite has 32 tests that run against the real local database. They create fresh, randomly named
`@test.stayhail.local` accounts and never delete anything. Typecheck and lint:

```powershell
cd backend; npm run typecheck
```

```powershell
cd admin; npx tsc --noEmit; npx eslint app context lib
```

```powershell
cd mobile; npx tsc --noEmit; npx expo lint
```
