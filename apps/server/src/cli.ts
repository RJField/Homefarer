/**
 * Commands for whoever runs a Homefarer server. In the Docker image they run
 * as `docker compose run --rm app <command>` (or `docker run --rm <image>
 * <command>` for setup); from a checkout, `pnpm --filter @homefarer/server cli <command>`.
 *
 *   setup [address]   Prints a ready .env with fresh secrets.
 *   backup            Backs up the database now.
 *   backups           Lists the backups.
 *   restore <file>    Puts a backup back, replacing what's in the database.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, isAbsolute, join, resolve } from "node:path";
import postgres from "postgres";
import { backupConfig, backupNow, connectionFor, parseBackupName, pruneBackups, run } from "./backup";
import { serverVersion } from "./version";

const [command, ...args] = process.argv.slice(2);

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const secret = () => randomBytes(32).toString("hex");

function setup(address = "http://localhost:3000") {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return fail(`"${address}" isn't a web address. Give the full address, such as https://homefarer.example.com`);
  }
  const publicUrl = url.origin;
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    console.error("Note: passkeys, offline use and notifications need https. See the HTTPS options in the self-hosting guide.");
  }
  // Hex secrets have no characters that would need escaping inside DATABASE_URL.
  console.log(`# Homefarer settings, made by \`homefarer setup\` (${serverVersion}). Keep this file private.
# Every setting is explained in the self-hosting guide: https://github.com/RJField/Homefarer/blob/main/docs/self-hosting/README.md

POSTGRES_PASSWORD=${secret()}
BETTER_AUTH_SECRET=${secret()}
# The address people use to reach Homefarer. Pick the final one before people start
# using it: passkeys, sign-ins and links are tied to it.
PUBLIC_URL=${publicUrl}

# Who can make an account: invite (the first person, then only people a household invited) or open
SIGN_UPS=invite

# Your time zone, such as Europe/Berlin or America/Los_Angeles. Nightly backups
# go to ./backups at BACKUP_HOUR (0-23) in this time zone.
TZ=Etc/UTC
BACKUP_HOUR=3
BACKUP_KEEP_DAYS=7
BACKUP_KEEP_WEEKS=4

# https: caddy, tailscale or cloudflare (see "HTTPS" in the guide), or empty for none.
# With one of them, set HOMEFARER_LISTEN=127.0.0.1:3000 too.
COMPOSE_PROFILES=
HOMEFARER_LISTEN=
# For tailscale: an auth key. For cloudflare: the tunnel token.
TS_AUTHKEY=
CLOUDFLARE_TUNNEL_TOKEN=

# Optional. Each is explained in the guide; leave blank to keep it off.
# AI: off, anthropic (Claude, needs AI_API_KEY) or openai-compatible (your own model server)
AI_PROVIDER=off
AI_API_KEY=
AI_BASE_URL=
AI_MODEL=
# Email for invites and "forgot password", such as smtps://user:password@mail.example.com:465
SMTP_URL=
MAIL_FROM=
# Text messages: off, android (your own phone and SIM) or twilio. The guide lists the other settings each needs.
TEXT_PROVIDER=off
# Sign in with Google and Google Calendar
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=`);
}

function databaseUrl(): string {
  return process.env.DATABASE_URL || fail("Set DATABASE_URL, or run this inside the Homefarer container.");
}

function backupDir(): string {
  return backupConfig().dir ?? fail("Set BACKUP_DIR to the folder for backups (the Docker setup uses /backups).");
}

function size(file: string): string {
  const bytes = statSync(file).size;
  return bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(bytes / 1024)} KB`;
}

async function backup() {
  const dir = backupDir();
  const file = await backupNow(databaseUrl(), dir, "manual");
  const { keepDays, keepWeeks } = backupConfig();
  await pruneBackups(dir, keepDays, keepWeeks);
  console.log(`Backup saved: ${file} (${size(file)})`);
}

function listBackups() {
  const dir = backupDir();
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => parseBackupName(n)) : [];
  const time = (n: string) => statSync(join(dir, n)).mtimeMs;
  names.sort((a, b) => time(b) - time(a));
  if (names.length === 0) return console.log(`No backups in ${dir} yet.`);
  for (const n of names) console.log(`${n}  ${size(join(dir, n))}`);
}

/** The backup to restore: a path, or the name of a file in the backup folder. */
function findBackup(given: string | undefined): string {
  if (!given) return fail("Say which backup to restore: homefarer restore <file>. `homefarer backups` lists them.");
  const candidates = [isAbsolute(given) ? given : resolve(given)];
  const dir = backupConfig().dir;
  if (dir) candidates.push(join(dir, basename(given)));
  return candidates.find((f) => existsSync(f) && statSync(f).isFile()) ?? fail(`No backup at ${given}.`);
}

async function restore() {
  const file = findBackup(args[0]);
  const url = databaseUrl();
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    // Restoring under a running server would mix two versions of the data.
    const [running] = await sql`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and application_name = 'homefarer-server'`;
    if (running && running.n > 0) {
      fail("Homefarer is still running. Stop it first with `docker compose stop app`, then run the restore again.");
    }

    // What's there now is kept too, in case this was the wrong backup.
    const [tables] = await sql`select count(*)::int as n from pg_tables where schemaname = 'public'`;
    if (tables && tables.n > 0) {
      const dir = backupConfig().dir ?? resolve(file, "..");
      console.log(`Saved what was there before as ${await backupNow(url, dir, "pre-restore")}`);
    }

    // Start from an empty database, so tables from a newer version don't stay behind.
    await sql.unsafe(`
      drop schema if exists drizzle cascade;
      drop schema if exists public cascade;
      create schema public;
      do $$ begin
        if not exists (select from pg_roles where rolname = 'homefarer_app') then create role homefarer_app nologin; end if;
      end $$;`);
  } finally {
    await sql.end();
  }

  const { url: target, env } = connectionFor(url);
  await run("pg_restore", ["--no-owner", "--exit-on-error", "--single-transaction", `--dbname=${target}`, file], env);
  console.log(`Restored ${basename(file)}. Start Homefarer again with \`docker compose start app\`.`);
}

const commands: Record<string, () => unknown> = {
  setup: () => setup(args[0]),
  backup,
  backups: listBackups,
  restore,
};

const chosen = command ? commands[command] : undefined;
if (!chosen) {
  fail(`Homefarer ${serverVersion}. Commands:
  setup [address]   print a ready .env with fresh secrets
  backup            back up the database now
  backups           list the backups
  restore <file>    put a backup back (stop the app first)`);
} else {
  try {
    await chosen();
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}
