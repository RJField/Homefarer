import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

// The name lets `homefarer restore` see that the server is still running.
// Postgres ends a query that runs over a minute, and a transaction left open with nothing happening for a
// minute. Neither should ever happen; when one does, that request fails instead of keeping one of the few
// connections forever, which would leave every other request waiting.
export const sql = postgres(env.DATABASE_URL, {
  max: env.DB_POOL_MAX,
  connection: {
    application_name: "homefarer-server",
    statement_timeout: 60_000,
    idle_in_transaction_session_timeout: 60_000,
  },
});
export const db = drizzle(sql, { schema });
export type Db = typeof db;
