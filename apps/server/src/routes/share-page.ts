import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Hono } from "hono";

import { env } from "../env";
import { openLink, privateHeaders } from "./shares";

/**
 * The web page a share link opens, at /s/<token>. It is the web app's own
 * page with link-preview tags added, so that iOS (the share sheet, Messages,
 * Safari), Android and chat apps show a proper card: the title, the
 * Homefarer icon and a picture, instead of a bare address.
 *
 * Previews are made by whoever fetches the page, which can be a chat app's
 * server, so they carry only the title. Never the ingredients, the items,
 * the description, or anything about who shared it.
 */

const SITE = "Homefarer";

/** The exported web app's index.html, read once. Without one (tests, API-only), a bare page. */
let shell: string | undefined;
function webShell(): string {
  if (shell !== undefined) return shell;
  try {
    shell = readFileSync(resolve(import.meta.dirname, "..", "..", env.WEB_DIST, "index.html"), "utf8");
  } catch {
    shell = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${SITE}</title></head><body></body></html>`;
  }
  return shell;
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export type Preview = { title: string; description: string; url: string };

/** Puts the preview tags into a page: its title replaced, the rest just before </head>. */
export function withPreview(html: string, p: Preview): string {
  const base = env.PUBLIC_URL.replace(/\/$/, "");
  const t = escape(p.title);
  const d = escape(p.description);
  const tags = [
    `<meta name="robots" content="noindex, nofollow" />`,
    `<meta name="referrer" content="no-referrer" />`,
    `<meta name="description" content="${d}" />`,
    `<meta name="apple-mobile-web-app-title" content="${SITE}" />`,
    `<link rel="apple-touch-icon" href="${base}/apple-touch-icon.png?v=2" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${escape(p.url)}" />`,
    `<meta property="og:image" content="${base}/share-preview.png?v=2" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${SITE}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n    ");
  // Replacements are functions so a "$" in a title ("$5 dinners") is kept as
  // it is, not read as a replacement pattern such as $' or $&.
  const titled = /<title>[\s\S]*?<\/title>/i.test(html)
    ? html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${t}</title>`)
    : html.replace(/<\/head>/i, () => `<title>${t}</title></head>`);
  return titled.replace(/<\/head>/i, () => `    ${tags}\n  </head>`);
}

export const sharePage = new Hono().get("/:token", async (c) => {
  privateHeaders(c);
  const token = c.req.param("token");
  const url = `${env.PUBLIC_URL.replace(/\/$/, "")}/s/${token}`;
  const opened = await openLink(token);
  // A link that doesn't work still gets the app, which says so; the preview gives nothing away.
  if (!opened) {
    return c.html(withPreview(webShell(), { title: SITE, description: "This link doesn't work any more.", url }), 404);
  }
  const preview =
    opened.type === "recipe"
      ? { title: opened.recipe.title, description: `A recipe shared from ${SITE}. Read-only.` }
      : { title: opened.list.name, description: `A shopping list shared from ${SITE}. Read-only.` };
  return c.html(withPreview(webShell(), { ...preview, url }));
});
