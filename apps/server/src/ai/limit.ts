import { env } from "../env";
import { AiUnavailable, type Ai } from "./provider";

/**
 * A cap on how often one person can use the AI, so a stranger who signs up
 * on a public server (or a stuck client) can't run up the AI bill. Counted
 * per person over the last hour, in memory, like live updates.
 *
 * Over the cap, the AI answers AiUnavailable, which every feature already
 * handles: imports and tags fall back to the rules, the check-in and the
 * Home assistant say the AI is busy.
 */
const HOUR = 60 * 60 * 1000;
const recent = new Map<string, number[]>();

export class AiLimitReached extends AiUnavailable {
  constructor() {
    super("You've asked the AI a lot in the last hour. Try again a bit later.");
  }
}

/** Counts one AI call for the person, or throws AiLimitReached when they're at the cap. */
export function takeAiCall(userId: string, perHour = env.AI_LIMIT_PER_HOUR, now = Date.now()): void {
  if (perHour <= 0) return;
  const calls = (recent.get(userId) ?? []).filter((t) => t > now - HOUR);
  if (calls.length >= perHour) {
    recent.set(userId, calls);
    throw new AiLimitReached();
  }
  calls.push(now);
  recent.set(userId, calls);
  // Forget people who haven't used the AI for an hour, so the map stays small.
  if (recent.size > 1000) {
    for (const [id, times] of recent) if (times.every((t) => t <= now - HOUR)) recent.delete(id);
  }
}

/** The same AI, with each call counted against the person's hourly cap. */
export function limitedFor(ai: Ai, userId: string): Ai {
  return {
    name: ai.name,
    async structured(opts) {
      takeAiCall(userId);
      return ai.structured(opts);
    },
  };
}

/** Forgets every count, for tests. */
export function resetAiLimits(): void {
  recent.clear();
}
