import { env } from "../env";
import { aiFromEnv } from "./index";
import type { Ai } from "./provider";

let current: Ai | null = aiFromEnv(env);

/** The AI in use, or null when AI is off. */
export function currentAi(): Ai | null {
  return current;
}

/** Swaps the AI, for tests. */
export function setAi(ai: Ai | null): void {
  current = ai;
}
