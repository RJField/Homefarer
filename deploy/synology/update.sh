#!/bin/sh
# Updates Homefarer to the newest image: backs up the database first, then
# downloads the new image, restarts the app on it (database changes run on
# start) and deletes old images. Run it from DSM Task Scheduler as root; see
# docs/self-hosting/synology.md.
set -eu
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

if docker compose version >/dev/null 2>&1; then
  compose() { docker compose "$@"; }
else
  compose() { docker-compose "$@"; }
fi

sh "$DIR/backup.sh"
compose pull
compose up -d
docker image prune -f
echo "Homefarer is up to date."
