import { AsyncLocalStorage } from "node:async_hooks";
import { sql } from "drizzle-orm";

import { db, systemDb, type Db } from "./index";

/**
 * Runs a signed-in request's database work in one transaction as the
 * homefarer_app role, with app.user_id set to the person. Row-level security
 * (drizzle/0009_row_level_security.sql) then limits every query to what that
 * person may see, behind the checks in the routes. A thrown error rolls the
 * whole request back.
 */
const scope = new AsyncLocalStorage<{ after: (() => void)[] }>();

export async function asUser<T>(userId: string, work: (tx: Db) => Promise<T>): Promise<T> {
  const store = { after: [] as (() => void)[] };
  const result = await scope.run(store, () =>
    db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      await tx.execute(sql`set local role homefarer_app`);
      // A transaction has the same query API; the type differs only in connection details.
      return work(tx as unknown as Db);
    }),
  );
  for (const fn of store.after) fn();
  return result;
}

/**
 * Work for after the request's changes are saved, such as calendar sync. It
 * runs as the server, not the person, so it must do its own access checks.
 * Outside a request it runs straight away; if the request fails it never runs.
 */
export function afterCommit(fn: () => void): void {
  const store = scope.getStore();
  if (store) store.after.push(fn);
  else fn();
}

/**
 * The server's own connections, not limited by row-level security. They're
 * apart from the ones requests hold, so a request may use this inside its
 * transaction (see ./index.ts). Inside `systemDb.transaction`, use only the
 * transaction it gives you: asking for a second one there could get stuck.
 */
export { systemDb };
