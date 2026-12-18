# Changelog

What changed in each release of Homefarer, newest first. Anything someone
running their own server needs to do is under **When you update**.

Releases are tagged `vX.Y.Z` and published as `ghcr.io/rjfield/homefarer:X.Y.Z`
(and `X.Y`). Images built from `main` between releases are `latest` and
`sha-<commit>`.

## Unreleased

### Self-hosting

- Install from the published image, with no clone and no build: download
  `docker-compose.yml`, run `docker run --rm ghcr.io/rjfield/homefarer setup <address> > .env`,
  then `docker compose up -d`.
- The image is published for both Intel/AMD (`linux/amd64`) and ARM
  (`linux/arm64`: Raspberry Pi 4 and 5, ARM NAS models, Apple-silicon Macs),
  with build provenance and a software bill of materials.
- Nightly database backups into `./backups`, kept for 7 days and then weekly
  for 4 weeks (`BACKUP_HOUR`, `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_WEEKS`, `TZ`).
- A backup is saved automatically before an update changes the database.
- `backup`, `backups` and `restore <file>` commands:
  `docker compose run --rm app <command>`.
- The server's version shows in `/api/health` and on the Household page.
- `HOMEFARER_TAG` picks which image to run: `latest`, a release line such as
  `0.2`, or an exact release.

### When you update

- If you installed from a git checkout with `docker compose up -d --build`:
  the compose file now downloads the published image instead. Either switch to
  the image (`docker compose pull && docker compose up -d`), or keep building
  with `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.
- A `backups` folder appears next to `docker-compose.yml`. Copy it somewhere
  off the machine as well.
