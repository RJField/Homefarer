import { eq, inArray } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification, type PushSubscription, type RequestOptions } from "web-push";

import { afterCommit, systemDb } from "./db/request";
import { notificationSetting, pushSubscription, serverKey } from "./db/schema";
import { env } from "./env";

/**
 * Web Push: notifications to browsers (and installed web apps) that turned
 * them on. What we send is encrypted for the device, so the push service in
 * between (Google, Mozilla, Apple, Microsoft) can't read it. We still keep it
 * short and leave out message text, because it can show on a locked screen.
 */

export type PushMessage = {
  title: string;
  body: string;
  /** In-app path to open when the notification is tapped. */
  url: string;
  /** Notifications with the same tag replace each other instead of piling up. */
  tag?: string;
};

type Sender = (sub: PushSubscription, payload: string, options: RequestOptions) => Promise<{ statusCode: number }>;
let sender: Sender = sendNotification;

/** For tests: record instead of sending. */
export function usePushSender(s: Sender | null) {
  sender = s ?? sendNotification;
}

let keys: Promise<{ publicKey: string; privateKey: string }> | null = null;

/** The server's Web Push key pair: from the environment, or made once and kept in the database. */
export function vapidKeys() {
  keys ??= (async () => {
    if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
    const load = () => systemDb.query.serverKey.findFirst({ where: eq(serverKey.name, "vapid") });
    let row = await load();
    if (!row) {
      await systemDb.insert(serverKey).values({ name: "vapid", value: JSON.stringify(generateVAPIDKeys()) }).onConflictDoNothing();
      row = await load();
    }
    return JSON.parse(row!.value) as { publicKey: string; privateKey: string };
  })();
  keys.catch(() => (keys = null));
  return keys;
}

function subject(): string {
  if (env.VAPID_SUBJECT) return env.VAPID_SUBJECT;
  const url = new URL(env.PUBLIC_URL);
  return url.protocol === "https:" ? url.origin : `mailto:no-reply@${url.hostname}`;
}

/** Only real push services: someone can't make the server call an address of their choosing. */
export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return env.PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

const pending = new Set<Promise<void>>();

/** For tests: wait until queued notifications are handed over. */
export async function pushSettled() {
  while (pending.size) await Promise.all([...pending]);
}

/** Notifications a person can turn off on their own, by name in notification_setting. */
export type PushSetting = "shoppingTrips";

type Outgoing = { userId: string; message: PushMessage; setting?: PushSetting };

/**
 * Sends each person their notification on every device they turned it on for,
 * once the request's changes are saved. With `setting`, only to people who
 * haven't turned that kind off. Never fails the request.
 */
export function pushTo(messages: Outgoing[]) {
  if (messages.length === 0) return;
  afterCommit(() => {
    const work = deliver(messages)
      .catch((e) => console.error("push failed:", e instanceof Error ? e.message : e))
      .finally(() => pending.delete(work));
    pending.add(work);
  });
}

/** People who turned off the kind of notification they'd get. */
async function notWantedBy(messages: Outgoing[]): Promise<Set<string>> {
  const asked = messages.filter((m) => m.setting).map((m) => m.userId);
  if (asked.length === 0) return new Set();
  const rows = await systemDb.select().from(notificationSetting).where(inArray(notificationSetting.userId, asked));
  const off = new Set<string>();
  for (const m of messages) {
    const row = rows.find((r) => r.userId === m.userId);
    if (m.setting && row && !row[m.setting]) off.add(m.userId);
  }
  return off;
}

async function deliver(messages: Outgoing[]) {
  const off = await notWantedBy(messages);
  const byUser = new Map(messages.filter((m) => !off.has(m.userId)).map((m) => [m.userId, m.message]));
  if (byUser.size === 0) return;
  const subs = await systemDb.select().from(pushSubscription).where(inArray(pushSubscription.userId, [...byUser.keys()]));
  if (subs.length === 0) return;
  const { publicKey, privateKey } = await vapidKeys();
  const vapidDetails = { subject: subject(), publicKey, privateKey };
  await Promise.all(
    subs.map(async (s) => {
      if (!isPushService(s.endpoint)) return;
      const message = byUser.get(s.userId)!;
      try {
        await sender({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), {
          vapidDetails,
          TTL: 24 * 60 * 60,
          urgency: "normal",
          timeout: 10_000,
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // The browser dropped the subscription (signed out, cleared data, uninstalled).
        if (status === 404 || status === 410) await systemDb.delete(pushSubscription).where(eq(pushSubscription.id, s.id));
        else console.error("push not delivered:", status ?? (e instanceof Error ? e.message : e));
      }
    }),
  );
}
