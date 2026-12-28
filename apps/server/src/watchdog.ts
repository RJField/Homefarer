/**
 * Keeps a stuck server from staying stuck. Docker marks the container
 * unhealthy when /api/health stops answering, but doesn't restart it; this
 * exits instead, and `restart: unless-stopped` starts it again, so an outage
 * lasts a couple of minutes rather than until someone notices.
 */
import { Worker } from "node:worker_threads";
import postgres from "postgres";

import { sql, systemSql } from "./db";
import { env } from "./env";

const CHECK_EVERY_MS = 30_000;
const DATABASE_WAIT_MS = 5_000;
/** Four failed checks in a row, two minutes, before giving up. */
const FAILURES_ALLOWED = 4;
/** The main thread is blocked when it hasn't checked in for this long. */
const BLOCKED_MS = 90_000;

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${ms / 1000}s`)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/** Whether queries through both sets of the server's connections answer within a few seconds. */
export async function databaseAnswers(): Promise<boolean> {
  return within(DATABASE_WAIT_MS, Promise.all([sql`select 1`, systemSql`select 1`])).then(
    () => true,
    () => false,
  );
}

/** Whether Postgres answers on a fresh connection of its own, outside the server's pool. */
async function databaseAnswersDirectly(): Promise<boolean> {
  const probe = postgres(env.DATABASE_URL, { max: 1, connect_timeout: 5, onnotice: () => {}, connection: { application_name: "homefarer-watchdog" } });
  try {
    await within(DATABASE_WAIT_MS, probe`select 1`);
    return true;
  } catch {
    return false;
  } finally {
    await probe.end({ timeout: 1 }).catch(() => undefined);
  }
}

/** Describes the server's connections, for the log, when they're stuck. */
async function describeConnections(): Promise<string> {
  const probe = postgres(env.DATABASE_URL, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    const rows = await within(
      DATABASE_WAIT_MS,
      probe<{ state: string | null; seconds: number | null; query: string | null }[]>`
        select state, extract(epoch from now() - coalesce(xact_start, query_start))::int as seconds, left(query, 100) as query
        from pg_stat_activity where application_name = 'homefarer-server' order by xact_start nulls last`,
    );
    return rows.map((r) => `  ${r.state ?? "?"} for ${r.seconds ?? "?"}s: ${(r.query ?? "").replace(/\s+/g, " ")}`).join("\n");
  } catch {
    return "  (couldn't list them)";
  } finally {
    await probe.end({ timeout: 1 }).catch(() => undefined);
  }
}

export function startWatchdog() {
  // Database: when the server's connections stop answering but Postgres itself answers, every connection is
  // held by something that isn't finishing. Restarting frees them.
  let failures = 0;
  setInterval(async () => {
    if (await databaseAnswers()) {
      failures = 0;
      return;
    }
    if (!(await databaseAnswersDirectly())) {
      // Postgres itself is down or restarting: restarting the app wouldn't help.
      failures = 0;
      console.warn("Watchdog: the database isn't answering. Waiting for it.");
      return;
    }
    failures++;
    console.warn(`Watchdog: the server's database connections aren't answering (${failures} of ${FAILURES_ALLOWED}).`);
    if (failures >= FAILURES_ALLOWED) {
      console.error(`Watchdog: the database connections are stuck, so the server is restarting. They were:\n${await describeConnections()}`);
      process.exit(1);
    }
  }, CHECK_EVERY_MS).unref();

  // The main thread itself: if something keeps it busy, nothing above can run, so a separate thread watches it.
  const worker = new Worker(
    `
    const { parentPort, workerData } = require("node:worker_threads");
    let last = Date.now();
    parentPort.on("message", () => { last = Date.now(); });
    setInterval(() => {
      if (Date.now() - last > workerData.blockedMs) {
        // Straight to stderr: a worker's console goes through the main thread, which is the one stuck.
        require("node:fs").writeSync(2, "Watchdog: the server has been busy for " + Math.round((Date.now() - last) / 1000) + "s without answering anything, so it is restarting.\\n");
        process.kill(process.pid, "SIGKILL");
      }
    }, 5000);
    `,
    { eval: true, workerData: { blockedMs: BLOCKED_MS } },
  );
  // The watchdog going wrong must never take the server down with it.
  worker.on("error", (e) => console.error("Watchdog: the thread watching for a stuck server stopped:", e));
  worker.unref();
  setInterval(() => worker.postMessage(0), 5_000).unref();
}
