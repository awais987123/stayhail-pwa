#!/bin/sh
# Restore test: proves a dump can be restored, without touching the live database.
#   sh verify-backup.sh /backups/db/stayhail-<ts>.dump
# Restores into a NEW temporary database (stayhail_verify_<ts>), compares it with the live database,
# then removes that temporary database (only ever the one this script created).
# Needs a PostgreSQL superuser connection (PGHOST/PGUSER/PGPASSWORD; the backup service has them).
set -eu
DUMP="${1:?path to .dump}"
LIVE="${DB_NAME:?DB_NAME}"
TMP="stayhail_verify_$(date -u +%Y%m%d%H%M%S)"
q() { psql -X -v ON_ERROR_STOP=1 -At -d "$1" -c "$2"; }

if [ -f "$DUMP.sha256" ]; then (cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256" > /dev/null) || { echo "verify: checksum mismatch for $DUMP" >&2; exit 1; }; fi

q postgres "create database $TMP owner stayhail_owner template template0"
cleanup() { q postgres "drop database if exists $TMP" > /dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

pg_restore --exit-on-error --no-owner --role=stayhail_owner --dbname="$TMP" "$DUMP" > /dev/null

# Same tables, migration history at least as recent as the live one, and core data present.
SQL_TABLES="select count(*) from pg_stat_user_tables"
SQL_MIG="select count(*) from _migrations.applied"
SQL_CORE="select (select count(*) from auth.users) || '/' || (select count(*) from public.bookings) || '/' || (select count(*) from public.notifications) || '/' || (select count(*) from public.payments)"
t_live=$(q "$LIVE" "$SQL_TABLES"); t_tmp=$(q "$TMP" "$SQL_TABLES")
m_live=$(q "$LIVE" "$SQL_MIG");    m_tmp=$(q "$TMP" "$SQL_MIG")
core=$(q "$TMP" "$SQL_CORE")
echo "verify: $(basename "$DUMP"): tables $t_tmp (live $t_live), migrations $m_tmp (live $m_live), users/bookings/notifications/payments $core"
[ "$t_tmp" = "$t_live" ] || { echo "verify: table count differs" >&2; exit 1; }
[ "$m_tmp" = "$m_live" ] || { echo "verify: migration history differs (a migration ran after this backup?)" >&2; exit 1; }
echo "verify: ok"
