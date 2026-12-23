import { z } from "zod";

/**
 * Text messages: asking someone outside the household for help with a family
 * event, and answering Homefarer's own chats by text. Shared so the app can
 * show exactly what will be sent before it is.
 */

/**
 * A phone number as "+447700900123", or null when it isn't one. Needs the
 * country code: without it there's no telling which country's number it is.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.trim().replace(/[\s().\-/]/g, "").replace(/^00/, "+");
  return /^\+[1-9]\d{6,14}$/.test(digits) ? digits : null;
}

export const PHONE_PROBLEM = "Write the number with its country code, like +44 7700 900123";

export const phoneSchema = z.string().max(40).transform((v, ctx) => {
  const phone = normalizePhone(v);
  if (phone) return phone;
  ctx.addIssue({ code: "custom", message: PHONE_PROBLEM });
  return z.NEVER;
});

/** An IANA time zone this runtime knows, such as "Europe/London". */
export const timeZoneSchema = z.string().max(64).refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Not a time zone");

/** When someone who said yes is reminded: an hour before (09:00 for all-day events), at 18:00 the evening before, or not at all. */
export const NUDGES = ["hour", "evening", "none"] as const;
export type Nudge = (typeof NUDGES)[number];

/** The longest question that can be texted: two text messages with the words around it. */
export const MAX_QUESTION = 300;

export const createContactSchema = z.object({ name: z.string().trim().min(1).max(60), phone: phoneSchema });
export type CreateContact = z.input<typeof createContactSchema>;

export const createTextRequestSchema = z.object({
  eventId: z.uuid(),
  contactId: z.uuid(),
  question: z.string().trim().min(1).max(MAX_QUESTION),
  nudge: z.enum(NUDGES).default("hour"),
  timeZone: timeZoneSchema,
});
export type CreateTextRequest = z.input<typeof createTextRequestSchema>;

export const textReplySchema = z.object({ body: z.string().trim().min(1).max(MAX_QUESTION) });

export type TextRequestStatus = "waiting" | "yes" | "no" | "cancelled";

/** What whoever runs the server lets texting be used for. */
export const textSettingsSchema = z.object({
  /** The switch for all of it. Off: nothing is sent, and what arrives isn't read or kept. */
  enabled: z.boolean(),
  /** Asking people outside the household for help. */
  askOutside: z.boolean(),
  /** Members' check-ins and the Home assistant by text. */
  members: z.boolean(),
  /** AI reads replies from outside the household. Off: simple rules look for a yes or no. */
  aiReads: z.boolean(),
  /** Pictures that come with texts are looked at, and shown on the event when they're from outside. Off: only the words count. */
  pictures: z.boolean(),
});
export type TextSettings = z.infer<typeof textSettingsSchema>;

/** Someone outside the household who can be asked for help by text. Only adults see the number. */
export interface OutsideContact {
  id: string;
  name: string;
  phone: string;
  /** They've been texted before, so the first message needs no introduction. */
  texted: boolean;
  /** They replied STOP: nothing is sent to them until they text START. */
  stopped: boolean;
}

/** Someone asked to help with an event, as its row in the calendar shows it. */
export interface EventHelper {
  id: string;
  name: string;
  status: TextRequestStatus;
  /** The event has moved since they were asked, so they have the old time. */
  outdated: boolean;
}

export interface TextRequest extends EventHelper {
  question: string;
  /** When they'll be reminded, once they've said yes. */
  nudgeAt: string | null;
  nudgedAt: string | null;
  messages: {
    id: string;
    from: "them" | "us";
    body: string;
    /** Pictures that came with it, to load from /api/text-requests/pictures/<id>. */
    pictures: { id: string }[];
    state: "queued" | "sent" | "failed";
    /** Why it wasn't sent, in plain words. */
    error: string | null;
    createdAt: string;
  }[];
}

/** The person's own phone, for answering Homefarer by text. */
export interface MyTextPhone {
  phone: string | null;
  verified: boolean;
  /** Text me the weekly check-in. */
  checkin: boolean;
  /** They replied STOP. */
  stopped: boolean;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The first text of a request, exactly as sent. */
export function askText(a: { contact: string; asker: string; household: string; question: string; introduce: boolean }): string {
  const who = a.introduce
    ? `Hi ${firstName(a.contact)}, this is Homefarer, the household app ${firstName(a.asker)} uses (${a.household}).`
    : `Hi ${firstName(a.contact)}, Homefarer here for ${firstName(a.asker)}.`;
  return `${who} ${a.question.trim()} Please reply YES or NO, or in your own words.${a.introduce ? " Reply STOP for no more texts." : ""}`;
}

/** "Thursday 14 January", the same on every device and server. */
export function spokenDay(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${day}T12:00:00Z`))
    .replace(",", "");
}

/** A question to start from, for the person to put in their own words. */
export function suggestedQuestion(e: { title: string; day: string; startTime: string | null; location: string | null }): string {
  const when = `on ${spokenDay(e.day)}${e.startTime ? ` at ${e.startTime}` : ""}`;
  return `Could you help with "${e.title.trim().slice(0, 100)}" ${when}${e.location ? `, at ${e.location.trim().slice(0, 80)}` : ""}?`;
}
