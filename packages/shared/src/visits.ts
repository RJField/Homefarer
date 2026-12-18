import { z } from "zod";

/**
 * A screen view the app reports for the server's own visitor analytics. It
 * names the screen by its route pattern (`/lists/[id]`), never by the real
 * address, so no list, recipe or share-link id ever leaves in it.
 */
export const visitSchema = z.object({
  /** The screen's route pattern, such as "/lists/[id]". */
  path: z.string().min(1).max(120),
  /** Where the visitor came from, on the first screen of a visit. Only its host name is kept. */
  referrer: z.string().max(500).optional(),
  /** The window's width in CSS pixels, to tell phones from tablets and computers. */
  width: z.number().int().min(0).max(20000).optional(),
});
export type Visit = z.infer<typeof visitSchema>;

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
