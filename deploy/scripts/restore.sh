#!/usr/bin/env bash
# Restore a database dump (and optionally the uploaded files) into the running stack.
#   ./restore.sh /opt/stayhail/backups/db/stayhail-<ts>.dump [/opt/stayhail/backups/files/storage-<ts>.tar.gz]
# DESTRUCTIVE: replaces the current database contents. Stops the API while restoring.
set -euo pipefail
DUMP="${1:?path to .dump file}"; FILES="${2:-}"
cd "$(dirname "$0")/.."
source .env
read -r -p "This REPLACES database '$DB_NAME' with $DUMP. Type the database name to continue: " ok
[ "$ok" = "$DB_NAME" ] || { echo "aborted"; exit 1; }
docker compose stop api
docker compose exec -T postgres pg_restore -U postgres -d "$DB_NAME" --clean --if-exists --single-transaction < "$DUMP"
if [ -n "$FILES" ]; then
  docker compose run --rm -T -v "$(realpath "$FILES")":/restore.tar.gz:ro --entrypoint sh api -c 'tar -xzf /restore.tar.gz -C /data/storage'
fi
docker compose start api
echo "restore complete"
