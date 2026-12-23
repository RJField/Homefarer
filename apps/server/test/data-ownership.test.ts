import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as app from "../src/db/schema/app";

/**
 * Every row belongs somewhere: to a household, to a person, or to a parent
 * row that does. That keeps the data easy to split by household if one
 * server is ever not enough, and makes "delete this person" and "export
 * this household" a matter of following the links. A new table that
 * belongs nowhere fails here; give it a household_id, a user or owner, or a
 * parent, or add it below with the reason it's server-wide.
 */
const SERVER_WIDE: Record<string, string> = {
  server_key: "the server's own Web Push keys",
  analytics_event: "usage counts for whoever runs the server; kept for ANALYTICS_RETENTION_DAYS, not deleted with a person",
  analytics_salt: "the daily salt that keeps anonymous analytics visitors apart",
  text_stop: "numbers that replied STOP, as a hash; must outlive the household and contact so nobody can text them again",
  text_setting: "what whoever runs the server lets texts be used for",
};

const tables = (Object.values(app) as unknown[]).filter((t): t is PgTable => t instanceof PgTable).map((t) => getTableConfig(t));

describe("every table belongs to a household, a person or a parent", () => {
  it("finds the tables", () => {
    expect(tables.length).toBeGreaterThan(20);
  });

  for (const t of tables) {
    it(t.name, () => {
      if (t.name in SERVER_WIDE) return;
      const columns = t.columns.map((c) => c.name);
      // A link only counts when the row can't outlive what it points to: required, and deleted with it.
      const owners = t.foreignKeys.filter((fk) => fk.onDelete === "cascade" && fk.reference().columns.every((c) => c.notNull));
      const belongs = columns.includes("household_id") || owners.length > 0;
      expect(belongs, `${t.name} has no household_id and no required, cascading link to a household, person or parent row`).toBe(true);
    });
  }
});
