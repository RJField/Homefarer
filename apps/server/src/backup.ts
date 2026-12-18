/**
 * Database backups for self-hosted servers.
 *
 * Everything Homefarer keeps is in Postgres, so a `pg_dump` of the database
 * is a complete backup. With BACKUP_DIR set (the Docker setup sets it to
 * /backups), the server makes one every night, keeps the last few days and
 * weeks, and makes one before a migration changes the database. `homefarer
 * backup` and `homefarer restore <file>` do it by hand (see src/cli.ts).
 *
 * This reads process.env itself instead of src/env.ts, so the migration
 * script and the command line can use it without the rest of the config.
 */
import { spawn } from "node:child_process";
import { chmod, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";

export interface BackupConfig {
  /** Where backups go. Unset: no automatic backups. */
  dir: string | null;
  /** Hour of the day (0–23, the server's time zone) for the nightly backup. */
  hour: number;
  /** Nightly backups kept, one per day. */
  keepDays: number;
  /** Weekly backups kept after that, one per week. */
  keepWeeks: number;
}

function wholeNumber(value: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number((value ?? "").trim());
  if (!value?.trim() || !Number.isInteger(n) || n < min || n > max) return fallback;
  return n;
}

export function backupConfig(source: NodeJS.ProcessEnv = process.env): BackupConfig {
  const dir = source.BACKUP_DIR?.trim();
  return {
    dir: dir ? dir : null,
    hour: wholeNumber(source.BACKUP_HOUR, 3, 0, 23),
    keepDays: wholeNumber(source.BACKUP_KEEP_DAYS, 7, 1, 365),
    keepWeeks: wholeNumber(source.BACKUP_KEEP_WEEKS, 4, 0, 520),
  };
}

/**
 * The connection for pg_dump and pg_restore: the address without its
 * password, which goes in PGPASSWORD so it never shows in a process list.
 */
export function connectionFor(databaseUrl: string): { url: string; env: NodeJS.ProcessEnv } {
  const u = new URL(databaseUrl);
  const password = decodeURIComponent(u.password);
  u.password = "";
  return { url: u.toString(), env: { ...process.env, ...(password ? { PGPASSWORD: password } : {}) } };
}

/** Runs a Postgres tool, failing with its own error output. */
export function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "inherit", "pipe"] });
    let errors = "";
    child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
    child.on("error", (e: NodeJS.ErrnoException) =>
      reject(e.code === "ENOENT" ? new Error(`${command} isn't installed here. Run this inside the Homefarer container.`) : e),
    );
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(errors.trim() || `${command} failed (${code})`))));
  });
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 2026-12-18_030000, in the server's time zone. */
export function stamp(at: Date): string {
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}_${time}`;
}

/**
 * Backup file names. Nightly ones are `homefarer-<stamp>.dump`; one made for a
 * reason puts it before the stamp: `pre-update`, `pre-restore` or `manual`.
 */
const NAME = /^homefarer-(?:([a-z]+(?:-[a-z]+)*)-)?(\d{4}-\d{2}-\d{2})_(\d{4}|\d{6})\.dump$/;

export interface BackupFile {
  name: string;
  /** null for the nightly backups. */
  reason: string | null;
  /** The day in the name, YYYY-MM-DD. */
  day: string;
}

export function parseBackupName(name: string): BackupFile | null {
  const m = NAME.exec(name);
  if (!m) return null;
  return { name, reason: m[1] ?? null, day: m[2]! };
}

export type BackupReason = "pre-update" | "pre-restore" | "manual";

/** Dumps the database into `dir`, returning the file's path. Written under another name first, so a cut-off dump never looks finished. */
export async function backupNow(databaseUrl: string, dir: string, reason?: BackupReason, at = new Date()): Promise<string> {
  await mkdir(dir, { recursive: true });
  const name = `homefarer-${reason ? `${reason}-` : ""}${stamp(at)}.dump`;
  const file = join(dir, name);
  const partial = `${file}.partial`;
  const { url, env } = connectionFor(databaseUrl);
  try {
    // Custom format: compressed, and pg_restore can put back all of it or part.
    await run("pg_dump", ["--format=custom", "--no-owner", `--file=${partial}`, `--dbname=${url}`], env);
    await chmod(partial, 0o600);
    await rename(partial, file);
  } catch (e) {
    await rm(partial, { force: true });
    throw e;
  }
  return file;
}

/** The Monday that starts the ISO week of a YYYY-MM-DD day. */
function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Which backups to delete: of the nightly ones, the newest of each of the last
 * `keepDays` days stays, then the newest of each of the `keepWeeks` weeks
 * before. Of the others, the three newest of each reason stay. Files that
 * don't look like Homefarer backups are never touched.
 */
export function backupsToDelete(names: string[], keepDays: number, keepWeeks: number): string[] {
  const files = names.map(parseBackupName).filter((f): f is BackupFile => f !== null);
  // Names sort by time within a reason, so newest first is reverse order.
  const newestFirst = (a: BackupFile, b: BackupFile) => (a.name < b.name ? 1 : -1);
  const keep = new Set<string>();

  const nightly = files.filter((f) => f.reason === null).sort(newestFirst);
  const days = new Set<string>();
  // The weeks the kept days fall in are covered already.
  const coveredWeeks = new Set<string>();
  let weeklyKept = 0;
  for (const f of nightly) {
    if (days.has(f.day)) continue;
    if (days.size < keepDays) {
      days.add(f.day);
      coveredWeeks.add(weekOf(f.day));
      keep.add(f.name);
    } else if (weeklyKept < keepWeeks && !coveredWeeks.has(weekOf(f.day))) {
      coveredWeeks.add(weekOf(f.day));
      weeklyKept++;
      keep.add(f.name);
    }
  }

  const byReason = new Map<string, BackupFile[]>();
  for (const f of files) if (f.reason !== null) byReason.set(f.reason, [...(byReason.get(f.reason) ?? []), f]);
  for (const list of byReason.values()) for (const f of list.sort(newestFirst).slice(0, 3)) keep.add(f.name);

  return files.filter((f) => !keep.has(f.name)).map((f) => f.name);
}

export async function pruneBackups(dir: string, keepDays: number, keepWeeks: number): Promise<string[]> {
  const doomed = backupsToDelete(await readdir(dir), keepDays, keepWeeks);
  for (const name of doomed) await rm(join(dir, name), { force: true });
  return doomed;
}

/** The newest finished backup in `dir`, of any kind, and when it was written. */
export async function latestBackup(dir: string): Promise<{ name: string; at: Date } | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return null;
  }
  let latest: { name: string; at: Date } | null = null;
  for (const name of names) {
    if (!parseBackupName(name)) continue;
    const { mtime } = await stat(join(dir, name));
    if (!latest || mtime > latest.at) latest = { name, at: mtime };
  }
  return latest;
}

/** Whether tonight's backup is due: it's past the backup hour and there's no nightly backup from today yet. */
export function nightlyDue(names: string[], hour: number, now: Date): boolean {
  if (now.getHours() < hour) return false;
  const today = stamp(now).slice(0, 10);
  return !names.some((n) => {
    const f = parseBackupName(n);
    return f !== null && f.reason === null && f.day === today;
  });
}

/**
 * Checks every few minutes whether the nightly backup is due, and makes it.
 * A server that was off at the backup hour makes it when it next runs.
 */
export function scheduleBackups(databaseUrl: string, config: BackupConfig, log = console): () => void {
  const dir = config.dir;
  if (!dir) return () => {};
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await mkdir(dir, { recursive: true });
      if (!nightlyDue(await readdir(dir), config.hour, new Date())) return;
      const file = await backupNow(databaseUrl, dir);
      const removed = await pruneBackups(dir, config.keepDays, config.keepWeeks);
      log.log(`Backup saved: ${file}${removed.length ? ` (removed ${removed.length} old)` : ""}`);
    } catch (e) {
      log.error(`Backup failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(tick, 10 * 60 * 1000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
