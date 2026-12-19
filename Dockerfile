# One image: the API server, which also serves the web app, plus the Postgres
# tools for backups. Published for linux/amd64 and linux/arm64 by CI.
#
# WEB_APP=skip leaves the web app out, for CI's install test, which only
# checks installing, upgrading, backups and restores. Images people run are
# always built with the web app.
ARG WEB_APP=build

FROM node:25-slim AS base
# pnpm is fetched once at build time into COREPACK_HOME, where the node user
# can use it too, so `docker compose exec app pnpm demo` needs no download.
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1 COREPACK_HOME=/opt/corepack
RUN corepack enable
WORKDIR /repo

# The web app is the same on every platform, so it's built once, on the
# machine doing the build, instead of under emulation for each platform.
FROM --platform=$BUILDPLATFORM node:25-slim AS web-deps
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN corepack enable
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile

FROM web-deps AS web-build
COPY . .
RUN pnpm --filter @homefarer/mobile exec expo export --platform web --output-dir dist

FROM --platform=$BUILDPLATFORM busybox AS web-skip
RUN mkdir -p /repo/apps/mobile/dist && \
    echo '<!doctype html><title>Homefarer</title><p>This image was built without the web app.</p>' > /repo/apps/mobile/dist/index.html

FROM web-${WEB_APP} AS web

# pg_dump and pg_restore for backups, with the libraries they need, from the
# official Postgres image on the same Debian release as node:22-slim. They
# stay in their own folder, so the app's own libraries are untouched.
FROM postgres:17-bookworm AS pgtools
RUN set -eu; mkdir -p /pgtools/bin /pgtools/lib; \
    for tool in pg_dump pg_restore; do cp /usr/lib/postgresql/17/bin/$tool /pgtools/bin/; done; \
    ldd /pgtools/bin/pg_dump /pgtools/bin/pg_restore | awk '/=> \// { print $3 }' | sort -u | \
      grep -v -E '/(libc|libm|libdl|libpthread|librt|ld-linux[^/]*)\.so' | xargs -I{} cp -L {} /pgtools/lib/

FROM base AS runtime
ENV NODE_ENV=production
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/mobile/package.json apps/mobile/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @homefarer/server...
COPY --from=pgtools /pgtools /opt/pgtools
RUN set -eu; for tool in pg_dump pg_restore; do \
      printf '#!/bin/sh\nLD_LIBRARY_PATH=/opt/pgtools/lib exec /opt/pgtools/bin/%s "$@"\n' "$tool" > /usr/local/bin/$tool; \
      chmod +x /usr/local/bin/$tool; \
    done; \
    pg_dump --version; \
    mkdir -p /backups && chown node:node /backups && chmod -R a+rX /opt/corepack
COPY packages/shared packages/shared
COPY apps/server apps/server
COPY --from=web /repo/apps/mobile/dist apps/mobile/dist
COPY docker-entrypoint.sh /usr/local/bin/homefarer
# A checkout on Windows can give the script Windows line endings, which
# stop it from running at all; strip them, and make sure it's executable.
RUN sed -i 's/\r$//' /usr/local/bin/homefarer && chmod 755 /usr/local/bin/homefarer
# Set by CI from the release tag; shown in the app and in /api/health.
ARG HOMEFARER_VERSION=""
ENV HOMEFARER_VERSION=$HOMEFARER_VERSION
WORKDIR /repo/apps/server
EXPOSE 3000
# The entry point starts as root only to make the backup folder writable,
# then runs everything as the node user.
ENTRYPOINT ["homefarer"]
CMD ["start"]
