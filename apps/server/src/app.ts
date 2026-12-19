import type { ServerInfo, Viewer } from "@homefarer/shared";
import { upgradeWebSocket } from "@hono/node-server";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { loadViewer } from "./access";
import { auth, noAccountsYet, signInOptions } from "./auth";
import { db, type Db } from "./db";
import { asUser } from "./db/request";
import { databaseAnswers } from "./watchdog";
import { env } from "./env";
import { requestSizeLimit, sameOriginChanges, securityHeaders } from "./hardening";
import { addSocket, removeSocket } from "./live";
import { calendar } from "./routes/calendar";
import { chats } from "./routes/chats";
import { chores } from "./routes/chores";
import { checkins } from "./routes/checkins";
import { lists } from "./routes/lists";
import { me } from "./routes/me";
import { events } from "./routes/events";
import { household } from "./routes/household";
import { householdAiRoutes, publicAiLink } from "./routes/household-ai";
import { words } from "./routes/words";
import { ingredients } from "./routes/ingredients";
import { mealPlan } from "./routes/meal-plan";
import { mealProposals } from "./routes/meal-proposals";
import { pets } from "./routes/pets";
import { push } from "./routes/push";
import { recipes } from "./routes/recipes";
import { sharePage } from "./routes/share-page";
import { trips } from "./routes/trips";
import { publicShares, shares } from "./routes/shares";
import { myInvitations, publicInvitations } from "./routes/invitations";
import { adminAnalytics, publicVisits } from "./routes/analytics";
import { adminServer } from "./routes/server";
import { insights } from "./routes/insights";
import { analyticsConfig, countApiCall } from "./analytics/visitors";
import { serverVersion } from "./version";

export type AppEnv = {
  Variables: {
    db: Db;
    viewer: Viewer;
  };
};

export const app = new Hono<AppEnv>();

app.use("*", securityHeaders);

app.use(
  "/api/*",
  cors({
    origin: [env.PUBLIC_URL, ...env.TRUSTED_ORIGINS],
    credentials: true,
    allowHeaders: [
      "Content-Type", "Authorization", "Cookie",
      // Detailed analytics: the device's id, the session, and the app's platform and version.
      "X-Homefarer-Visitor", "X-Homefarer-Session", "X-Homefarer-Platform", "X-Homefarer-Version",
    ],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

// A request that takes over 20 seconds goes in the log, so a server that slows down or gets stuck says where.
// Ids and tokens in the path are left out.
app.use("/api/*", async (c, next) => {
  const started = Date.now();
  await next();
  const ms = Date.now() - started;
  if (ms > 20_000) console.warn(`Slow request: ${c.req.method} ${c.req.path.replace(/\/[A-Za-z0-9_-]{16,}/g, "/…")} took ${Math.round(ms / 1000)}s (${c.res.status})`);
});
app.use("/api/*", requestSizeLimit);
app.use("/api/*", sameOriginChanges);
// Visitor analytics, when ANALYTICS=on: which features get used (see src/analytics/visitors.ts).
app.use("/api/*", countApiCall);

// For uptime checks and container health checks: answers 503 when the database can't be reached.
app.get("/api/health", async (c) => {
  const ok = await databaseAnswers();
  c.header("Cache-Control", "no-store");
  return c.json({ ok, version: serverVersion }, ok ? 200 : 503);
});

// People leave a household only through DELETE /api/household/:id/members/:userId,
// which hands their shared things over to the family. Better Auth's own
// removal routes would skip that, so they're closed.
app.post("/api/auth/organization/remove-member", (c) => c.json({ error: "Not found" }, 404));
app.post("/api/auth/organization/leave", (c) => c.json({ error: "Not found" }, 404));
// Deleting a household would take every member's things with it, private ones
// included, and the app has no way to do it on purpose. Closed too.
app.post("/api/auth/organization/delete", (c) => c.json({ error: "Not found" }, 404));

app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

// The phone apps ask this before they move to a server: is it a Homefarer, which
// version, and the address it is set up for. Nothing about who uses it.
app.get("/api/public/server-info", (c) =>
  c.json({ app: "homefarer", version: serverVersion, publicUrl: new URL(env.PUBLIC_URL).origin } satisfies ServerInfo),
);
// The sign-in screen asks which ways in this server offers, who may make an
// account, and whether this is a new server waiting for its first person.
app.get("/api/public/sign-in-options", async (c) =>
  c.json({ ...signInOptions, email: signInOptions.email, version: serverVersion, publicUrl: new URL(env.PUBLIC_URL).origin, signUps: env.SIGN_UPS, firstAccount: await noAccountsYet(),
    visitorAnalytics: analyticsConfig.mode !== "off", analyticsMode: analyticsConfig.mode }),
);
// What an invite link is for, so the sign-up screen can say so (see routes/invitations.ts).
app.route("/api/public/invitations", publicInvitations);

// Read-only share links work without signing in (see routes/shares.ts).
app.route("/api/public/shares", publicShares);
// The page a share link opens, with link-preview tags (see routes/share-page.ts).
app.route("/s", sharePage);
// Where OpenRouter sends an owner back to after linking the household's account (see routes/household-ai.ts).
app.route("/api/public/ai-link", publicAiLink);
// The app reports screens, actions and errors, for usage analytics (a no-op when it's off).
app.route("/api/public/visits", publicVisits);

/**
 * Routes that wait on another website or the AI, often for many seconds.
 * They don't run in one request-long transaction: each opens short ones of
 * its own with `asUser`, before and after the wait (see the middleware below).
 */
const OUTSIDE_TRANSACTION = [
  /^\/api\/recipes\/import\/(url|pdf)$/,
  /^\/api\/recipes\/(cookbook\/chapters|suggest-tags)$/,
  /^\/api\/meal-plan\/nuggets$/,
  /^\/api\/lists\/[^/]+\/assistant$/,
  /^\/api\/checkins\/[^/]+\/messages$/,
  /^\/api\/household\/[^/]+\/ai(\/[a-z]+)?$/,
];
const runsOutsideTransaction = (path: string) => OUTSIDE_TRANSACTION.some((re) => re.test(path));
const noTransaction = new Proxy({} as Db, {
  get: () => {
    throw new Error("This route runs outside a transaction: use asUser for database work");
  },
});

// Everything below needs a signed-in user.
app.use("/api/*", async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "Not signed in" }, 401);
  // The live socket stays open for hours and reads nothing, so it doesn't hold a transaction.
  if (c.req.path === "/api/live") {
    c.set("db", db);
    c.set("viewer", await loadViewer(db, session.user.id));
    return next();
  }
  // Routes that wait on another website or the AI for a long time open their
  // own short transactions, so a slow import doesn't hold a database
  // connection (there are only a few) the whole time.
  if (runsOutsideTransaction(c.req.path)) {
    c.set("viewer", await asUser(session.user.id, (tx) => loadViewer(tx, session.user.id)));
    c.set("db", noTransaction);
    return next();
  }
  await asUser(session.user.id, async (tx) => {
    c.set("db", tx);
    c.set("viewer", await loadViewer(tx, session.user.id));
    await next();
    // Hono turns a thrown error into a response; throw it again so the transaction rolls back.
    if (c.error) throw c.error;
  });
});

// One WebSocket per open app, for live updates (see src/live.ts). Sign-in is
// checked by the middleware above, from the same session cookie as every call.
app.get(
  "/api/live",
  upgradeWebSocket((c) => {
    const userId = c.var.viewer.userId;
    return {
      onOpen: (_event, ws) => addSocket(userId, ws),
      onClose: (_event, ws) => removeSocket(userId, ws),
      onError: (_event, ws) => removeSocket(userId, ws),
    };
  }),
);

app.route("/api/me/invitations", myInvitations);
app.route("/api/me", me);
app.route("/api/lists", lists);
app.route("/api/recipes", recipes);
app.route("/api/meal-plan", mealPlan);
app.route("/api/meal-proposals", mealProposals);
app.route("/api/events", events);
app.route("/api/checkins", checkins);
app.route("/api/calendar", calendar);
app.route("/api/chats", chats);
app.route("/api/shares", shares);
app.route("/api/push", push);
app.route("/api/pets", pets);
app.route("/api/household", householdAiRoutes);
app.route("/api/household", household);
app.route("/api/trips", trips);
app.route("/api/words", words);
app.route("/api/ingredients", ingredients);
app.route("/api/chores", chores);
app.route("/api/insights", insights);
app.route("/api/admin/analytics", adminAnalytics);
app.route("/api/admin/server", adminServer);
