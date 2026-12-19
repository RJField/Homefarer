#!/bin/sh
# Installs Homefarer from an image the way the README says, then checks
# that it works, backs up, restores, and (with an older image) upgrades.
# CI runs it on every pull request and on main.
#
#   deploy/test/install-test.sh <image> [older image to upgrade from]
#
# Needs Docker with Compose, and curl. Uses port 3000 and a temporary folder.
set -eu

NEW_IMAGE="$1"
OLD_IMAGE="${2:-}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DIR="$(mktemp -d)"
URL="http://localhost:3000"
cd "$DIR"

step() { printf '\n== %s\n' "$*"; }
fail() {
  printf '\nFAILED: %s\n' "$*" >&2
  docker compose logs app --tail 60 >&2 || true
  exit 1
}
cleanup() { docker compose down -v >/dev/null 2>&1 || true; }
trap cleanup EXIT

# The compose file names ghcr.io/rjfield/homefarer:<HOMEFARER_TAG>, so the
# images under test get local tags of that name.
docker tag "$NEW_IMAGE" ghcr.io/rjfield/homefarer:install-test-new
[ -z "$OLD_IMAGE" ] || docker tag "$OLD_IMAGE" ghcr.io/rjfield/homefarer:install-test-old

use() { sed -i '/^HOMEFARER_TAG=/d' .env && echo "HOMEFARER_TAG=$1" >> .env; }

wait_healthy() {
  i=0
  until curl -fsS "$URL/api/health" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -lt 60 ] || fail "the app didn't answer /api/health"
    sleep 2
  done
}

# Signs in as the demo household's owner and counts their lists, through
# the app's real database role (row-level security included).
count_lists() {
  rm -f cookies
  curl -fsS -c cookies -H "Origin: $URL" -H 'Content-Type: application/json' \
    -d '{"email":"robin@demo.test","password":"homefarer demo"}' "$URL/api/auth/sign-in/email" >/dev/null ||
    fail "couldn't sign in as the demo owner"
  curl -fsS -b cookies "$URL/api/lists" | grep -o '"id"' | wc -l | tr -d ' '
}

step "setup writes a .env"
cp "$REPO/docker-compose.yml" .
docker run --rm "$NEW_IMAGE" setup "$URL" > .env
grep -q '^BETTER_AUTH_SECRET=[0-9a-f]\{64\}$' .env || fail "setup didn't write a secret"
grep -q "^PUBLIC_URL=$URL$" .env || fail "setup didn't write the address"
grep -q '^BACKUP_HOUR=' .env || fail "setup didn't write a backup hour"
# The nightly backup only runs once the clock is past BACKUP_HOUR (3 by
# default), so between midnight and 3 AM UTC none would appear. Hour 0 is
# always past, whenever CI runs.
sed -i 's/^BACKUP_HOUR=.*/BACKUP_HOUR=0/' .env

FIRST="${OLD_IMAGE:+install-test-old}"
step "start ${FIRST:-install-test-new}"
use "${FIRST:-install-test-new}"
docker compose up -d
wait_healthy

step "fill it with the demo household"
docker compose exec -T app pnpm --silent demo >/dev/null
LISTS="$(count_lists)"
[ "$LISTS" -gt 0 ] || fail "the demo owner sees no lists"
echo "The demo owner sees $LISTS lists."

if [ -n "$OLD_IMAGE" ]; then
  step "upgrade to the new image"
  use install-test-new
  docker compose up -d
  wait_healthy
  [ "$(count_lists)" = "$LISTS" ] || fail "the lists changed in the upgrade"
fi

step "the new image reports its version"
curl -fsS "$URL/api/health" | grep -q '"version":"' || fail "/api/health has no version"

step "nightly backup and a backup by hand"
i=0
until ls backups/homefarer-2*.dump >/dev/null 2>&1; do
  i=$((i + 1))
  [ "$i" -lt 30 ] || fail "no nightly backup appeared in ./backups"
  sleep 2
done
docker compose run --rm -T app backup
MANUAL="$(ls backups/ | grep '^homefarer-manual-' | head -1)"
[ -n "$MANUAL" ] || fail "the backup command made no file"
docker compose run --rm -T app backups | grep -q "$MANUAL" || fail "backups doesn't list $MANUAL"

step "restore refuses while the app runs"
if docker compose run --rm -T app restore "$MANUAL" >/dev/null 2>&1; then fail "restore ran under a running app"; fi

step "restore a backup"
docker compose exec -T db psql -U homefarer -d homefarer -qc 'delete from list_item' >/dev/null
docker compose stop app
docker compose run --rm -T app restore "$MANUAL"
ls backups/ | grep -q '^homefarer-pre-restore-' || fail "restore didn't keep what was there"
docker compose start app
wait_healthy
[ "$(count_lists)" = "$LISTS" ] || fail "the lists didn't come back"
ITEMS="$(docker compose exec -T db psql -U homefarer -d homefarer -tAc 'select count(*) from list_item')"
[ "$ITEMS" -gt 0 ] || fail "the list items didn't come back"

step "all good"
