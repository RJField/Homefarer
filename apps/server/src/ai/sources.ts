import { MANAGED_MODELS, selfProvider, type ManagedModel, type SelfProvider } from "@homefarer/shared";
import { eq, inArray } from "drizzle-orm";

import type { Db } from "../db";
import { householdAi } from "../db/schema";
import { env } from "../env";
import { anthropicAi } from "./anthropic";
import { managedAi } from "./current";
import { openAiCompatibleAi } from "./openai-compatible";
import { AiUnavailable, type Ai } from "./provider";
import { openSecret } from "./secret";

export type HouseholdAiRow = typeof householdAi.$inferSelect;

/** Where each hosted provider's OpenAI-style API is. Fixed, so a household can't point the server anywhere else. */
const HOSTED_URLS: Record<Exclude<SelfProvider, "anthropic" | "custom">, string> = {
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  openrouter: "https://openrouter.ai/api/v1",
};

/** Whether the server lets households use this provider of their own. */
export function selfProviderAllowed(provider: SelfProvider): boolean {
  if (env.HOUSEHOLD_AI === "off") return false;
  return provider !== "custom" || env.HOUSEHOLD_AI === "any";
}

/**
 * The household's own AI, from what it saved. Throws AiUnavailable with a
 * reason for the owner when it can't be used.
 */
export function selfAi(own: { provider: SelfProvider; model: string; baseUrl: string | null; apiKey: string | null }): Ai {
  if (!selfProviderAllowed(own.provider)) throw new AiUnavailable("This server doesn't allow households to use their own AI");
  const apiKey = own.apiKey ?? undefined;
  const ai = (() => {
    switch (own.provider) {
      case "anthropic":
        // Never fall back to ANTHROPIC_API_KEY from the server's environment: that's Homefarer's account.
        if (!apiKey) throw new AiUnavailable("Add your Anthropic API key");
        return anthropicAi({ model: own.model, apiKey });
      case "custom":
        if (!own.baseUrl) throw new AiUnavailable("Add your server's address");
        return openAiCompatibleAi({ baseUrl: own.baseUrl, model: own.model, apiKey });
      default:
        if (!apiKey) throw new AiUnavailable(`Add your ${selfProvider(own.provider).label} API key`);
        return openAiCompatibleAi({ baseUrl: HOSTED_URLS[own.provider], model: own.model, apiKey });
    }
  })();
  return { ...ai, name: `self:${ai.name}` };
}

/** The household's saved AI settings, or undefined for none (Homefarer's AI, default model). */
export async function householdAiRow(db: Db, householdId: string): Promise<HouseholdAiRow | undefined> {
  const [row] = await db.select().from(householdAi).where(eq(householdAi.householdId, householdId));
  return row;
}

export async function householdAiRows(db: Db, householdIds: string[]): Promise<Map<string, HouseholdAiRow>> {
  if (householdIds.length === 0) return new Map();
  const rows = await db.select().from(householdAi).where(inArray(householdAi.householdId, householdIds));
  return new Map(rows.map((r) => [r.householdId, r]));
}

/**
 * The AI a household's settings point at, whether or not AI is switched on.
 * Null when there's none to use: no AI on the server for a household on
 * Homefarer's, or an own AI that can't be used. A household that chose its
 * own never falls back to Homefarer's: its text stays where it said.
 */
export function aiFromRow(row: HouseholdAiRow | undefined): Ai | null {
  if (!row || row.mode === "managed") return managedAi(row?.managedModel);
  if (!row.provider || !row.model) return null;
  const apiKey = row.apiKey ? openSecret(row.apiKey) : null;
  if (row.apiKey && apiKey === null) return null; // Sealed with an old BETTER_AUTH_SECRET.
  try {
    return selfAi({ provider: row.provider, model: row.model, baseUrl: row.baseUrl, apiKey });
  } catch {
    return null;
  }
}

/** A line everyone in the household can read about where its AI text goes. */
export function aiSourceLabel(row: HouseholdAiRow | undefined): { mode: "managed" | "self"; label: string } {
  if (!row || row.mode === "managed") {
    const picked = MANAGED_MODELS.find((m) => m.id === (row?.managedModel as ManagedModel | null));
    return { mode: "managed", label: picked ? `Homefarer AI (${picked.label})` : "Homefarer AI" };
  }
  if (row.provider === "custom") return { mode: "self", label: "The household's own AI server" };
  return { mode: "self", label: row.provider ? `The household's own ${selfProvider(row.provider).label} account` : "The household's own AI" };
}
