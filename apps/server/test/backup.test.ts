import { describe, expect, it } from "vitest";
import { backupConfig, backupsToDelete, connectionFor, nightlyDue, parseBackupName, stamp } from "../src/backup";

const nightly = (day: string) => `homefarer-${day}_030000.dump`;

/** The days from `last` going back `count` days, newest first. */
function daysBack(last: string, count: number): string[] {
  const d = new Date(`${last}T12:00:00Z`);
  return Array.from({ length: count }, (_, i) => {
    const x = new Date(d);
    x.setUTCDate(d.getUTCDate() - i);
    return x.toISOString().slice(0, 10);
  });
}

describe("backups", () => {
  it("reads its settings, falling back on anything out of range", () => {
    expect(backupConfig({})).toEqual({ dir: null, hour: 3, keepDays: 7, keepWeeks: 4 });
    expect(backupConfig({ BACKUP_DIR: "/backups", BACKUP_HOUR: "23", BACKUP_KEEP_DAYS: "14", BACKUP_KEEP_WEEKS: "0" })).toEqual({
      dir: "/backups",
      hour: 23,
      keepDays: 14,
      keepWeeks: 0,
    });
    expect(backupConfig({ BACKUP_DIR: " ", BACKUP_HOUR: "24", BACKUP_KEEP_DAYS: "x" })).toMatchObject({ dir: null, hour: 3, keepDays: 7 });
  });

  it("names files by the time, with the reason first for the ones made by hand or before a change", () => {
    expect(stamp(new Date(2026, 11, 8, 3, 4, 5))).toBe("2026-12-08_030405");
    expect(parseBackupName("homefarer-2026-12-08_030405.dump")).toEqual({ name: "homefarer-2026-12-08_030405.dump", reason: null, day: "2026-12-08" });
    expect(parseBackupName("homefarer-pre-update-2026-12-08_0304.dump")?.reason).toBe("pre-update");
    expect(parseBackupName("homefarer-2026-12-08_0304.dump.partial")).toBeNull();
    expect(parseBackupName("notes.txt")).toBeNull();
  });

  it("keeps the newest backup of each of the last days, then one a week", () => {
    // Every day for 60 days, two backups a day.
    const days = daysBack("2026-12-18", 60);
    const names = days.flatMap((d) => [nightly(d), `homefarer-${d}_150000.dump`]);
    const doomed = new Set(backupsToDelete(names, 7, 4));
    const kept = names.filter((n) => !doomed.has(n)).sort().reverse();

    // The newest of each of the last 7 days...
    expect(kept.slice(0, 7)).toEqual(days.slice(0, 7).map((d) => `homefarer-${d}_150000.dump`));
    // ...then one for each of the 4 weeks before them, none in a week already kept.
    expect(kept).toHaveLength(11);
    const weeks = kept.map((n) => {
      const d = new Date(`${parseBackupName(n)!.day}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
      return d.toISOString().slice(0, 10);
    });
    expect(new Set(weeks.slice(7)).size).toBe(4);
    for (const w of weeks.slice(7)) expect(weeks.slice(0, 7)).not.toContain(w);
  });

  it("keeps the three newest of each other kind, and never touches other files", () => {
    const names = [
      "homefarer-pre-update-2026-12-01_030000.dump",
      "homefarer-pre-update-2026-12-02_030000.dump",
      "homefarer-pre-update-2026-12-03_030000.dump",
      "homefarer-pre-update-2026-12-04_030000.dump",
      "homefarer-manual-2026-12-01_030000.dump",
      "homefarer-pre-restore-2026-12-01_030000.dump",
      "family-photos.zip",
      "homefarer-2026-12-04_030000.dump.partial",
    ];
    expect(backupsToDelete(names, 7, 4)).toEqual(["homefarer-pre-update-2026-12-01_030000.dump"]);
  });

  it("is due once a day, after the backup hour", () => {
    const at = (h: number) => new Date(2026, 11, 18, h, 30);
    expect(nightlyDue([], 3, at(2))).toBe(false);
    expect(nightlyDue([], 3, at(3))).toBe(true);
    expect(nightlyDue([nightly("2026-12-17")], 3, at(9))).toBe(true);
    expect(nightlyDue([nightly("2026-12-18")], 3, at(9))).toBe(false);
    // One made by hand doesn't count as the nightly one.
    expect(nightlyDue(["homefarer-manual-2026-12-18_010000.dump"], 3, at(9))).toBe(true);
  });

  it("keeps the database password out of the command line", () => {
    const { url, env } = connectionFor("postgres://homefarer:s%2Fecret@db:5432/homefarer");
    expect(url).toBe("postgres://homefarer@db:5432/homefarer");
    expect(env.PGPASSWORD).toBe("s/ecret");
  });
});
