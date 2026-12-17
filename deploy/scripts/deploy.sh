#!/usr/bin/env bash
# Pull the latest code and (re)deploy. Run on the VPS from /opt/stayhail/app.
set -euo pipefail
cd "$(dirname "$0")/../.."
git pull --ff-only
cd deploy
[ -f .env ] || { echo "deploy/.env missing — copy .env.example and fill it in"; exit 1; }
chmod 600 .env
docker compose build
docker compose up -d
docker compose ps
