import { z } from "zod";

/**
 * Who provides a household's AI.
 *
 * "managed": Homefarer's own AI, the one this server is set up with. For now
 * that's Claude, and the household picks Opus, Sonnet or Haiku. Later this is
 * where billing and token use will hang.
 *
 * "self": the household brings its own: an API key for a provider, an
 * OpenRouter account linked in the browser, or (where the server allows it)
 * a model server of its own, such as Ollama at home.
 */
export const HOUSEHOLD_AI_MODES = ["managed", "self"] as const;
export type HouseholdAiMode = (typeof HOUSEHOLD_AI_MODES)[number];

/** The Claude models a household can pick on Homefarer's AI. The first is the default. */
export const MANAGED_MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus", blurb: "The most capable. Best at messy recipes and long chats." },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet", blurb: "Nearly as good, and quicker." },
  { id: "claude-haiku-5-5", label: "Claude Haiku", blurb: "The fastest and lightest. Fine for lists and tags." },
] as const;
export type ManagedModel = (typeof MANAGED_MODELS)[number]["id"];
export const DEFAULT_MANAGED_MODEL: ManagedModel = MANAGED_MODELS[0].id;
export const managedModelSchema = z.enum(MANAGED_MODELS.map((m) => m.id) as [ManagedModel, ...ManagedModel[]]);

/**
 * The providers a household can bring its own account for. `link` is how the
 * account is connected: "key" pastes an API key, "oauth" signs in on the
 * provider's site and comes back with a key, "server" points at an address.
 */
export const SELF_PROVIDERS = [
  {
    id: "anthropic",
    label: "Claude (Anthropic)",
    link: "key",
    defaultModel: "claude-sonnet-5-5",
    keyHelp: "Make a key at console.anthropic.com, under API keys.",
  },
  {
    id: "openai",
    label: "OpenAI",
    link: "key",
    defaultModel: "gpt-6.3-astra",
    keyHelp: "Make a key at platform.openai.com, under API keys.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    link: "key",
    defaultModel: "gemini-3.8-flash",
    keyHelp: "Make a key at aistudio.google.com, under Get API key.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    link: "oauth",
    defaultModel: "openrouter/auto",
    keyHelp: "Sign in to OpenRouter and it hands Homefarer a key of its own, which you can revoke there at any time. Or paste a key.",
  },
  {
    id: "custom",
    label: "Your own server",
    link: "server",
    defaultModel: "",
    keyHelp: "Any server with an OpenAI-style chat completions API, such as Ollama, llama.cpp, vLLM or LM Studio.",
  },
] as const;
export type SelfProvider = (typeof SELF_PROVIDERS)[number]["id"];
export const selfProviderSchema = z.enum(SELF_PROVIDERS.map((p) => p.id) as [SelfProvider, ...SelfProvider[]]);

export function selfProvider(id: SelfProvider) {
  return SELF_PROVIDERS.find((p) => p.id === id)!;
}

/**
 * Which households may bring their own AI, set by whoever runs the server:
 * "off" none, "hosted" the hosted providers only, "any" also a server address
 * of their own (which the server then calls, so only for servers whose users
 * are trusted not to point it at the local network).
 */
export type HouseholdAiPolicy = "off" | "hosted" | "any";

/** What the owner sees of the household's AI. The key itself never leaves the server. */
export interface HouseholdAiSettings {
  mode: HouseholdAiMode;
  /** The Claude model picked on Homefarer's AI. */
  managedModel: ManagedModel;
  /** The household's own AI, once one is saved. */
  self: {
    provider: SelfProvider;
    model: string;
    /** Only for "custom". */
    baseUrl: string | null;
    /** The key's last four characters, or null without one. */
    keyHint: string | null;
    /** Connected by signing in on the provider's site rather than pasting a key. */
    linked: boolean;
  } | null;
  /** What this server offers. */
  server: {
    /** Homefarer's AI is set up on this server. */
    managed: boolean;
    /** Its models can be picked (the server's AI is Claude). Otherwise it uses the one model it's set up with. */
    managedModels: boolean;
    policy: HouseholdAiPolicy;
  };
}

/** Saving the household's own AI. Leave out apiKey to keep the one already saved. */
export const selfAiInputSchema = z.object({
  provider: selfProviderSchema,
  model: z.string().trim().min(1).max(200),
  apiKey: z.string().trim().min(1).max(500).optional(),
  baseUrl: z.url().max(500).optional(),
});
export type SelfAiInput = z.infer<typeof selfAiInputSchema>;
