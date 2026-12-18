import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { backupConfig, backupNow } from "../backup";

// Needs only DATABASE_URL, so it can run before the rest of the config exists.
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to run migrations.");

const folder = new URL("../../drizzle", import.meta.url).pathname;
const sql = postgres(url, { max: 1, onnotice: () => {} });

/** How many migrations this database has had, or null for a new, empty one. */
async function appliedCount(): Promise<number | null> {
  const [table] = await sql`select to_regclass('drizzle.__drizzle_migrations') as name`;
  if (!table?.name) return null;
  const [row] = await sql`select count(*)::int as n from drizzle.__drizzle_migrations`;
  return row?.n ?? 0;
}

// Before an update changes an existing database, keep a copy of it as it was,
// so going back to the previous version is always possible.
const { dir } = backupConfig();
if (dir) {
  const journal = JSON.parse(readFileSync(`${folder}/meta/_journal.json`, "utf8")) as { entries: unknown[] };
  const applied = await appliedCount();
  if (applied !== null && applied > 0 && applied < journal.entries.length) {
    console.log(`${journal.entries.length - applied} database changes to make. Backing up first.`);
    console.log(`Backup saved: ${await backupNow(url, dir, "pre-update")}`);
  }
}

await migrate(drizzle(sql), { migrationsFolder: folder });
await sql.end();
console.log("Database is up to date.");
