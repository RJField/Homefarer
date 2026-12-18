import { z } from "zod";

/** How much the server records, from ANALYTICS: nothing, anonymous counts, or full telemetry. */
export type AnalyticsMode = "off" | "on" | "detailed";

/** A small, flat set of details about an action: never anything a person typed. */
export const eventPropsSchema = z
  .record(z.string().regex(/^[a-zA-Z0-9_]{1,40}$/), z.union([z.string().max(200), z.number(), z.boolean()]))
  .refine((p) => Object.keys(p).length <= 12, "Too many details");

const at = z.number().int().positive().optional();

/**
 * What the app reports for the server's usage analytics, in batches. Screens
 * are named by their route pattern (`/lists/[id]`), never the real address,
 * so no list, recipe or share-link id leaves in them.
 */
export const telemetryEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("page"),
    /** The screen's route pattern, such as "/lists/[id]". */
    path: z.string().min(1).max(120),
    /** Where the visitor came from, on the first screen of a visit. Only its host name is kept. */
    referrer: z.string().max(500).optional(),
    /** The window's width in CSS pixels, to tell phones from tablets and computers. */
    width: z.number().int().min(0).max(20000).optional(),
    at,
  }),
  /** Time spent on a screen, sent when leaving it. */
  z.object({ type: z.literal("timing"), path: z.string().min(1).max(120), durationMs: z.number().int().min(0).max(86_400_000), at }),
  /** An action, such as "theme_changed", with a few details. */
  z.object({
    type: z.literal("event"),
    name: z.string().regex(/^[a-z0-9_.:-]{1,60}$/),
    path: z.string().max(120).optional(),
    props: eventPropsSchema.optional(),
    at,
  }),
  /** An error in the app. */
  z.object({
    type: z.literal("error"),
    message: z.string().min(1).max(500),
    stack: z.string().max(4000).optional(),
    path: z.string().max(120).optional(),
    at,
  }),
]);
export type TelemetryEvent = z.infer<typeof telemetryEventSchema>;

export const telemetryBatchSchema = z.object({
  /** Detailed mode: the id this device keeps, and the current sitting in the app. Ignored otherwise. */
  visitor: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  session: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
  platform: z.enum(["web", "ios", "android"]).optional(),
  appVersion: z.string().max(40).optional(),
  events: z.array(telemetryEventSchema).min(1).max(50),
});
export type TelemetryBatch = z.infer<typeof telemetryBatchSchema>;

// A uuid, a number, or a long token with a digit in it ("list-user-passkeys" is a word, not an id).
const ID_LIKE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{12,}|\d+)$/i;

/**
 * A path made safe to count: no query or fragment, segments that look like an
 * id or a token replaced with "[id]", lower case, and at most six segments.
 * The app already sends patterns; this is the server's guard in case it doesn't.
 */
export function screenPattern(path: string): string {
  const bare = path.split(/[?#]/, 1)[0] ?? "";
  const parts = bare
    .split("/")
    .filter(Boolean)
    // Expo Router's groups, such as "(tabs)", aren't part of the address.
    .filter((p) => !/^\(.*\)$/.test(p) && p !== "index")
    .slice(0, 6)
    .map((p) => (/^\[.+\]$/.test(p) ? p.toLowerCase() : ID_LIKE.test(p) ? "[id]" : p.toLowerCase().replace(/[^a-z0-9._-]/g, "")))
    .filter(Boolean);
  return `/${parts.join("/")}`;
}

/** The screen's route pattern from Expo Router's segments, such as ["(tabs)", "lists"] or ["lists", "[id]"]. */
export const patternFromSegments = (segments: readonly string[]): string => screenPattern(segments.join("/"));
