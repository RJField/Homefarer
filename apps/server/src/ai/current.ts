import { DEFAULT_MANAGED_MODEL, MANAGED_MODELS, type ManagedModel } from "@homefarer/shared";

import { env } from "../env";
import { anthropicAi } from "./anthropic";
import { aiFromEnv } from "./index";
import type { Ai } from "./provider";

let current: Ai | null = aiFromEnv(env);
/** Set by tests: then every model is this one AI. */
let swapped = false;
const byModel = new Map<string, Ai>();

/** The AI in use, or null when AI is off. */
export function currentAi(): Ai | null {
  return current;
}

/** Whether households can pick among Claude models on Homefarer's AI: the server's AI is Claude. */
export function managedModelsOffered(): boolean {
  return !swapped && current !== null && env.AI_PROVIDER === "anthropic";
}

/**
 * Homefarer's AI with the household's pick of Claude model, when the
 * server's AI is Claude. Otherwise the server's one AI, whatever was picked.
 */
export function managedAi(model: ManagedModel | null | undefined): Ai | null {
  if (!managedModelsOffered()) return current;
  // Without a pick, the model the server is set up with.
  if (!model || current?.name === `anthropic:${model}`) return current;
  const id = model;
  let ai = byModel.get(id);
  if (!ai) {
    ai = anthropicAi({ model: id, apiKey: env.AI_API_KEY });
    byModel.set(id, ai);
  }
  return ai;
}

/** Swaps the AI, for tests. */
export function setAi(ai: Ai | null): void {
  current = ai;
  swapped = true;
}

/** The Claude model a household gets without picking one: the server's, when it's one of the choices. */
export function defaultManagedModel(): ManagedModel {
  const name = current?.name.replace(/^anthropic:/, "");
  return MANAGED_MODELS.find((m) => m.id === name)?.id ?? DEFAULT_MANAGED_MODEL;
}
