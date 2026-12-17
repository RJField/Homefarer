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
