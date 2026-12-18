/**
 * Checks the migrations folder before it can reach a real database.
 *
 * Drizzle applies a migration only when its journal time is later than the
 * last one the database has run. Parallel branches that each add a migration
 * get renumbered by hand when they merge, and one slip (an older time, a
 * reused number, an edited file that's already on main) makes an existing
 * database skip or diverge without any error. This catches those slips.
 *
 *   pnpm db:check              journal, files and numbering
 *   pnpm db:check origin/main  also: no migration already on that ref was changed or removed
 *
 * The schema-versus-migrations check runs separately (drizzle-kit generate
 * in CI, which must produce nothing).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const folder = new URL("../../drizzle", import.meta.url).pathname;
const base = process.argv[2];

interface Entry {
  idx: number;
  when: number;
  tag: string;
}

const problems: string[] = [];
const journal = JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8")) as { entries: Entry[] };
const files = readdirSync(folder).filter((f) => f.endsWith(".sql")).sort();

let lastWhen = 0;
journal.entries.forEach((e, i) => {
  if (e.idx !== i) problems.push(`Journal entry ${e.tag} has idx ${e.idx}, expected ${i}.`);
  const number = String(i).padStart(4, "0");
  if (!e.tag.startsWith(`${number}_`)) problems.push(`Journal entry ${i} is "${e.tag}", which should start with ${number}_.`);
  if (e.when <= lastWhen) {
    problems.push(
      `${e.tag} has an earlier time than the migration before it. Databases that already ran the earlier one would skip it. ` +
        `Give it a "when" later than ${lastWhen}.`,
    );
  }
  lastWhen = Math.max(lastWhen, e.when);
  if (!files.includes(`${e.tag}.sql`)) problems.push(`Journal lists ${e.tag} but drizzle/${e.tag}.sql is missing.`);
});

const tags = new Set(journal.entries.map((e) => e.tag));
for (const f of files) {
  if (!tags.has(f.replace(/\.sql$/, ""))) problems.push(`drizzle/${f} is not in the journal, so it would never run.`);
}
const byNumber = new Map<string, string[]>();
for (const f of files) {
  const n = f.slice(0, 4);
  byNumber.set(n, [...(byNumber.get(n) ?? []), f]);
}
for (const [n, fs] of byNumber) {
  if (fs.length > 1) problems.push(`More than one migration is numbered ${n}: ${fs.join(", ")}.`);
}

if (base) {
  // A migration that's already on main may have run somewhere. Changing,
  // renaming or removing it can't reach those databases, so only additions are allowed.
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const path = relative(root, folder);
  const diff = execFileSync("git", ["diff", "--name-status", "--no-renames", `${base}...HEAD`, "--", `${path}/*.sql`], {
    encoding: "utf8",
    cwd: root,
  });
  for (const line of diff.split("\n").filter(Boolean)) {
    const [status, file] = line.split("\t");
    if (status !== "A") {
      problems.push(
        `${file} is already on ${base} and this branch ${status === "D" ? "removes" : "changes"} it. ` +
          `Add a new migration instead, numbered after the last one on ${base}.`,
      );
    }
  }
}

if (problems.length > 0) {
  console.error(`Migrations need fixing:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`${journal.entries.length} migrations are in order${base ? `, and none already on ${base} changed` : ""}.`);
