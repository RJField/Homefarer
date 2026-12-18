import { createHash, randomBytes } from "node:crypto";

/**
 * Linking an OpenRouter account (their OAuth PKCE flow,
 * https://openrouter.ai/docs/guides/overview/auth/oauth): the owner signs
 * in on openrouter.ai, which sends them back here with a code, and the server
 * swaps that code for an API key made for this household. Nothing to
 * register: OpenRouter takes the callback address as given.
 *
 * Pending links are kept in memory for 10 minutes, as long as OpenRouter's
 * codes last. A restart in between means starting again.
 */
const TEN_MINUTES = 10 * 60 * 1000;

export interface PendingLink {
  householdId: string;
  userId: string;
  model: string;
  verifier: string;
  /** Where to send the owner afterwards, already checked. */
  returnTo: string | null;
  expires: number;
}

const pending = new Map<string, PendingLink>();

export const OPENROUTER_AUTH = "https://openrouter.ai/auth";
export const OPENROUTER_KEYS = "https://openrouter.ai/api/v1/auth/keys";

export function startLink(link: Omit<PendingLink, "verifier" | "expires">, callbackUrl: string, now = Date.now()): string {
  for (const [state, p] of pending) if (p.expires <= now) pending.delete(state);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  pending.set(state, { ...link, verifier, expires: now + TEN_MINUTES });
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(OPENROUTER_AUTH);
  url.searchParams.set("callback_url", callbackUrl);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", state);
  url.searchParams.set("key_label", "Homefarer");
  return url.toString();
}

/** The pending link for this state, once: a second use finds nothing. */
export function takeLink(state: string, now = Date.now()): PendingLink | null {
  const link = pending.get(state);
  pending.delete(state);
  return link && link.expires > now ? link : null;
}

/** Swaps the code OpenRouter sent back for the household's key. */
export async function exchangeCode(code: string, verifier: string): Promise<string> {
  const res = await fetch(OPENROUTER_KEYS, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`OpenRouter answered ${res.status}`);
  const body = (await res.json()) as { key?: unknown };
  if (typeof body.key !== "string" || !body.key) throw new Error("OpenRouter sent no key");
  return body.key;
}

/** Forgets every pending link, for tests. */
export function resetLinks(): void {
  pending.clear();
}
