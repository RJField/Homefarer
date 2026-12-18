/**
 * Paints every scene (see `paint.ts`) and saves it as WebP for the app: 1800 × 600, three times the 600 × 200 grid.
 * Chromium draws the SVG onto a canvas and encodes it, so nothing beyond Playwright is needed.
 *
 *   pnpm scenes                 every new scene (the first, "classic" rooms are left as they are)
 *   pnpm scenes --classic       the classic rooms too
 */
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { paintAll } from "./paint";

const here = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(here, "../../assets/images");
/** The little of Playwright used here. */
type Chromium = {
  launch(): Promise<{
    newPage(): Promise<{ evaluate<T, A>(fn: (arg: A) => Promise<T>, arg: A): Promise<T> }>;
    close(): Promise<void>;
  }>;
};

const withClassic = process.argv.includes("--classic");

async function main() {
  // Playwright isn't one of the app's dependencies: it's only needed here, so it's loaded from wherever it's
  // installed (set NODE_PATH to a global install, for example).
  const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: Chromium };
  const dir = mkdtempSync(join(tmpdir(), "scenes-"));
  const names = paintAll(dir).filter((n) => withClassic || !/^rooms\/[a-zA-Z]+-[a-z]+-(light|dark)$/.test(n));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const name of names) {
    const svg = readFileSync(join(dir, `${name}.svg`), "utf8");
    const out = name.startsWith("rooms/") ? join(ASSETS, name) : join(ASSETS, "scenes", name);
    const data: string = await page.evaluate(async (src: string) => {
      const img = new Image();
      img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(src)));
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 1800;
      canvas.height = 600;
      canvas.getContext("2d")!.drawImage(img, 0, 0, 1800, 600);
      return canvas.toDataURL("image/webp", 0.86);
    }, svg);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(`${out}.webp`, Buffer.from(data.split(",")[1]!, "base64"));
  }
  await browser.close();
  console.log(`Painted ${names.length} scenes.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
