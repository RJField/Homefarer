import { spokenDay } from "@homefarer/shared";
import { and, count, desc, eq, gt, isNotNull, ne, or } from "drizzle-orm";

import { loadViewer } from "../access";
import { aiFailure } from "../ai";
import type { AiImage } from "../ai/provider";
import { aiForHousehold } from "../ai/household";
import { asUser, systemDb } from "../db/request";
import { memberPhone, outsideContact, textMessage, textPicture, textRequest } from "../db/schema";
import { env } from "../env";
import { weeklyList } from "../lists/plan-cycle";
import { pushTo } from "../push";
import { openCheckin, sayInCheckin } from "../routes/checkins";
import { askAssistant } from "../routes/lists";
import { textChannel, type IncomingPicture } from "./channel";
import { readWithAi, readWithRules, type Answer } from "./read-answer";
import { askerName, firstName, isOver, tellAboutRequest, type TextRequestRow } from "./requests";
import { hasStopped, sendText, startTexts, stopTexts } from "./send";
import { loadPictures, PICTURE } from "./pictures";
import { textSettings, textUse } from "./settings";
import { localTime, momentOf } from "./time";

/**
 * Texts that arrive. Who may do what follows from the number alone:
 *
 * - Someone asked for help only ever answers that one request. Their words
 *   can turn it into a yes or a no, or be shown to the family, and nothing
 *   else; they learn nothing the request didn't say.
 * - A member who confirmed their own number talks to the weekly check-in or
 *   the Home assistant, as themselves, with the same rules as in the app.
 * - Anyone else is ignored, and what they wrote isn't kept. So is everyone,
 *   while whoever runs the server has that use of texts turned off.
 */

type Incoming = { from: string; body: string; id: string; pictures: IncomingPicture[] };

const HOUR = 60 * 60 * 1000;
/** Most texts from one number looked at in an hour, so a loop with another machine ends. */
const MAX_PER_HOUR = 30;
/** After a settled request's last text, how long a member's texts still count as part of it. */
const REQUEST_LINGERS = 24 * HOUR;
/** How long after the check-in's last text an answer still goes to it rather than to the Home assistant. */
const CHECKIN_LINGERS = 48 * HOUR;
/** How far back the Home assistant remembers, as on the Home screen. */
const HOME_MEMORY = 12 * HOUR;

const STOP = /^\s*(?:stop|stop ?all|unsubscribe)[\s.!]*$/i;
const START = /^\s*(?:start|unstop)[\s.!]*$/i;

const last = new Map<string, Promise<void>>();
/** One text at a time from each number, in the order they came. */
export function handleIncoming(t: Incoming): Promise<void> {
  const work = (last.get(t.from) ?? Promise.resolve()).catch(() => undefined).then(() => handle(t));
  last.set(t.from, work);
  const forget = () => {
    if (last.get(t.from) === work) last.delete(t.from);
  };
  work.then(forget, forget);
  return work;
}

async function handle(t: Incoming): Promise<void> {
  if (START.test(t.body)) return startTexts(t.from);
  if (STOP.test(t.body)) return stop(t.from);
  // They asked not to be texted, so there's no conversation to carry on.
  if (await hasStopped(t.from)) return;

  const target = await conversationFor(t.from);
  if (!target || !(await allowed(target))) return;
  const [recent] = await systemDb
    .select({ n: count() })
    .from(textMessage)
    .where(and(eq(textMessage.phone, t.from), eq(textMessage.direction, "in"), gt(textMessage.createdAt, new Date(Date.now() - HOUR))));
  if (recent!.n >= MAX_PER_HOUR) return;
  return target.kind === "request" ? answerRequest(target.request, t) : answerMember(target.userId, target.timeZone, t);
}

async function allowed(target: Conversation): Promise<boolean> {
  const use = await textUse();
  return target.kind === "request" ? use.outside : use.members;
}

async function stop(phone: string) {
  const known = await conversationFor(phone);
  if (!known || (await hasStopped(phone))) return;
  await stopTexts(phone);
  const waiting = await systemDb
    .select({ r: textRequest })
    .from(textRequest)
    .innerJoin(outsideContact, eq(outsideContact.id, textRequest.contactId))
    .where(and(eq(outsideContact.phone, phone), eq(textRequest.status, "waiting")));
  for (const { r } of waiting) {
    await tellAboutRequest(r.id);
    pushAsker(r, `${firstName(r.contactName)} doesn't want texts`);
  }
  // One last text to confirm it, straight through the channel: everything else now stops at the list.
  const channel = textChannel();
  if (channel && !channel.confirmsStop && (await allowed(known))) {
    await channel.send(phone, "OK, no more texts from Homefarer. Text START if you change your mind.").catch(() => undefined);
  }
}

type Conversation = { kind: "request"; request: TextRequestRow } | { kind: "member"; userId: string; timeZone: string };

/** What a text from this number is about: whatever Homefarer last texted it about. */
async function conversationFor(phone: string): Promise<Conversation | null> {
  const owner = await systemDb.query.memberPhone.findFirst({ where: and(eq(memberPhone.phone, phone), isNotNull(memberPhone.verifiedAt)) });
  const [latest] = await systemDb
    .select()
    .from(textMessage)
    .where(
      and(
        eq(textMessage.phone, phone), eq(textMessage.direction, "out"), ne(textMessage.state, "failed"),
        or(isNotNull(textMessage.requestId), isNotNull(textMessage.userId)),
      ),
    )
    .orderBy(desc(textMessage.createdAt))
    .limit(1);
  const request = latest?.requestId ? await systemDb.query.textRequest.findFirst({ where: eq(textRequest.id, latest.requestId) }) : undefined;
  const member = owner ? ({ kind: "member", userId: owner.userId, timeZone: owner.timeZone } as const) : null;
  if (!request) return member;
  const current = (request.status === "waiting" && !isOver(request)) || latest!.createdAt.getTime() > Date.now() - REQUEST_LINGERS;
  return member && !current ? member : { kind: "request", request };
}

function pushAsker(r: TextRequestRow, body: string) {
  if (!r.askedBy) return;
  // Who, never what they wrote: it can show on a locked screen.
  pushTo([{ userId: r.askedBy, message: { title: "Family calendar", body, url: `/events/edit?id=${r.eventId}`, tag: `text-request-${r.id}` } }]);
}

/** Saves an incoming text, or answers null when it was already here. */
async function keep(t: Incoming, where: { householdId: string; place: "request" | "checkin" | "home"; requestId?: string; userId?: string }) {
  const rows = await systemDb
    .insert(textMessage)
    .values({ ...where, phone: t.from, direction: "in", body: t.body.slice(0, 1000), state: "sent", providerId: t.id })
    .onConflictDoNothing()
    .returning({ id: textMessage.id });
  return rows[0]?.id ?? null;
}

// ---- Someone asked for help ----------------------------------------------------------------

const NO_PICTURES = "Sorry, I can't open that picture. Could you say it in words?";
const DIDNT_CATCH = "Sorry, I didn't catch that. Could you reply YES or NO?";

async function read(r: TextRequestRow, message: string, images: AiImage[]): Promise<Answer> {
  // Without AI nobody has looked at the picture, so the family should.
  const byRules = (): Answer => (images.length > 0 ? { ...readWithRules(message), forFamily: true } : readWithRules(message));
  if (!(await textSettings()).aiReads) return byRules();
  // Counted under the contact, so an outsider can't use up a member's hourly share.
  const ai = await aiForHousehold(systemDb, r.householdId, `text:${r.contactId}`);
  if (!ai) return byRules();
  const rows = await systemDb
    .select({ direction: textMessage.direction, body: textMessage.body })
    .from(textMessage)
    .where(eq(textMessage.requestId, r.id))
    .orderBy(desc(textMessage.createdAt))
    .limit(9);
  try {
    return await readWithAi(ai, {
      question: r.question,
      // The newest is the message itself.
      history: rows.slice(1).reverse().map((m) => ({ from: m.direction === "in" ? "them" : "us", text: m.body || PICTURE })),
      message,
      images,
    });
  } catch (e) {
    aiFailure(ai, "in reading a text", e);
    return byRules();
  }
}

async function answerRequest(r: TextRequestRow, t: Incoming) {
  if (!t.body.trim() && t.pictures.length === 0) return;
  const kept = await keep(t, { householdId: r.householdId, place: "request", requestId: r.id });
  if (!kept) return;
  const name = firstName(r.contactName);
  const reply = (body: string) => sendText({ householdId: r.householdId, phone: t.from, place: "request", requestId: r.id, body });

  const wanted = (await textSettings()).pictures;
  const { images, missed } = wanted ? await loadPictures(t.pictures) : { images: [], missed: t.pictures.length > 0 };
  if (images.length > 0) await systemDb.insert(textPicture).values(images.map((i) => ({ messageId: kept, ...i })));
  if (missed) await systemDb.update(textMessage).set({ body: `${t.body.slice(0, 1000)} (sent a picture that isn't shown here)`.trim() }).where(eq(textMessage.id, kept));

  // Called off, or already past: the family can read it, but it changes nothing.
  if (r.status === "cancelled" || isOver(r)) {
    await tellAboutRequest(r.id);
    return pushAsker(r, `${name} texted back`);
  }

  if (!t.body.trim() && images.length === 0) {
    await tellAboutRequest(r.id);
    return reply(NO_PICTURES);
  }

  const a = await read(r, t.body.trim().slice(0, 1000) || PICTURE, images);
  const asker = await askerName(r);
  const parts: string[] = a.say ? [a.say] : [];
  const answered = a.answer !== "unclear" && a.answer !== r.status ? a.answer : null;
  if (answered) {
    const now = new Date();
    // Only while it's still open: someone may have called it off while the AI was reading.
    const [saved] = await systemDb
      .update(textRequest)
      .set({
        status: answered, answeredAt: now,
        // A yes after the reminder's time needs none.
        ...(answered === "yes" && r.nudgeAt && r.nudgeAt <= now ? { nudgedAt: now } : {}),
      })
      .where(and(eq(textRequest.id, r.id), ne(textRequest.status, "cancelled")))
      .returning();
    if (!saved) return tellAboutRequest(r.id);
    if (answered === "yes") {
      parts.push(`Thank you, ${name}! ${asker} can see you've got it.`);
      if (saved.nudgeAt && !saved.nudgedAt) {
        const at = localTime(saved.nudgeAt, saved.timeZone);
        parts.push(`I'll text you a reminder on ${spokenDay(at.day)} at ${at.time}.`);
      }
    } else parts.push(`No problem, ${name}. Thanks for letting us know.`);
  }
  if (a.forFamily) parts.push(`I've passed your message on to ${asker}, who can answer you here.`);
  else if (!answered && !a.say && r.status === "waiting") {
    const [before] = await systemDb
      .select({ body: textMessage.body })
      .from(textMessage)
      .where(and(eq(textMessage.requestId, r.id), eq(textMessage.direction, "out")))
      .orderBy(desc(textMessage.createdAt))
      .limit(1);
    // Asked once is enough: a second time, the family can see it and step in.
    if (before?.body !== DIDNT_CATCH) parts.push(DIDNT_CATCH);
  }

  await tellAboutRequest(r.id);
  if (answered) pushAsker(r, `${name} answered: ${answered}`);
  else if (a.forFamily) pushAsker(r, `${name} has a question for you`);
  if (parts.length > 0) await reply(parts.join(" "));
  if (answered) await askNextWaiting(t.from, r.id);
}

/**
 * Someone asked about two things has answered one: ask about the other again.
 * That makes it the last thing texted, so their next reply is about it.
 */
async function askNextWaiting(phone: string, answeredId: string) {
  const others = await systemDb
    .select({ r: textRequest })
    .from(textRequest)
    .innerJoin(outsideContact, eq(outsideContact.id, textRequest.contactId))
    .where(and(eq(outsideContact.phone, phone), eq(textRequest.status, "waiting"), ne(textRequest.id, answeredId)))
    .orderBy(textRequest.day, textRequest.startTime);
  const next = others.find(({ r }) => !isOver(r))?.r;
  if (!next) return;
  await sendText({
    householdId: next.householdId, phone, place: "request", requestId: next.id,
    body: `And the other thing ${await askerName(next)} asked: ${next.question} YES or NO?`,
  });
}

// ---- A member -------------------------------------------------------------------------------

async function answerMember(userId: string, timeZone: string, t: Incoming) {
  const viewer = await asUser(userId, (tx) => loadViewer(tx, userId));
  const householdId = [...viewer.memberships.keys()][0];
  const words = t.body.trim().slice(0, 1000);
  if (!householdId || (!words && t.pictures.length === 0)) return;

  const recent = await systemDb
    .select()
    .from(textMessage)
    .where(and(eq(textMessage.userId, userId), eq(textMessage.phone, t.from), gt(textMessage.createdAt, new Date(Date.now() - CHECKIN_LINGERS))))
    .orderBy(desc(textMessage.createdAt))
    .limit(30);
  const inCheckin = recent.find((m) => m.direction === "out")?.place === "checkin";
  // The Home assistant needs AI; the check-in picks up plain lists without it.
  const ai = await asUser(userId, (tx) => aiForHousehold(tx, householdId));
  const place = inCheckin || !ai ? "checkin" : "home";
  if (!(await keep({ ...t, body: words || PICTURE }, { householdId, place, userId }))) return;

  // A member's picture is looked at and forgotten: only AI can make anything of it.
  const usable = ai !== null && (await textSettings()).pictures;
  const { images, missed } = usable ? await loadPictures(t.pictures) : { images: [], missed: t.pictures.length > 0 };
  if (!words && images.length === 0) return sendText({ householdId, phone: t.from, place, userId, body: NO_PICTURES });
  const message = words || PICTURE;

  const today = localTime(new Date(), timeZone).day;
  const body =
    place === "checkin"
      ? await toCheckin(userId, viewer, householdId, today, timeZone, message, images)
      : await toAssistant(userId, viewer, householdId, today, message, images, recent.filter((m) => m.place === "home" && m.createdAt.getTime() > Date.now() - HOME_MEMORY));
  await sendText({ householdId, phone: t.from, place, userId, body: [body || "Sorry, that didn't work. Try again in the app.", missed ? "I couldn't open every picture." : ""].filter(Boolean).join(" ") });
}

type Viewer = Awaited<ReturnType<typeof loadViewer>>;

async function toCheckin(userId: string, viewer: Viewer, householdId: string, today: string, timeZone: string, message: string, images: AiImage[]) {
  const row = await asUser(userId, (tx) => openCheckin(tx, viewer, householdId, today, { since: momentOf(today, "00:00", timeZone), create: true }));
  const said = await sayInCheckin(viewer, row!.id, { body: message }, images);
  if ("error" in said) return "";
  const at = said.view.messages.map((m) => m.authorId).lastIndexOf(userId);
  return said.view.messages.slice(at + 1).find((m) => m.authorId === null)?.body ?? "";
}

async function toAssistant(
  userId: string, viewer: Viewer, householdId: string, today: string, message: string, images: AiImage[], before: (typeof textMessage.$inferSelect)[],
) {
  const list = await asUser(userId, (tx) => weeklyList(tx, householdId, userId, today));
  const history = before.slice(0, 12).reverse().map((m) => ({ from: m.direction === "in" ? "person" : "homefarer", text: m.body }));
  const done = await askAssistant(viewer, list.id, { message, history, today }, images);
  if ("error" in done) return "";
  const links = done.answer.recipes.slice(0, 3).map((r) => `${r.title}: ${new URL(env.PUBLIC_URL).origin}/recipes/${r.id}`);
  return [done.answer.reply, ...links].join("\n");
}
