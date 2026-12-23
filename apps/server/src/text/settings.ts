import type { TextSettings } from "@homefarer/shared";
import { eq } from "drizzle-orm";

import type { Db } from "../db";
import { systemDb } from "../db/request";
import { textSetting } from "../db/schema";
import { textChannel } from "./channel";

const ID = "texts";
const ALL_ON: TextSettings = { enabled: true, askOutside: true, members: true, aiReads: true, pictures: true };

/** What whoever runs the server chose. Read every time, so that turning something off counts from the next text. */
export async function textSettings(db: Db = systemDb): Promise<TextSettings> {
  const row = await db.query.textSetting.findFirst({ where: eq(textSetting.id, ID) });
  return row ? { enabled: row.enabled, askOutside: row.askOutside, members: row.members, aiReads: row.aiReads, pictures: row.pictures } : ALL_ON;
}

export async function changeTextSettings(change: Partial<TextSettings>): Promise<TextSettings> {
  await systemDb
    .insert(textSetting)
    .values({ id: ID, ...change })
    .onConflictDoUpdate({ target: textSetting.id, set: { ...change, updatedAt: new Date() } });
  return textSettings();
}

/** What texting can be used for right now: it's connected, and not turned off. */
export async function textUse(db: Db = systemDb): Promise<{ outside: boolean; members: boolean }> {
  if (!textChannel()) return { outside: false, members: false };
  const s = await textSettings(db);
  return { outside: s.enabled && s.askOutside, members: s.enabled && s.members };
}
