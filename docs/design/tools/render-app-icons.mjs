// Renders the Reservajato app (Expo) and PWA icons (PNG) from the brand mark path using Playwright Chromium.
// Usage (from the repo root): node docs/design/tools/render-app-icons.mjs [app|pwa|all] [outDir]
//   app -> mobile/assets/images/, pwa -> public/brand/pwa/, all (default) -> both.
//   outDir overrides the destination (only with app or pwa), e.g. to inspect a dry run.
// Guide: docs/design/app-icons.md
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(`${ROOT}/package.json`);
const { chromium } = require("playwright");
const TARGET = process.argv[2] || "all";
if (!["app", "pwa", "all"].includes(TARGET)) throw new Error(`Unknown target "${TARGET}" (use app, pwa or all)`);
const OUT_OVERRIDE = TARGET === "all" ? null : process.argv[3];
const OUT_DIRS = {
  app: OUT_OVERRIDE || `${ROOT}/mobile/assets/images`,
  pwa: OUT_OVERRIDE || `${ROOT}/public/brand/pwa`,
};
const pathOf = (file) => fs.readFileSync(`${ROOT}/public/brand/${file}`, "utf8").match(/ d="([^"]+)"/)[1];
const MARK = pathOf("logo-mark.svg");      // standard mark (large sizes)
const MARK_BOLD = pathOf("favicon.svg");    // thicker check, tuned for tiny sizes

const BRAND_600 = "#1a5fe5";
const WHITE = "#ffffff";

const browser = await chromium.launch();
const page = await browser.newPage();

// Measure bbox center and the farthest outline point from it (so the mark fits a circle).
async function measure(d) {
  await page.setContent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path id="p" d="${d}"/></svg>`);
  return page.evaluate(() => {
    const p = document.getElementById("p");
    const b = p.getBBox();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const len = p.getTotalLength();
    let r = 0;
    for (let i = 0; i <= 4000; i++) {
      const pt = p.getPointAtLength((len * i) / 4000);
      r = Math.max(r, Math.hypot(pt.x - cx, pt.y - cy));
    }
    return { cx, cy, r, w: b.width, h: b.height };
  });
}

const geo = { [MARK]: await measure(MARK), [MARK_BOLD]: await measure(MARK_BOLD) };

/** Mark centered on a size×size canvas, scaled so it fits a circle of `radius` px. */
function svg({ size, radius, fill, bg, d = MARK }) {
  const g = geo[d];
  const s = radius / g.r;
  const tx = size / 2 - g.cx * s, ty = size / 2 - g.cy * s;
  const rect = bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : "";
  const mark = fill ? `<path fill="${fill}" transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})" d="${d}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${rect}${mark}</svg>`;
}

let OUT = OUT_DIRS.app;
async function shot(name, size, markup, transparent) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${markup}</body></html>`);
  await page.locator("svg").screenshot({ path: `${OUT}/${name}`, omitBackground: transparent });
  console.log("wrote", path.relative(ROOT, `${OUT}/${name}`) || name);
}

const S = 1024;
// Same visual weight as the app icon: the mark fits a circle of 33% of the side.
const ICON_RADIUS = 0.33;

if (TARGET === "app" || TARGET === "all") {
OUT = OUT_DIRS.app;
fs.mkdirSync(OUT, { recursive: true });
// iOS / default icon: opaque brand blue, white mark with generous margin.
await shot("icon.png", S, svg({ size: S, radius: ICON_RADIUS * S, fill: WHITE, bg: BRAND_600 }), false);
// Android adaptive: foreground inside the 66% safe zone (circle r = 338 px); keep extra margin.
await shot("android-icon-foreground.png", S, svg({ size: S, radius: 0.22 * S, fill: WHITE }), true);
await shot("android-icon-background.png", S, svg({ size: S, bg: BRAND_600 }), false);
await shot("android-icon-monochrome.png", S, svg({ size: S, radius: 0.22 * S, fill: WHITE }), true);
// Splash: brand-blue mark on transparent; Android 12+ masks to a circle of 2/3 of the image.
await shot("splash-icon.png", S, svg({ size: S, radius: 0.30 * S, fill: BRAND_600 }), true);
// Notification (status bar): white silhouette, 96 px = 24 dp @xxxhdpi, live area 20 dp.
await shot("notification-icon.png", 96, svg({ size: 96, radius: 40, fill: WHITE, d: MARK_BOLD }), true);
}

if (TARGET === "pwa" || TARGET === "all") {
OUT = OUT_DIRS.pwa;
fs.mkdirSync(OUT, { recursive: true });
// purpose "any": opaque brand blue square, same proportions as the app icon.
await shot("icon-192.png", 192, svg({ size: 192, radius: ICON_RADIUS * 192, fill: WHITE, bg: BRAND_600 }), false);
await shot("icon-512.png", 512, svg({ size: 512, radius: ICON_RADIUS * 512, fill: WHITE, bg: BRAND_600 }), false);
// purpose "maskable": safe zone is a centered circle with 80% diameter (r = 40%).
// Mark fits r = 28%, well inside it, so circle/squircle masks never touch the drop.
await shot("icon-maskable-512.png", 512, svg({ size: 512, radius: 0.28 * 512, fill: WHITE, bg: BRAND_600 }), false);
// iOS home screen: 180x180, opaque, square corners (iOS applies its own mask).
await shot("apple-touch-icon.png", 180, svg({ size: 180, radius: ICON_RADIUS * 180, fill: WHITE, bg: BRAND_600 }), false);
}

console.log(JSON.stringify(geo[MARK]), JSON.stringify(geo[MARK_BOLD]));
await browser.close();
