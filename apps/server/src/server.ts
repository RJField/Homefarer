import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { app } from "./app";
import { env } from "./env";

let staticMounted = false;

/** Starts the HTTP server, with WebSockets, on the given port (0 picks a free one). */
export function startServer(port: number, onListen?: (info: AddressInfo) => void) {
  // The web app is a static export of apps/mobile; serve it from the same origin.
  const webRoot = resolve(import.meta.dirname, "..", env.WEB_DIST);
  if (!staticMounted && existsSync(webRoot)) {
    app.use("/*", serveStatic({ root: webRoot }));
    app.get("/*", serveStatic({ root: webRoot, path: "index.html" }));
    staticMounted = true;
  }
  return serve({ fetch: app.fetch, port, websocket: { server: new WebSocketServer({ noServer: true }) } }, onListen);
}
