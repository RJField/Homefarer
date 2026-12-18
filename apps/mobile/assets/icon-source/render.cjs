/* global __dirname */
/**
 * Renders the app icon PNGs from icon.cjs. Run from apps/mobile:
 *   node assets/icon-source/render.cjs
 * Needs Playwright with Chromium (not a dependency of the app; install it globally or with npx).
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const art = require('./icon.cjs');

const root = path.resolve(__dirname, '..', '..');
const rounded = (size) => `<div style="width:${size}px;height:${size}px;border-radius:22.37%;overflow:hidden">${art.icon(size)}</div>`;
const sharePreview = () => `<div style="width:1200px;height:630px;background:#EEEADD;display:flex;align-items:center;gap:64px;padding-left:140px;font-family:Inter,system-ui,sans-serif;box-sizing:border-box">
  <div style="filter:drop-shadow(0 12px 24px rgba(43,38,32,.18))">${rounded(260)}</div>
  <div><div style="font-size:112px;font-weight:700;color:#2B2620;letter-spacing:-2px">Homefarer</div>
  <div style="font-size:38px;color:#625B4F;margin-top:8px">Shared with you, read-only</div></div></div>`;

const outputs = [
  ['assets/images/icon.png', art.icon(1024), 1024, false],
  ['assets/images/android-icon-background.png', art.androidBackground(1024), 1024, false],
  ['assets/images/android-icon-foreground.png', art.androidForeground(1024), 1024, true],
  ['assets/images/android-icon-monochrome.png', art.androidMonochrome(1024), 1024, true],
  ['assets/images/splash-icon.png', rounded(512), 512, true],
  ['assets/images/favicon.png', rounded(48), 48, true],
  ['public/icon-192.png', art.icon(192), 192, false],
  ['public/icon-512.png', art.icon(512), 512, false],
  ['public/apple-touch-icon.png', art.icon(180), 180, false],
  // Android shows a notification's badge as a white silhouette, so it gets the house alone.
  ['public/badge-96.png', art.badge(96), 96, true],
  ['public/share-preview.png', sharePreview(), [1200, 630], false],
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [file, html, size, transparent] of outputs) {
    const [w, h] = Array.isArray(size) ? size : [size, size];
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<html><body style="margin:0;background:transparent">${html}</body></html>`);
    await page.screenshot({ path: path.join(root, file), clip: { x: 0, y: 0, width: w, height: h }, omitBackground: transparent });
    console.log('wrote', file);
  }
  for (const [name, fn] of [['icon', art.icon], ['android-background', art.androidBackground], ['android-foreground', art.androidForeground], ['android-monochrome', art.androidMonochrome]]) {
    fs.writeFileSync(path.join(__dirname, `${name}.svg`), fn(1024));
  }
  await browser.close();
})();
