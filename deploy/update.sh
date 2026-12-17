#!/bin/sh
# Pull-based deploy: run from cron. Restarts the gateway only when a newer image exists.
set -eu
cd "$(dirname "$0")/.."
docker compose pull --quiet gateway
docker compose up -d --remove-orphans gateway
docker image prune -f >/dev/null
