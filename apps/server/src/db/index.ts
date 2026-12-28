import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

// The name lets `homefarer restore` see that the server is still running.
// Postgres ends a query that runs over a minute, and a transaction left open with nothing happening for a
// minute. Neither should ever happen; when one does, that request fails instead of keeping one of the few
// connections forever, which would leave every other request waiting.
const connection = {
  application_name: "homefarer-server",
  statement_timeout: 60_000,
  idle_in_transaction_session_timeout: 60_000,
};
export const sql = postgres(env.DATABASE_URL, { max: env.DB_POOL_MAX, connection });
export const db = drizzle(sql, { schema });

/**
 * Connections for the server's own work (`systemDb` in ./request.ts). A
 * signed-in request holds one of the connections above until it's done, and
 * some requests also read something as the server on the way. If both came
 * from the same pool, enough requests at once would each hold a connection
 * while waiting for another, and nothing would move until Postgres ended them
 * a minute later. These are opened when needed, and closed after a minute of
 * nothing to do.
 */
export const systemSql = postgres(env.DATABASE_URL, { max: 5, idle_timeout: 60, connection });
export const systemDb = drizzle(systemSql, { schema });
export type Db = typeof db;
