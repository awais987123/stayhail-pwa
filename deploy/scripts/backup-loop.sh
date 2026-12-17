#!/bin/sh
# Daily PostgreSQL dump (custom format) + uploaded-files archive, verified, with checksums and retention.
#
# Runs in the `backup` service (postgres:17-alpine) as a loop. Each run:
#   1. pg_dump → db/stayhail-<ts>.dump, then checks the dump is readable (pg_restore --list) and complete
#      (contains the migration history and the core tables). A failed check deletes nothing older.
#   2. tar of the storage volume (photos, documents, Reels; not reels/tmp) → files/storage-<ts>.tar.gz,
#      then checks the archive can be listed.
#   3. writes <file>.sha256 next to each file (used by pull-backups scripts to verify off-server copies)
#      and records the result in status/last-run.txt.
#   4. on BACKUP_VERIFY_WEEKDAY (default 7 = Sunday) restores the new dump into a temporary database,
#      compares it with the live one, then removes that temporary database (verify-backup.sh).
#   5. deletes backups older than BACKUP_RETENTION_DAYS, but never the newest BACKUP_KEEP_MIN (default 7)
#      verified sets, so a run of failed days cannot remove the last good backups.
#
#   BACKUP_RUN_ONCE=1        one run now, then exit (manual backup / testing)
#   BACKUP_ROOT, STORAGE_ROOT default /backups and /storage (as mounted in docker-compose.yml)
set -eu
BACKUP_ROOT="${BACKUP_ROOT:-/backups}"
STORAGE_ROOT="${STORAGE_ROOT:-/storage}"
KEEP_MIN="${BACKUP_KEEP_MIN:-7}"
VERIFY_WEEKDAY="${BACKUP_VERIFY_WEEKDAY:-7}"
HERE="$(cd "$(dirname "$0")" && pwd)"
# Backups contain personal data. Readable only by root and by BACKUP_GID (the server's deploy user's
# group, 1000 by default), so the deploy user can copy them off the server and nobody else can read them.
umask 027
GID="${BACKUP_GID:-1000}"
mkdir -p "$BACKUP_ROOT/db" "$BACKUP_ROOT/files" "$BACKUP_ROOT/status"
chgrp "$GID" "$BACKUP_ROOT" "$BACKUP_ROOT/db" "$BACKUP_ROOT/files" "$BACKUP_ROOT/status" 2>/dev/null || true

log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) backup: $*"; }
sha() { (cd "$(dirname "$1")" && sha256sum "$(basename "$1")" > "$(basename "$1").sha256"); chgrp "$GID" "$1" "$1.sha256" 2>/dev/null || true; }

run_once() {
  ts=$(date -u +%Y%m%dT%H%M%SZ)
  db="$BACKUP_ROOT/db/stayhail-$ts.dump"
  files="$BACKUP_ROOT/files/storage-$ts.tar.gz"
  status=ok

  if pg_dump --format=custom --file="$db.part" "$DB_NAME"; then
    toc=$(pg_restore --list "$db.part" 2>/dev/null || true)
    entries=$(printf '%s\n' "$toc" | grep -cv '^;' || true)
    missing=""
    for t in "_migrations applied" "public bookings" "public notifications" "public payments" "auth users"; do
      printf '%s\n' "$toc" | grep -q "TABLE DATA $t " || missing="$missing ${t% *}.${t#* }"
    done
    if [ "$entries" -gt 0 ] && [ -z "$missing" ]; then
      mv "$db.part" "$db"; sha "$db"
      log "database ok: $(basename "$db") ($(wc -c < "$db") bytes, $entries entries)"
    else
      log "DATABASE BACKUP FAILED VERIFICATION: $ts (entries=$entries, missing:${missing:- none})" >&2
      rm -f "$db.part"; status=failed
    fi
  else
    log "DATABASE BACKUP FAILED: $ts" >&2
    rm -f "$db.part"; status=failed
  fi

  # reels/tmp holds in-flight uploads and FFmpeg outputs: never backed up (finished files are renamed
  # into reels/originals|processed|thumbnails atomically, so the archive never holds half a file).
  if tar -czf "$files.part" -C "$STORAGE_ROOT" --exclude=./reels/tmp . && tar -tzf "$files.part" > /dev/null; then
    mv "$files.part" "$files"; sha "$files"
    log "files ok: $(basename "$files") ($(wc -c < "$files") bytes)"
  else
    log "FILES BACKUP FAILED: $ts" >&2
    rm -f "$files.part"; status=failed
  fi

  if [ "$status" = ok ] && [ "$(date -u +%u)" = "$VERIFY_WEEKDAY" ]; then
    if sh "$HERE/verify-backup.sh" "$db"; then log "weekly restore test ok"; else log "WEEKLY RESTORE TEST FAILED" >&2; status=failed; fi
  fi

  printf '%s %s %s\n' "$ts" "$status" "$(basename "$db")" > "$BACKUP_ROOT/status/last-run.txt"
  [ "$status" = ok ] && printf '%s\n' "$ts" > "$BACKUP_ROOT/status/last-ok.txt"

  # Retention: older than BACKUP_RETENTION_DAYS, but always keep the newest KEEP_MIN of each kind.
  for kind in "db/*.dump" "files/*.tar.gz"; do
    # shellcheck disable=SC2086
    ls -1t $BACKUP_ROOT/$kind 2>/dev/null | tail -n +"$((KEEP_MIN + 1))" | while read -r f; do
      if [ -n "$(find "$f" -mtime +"$BACKUP_RETENTION_DAYS" 2>/dev/null)" ]; then rm -f "$f" "$f.sha256"; log "retention: removed $(basename "$f")"; fi
    done
  done
  [ "$status" = ok ]
}

if [ "${BACKUP_RUN_ONCE:-0}" = 1 ]; then run_once; exit $?; fi

echo "backup service: daily at ${BACKUP_HOUR_UTC}:00 UTC, keeping ${BACKUP_RETENTION_DAYS} days (at least $KEEP_MIN sets); restore test on weekday $VERIFY_WEEKDAY"
while true; do
  now=$(date -u +%s)
  next=$(( (now / 86400) * 86400 + BACKUP_HOUR_UTC * 3600 ))
  [ "$next" -le "$now" ] && next=$((next + 86400))
  sleep $((next - now))
  run_once || true
done
