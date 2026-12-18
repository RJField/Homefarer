import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

// The name lets `homefarer restore` see that the server is still running.
export const sql = postgres(env.DATABASE_URL, { max: env.DB_POOL_MAX, connection: { application_name: "homefarer-server" } });
export const db = drizzle(sql, { schema });
export type Db = typeof db;
