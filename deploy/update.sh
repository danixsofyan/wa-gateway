#!/bin/sh
# Pull-based deploy: run from cron. Restarts the gateway only when a newer image exists.
# flock skips a run while the previous one is still pulling, so two runs never recreate at once.
set -eu
cd "$(dirname "$0")/.."
exec 9>.update.lock
flock -n 9 || exit 0
docker compose pull --quiet gateway
docker compose up -d --remove-orphans --no-build gateway
docker image prune -f >/dev/null || true
