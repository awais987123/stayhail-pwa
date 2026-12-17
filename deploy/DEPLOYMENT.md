# Production deployment (Contabo VPS, Ubuntu 22.04 / 24.04)

```
Internet ──443/80──▶ Caddy (automatic Let's Encrypt)
                      ├── api.<domain>   ─▶ api:4000   (Fastify)  ─┐
                      └── admin.<domain> ─▶ admin:3000 (Next.js)   │ internal network
                                                     postgres:5432 ◀┘ (never published)
                                                     backup (daily pg_dump + files tarball)
```

Only ports 22, 80 and 443 are open. PostgreSQL and the API are reachable only on Docker networks.
Uploads live in the `storage` volume; the database in `pgdata`.

## What you need

| Item | Example |
|---|---|
| VPS public IP and root SSH access (first login only) | `203.0.113.10` |
| A domain with DNS access | `stayhail.com` |
| SMTP account (Brevo, Mailgun, SES, Postmark, Zoho…) | host, port, user, password, from-address |
| An SSH key on your PC | `ssh-keygen -t ed25519` (creates `~/.ssh/id_ed25519.pub`) |

Recommended size: 2 vCPU / 4 GB RAM or more (Contabo VPS S is fine). The admin image build needs
~1.5 GB RAM.

## 1. DNS

Create two **A** records pointing at the VPS IP (and AAAA if you use IPv6):

| Name | Type | Value |
|---|---|---|
| `api` | A | VPS IP |
| `admin` | A | VPS IP |

Check from Windows: `Resolve-DnsName api.stayhail.com`.

## 2. Harden the server (once)

From PowerShell on your PC (the first login uses Contabo's root password, typed into ssh, never into
a file):

```powershell
scp deploy/scripts/vps-setup.sh root@VPS_IP:/root/
```

```powershell
ssh root@VPS_IP "bash /root/vps-setup.sh deploy '$(Get-Content $HOME\.ssh\id_ed25519.pub)'"
```

This creates the `deploy` user with your key, **disables password and root SSH login**, enables UFW
(22/80/443 only), fail2ban, unattended security upgrades, and installs Docker. **Before closing the
root session, open a new terminal and confirm** `ssh deploy@VPS_IP` works.

## 3. Get the code and configure

```powershell
ssh deploy@VPS_IP
```

On the VPS:

```bash
git clone https://github.com/<you>/stayhail.git /opt/stayhail/app   # or: scp/rsync the repo
cd /opt/stayhail/app/deploy
cp .env.example .env && chmod 600 .env
for v in POSTGRES_SUPERUSER_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD JWT_SECRET OTP_SECRET; do
  sed -i "s|^$v=.*|$v=$(openssl rand -base64 48 | tr -d '/+=' | cut -c1-48)|" .env
done
nano .env   # set API_DOMAIN, ADMIN_DOMAIN, ACME_EMAIL, MAIL_FROM, SMTP_* (secrets were generated above)
```

`deploy/.env` lives only on the server. Keep a copy of it in your password manager: without it the
database passwords are lost.

## 4. Start

```bash
cd /opt/stayhail/app/deploy
docker compose up -d --build
docker compose ps
docker compose logs -f api      # expect "Server listening" and NO "SMTP connection check failed"
```

Order: postgres → `migrate` (applies `backend/db/migrations`, then exits 0) → api → admin → caddy.
Caddy obtains certificates on first request; give it a minute.

Check:

```bash
curl -fsS https://api.stayhail.com/health
```

## 5. First admin

1. Sign up in the mobile app, or request a code at `https://admin.<domain>/login`.
2. Grant the role (runs with the schema-owner credentials of the one-shot `migrate` container):

   ```bash
   docker compose run --rm migrate node dist/cli/grant-admin.js you@example.com
   ```

## 6. Mobile app

Build with the production API URL (an EAS build or `expo export`):

```powershell
cd mobile; $env:EXPO_PUBLIC_API_URL="https://api.stayhail.com"; npx eas build --platform android
```

Native apps send no `Origin` header, so CORS needs nothing extra. If you also host an Expo **web**
build, add its origin to `EXTRA_CORS_ORIGINS=,https://app.stayhail.com` and run `docker compose up -d`.

## 7. Updates

```bash
/opt/stayhail/app/deploy/scripts/deploy.sh     # git pull, rebuild, up -d (migrations run automatically)
```

## 8. Backups and restore

- The `backup` service runs daily at `BACKUP_HOUR_UTC`: `pg_dump -Fc` to
  `/opt/stayhail/backups/db/` and a tarball of uploads to `/opt/stayhail/backups/files/`. It keeps
  `BACKUP_RETENTION_DAYS` days of backups.
- Each backup is verified and checksummed; a weekly restore test runs into a temporary database; retention
  never deletes the newest `BACKUP_KEEP_MIN` sets. Status: `cat /opt/stayhail/backups/status/last-run.txt`.
- **Copy them off the server.** A backup on the same disk doesn't survive losing the VPS. Schedule
  `deploy/scripts/Pull-StayHailBackups.ps1` on your PC (pull over SSH, verified, read-only copies).
  Full strategy, schedule and restore steps: [`docs/BACKUPS.md`](../docs/BACKUPS.md).

- Restore (destructive; it asks you to type the database name):

  ```bash
  cd /opt/stayhail/app/deploy
  ./scripts/restore.sh /opt/stayhail/backups/db/stayhail-<ts>.dump /opt/stayhail/backups/files/storage-<ts>.tar.gz
  ```

Test a restore at least once before going live.

**Reels** (short property videos) live in the same `storage` volume under `reels/`, so they are part of
the files tarball (in-flight `reels/tmp` is excluded). After a restore, check that every reel's files
are present:

```bash
docker compose run --rm api node dist/cli/reels-check.js
```

The API image includes FFmpeg (Debian package). Reel limits (size, duration, concurrency, disk quota)
are set in `deploy/.env` — see `docs/REELS.md`.

## 9. Security checklist

| Control | Where |
|---|---|
| SSH keys only, no root login, fail2ban | `scripts/vps-setup.sh` |
| Firewall 22/80/443 only | UFW + only Caddy publishes ports |
| DB not public, restricted runtime role | `internal: true` network; API uses `stayhail_app` (RLS always on) |
| HTTPS, HSTS, security headers | `Caddyfile` |
| Rate limiting, CORS allowlist, helmet | `backend/src/server.ts`, `auth/routes.ts` |
| Input validation | zod schemas on every route |
| Upload validation | magic-byte type check, 10 MB limit, server-generated names |
| Secrets | only in `deploy/.env` (chmod 600, git-ignored); the API refuses to start in production with weak config |
| Backups | daily DB + files, retention, restore script |

## 10. Verifying the live deployment

```bash
curl -sI https://api.stayhail.com/health | head -n 20                  # 200 + HSTS/security headers
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: https://evil.example' \
  -X OPTIONS https://api.stayhail.com/auth/login                         # CORS: no allow-origin header
nc -zv VPS_IP 5432                                                      # must FAIL (port closed)
```

Then run through signup → email code (real inbox) → login → forgot password → host onboarding →
upload → admin verification on the live URLs.
