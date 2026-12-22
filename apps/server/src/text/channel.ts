import { createHmac, timingSafeEqual } from "node:crypto";

import { normalizePhone } from "@homefarer/shared";

import { env, type Env } from "../env";

/**
 * How texts leave and arrive. Everything else works with this one interface,
 * so another way to reach people (another gateway, or email one day) is one
 * more implementation here.
 */
export interface TextChannel {
  readonly name: "android" | "twilio";
  /** The provider answers STOP and START itself, so Homefarer doesn't as well. */
  readonly confirmsStop: boolean;
  /** Hands over one text. Throws TextRefused with a reason people can read. */
  send(to: string, body: string): Promise<void>;
  /** Checks that a request really comes from the provider, then reads the text in it. */
  receive(req: { headers: Headers; body: string }): Received;
}

export type Received =
  /** Not proven to come from the provider. */
  | { kind: "refused" }
  /** Genuine, but not a text to answer. */
  | { kind: "ignored" }
  | { kind: "text"; from: string; body: string; id: string };

export class TextRefused extends Error {
  constructor(message: string, /** The person blocked further texts. */ readonly stopped = false) {
    super(message);
  }
}

const SEND_TIMEOUT_MS = 15_000;
/** Signed requests older than this are replays. The gateway retries with a fresh timestamp. */
const MAX_AGE_S = 5 * 60;

export const incomingUrl = `${new URL(env.PUBLIC_URL).origin}/api/public/texts/incoming`;

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const basic = (user: string, password: string) => `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

async function post(url: string, headers: Record<string, string>, body: string): Promise<Response> {
  try {
    return await fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(SEND_TIMEOUT_MS), redirect: "error" });
  } catch {
    throw new TextRefused("The texting service couldn't be reached.");
  }
}

/**
 * SMS Gateway for Android (https://sms-gate.app, Apache-2.0): texts go
 * through the household's own phone and SIM.
 */
export function androidChannel(o: { url: string; user: string; password: string; signingKey: string }): TextChannel {
  return {
    name: "android",
    confirmsStop: false,
    async send(to, body) {
      const res = await post(
        `${o.url.replace(/\/+$/, "")}/messages`,
        { "Content-Type": "application/json", Authorization: basic(o.user, o.password) },
        JSON.stringify({ textMessage: { text: body }, phoneNumbers: [to] }),
      );
      if (!res.ok) throw new TextRefused(`The phone that sends texts refused it (${res.status}).`);
    },
    receive({ headers, body }) {
      const signature = headers.get("x-signature") ?? "";
      const timestamp = headers.get("x-timestamp") ?? "";
      const age = Math.abs(Date.now() / 1000 - Number(timestamp));
      if (!/^\d+$/.test(timestamp) || age > MAX_AGE_S) return { kind: "refused" };
      const expected = createHmac("sha256", o.signingKey).update(body + timestamp).digest("hex");
      if (!same(signature.toLowerCase(), expected)) return { kind: "refused" };
      let data: { event?: unknown; payload?: Record<string, unknown> };
      try {
        data = JSON.parse(body) as typeof data;
      } catch {
        return { kind: "ignored" };
      }
      const p = data.payload;
      if (data.event !== "sms:received" || !p) return { kind: "ignored" };
      const from = normalizePhone(String(p.sender ?? p.phoneNumber ?? ""));
      if (!from || typeof p.message !== "string") return { kind: "ignored" };
      // The gateway's message id is a hash of the text, so the time tells two equal texts apart.
      return { kind: "text", from, body: p.message, id: `android:${from}:${String(p.messageId)}:${String(p.receivedAt)}` };
    },
  };
}

export function twilioChannel(o: { accountSid: string; authToken: string; from: string; url?: string }): TextChannel {
  const sender: Record<string, string> = o.from.startsWith("MG") ? { MessagingServiceSid: o.from } : { From: o.from };
  return {
    name: "twilio",
    confirmsStop: true,
    async send(to, body) {
      const res = await post(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(o.accountSid)}/Messages.json`,
        { "Content-Type": "application/x-www-form-urlencoded", Authorization: basic(o.accountSid, o.authToken) },
        new URLSearchParams({ To: to, Body: body, ...sender }).toString(),
      );
      if (res.ok) return;
      const code = ((await res.json().catch(() => ({}))) as { code?: number }).code;
      if (code === 21610) throw new TextRefused("They asked not to get any more texts.", true);
      if (code === 21211 || code === 21614) throw new TextRefused("That number can't get texts.");
      throw new TextRefused(`Twilio refused it (${code ?? res.status}).`);
    },
    receive({ headers, body }) {
      const params = new URLSearchParams(body);
      // Twilio signs the address it was given plus every field, sorted by name.
      const names = [...new Set(params.keys())].sort();
      const signed = names.reduce((all, name) => all + [...new Set(params.getAll(name))].sort().map((v) => name + v).join(""), o.url ?? incomingUrl);
      const expected = createHmac("sha1", o.authToken).update(signed, "utf8").digest("base64");
      if (!same(headers.get("x-twilio-signature") ?? "", expected)) return { kind: "refused" };
      const from = normalizePhone(params.get("From") ?? "");
      const id = params.get("MessageSid");
      if (!from || !id) return { kind: "ignored" };
      return { kind: "text", from, body: params.get("Body") ?? "", id: `twilio:${id}` };
    },
  };
}

/** The channel the settings describe, or null when texting is off or not fully set up. */
export function channelFromEnv(e: Env): TextChannel | null {
  if (e.TEXT_PROVIDER === "off") return null;
  const missing = (names: (keyof Env)[]) => names.filter((n) => !e[n]);
  const needs: (keyof Env)[] =
    e.TEXT_PROVIDER === "android"
      ? ["TEXT_GATEWAY_URL", "TEXT_GATEWAY_USER", "TEXT_GATEWAY_PASSWORD", "TEXT_GATEWAY_SIGNING_KEY"]
      : ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"];
  const gaps = missing(needs);
  if (gaps.length > 0) {
    console.warn(`Texting is off: TEXT_PROVIDER=${e.TEXT_PROVIDER} also needs ${gaps.join(", ")}.`);
    return null;
  }
  return e.TEXT_PROVIDER === "android"
    ? androidChannel({ url: e.TEXT_GATEWAY_URL!, user: e.TEXT_GATEWAY_USER!, password: e.TEXT_GATEWAY_PASSWORD!, signingKey: e.TEXT_GATEWAY_SIGNING_KEY! })
    : twilioChannel({ accountSid: e.TWILIO_ACCOUNT_SID!, authToken: e.TWILIO_AUTH_TOKEN!, from: e.TWILIO_FROM! });
}

let current: TextChannel | null = channelFromEnv(env);
export const textChannel = () => current;
/** For tests. */
export function useTextChannel(c: TextChannel | null) {
  current = c;
}
