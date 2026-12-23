import { asc, sql } from "drizzle-orm";
import { listItem } from "../db/schema";

/**
 * A list's lines in the order they were added. Groceries added in one go, such
 * as a recipe's, share a time, and Postgres returns ties in whatever order the
 * rows are stored, which changes when one is ticked. So ties go by name, then
 * id, and lines keep their place.
 */
export const itemOrder = [asc(listItem.createdAt), sql`lower(${listItem.text})`, asc(listItem.id)];
