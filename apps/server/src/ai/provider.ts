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
  structured<S extends z.ZodType>(opts: {
    system: string;
    text: string;
    schema: S;
    chat?: boolean;
    /** Pictures sent with the text, in order, such as photos of a recipe's pages. */
    images?: AiImage[];
  }): Promise<z.infer<S>>;
}

/** A picture for the model to look at. */
export type AiImage = { mediaType: "image/jpeg" | "image/png" | "image/webp"; data: Uint8Array };

/** The picture as a data: URL, for APIs that take images that way. */
export function imageDataUrl(image: AiImage): string {
  return `data:${image.mediaType};base64,${Buffer.from(image.data).toString("base64")}`;
}

/**
 * With `chat`, someone is watching "Thinking…": the answer must come within
 * this long, with lighter thinking and no retries, or the call gives up with
 * AiUnavailable and the feature falls back to its rules. Shorter than the
 * time-outs of common proxies in front of the server (often 60 seconds), so
 * the app hears back instead of losing the request.
 */
let chatDeadlineMs = 45_000;
export function chatDeadline(): number {
  return chatDeadlineMs;
}
/** For tests. */
export function setChatDeadline(ms: number): void {
  chatDeadlineMs = ms;
}

export class AiUnavailable extends Error {}

/** The model can't look at pictures, so it can't read photos of recipes. */
export class AiNoImages extends AiUnavailable {
  constructor(detail?: string) {
    super(`The AI model can't read pictures${detail ? ` (${detail})` : ""}`);
  }
}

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
