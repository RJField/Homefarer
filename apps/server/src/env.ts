import { z } from "zod";

/** docker compose passes unset variables as "", which means "not set" here. */
const blankIsUnset = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema);
/**
 * Keys and names pasted into .env often pick up spaces, quotes or a Windows
 * line ending ("sk-ant-...\r"), which the AI service then rejects. Those are
 * never part of the value.
 */
const tidy = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    const t = v.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
    return t === "" ? undefined : t;
  }, schema);

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  /** Public address of this instance, used for auth callbacks and links. */
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  PORT: z.coerce.number().int().positive().default(3000),
  /**
   * Most database connections the server keeps open at once. Each signed-in
   * request uses one while it runs. Postgres allows 100 by default.
   */
  DB_POOL_MAX: tidy(z.coerce.number().int().min(2).max(500).default(10)),
  /** At least 32 random characters. Generate with `openssl rand -base64 32`. */
  BETTER_AUTH_SECRET: z.string().min(32),
  /** Extra origins allowed to call the API, comma-separated (for example the Expo dev server). */
  TRUSTED_ORIGINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((o) => o.trim()).filter(Boolean)),
  /**
   * Where this version's source code is, shown in the app. Required by the
   * AGPL when you run a changed version for others.
   */
  SOURCE_URL: blankIsUnset(z.url().default("https://github.com/RJField/Homefarer")),
  /** Folder with the exported web app. Served at / when it exists. */
  WEB_DIST: z.string().default("../mobile/dist"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Sign in with Apple, all optional: the Services ID, Team ID, key ID and the .p8 key's text. */
  APPLE_CLIENT_ID: blankIsUnset(z.string().optional()),
  APPLE_TEAM_ID: blankIsUnset(z.string().optional()),
  APPLE_KEY_ID: blankIsUnset(z.string().optional()),
  APPLE_PRIVATE_KEY: blankIsUnset(z.string().optional()),
  /** The iOS app's bundle id, for signing in with Apple natively on iPhone. */
  APPLE_APP_BUNDLE_ID: blankIsUnset(z.string().optional()),
  /** Google Calendar API address. Only changed for tests. */
  GOOGLE_CALENDAR_API: z.url().default("https://www.googleapis.com/calendar/v3"),
  /**
   * Email, optional: household invitations and forgotten-password links.
   * An SMTP address such as smtps://user:password@mail.example.com:465.
   * Without it, the app shows invite links to pass on yourself.
   */
  SMTP_URL: blankIsUnset(z.url().optional()),
  /** Who the emails come from, for example "Homefarer <homefarer@example.com>". */
  MAIL_FROM: blankIsUnset(z.string().optional()),
  /**
   * Web Push keys, optional: without them the server makes a pair once and
   * keeps it in the database. Set them to move between databases.
   */
  VAPID_PUBLIC_KEY: blankIsUnset(z.string().optional()),
  VAPID_PRIVATE_KEY: blankIsUnset(z.string().optional()),
  /** A contact the push services can reach about this server: a mailto: or https: address. */
  VAPID_SUBJECT: blankIsUnset(z.string().regex(/^(mailto:|https:)/).optional()),
  /**
   * Push services the server will deliver to, comma-separated host suffixes.
   * Browsers pick the service, so this lists the big ones; the server never
   * sends to any other address someone registers.
   */
  PUSH_SERVICE_HOSTS: z
    .string()
    .default("fcm.googleapis.com,push.services.mozilla.com,push.apple.com,notify.windows.com")
    .transform((s) => s.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)),
  /**
   * AI for reading recipes. Off by default; without it imports use rules only.
   * "anthropic" uses Claude (key in AI_API_KEY or ANTHROPIC_API_KEY).
   * "openai-compatible" uses any chat completions server, such as a local Ollama.
   */
  AI_PROVIDER: tidy(z.enum(["off", "anthropic", "openai-compatible"]).default("off")),
  AI_BASE_URL: tidy(z.url().optional()),
  AI_API_KEY: tidy(z.string().optional()),
  AI_MODEL: tidy(z.string().optional()),
  /**
   * Whether households may bring their own AI instead of the server's (the
   * Household page's advanced AI settings). "hosted": an API key for Claude,
   * OpenAI or Gemini, or a linked OpenRouter account. "any": also the address
   * of a model server of their own, which this server then calls, so only
   * where everyone who can sign up is trusted with the local network. "off":
   * only the server's AI.
   */
  HOUSEHOLD_AI: tidy(z.enum(["off", "hosted", "any"]).default("hosted")),
  /** How many AI calls one person can make in an hour. 0 means no cap. */
  AI_LIMIT_PER_HOUR: tidy(z.coerce.number().int().min(0).default(60)),
  /**
   * Text messages, off by default: asking people outside the household for
   * help, and answering the check-in and the Home assistant by text.
   * "android": your own Android phone and SIM, through the open-source SMS
   * Gateway for Android app. "twilio": a Twilio number, paid per message.
   */
  TEXT_PROVIDER: tidy(z.enum(["off", "android", "twilio"]).default("off")),
  /** The gateway's API address: http://<phone>:8080, or https://api.sms-gate.app/3rdparty/v1. */
  TEXT_GATEWAY_URL: tidy(z.url().optional()),
  TEXT_GATEWAY_USER: tidy(z.string().optional()),
  TEXT_GATEWAY_PASSWORD: tidy(z.string().optional()),
  /** The gateway app's webhook signing key, which proves a reply came from that phone. */
  TEXT_GATEWAY_SIGNING_KEY: tidy(z.string().min(8).optional()),
  TWILIO_ACCOUNT_SID: tidy(z.string().optional()),
  TWILIO_AUTH_TOKEN: tidy(z.string().optional()),
  /** The Twilio number that texts come from (+44...), or a messaging service (MG...). */
  TWILIO_FROM: tidy(z.string().optional()),
  /** Most texts one household can send in 24 hours. 0 means no cap. */
  TEXT_LIMIT_PER_DAY: tidy(z.coerce.number().int().min(0).default(100)),
  /** Days to keep pictures that people outside the household text back. 0 keeps them as long as the event. */
  TEXT_PICTURE_DAYS: tidy(z.coerce.number().int().min(0).default(30)),
  /**
   * Who can make an account. "invite": the first person, then only people
   * with a household invitation for that email address. "open": anyone who
   * can reach the server.
   */
  SIGN_UPS: tidy(z.enum(["invite", "open"]).default("invite")),
  /**
   * Usage analytics for whoever runs the server, kept in this server's own
   * database and never sent anywhere. Off by default.
   * "on": anonymous counts of screens, actions and features, without
   * cookies, IP addresses or names; a visitor is only recognised for a day.
   * "detailed": full telemetry: a lasting id per device, sessions, the
   * signed-in account, every screen, action and error, the IP address and
   * the device's full user agent, for retention, funnels and per-person timelines. People can
   * opt out on their Household page.
   */
  ANALYTICS: tidy(z.enum(["off", "on", "detailed"]).default("off")),
  /**
   * Email addresses, comma-separated, of the people who run this server: they
   * see its setup (email, sign-in, AI, backups) on the Household page and can
   * test it. Unset: the first account made on this server.
   */
  SERVER_ADMINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  /** Email addresses, comma-separated, of the people who may see the visitor analytics in the app. */
  ANALYTICS_ADMINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  /** How many days visitor analytics are kept before they're deleted. */
  ANALYTICS_RETENTION_DAYS: tidy(z.coerce.number().int().min(1).max(3650).default(180)),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration. Check your .env file:\n${problems}`);
  }
  return parsed.data;
}

export const env = loadEnv();
