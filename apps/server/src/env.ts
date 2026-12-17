import { z } from "zod";

/** docker compose passes unset variables as "", which means "not set" here. */
const blankIsUnset = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema);

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  /** Public address of this instance, used for auth callbacks and links. */
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  PORT: z.coerce.number().int().positive().default(3000),
  /** At least 32 random characters. Generate with `openssl rand -base64 32`. */
  BETTER_AUTH_SECRET: z.string().min(32),
  /** Extra origins allowed to call the API, comma-separated (for example the Expo dev server). */
  TRUSTED_ORIGINS: z
    .string()
    .default("")
    .transform((s) => s.split(",").map((o) => o.trim()).filter(Boolean)),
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
   * AI for reading recipes. Off by default; without it imports use rules only.
   * "anthropic" uses Claude (key in AI_API_KEY or ANTHROPIC_API_KEY).
   * "openai-compatible" uses any chat completions server, such as a local Ollama.
   */
  AI_PROVIDER: z.enum(["off", "anthropic", "openai-compatible"]).default("off"),
  AI_BASE_URL: blankIsUnset(z.url().optional()),
  AI_API_KEY: blankIsUnset(z.string().optional()),
  AI_MODEL: blankIsUnset(z.string().optional()),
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
