# Troubleshooting

### `start-stayhail.ps1` cannot be loaded because running scripts is disabled
Run it as `powershell -ExecutionPolicy Bypass -File .\start-stayhail.ps1`. That changes the policy
for this one run only.

### "Not set up yet. Run .\setup-stayhail.ps1 first."
Either the local cluster (`%LOCALAPPDATA%\StayHail\pgdata`) or `backend/.env` is missing. Run the
setup script.

### setup says "backend/.env is missing but the cluster already exists"
The database passwords live only in `backend/.env`. Restore that file if you can. If it's truly lost
and the local data doesn't matter, stop PostgreSQL and rename (don't delete)
`%LOCALAPPDATA%\StayHail\pgdata`, then run setup again.

### PostgreSQL won't start / port 5432 in use
Check `%LOCALAPPDATA%\StayHail\postgres.log`. If another PostgreSQL already uses 5432, either stop it
or change `port = 5432` at the end of `pgdata\postgresql.conf` and the port in every URL in
`backend/.env`.

### "port 3100 already in use — assuming it's running"
Something else is listening on that port. Find it:

```powershell
Get-NetTCPConnection -LocalPort 3100 -State Listen | % { Get-Process -Id $_.OwningProcess }
```

StayHail admin uses 3100 because port 3000 is often taken by other Next.js projects.

### Expo window shows `TypeError: fetch failed` and exits
The Expo CLI couldn't reach Expo's servers to check versions (network or proxy problem). Start it
offline:

```powershell
cd mobile; npx expo start --port 8081 --offline
```

### Mobile app error "Missing EXPO_PUBLIC_API_URL"
Create `mobile/.env` with `EXPO_PUBLIC_API_URL=http://localhost:4000`, then restart Expo with the
`-c` flag to clear the cache.

### Admin error "Missing NEXT_PUBLIC_API_URL"
Create `admin/.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:4000` and restart the admin.

### Browser console shows a CORS error
The page's origin isn't in `CORS_ORIGINS` in `backend/.env`. Add it, for example
`http://localhost:3100,http://localhost:8081`, then restart the API. `tsx watch` doesn't reload
`.env` changes.

### I never get the verification / sign-in / reset email
- **Development:** emails aren't sent. Look in the **StayHail api** window for
  `[mail:console] to=...`. The 6-digit code is in that message.
- **Production:** check `docker compose logs api | grep -i smtp`. The API checks the SMTP
  connection at startup and logs a clear error if it fails. Make sure SPF and DKIM for your sending
  domain are set up at your SMTP provider.
- Codes are throttled to one per 30 seconds and 10 per hour per purpose. They expire after 15
  minutes, and 5 wrong attempts invalidate a code.

### "Too many failed attempts" (account_locked)
After 5 wrong passwords an account locks for 15 minutes. Wait, or use **Forgot password?**: a
successful reset unlocks it.

### "Please verify your email" when logging in
The account was created but its code was never entered. Logging in again sends a new code and opens
the code screen.

### 429 Too Many Requests
Rate limits apply: 300 requests/min per IP overall, 10/min on login/verify endpoints, and 5/min on
register, OTP and forgot-password. Wait a minute.

### Offer acceptance fails with `host_or_property_not_verified`
This is working as designed ("trust before transaction"). An admin must approve both the host and
the property under **Verification** first.

### Date picker doesn't open in the web preview
`@react-native-community/datetimepicker` is native-only. Publish requests from iOS or Android
(Expo Go). Everything else can be previewed on the web.

### Admin page stuck on "Loading…" in development
The first visit to each page compiles it, which can take 5-15 seconds on slower machines. In the
browser console, "Could not validate that a segment in your UI has instant navigation" is a
development-only notice caused by `partialPrefetching` in `admin/next.config.ts`. It's harmless.

### Error `infinite recursion detected in policy`
Migration 0012 isn't applied. Run `cd backend; npm run db:migrate`.

### Reset the local database (destroys local data)
Only do this if you really want a fresh dev database. Stop everything, rename
`%LOCALAPPDATA%\StayHail\pgdata` and `backend\.env` (keep them as backups), then run
`setup-stayhail.ps1` again.
