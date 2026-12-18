import type { z } from "zod";

/**
 * A model that answers in a given JSON shape. Each feature (recipe import,
 * the weekly check-in) brings its own instructions and schema; providers
 * only know how to ask for structured output.
 */
export interface Ai {
  /** Shown in logs, never secret. */
  readonly name: string;
  /**
   * Sends `text` with the `system` instructions and returns the answer,
   * checked against `schema`. Only what the caller puts in `text` is sent.
   */
  structured<S extends z.ZodType>(opts: { system: string; text: string; schema: S }): Promise<z.infer<S>>;
}

export class AiUnavailable extends Error {}

/** Longest recipe text sent to a model. Real recipes are far shorter. */
export const MAX_RECIPE_TEXT = 60_000;

/**
 * Logs why an AI call failed and returns the reason in a few plain words, for
 * whoever runs the server: "The AI server answered 404: model not found",
 * "couldn't reach the AI server (ECONNREFUSED)". Never includes the API key.
 */
export function aiFailure(ai: Ai, where: string, e: unknown): string {
  const reason = describeFailure(e);
  if (e instanceof AiUnavailable) console.warn(`AI (${ai.name}) didn't answer ${where}: ${reason}`);
  else console.error(`AI (${ai.name}) failed ${where}:`, e);
  return reason;
}

function describeFailure(e: unknown): string {
  if (e instanceof AiUnavailable) return e.message;
  if (e instanceof Error) {
    const status = (e as { status?: unknown }).status;
    const code = (e.cause as { code?: unknown } | undefined)?.code;
    if (typeof status === "number") return `The AI service answered ${status}: ${e.message.slice(0, 200)}`;
    if (e.name === "TimeoutError" || e.name === "AbortError") return "The AI took too long to answer";
    if (typeof code === "string") return `Couldn't reach the AI server (${code})`;
    return e.message.slice(0, 200);
  }
  return "Unknown error";
}
