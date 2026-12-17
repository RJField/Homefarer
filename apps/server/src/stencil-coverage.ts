/**
 * Which ingredients the recipe stencil can't draw yet. Reads every
 * ingredient name in this server's recipes and prints the most common ones
 * that match no motif, then the ones that only get a broad catch-all (veg,
 * fruit, meat, ...). The top of the first list is the next motif to draw in
 * packages/shared/src/stencil-motifs.ts.
 *
 * Run: `pnpm stencil:coverage` (or, with Docker,
 * `docker compose exec app pnpm stencil:coverage`). Add a number to show
 * more rows: `pnpm stencil:coverage 50`.
 */
import { stencilCoverage, STENCIL_LIBRARY } from "@homefarer/shared";

import { db, sql } from "./db";
import { recipeIngredient } from "./db/schema";

const limit = Number(process.argv[2] ?? 20) || 20;
const rows = await db.select({ name: recipeIngredient.name }).from(recipeIngredient);
const report = stencilCoverage(rows.map((r) => r.name));

const pct = (n: number) => (report.total ? `${Math.round((n / report.total) * 100)}%` : "0%");
const missing = report.unmatched.reduce((n, r) => n + r.count, 0);
const generic = report.fallback.reduce((n, r) => n + r.count, 0);

console.log(`${report.total} ingredient lines across all recipes.`);
console.log(`  ${pct(report.total - missing - generic)} get their own motif`);
console.log(`  ${pct(generic)} only get a broad catch-all`);
console.log(`  ${pct(missing)} get nothing`);

console.log(`\nMost common with no motif:`);
for (const r of report.unmatched.slice(0, limit)) console.log(`  ${String(r.count).padStart(5)}  ${r.name}`);
if (report.unmatched.length === 0) console.log("  (none)");

const label = new Map(STENCIL_LIBRARY.map((m) => [m.id as string, m.label]));
console.log(`\nMost common that only get a catch-all:`);
for (const r of report.fallback.slice(0, limit)) console.log(`  ${String(r.count).padStart(5)}  ${r.name}  (${label.get(r.motif)})`);
if (report.fallback.length === 0) console.log("  (none)");

await sql.end();
