import type { Viewer } from "@homefarer/shared";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { loadViewer } from "./access";
import { auth } from "./auth";
import { db, type Db } from "./db";
import { env } from "./env";
import { lists } from "./routes/lists";
import { me } from "./routes/me";

export type AppEnv = {
  Variables: {
    db: Db;
    viewer: Viewer;
  };
};

export const app = new Hono<AppEnv>();

app.use(
  "/api/*",
  cors({
    origin: [env.PUBLIC_URL, ...env.TRUSTED_ORIGINS],
    credentials: true,
    allowHeaders: ["Content-Type", "Authorization", "Cookie"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.get("/api/health", (c) => c.json({ ok: true }));

app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

// Everything below needs a signed-in user.
app.use("/api/*", async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "Not signed in" }, 401);
  c.set("db", db);
  c.set("viewer", await loadViewer(db, session.user.id));
  await next();
});

app.route("/api/me", me);
app.route("/api/lists", lists);
