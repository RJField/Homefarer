import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import * as schema from "./schema";

export const sql = postgres(env.DATABASE_URL, { max: env.DB_POOL_MAX });
export const db = drizzle(sql, { schema });
export type Db = typeof db;
