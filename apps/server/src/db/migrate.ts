import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

// Needs only DATABASE_URL, so it can run before the rest of the config exists.
const url = process.env.DATABASE_URL;
if (!url) throw new Error("Set DATABASE_URL to run migrations.");

const sql = postgres(url, { max: 1, onnotice: () => {} });
await migrate(drizzle(sql), { migrationsFolder: new URL("../../drizzle", import.meta.url).pathname });
await sql.end();
console.log("Database is up to date.");
