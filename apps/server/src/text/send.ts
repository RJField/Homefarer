import { createHmac } from "node:crypto";
import { and, count, eq, gt, ne } from "drizzle-orm";

import type { Db } from "../db";
import { afterCommit, systemDb } from "../db/request";
import { memberPhone, textMessage, textStop } from "../db/schema";
import { env } from "../env";
import { tellAboutRequest } from "./requests";
import { textChannel, TextRefused } from "./channel";
import { textUse } from "./settings";

/** Longer replies are cut: past this a text costs as much as four. */
const MAX_TEXT = 600;
const DAY_MS = 24 * 60 * 60 * 1000;

export const phoneHash = (phone: string) => createHmac("sha256", env.BETTER_AUTH_SECRET).update(`text-stop:${phone}`).digest("hex");

/** In a request, pass its own `db`: a second connection while holding one could use up the few there are. */
export async function hasStopped(phone: string, db: Db = systemDb): Promise<boolean> {
  return (await db.query.textStop.findFirst({ where: eq(textStop.phoneHash, phoneHash(phone)) })) !== undefined;
}

export async function stopTexts(phone: string) {
  await systemDb.insert(textStop).values({ phoneHash: phoneHash(phone) }).onConflictDoNothing();
  await systemDb.update(memberPhone).set({ checkinTexts: false }).where(eq(memberPhone.phone, phone));
}

export async function startTexts(phone: string) {
  await systemDb.delete(textStop).where(eq(textStop.phoneHash, phoneHash(phone)));
}

const pending = new Set<Promise<unknown>>();
/** Runs something after the answer, keeping its failure out of the request. */
export function inBackground(work: Promise<unknown>) {
  const p: Promise<unknown> = work
    .catch((e) => console.error("texting failed:", e instanceof Error ? e.message : e))
    .finally(() => pending.delete(p));
  pending.add(p);
}
/** For tests: wait until every text is handed over and every reply dealt with. */
export async function textsSettled() {
  while (pending.size) await Promise.all([...pending]);
}

export type Outgoing = {
  householdId: string;
  phone: string;
  body: string;
  place: "request" | "checkin" | "home" | "notice";
  requestId?: string;
  userId?: string;
};

/** Saves a text with the request's other changes, and sends it once they're saved. */
export async function queueText(db: Db, t: Outgoing): Promise<void> {
  const body = t.body.length > MAX_TEXT ? `${t.body.slice(0, MAX_TEXT - 1)}…` : t.body;
  const [row] = await db.insert(textMessage).values({ ...t, body, direction: "out" }).returning({ id: textMessage.id });
  afterCommit(() => inBackground(deliver(row!.id)));
}

/** The same, waiting until it's handed over. For work that's already in the background. */
export async function sendText(t: Outgoing): Promise<void> {
  const body = t.body.length > MAX_TEXT ? `${t.body.slice(0, MAX_TEXT - 1)}…` : t.body;
  const [row] = await systemDb.insert(textMessage).values({ ...t, body, direction: "out" }).returning({ id: textMessage.id });
  await deliver(row!.id);
}

/** Texts were turned off by whoever runs the server, or never set up. */
export const OFF = "Texts are turned off on this server.";
export const STOPPED = "They replied STOP, so nothing is sent to them until they text START.";

/** Why a text to this number can't go now, or null. */
async function sendingProblem({ householdId, phone, place, id: exceptId }: typeof textMessage.$inferSelect): Promise<string | null> {
  const use = await textUse();
  if (!(place === "request" ? use.outside : use.members)) return OFF;
  if (await hasStopped(phone)) return STOPPED;
  if (env.TEXT_LIMIT_PER_DAY > 0) {
    const [sent] = await systemDb
      .select({ n: count() })
      .from(textMessage)
      .where(
        and(
          eq(textMessage.householdId, householdId), eq(textMessage.direction, "out"), ne(textMessage.state, "failed"),
          gt(textMessage.createdAt, new Date(Date.now() - DAY_MS)), ne(textMessage.id, exceptId),
        ),
      );
    if (sent!.n >= env.TEXT_LIMIT_PER_DAY) return "Your household has sent as many texts as this server allows in a day.";
  }
  return null;
}

async function deliver(id: string) {
  const row = await systemDb.query.textMessage.findFirst({ where: eq(textMessage.id, id) });
  if (!row) return;
  let error = await sendingProblem(row);
  if (!error) {
    try {
      await textChannel()!.send(row.phone, row.body);
    } catch (e) {
      error = e instanceof TextRefused ? e.message : "The text couldn't be sent.";
      if (e instanceof TextRefused && e.stopped) await stopTexts(row.phone);
    }
  }
  // The number is personal data: the log says why, not to whom.
  if (error) console.warn(`A text wasn't sent: ${error}`);
  await systemDb.update(textMessage).set({ state: error ? "failed" : "sent", error }).where(eq(textMessage.id, id));
  if (row.requestId) await tellAboutRequest(row.requestId);
}
