import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { anthropicAi } from "../src/ai/anthropic";
import { openAiCompatibleAi } from "../src/ai/openai-compatible";
import { AiUnavailable, setChatDeadline } from "../src/ai/provider";

/**
 * When someone is waiting in a chat, an AI that doesn't answer gives up in
 * time instead of leaving "Thinking…" up until a proxy drops the request.
 * The stand-in server here takes the request and never answers.
 */
let server: Server, base: string;
const bodies: Record<string, unknown>[] = [];

beforeAll(async () => {
  server = createServer((req) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => bodies.push(JSON.parse(body)));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  setChatDeadline(300);
});
afterAll(() => {
  setChatDeadline(45_000);
  server.closeAllConnections();
  return new Promise<void>((r) => server.close(() => r()));
});

const ask = { system: "s", text: "t", schema: z.object({ ok: z.boolean() }), chat: true };

describe("a chat answer has a deadline", () => {
  it("with Claude, once, at low effort", async () => {
    bodies.length = 0;
    const ai = anthropicAi({ model: "claude-haiku-5-5", apiKey: "sk-test", baseURL: base });
    const started = Date.now();
    await expect(ai.structured(ask)).rejects.toThrow(AiUnavailable);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(bodies).toHaveLength(1); // No retries while someone waits.
    expect(bodies[0]).toMatchObject({ model: "claude-haiku-5-5", output_config: { effort: "low" } });
  });

  it("with a server of your own", async () => {
    const ai = openAiCompatibleAi({ baseUrl: base, model: "m" });
    await expect(ai.structured(ask)).rejects.toThrow("took too long");
  });
});
