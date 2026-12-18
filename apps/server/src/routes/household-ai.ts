import { managedModelSchema, selfAiInputSchema, selfProvider, type HouseholdAiSettings } from "@homefarer/shared";
import { eq } from "drizzle-orm";
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { z } from "zod";

import { defaultManagedModel, managedAi, managedModelsOffered } from "../ai/current";
import { limitedFor } from "../ai/limit";
import { exchangeCode, startLink, takeLink } from "../ai/openrouter-link";
import { aiFailure, type Ai } from "../ai/provider";
import { keyHint, openSecret, sealSecret } from "../ai/secret";
import { householdAiRow, selfAi, selfProviderAllowed, type HouseholdAiRow } from "../ai/sources";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { asUser } from "../db/request";
import { householdAi, member } from "../db/schema";
import { env } from "../env";
import { notify } from "../live";

/**
 * The household's advanced AI settings: Homefarer's AI with a pick of Claude
 * model, or the household's own (an API key, a linked OpenRouter account, or
 * a server of its own). Only the owner sees or changes them; everyone sees
 * which one is in use in /api/me.
 *
 * These routes run outside the request transaction (see app.ts), because
 * saving an own AI first checks that it answers.
 */
const OWNER_ONLY = "Only the adult who runs the household can change its AI";

function settingsOf(row: HouseholdAiRow | undefined): HouseholdAiSettings {
  return {
    mode: row?.mode ?? "managed",
    managedModel: row?.managedModel ?? defaultManagedModel(),
    self: row?.provider && row.model
      ? { provider: row.provider, model: row.model, baseUrl: row.baseUrl, keyHint: row.keyHint, linked: row.linked }
      : null,
    server: { managed: managedAi(null) !== null, managedModels: managedModelsOffered(), policy: env.HOUSEHOLD_AI },
  };
}

async function save(db: Db, householdId: string, userId: string, changes: Partial<typeof householdAi.$inferInsert>) {
  const values = { ...changes, updatedBy: userId, updatedAt: new Date() };
  const [row] = await db
    .insert(householdAi)
    .values({ householdId, ...values })
    .onConflictDoUpdate({ target: householdAi.householdId, set: values })
    .returning();
  const people = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, householdId));
  notify(people.map((p) => p.userId), { type: "household" });
  return row!;
}

/** Where the app may ask to be sent back after linking: this server's web app, or the native app. */
function safeReturnTo(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "homefarer:") return value;
    const allowed = [new URL(env.PUBLIC_URL).origin, ...env.TRUSTED_ORIGINS];
    return allowed.includes(url.origin) ? value : null;
  } catch {
    return null;
  }
}

const ownerOnly: MiddlewareHandler<AppEnv> = async (c, next) => {
  const role = c.var.viewer.memberships.get(c.req.param("householdId") ?? "");
  if (!role) return c.json({ error: "Not found" }, 404);
  if (role !== "owner") return c.json({ error: OWNER_ONLY }, 403);
  return next();
};

const OPENROUTER_CALLBACK = "/api/public/ai-link/openrouter";

export const householdAiRoutes = new Hono<AppEnv>()
  .use("/:householdId/ai/*", ownerOnly)
  .use("/:householdId/ai", ownerOnly)

  .get("/:householdId/ai", async (c) => {
    const { viewer } = c.var;
    const row = await asUser(viewer.userId, (tx) => householdAiRow(tx, c.req.param("householdId")));
    return c.json(settingsOf(row));
  })

  /** Homefarer managed, with a pick of Claude model, or back to the household's own one already saved. */
  .put("/:householdId/ai/mode", async (c) => {
    const { viewer } = c.var;
    const householdId = c.req.param("householdId");
    const input = z.object({ mode: z.enum(["managed", "self"]) }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Say whether Homefarer manages the AI or the household does" }, 400);
    const row = await asUser(viewer.userId, async (tx) => {
      const current = await householdAiRow(tx, householdId);
      if (input.data.mode === "self" && !(current?.provider && current.model)) return null;
      return save(tx, householdId, viewer.userId, { mode: input.data.mode });
    });
    if (!row) return c.json({ error: "Add your own AI first" }, 400);
    return c.json(settingsOf(row));
  })

  .put("/:householdId/ai/managed", async (c) => {
    const { viewer } = c.var;
    const input = z.object({ model: managedModelSchema }).safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick Claude Opus, Sonnet or Haiku" }, 400);
    if (!managedModelsOffered()) return c.json({ error: "This server's AI has one model, so there's nothing to pick" }, 400);
    const row = await asUser(viewer.userId, (tx) =>
      save(tx, c.req.param("householdId"), viewer.userId, { mode: "managed", managedModel: input.data.model }),
    );
    return c.json(settingsOf(row));
  })

  /**
   * Save the household's own AI and switch to it. It's asked one small
   * question first, so a wrong key or model name shows up here rather than
   * the next time someone imports a recipe.
   */
  .put("/:householdId/ai/self", async (c) => {
    const { viewer } = c.var;
    const householdId = c.req.param("householdId");
    const input = selfAiInputSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) return c.json({ error: "Pick a provider and a model" }, 400);
    const { provider, model } = input.data;
    if (!selfProviderAllowed(provider)) {
      return c.json({ error: provider === "custom" ? "This server doesn't allow households to use a server of their own" : "This server doesn't allow households to use their own AI" }, 403);
    }
    let baseUrl: string | null = null;
    if (provider === "custom") {
      if (!input.data.baseUrl || !/^https?:$/.test(new URL(input.data.baseUrl).protocol)) {
        return c.json({ error: "Add your server's address, such as http://192.168.1.20:11434/v1" }, 400);
      }
      baseUrl = input.data.baseUrl;
    }

    // Keep the saved key when none is given, if it's for the same provider.
    const current = await asUser(viewer.userId, (tx) => householdAiRow(tx, householdId));
    const keptKey = !input.data.apiKey && current?.provider === provider && current.apiKey ? openSecret(current.apiKey) : null;
    const apiKey = input.data.apiKey ?? keptKey;
    if (!apiKey && provider !== "custom") return c.json({ error: `Add your ${selfProvider(provider).label} API key` }, 400);

    let ai: Ai | null = null;
    try {
      ai = limitedFor(selfAi({ provider, model, baseUrl, apiKey }), viewer.userId);
      await ai.structured({
        system: "This only checks that the connection works. Answer with ok set to true.",
        text: "Are you there?",
        schema: z.object({ ok: z.boolean() }),
      });
    } catch (e) {
      const reason = aiFailure(ai ?? { name: `self:${provider}`, structured: () => Promise.reject(e) }, "checking a household's own AI", e);
      return c.json({ error: `That didn't work: ${reason}` }, 400);
    }

    const sameKey = input.data.apiKey === undefined;
    const row = await asUser(viewer.userId, (tx) =>
      save(tx, householdId, viewer.userId, {
        mode: "self",
        provider,
        model,
        baseUrl,
        apiKey: apiKey ? sealSecret(apiKey) : null,
        keyHint: apiKey ? keyHint(apiKey) : null,
        // A linked OpenRouter key stays "linked" while the same key is kept.
        linked: sameKey && current?.provider === provider ? current.linked : false,
      }),
    );
    return c.json(settingsOf(row));
  })

  /** Forget the household's own AI and its key, and go back to Homefarer's. */
  .delete("/:householdId/ai/self", async (c) => {
    const { viewer } = c.var;
    const row = await asUser(viewer.userId, (tx) =>
      save(tx, c.req.param("householdId"), viewer.userId, {
        mode: "managed", provider: null, model: null, baseUrl: null, apiKey: null, keyHint: null, linked: false,
      }),
    );
    return c.json(settingsOf(row));
  })

  /** Start linking an OpenRouter account: the app opens the returned address in a browser. */
  .post("/:householdId/ai/openrouter", async (c) => {
    const { viewer } = c.var;
    if (!selfProviderAllowed("openrouter")) return c.json({ error: "This server doesn't allow households to use their own AI" }, 403);
    const input = z
      .object({ model: z.string().trim().min(1).max(200).optional(), returnTo: z.string().max(500).optional() })
      .safeParse(await c.req.json().catch(() => ({})));
    if (!input.success) return c.json({ error: "That isn't a model name" }, 400);
    const url = startLink(
      {
        householdId: c.req.param("householdId"),
        userId: viewer.userId,
        model: input.data.model ?? selfProvider("openrouter").defaultModel,
        returnTo: safeReturnTo(input.data.returnTo),
      },
      new URL(OPENROUTER_CALLBACK, env.PUBLIC_URL).toString(),
    );
    return c.json({ url });
  });

/**
 * Where OpenRouter sends the owner back to, without the app's session (it's
 * often a browser of its own). The one-time state says whose link it is.
 */
export const publicAiLink = new Hono().get("/openrouter", async (c) => {
  const state = c.req.query("state");
  const code = c.req.query("code");
  const link = state ? takeLink(state) : null;
  if (!link || !code) return page(c, null, false, "That link has run out. Start again from the Household page.");
  try {
    const key = await exchangeCode(code, link.verifier);
    // Saved as the person, so row-level security checks they still run the household.
    await asUser(link.userId, (tx) =>
      save(tx, link.householdId, link.userId, {
        mode: "self", provider: "openrouter", model: link.model, baseUrl: null,
        apiKey: sealSecret(key), keyHint: keyHint(key), linked: true,
      }),
    );
    return page(c, link.returnTo, true, "OpenRouter is connected. You can close this page and go back to Homefarer.");
  } catch (e) {
    console.warn("Linking OpenRouter failed:", e instanceof Error ? e.message : e);
    return page(c, link.returnTo, false, "OpenRouter didn't connect. Try again from the Household page.");
  }
});

function page(c: Context, returnTo: string | null, ok: boolean, message: string) {
  if (returnTo) {
    const url = new URL(returnTo);
    url.searchParams.set("ai", ok ? "linked" : "link-failed");
    return c.redirect(url.toString());
  }
  const safe = message.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
  return c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Homefarer</title>` +
    `<body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><p>${safe}</p></body>`);
}
