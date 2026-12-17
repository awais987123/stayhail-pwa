# Backups

Free of charge: no backup subscription, no paid API, no cloud account. It uses the `backup` service in
`deploy/docker-compose.yml`, plus a PC (or any machine) you own.

## Two copies, and why both

| | On the VPS (`/opt/stayhail/backups`) | Off the server (your PC / NAS / external disk) |
|---|---|---|
| Protects against | a bad deploy or migration, an accidental delete in the app, a corrupted database | losing the VPS itself: disk failure, provider problem, account closure, a hacker who wipes the server, ransomware on the server |
| Does **not** protect against | anything that takes the whole server, because the backups are on the same disk | (kept apart; see below) |
| Restore speed | fastest (already on the server) | upload the file first |

A backup that lives only on the VPS is a **convenience copy, not a disaster backup**. Losing the VPS loses
the database *and* its backups. Only the off-server copy survives that.

## What runs automatically (on the VPS)

The `backup` container (`deploy/scripts/backup-loop.sh`) runs daily at `BACKUP_HOUR_UTC`:

1. **Database:** `pg_dump --format=custom` → `db/stayhail-<UTC time>.dump`. It checks that the dump can
   be read and contains the migration history, users, bookings, payments and notifications. A dump that
   fails the check is discarded and the run is marked failed.
2. **Media:** photos, verification documents and Reels (the `storage` volume, without in-progress uploads)
   → `files/storage-<UTC time>.tar.gz`. It checks that the archive can be read.
3. **Checksums:** `<file>.sha256` next to each backup. The off-server copy is verified against them.
4. **Weekly restore test** (`BACKUP_VERIFY_WEEKDAY`, default Sunday), `deploy/scripts/verify-backup.sh`:
   - restores the new dump into a **new temporary database**;
   - compares its tables and migration history with the live database;
   - then removes that temporary database.

   The live database is never touched.
5. **Status:** `status/last-run.txt` (time, `ok`/`failed`, file) and `status/last-ok.txt`.
6. **Retention:** deletes backups older than `BACKUP_RETENTION_DAYS` (14), but **never the newest
   `BACKUP_KEEP_MIN` (7)**. A week of failed runs cannot delete the last good backups.

Files are readable only by root and by group `BACKUP_GID` (1000 by default, the group of the deploy user
created by `vps-setup.sh`). Check it on the server with `id -g deploy`, and set `BACKUP_GID` in
`deploy/.env` if it differs.

Check on the server:

```bash
cat /opt/stayhail/backups/status/last-run.txt        # e.g. 20261215T020000Z ok stayhail-20261215T020000Z.dump
docker compose logs --since 48h backup
```

Manual backup now (before a risky change):

```bash
cd /opt/stayhail/app/deploy && docker compose exec -e BACKUP_RUN_ONCE=1 backup sh /scripts/backup-loop.sh
```

## Off-server copy (your PC, free)

`deploy/scripts/Pull-StayHailBackups.ps1` runs on your Windows PC. It uses the OpenSSH client built into
Windows.

How it works:
- **Pull, not push:** your PC logs in to the VPS and downloads. The VPS holds no key or password for your
  PC, so even a fully compromised server cannot reach, delete or encrypt these copies.
- **Downloads only new files**, verifies each against its `.sha256`, never overwrites, and never mirrors
  deletions from the server. A tampered or corrupted file is rejected and the script exits with code 1.
- **Marks copies read-only.**
- **Keeps 90 days** locally, and always at least the newest 14.

One-time setup:
1. Give your PC SSH key access to the deploy user (already done if you followed `vps-setup.sh` from this PC).
2. Pick a folder, ideally on a different disk (or a USB/NAS drive), e.g. `D:\StayHail-backups`.
3. Test it:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\deploy\scripts\Pull-StayHailBackups.ps1 -Server deploy@YOUR_VPS_IP -Destination D:\StayHail-backups
   ```
4. Schedule it daily, after the server's backup hour. Example: 09:00 local time.
   ```powershell
   $a = New-ScheduledTaskAction -Execute powershell.exe -Argument '-NoProfile -ExecutionPolicy Bypass -File "C:\path\to\stayhail\deploy\scripts\Pull-StayHailBackups.ps1" -Server deploy@YOUR_VPS_IP -Destination D:\StayHail-backups'
   Register-ScheduledTask -TaskName 'StayHail backup pull' -Action $a -Trigger (New-ScheduledTaskTrigger -Daily -At 9am)
   ```
   The PC must be on at that time. If it misses a day, the next run catches up: the server keeps at
   least 7 sets.
5. Look at `D:\StayHail-backups\pull-log.txt` now and then. A `FAILED` line needs attention.

Extra protection, all free:
- From time to time, copy the folder to an external drive that is otherwise unplugged. Ransomware on
  your PC cannot reach an unplugged drive.
- Keep this folder private. It holds personal data: guests' contact details and ID documents.

From Linux or macOS instead (no deletions, keeps existing files):
`rsync -av --ignore-existing deploy@VPS:/opt/stayhail/backups/ ~/stayhail-backups/`. Then verify:
`(cd ~/stayhail-backups/db && sha256sum -c *.sha256)`.

Optional and **not free**: storage you rent, such as Contabo Object Storage, or a second small VPS
pulling the same way. Not set up here.

## Restore

**Test a restore without risk** (anywhere with PostgreSQL 17, e.g. this PC). Restore into a new database:
```powershell
createdb -U postgres -O stayhail_owner stayhail_restore_test
pg_restore -U postgres -d stayhail_restore_test D:\StayHail-backups\db\stayhail-<ts>.dump
```

**On the server** (replaces the live data; the API is stopped while it runs, and it asks you to type the
database name):
```bash
cd /opt/stayhail/app/deploy
./scripts/restore.sh /opt/stayhail/backups/db/stayhail-<ts>.dump /opt/stayhail/backups/files/storage-<ts>.tar.gz
docker compose run --rm api node dist/cli/reels-check.js      # every Reel has its files
```

**Restoring from the off-server copy** (the VPS was lost):
1. Set up the new VPS with `vps-setup.sh`, then `deploy/.env`, then `docker compose up -d`.
2. Copy the newest dump and storage archive up (`scp file deploy@NEW_VPS:/opt/stayhail/backups/db/`).
3. Run `restore.sh` as above.
4. Point DNS at the new server.

Restore always needs the same `deploy/.env` secrets: database passwords, `JWT_SECRET` and `OTP_SECRET`.
**Keep a copy of `deploy/.env` in your password manager.** It is not in git or in the backups.

## Tested (local rehearsal, 15 Dec)

- **Backup run against the rehearsal database:** dump verified (501 entries) and checksummed; media
  archive verified.
- **Weekly restore test:** restored into a temporary database; 32 tables and 19 migrations matched; the
  temporary database was removed; the other databases were unchanged.
- **Failure path:** an archive failure and an unreachable database were each marked `failed`, and
  nothing older was deleted.
- **Retention:** 5 expired sets were removed and the newest 7 kept. A failed run deleted nothing.
- **Pull script** (in local-folder mode; the SSH transfer itself was not tested, because no server exists yet):
  - new files were copied, verified and marked read-only;
  - a second run copied nothing;
  - a tampered file was rejected with exit code 1;
  - local retention kept the minimum.
