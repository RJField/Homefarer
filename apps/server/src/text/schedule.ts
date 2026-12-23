import { cycleStart, withoutCycleSpan } from "@homefarer/shared";
import { and, eq, gt, isNotNull, isNull, lte } from "drizzle-orm";

import { loadViewer } from "../access";
import { planCycleFor } from "../ai/household";
import { asUser, systemDb } from "../db/request";
import { checkinMessage, householdEvent, memberPhone, outsideContact, shoppingList, textRequest } from "../db/schema";
import { openCheckin } from "../routes/checkins";
import { textChannel } from "./channel";
import { askerName, firstName, isOver, tellAboutRequest } from "./requests";
import { hasStopped, sendText } from "./send";
import { textUse } from "./settings";
import { forgetOldPictures } from "./pictures";
import { addDays, localTime, momentOf } from "./time";

/** A reminder that couldn't go out on time (the server was off) is still useful for this long. */
const LATE_MS = 3 * 60 * 60 * 1000;
/** The check-in is texted between these hours, on the planning cycle's first day or, failing that, its second. */
const CHECKIN_FROM = "09:00";
const CHECKIN_UNTIL = "20:00";

/** Reminds everyone who said yes and whose reminder is due. */
export async function sendDueNudges(now = new Date()): Promise<void> {
  if (!(await textUse()).outside) return;
  const due = await systemDb
    .select({ r: textRequest, phone: outsideContact.phone, day: householdEvent.day, startTime: householdEvent.startTime })
    .from(textRequest)
    .innerJoin(outsideContact, eq(outsideContact.id, textRequest.contactId))
    .innerJoin(householdEvent, eq(householdEvent.id, textRequest.eventId))
    .where(
      and(
        eq(textRequest.status, "yes"), isNull(textRequest.nudgedAt), lte(textRequest.nudgeAt, now),
        gt(textRequest.nudgeAt, new Date(now.getTime() - LATE_MS)),
      ),
    );
  for (const { r, phone, day, startTime } of due) {
    // The event moved and they weren't told: reminding them of the old time would send them to the wrong one.
    if (isOver(r, now) || day !== r.day || startTime !== r.startTime) continue;
    // Claimed first, so it can't go twice.
    const [claimed] = await systemDb
      .update(textRequest)
      .set({ nudgedAt: now })
      .where(and(eq(textRequest.id, r.id), isNull(textRequest.nudgedAt), eq(textRequest.status, "yes")))
      .returning({ id: textRequest.id });
    if (!claimed) continue;
    const when = `${localTime(now, r.timeZone).day === r.day ? "today" : "tomorrow"}${r.startTime ? ` at ${r.startTime}` : ""}`;
    await sendText({
      householdId: r.householdId, phone, place: "request", requestId: r.id,
      body: `Hi ${firstName(r.contactName)}, a reminder from ${await askerName(r)} for ${when}. You said yes to: "${r.question}" Thank you!`,
    });
    await tellAboutRequest(r.id);
  }
}

/** Texts each week's check-in to the members who want it and haven't answered yet. */
export async function textCheckins(now = new Date()): Promise<void> {
  if (!(await textUse()).members) return;
  const phones = await systemDb.select().from(memberPhone).where(and(isNotNull(memberPhone.verifiedAt), eq(memberPhone.checkinTexts, true)));
  for (const p of phones) {
    const local = localTime(now, p.timeZone);
    if (local.time < CHECKIN_FROM || local.time >= CHECKIN_UNTIL) continue;
    const viewer = await asUser(p.userId, (tx) => loadViewer(tx, p.userId));
    const householdId = [...viewer.memberships.keys()][0];
    if (!householdId) continue;
    const start = cycleStart(await planCycleFor(systemDb, householdId), local.day);
    if (p.checkinTextedFor === start || local.day > addDays(start, 1) || (await hasStopped(p.phone))) continue;
    await systemDb.update(memberPhone).set({ checkinTextedFor: start }).where(eq(memberPhone.userId, p.userId));

    const row = await asUser(p.userId, (tx) =>
      openCheckin(tx, viewer, householdId, local.day, { since: momentOf(start, "00:00", p.timeZone), create: true }),
    );
    const [answered] = await systemDb
      .select({ id: checkinMessage.id })
      .from(checkinMessage)
      .where(and(eq(checkinMessage.checkinId, row!.id), eq(checkinMessage.authorId, p.userId)))
      .limit(1);
    if (answered) continue;
    const list = row!.listId ? await systemDb.query.shoppingList.findFirst({ where: eq(shoppingList.id, row!.listId) }) : undefined;
    await sendText({
      householdId, phone: p.phone, place: "checkin", userId: p.userId,
      body: `Homefarer's weekly check-in: what do you need this week? Text back and I'll put it on ${list ? withoutCycleSpan(list.name) : "the grocery list"}. If you need nothing, say so.`,
    });
  }
}

/** Looks every minute for reminders and check-ins to text, and every hour for pictures to forget (even with texting off). */
export function startTextSchedule() {
  const forget = () => forgetOldPictures().catch((e) => console.error("Forgetting old pictures failed:", e instanceof Error ? e.message : e));
  void forget();
  setInterval(forget, 60 * 60_000).unref();
  if (!textChannel()) return;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sendDueNudges();
      await textCheckins();
    } catch (e) {
      console.error("Texts on a schedule failed:", e instanceof Error ? e.message : e);
    } finally {
      busy = false;
    }
  }, 60_000).unref();
}
