#!/bin/sh
# Saves a copy of the Homefarer database to ./backups and deletes copies
# older than KEEP_DAYS (14 by default). Run it from DSM Task Scheduler as
# root; see docs/self-hosting/synology.md.
set -eu
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
DIR="$(cd "$(dirname "$0")" && pwd)"
KEEP_DAYS="${KEEP_DAYS:-14}"

mkdir -p "$DIR/backups"
OUT="$DIR/backups/homefarer-$(date +%Y-%m-%d_%H%M).dump"

# Custom format: compressed, and pg_restore can restore all or part of it.
docker exec homefarer-db pg_dump -U homefarer -d homefarer -Fc > "$OUT.partial"
mv "$OUT.partial" "$OUT"
chmod 600 "$OUT"

find "$DIR/backups" -name 'homefarer-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Saved $OUT ($(du -h "$OUT" | cut -f1))"
