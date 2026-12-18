#!/bin/sh
# The Homefarer image's entry point.
#
#   (no command) or start   migrate the database, then run the server
#   setup | backup | backups | restore   the commands in apps/server/src/cli.ts
#   anything else           run it as given
set -eu

# Started as root (the default): make sure the backup folder, often a
# folder on the host that Docker created as root, is writable, then carry
# on as the unprivileged node user.
if [ "$(id -u)" = "0" ]; then
  if [ -n "${BACKUP_DIR:-}" ]; then
    mkdir -p "$BACKUP_DIR"
    chown node:node "$BACKUP_DIR" 2>/dev/null || echo "Note: couldn't hand $BACKUP_DIR to the app; backups may fail." >&2
  fi
  HOME=/home/node exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi

case "${1:-start}" in
  start)
    ./node_modules/.bin/tsx src/db/migrate.ts
    exec ./node_modules/.bin/tsx src/index.ts
    ;;
  setup | backup | backups | restore)
    exec ./node_modules/.bin/tsx src/cli.ts "$@"
    ;;
  *)
    exec "$@"
    ;;
esac
