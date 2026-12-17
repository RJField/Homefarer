import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { app } from "./app";
import { env } from "./env";

// The web app is a static export of apps/mobile; serve it from the same origin.
const webRoot = resolve(import.meta.dirname, "..", env.WEB_DIST);
if (existsSync(webRoot)) {
  app.use("/*", serveStatic({ root: webRoot }));
  app.get("/*", serveStatic({ root: webRoot, path: "index.html" }));
}

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`Homefarer server listening on http://localhost:${info.port}`);
});
