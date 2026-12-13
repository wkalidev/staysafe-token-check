// Dev-only: screenshots and screen recordings of the live site for the README and the demo video.
//
//   npm run capture                  screenshots + recordings
//   npm run capture -- --shots       screenshots only
//   npm run capture -- --clips       recordings only
//
// Screenshots go to docs/images/ (committed). Recordings go to ../staysafe-demo-clips/, outside the
// repo: videos are never committed. Only the public site is opened: no env file is read, no devtools
// are shown and nothing but the page itself is captured. Flows are spaced out to stay well under the
// site's rate limit (20 checks per minute per IP).
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import sharp from "sharp";

const SITE = "https://check.wkalidev.com";
const MINTS = {
  wsol: "So11111111111111111111111111111111111111112",
  usdc: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  bonk: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
} as const;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGES = join(ROOT, "docs", "images");
const CLIPS = resolve(ROOT, "..", "staysafe-demo-clips");

const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const VIDEO = { width: 1920, height: 1080 };
/** Pause between flows, so captures never come close to the rate limit. */
const BETWEEN_FLOWS_MS = 8_000;

/** Same value as FORCE_3D_KEY in src/lib/ui/scene-gate.ts (tests/ui/scene-gate.test.ts keeps them equal). */
const FORCE_3D_KEY = "staysafe:force-3d";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function newContext(browser: Browser, viewport: { width: number; height: number }, video?: string) {
  const mobile = viewport.width < 600;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: mobile ? 3 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: "dark",
    ...(video ? { recordVideo: { dir: video, size: viewport } } : {}),
  });
  // Dark theme regardless of anything saved: the site reads this key before first paint.
  await context.addInitScript(() => localStorage.setItem("theme", "dark"));
  // This browser renders WebGL in software (SwiftShader), which the site rightly skips for visitors. For the README
  // the desktop shots force the 3D hero; the flag lives in this context's sessionStorage only.
  if (!mobile) await context.addInitScript((key) => sessionStorage.setItem(key, "1"), FORCE_3D_KEY);
  return context;
}

/** Desktop: moves the mouse (the 3D hero loads at the first move) and waits until the scene has faded in. */
async function heroScene(page: Page) {
  if ((page.viewportSize()?.width ?? 0) < 1024) return;
  await page.mouse.move(600, 320);
  await page.mouse.move(820, 420, { steps: 4 });
  await page.locator("#check canvas").waitFor({ state: "attached", timeout: 30_000 });
  await sleep(2_500);
}

/** Waits until finite CSS animations are done (looping ones, like the hero's slow zoom, are skipped). */
async function settle(page: Page) {
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => {})));
  });
  await sleep(600); // count-up numbers run on requestAnimationFrame, not CSS
}

/** Waits for the verdict of the current check. */
async function verdict(page: Page) {
  await page.locator("#verdict-title").waitFor({ state: "visible", timeout: 45_000 });
}

/** Scrolls to the bottom and back so every reveal-on-scroll section has appeared. */
async function revealAll(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 80));
    }
    window.scrollTo(0, 0);
  });
}

async function shot(page: Page, name: string, fullPage: boolean) {
  await settle(page);
  // Software WebGL makes each frame slow, so screenshots get a generous timeout.
  const raw = await page.screenshot({ fullPage, animations: "disabled", caret: "hide", timeout: 180_000 });
  const file = join(IMAGES, `${name}.png`);
  await sharp(raw).png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 }).toFile(file);
  console.log(`  ${file.replace(ROOT, ".")}`);
}

/** The right rail (today's counts and the riskiest new tokens), as an element shot. Desktop only. */
async function railShot(page: Page) {
  const rail = page.locator('aside[aria-label="Today and community"]');
  await rail.scrollIntoViewIfNeeded();
  await page.locator("#shame-title").waitFor({ state: "visible", timeout: 30_000 });
  await settle(page);
  const raw = await rail.screenshot({ animations: "disabled", timeout: 180_000 });
  const file = join(IMAGES, "rail-desktop.png");
  await sharp(raw).png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 }).toFile(file);
  console.log(`  ${file.replace(ROOT, ".")}`);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** The watch report share image for the riskiest rail token flagged for impersonation (or the first one). */
async function reportCard() {
  const feed = (await (await fetch(`${SITE}/api/feed`)).json()) as {
    hallOfShame?: { mint: string; impersonation: boolean }[];
  };
  const rail = feed.hallOfShame ?? [];
  const pick = rail.find((e) => e.impersonation) ?? rail[0];
  if (!pick) return;
  const res = await fetch(`${SITE}/api/report-image?mint=${encodeURIComponent(pick.mint)}`);
  if (!res.ok) throw new Error(`report image: HTTP ${res.status}`);
  const file = join(IMAGES, "report-card.png");
  await sharp(Buffer.from(await res.arrayBuffer())).png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 }).toFile(file);
  console.log(`  ${file.replace(ROOT, ".")}`);
}

async function screenshots(browser: Browser) {
  mkdirSync(IMAGES, { recursive: true });
  // The fresh-pool mint is picked once on desktop, then reused on mobile so both show the same token.
  let fresh: string | null = null;
  for (const [suffix, viewport] of [["desktop", DESKTOP], ["mobile", MOBILE]] as const) {
    const context = await newContext(browser, viewport);
    const page = await context.newPage();

    await page.goto(SITE, { waitUntil: "networkidle" });
    await heroScene(page);
    await shot(page, `home-${suffix}`, false);
    if (suffix === "desktop") {
      await railShot(page);
      await reportCard();
    }

    for (const [name, mint] of [["wsol", MINTS.wsol], ["usdc", MINTS.usdc], ["bonk", MINTS.bonk]] as const) {
      await page.goto(`${SITE}/?mint=${mint}`, { waitUntil: "networkidle" });
      await verdict(page);
      await heroScene(page);
      await revealAll(page);
      await shot(page, `${name}-${suffix}`, true);
      await sleep(1_500);
    }

    if (!fresh) {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /pool created in the last few minutes/ }).click();
      await verdict(page);
      fresh = new URL(page.url()).searchParams.get("mint");
    } else {
      await page.goto(`${SITE}/?mint=${fresh}`, { waitUntil: "networkidle" });
      await verdict(page);
    }
    await heroScene(page);
    await revealAll(page);
    await shot(page, `fresh-pool-${suffix}`, true);
    await context.close();
    await sleep(BETWEEN_FLOWS_MS);
  }
}

/** Moves the mouse in small steps, so the cursor path looks like a person's. */
async function glide(page: Page, x: number, y: number) {
  await page.mouse.move(x, y, { steps: 25 });
}

async function clickLike(page: Page, selector: ReturnType<Page["locator"]>) {
  const box = await selector.boundingBox();
  if (box) await glide(page, box.x + box.width / 2, box.y + box.height / 2);
  await sleep(350);
  await selector.click();
}

/** Scrolls down through the result in gentle steps, pausing on each section. */
async function readThrough(page: Page) {
  for (const id of ["#signals-title", "#facts-title"]) {
    const heading = page.locator(id);
    if ((await heading.count()) === 0) continue;
    await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: "start" }), id);
    await sleep(3_500);
  }
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 180);
    await sleep(450);
  }
  await sleep(2_000);
}

async function typeMint(page: Page, mint: string) {
  const input = page.getByLabel("Solana token mint address");
  await clickLike(page, input);
  await sleep(500);
  await input.pressSequentially(mint, { delay: 55 });
  await sleep(800);
  await clickLike(page, page.getByRole("button", { name: "Check it", exact: true }));
}

type Flow = { name: string; run: (page: Page) => Promise<void> };

const FLOWS: Flow[] = [
  {
    name: "01-home-intro",
    run: async (page) => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await glide(page, VIDEO.width / 2, VIDEO.height / 3);
      await sleep(5_000); // the hero and the typing placeholder
      for (let i = 0; i < 8; i++) {
        await page.mouse.wheel(0, 150);
        await sleep(500);
      }
      await sleep(3_000);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
      await sleep(2_500);
    },
  },
  {
    name: "02-wrapped-sol",
    run: async (page) => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await sleep(1_500);
      await typeMint(page, MINTS.wsol);
      await verdict(page);
      await sleep(4_000); // pause on the verdict
      await readThrough(page);
    },
  },
  {
    name: "03-usdc",
    run: async (page) => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await sleep(1_500);
      await typeMint(page, MINTS.usdc);
      await verdict(page);
      await sleep(4_000);
      await readThrough(page);
    },
  },
  {
    name: "04-fresh-pool",
    run: async (page) => {
      await page.goto(SITE, { waitUntil: "networkidle" });
      await sleep(2_000);
      await clickLike(page, page.getByRole("button", { name: /pool created in the last few minutes/ }));
      await verdict(page);
      await sleep(4_000);
      await readThrough(page);
    },
  },
];

/** WebM from Playwright to H.264 MP4 at a constant 30 fps, if ffmpeg is installed; else keeps the WebM. */
function toMp4(webm: string, mp4: string): boolean {
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-vf", "fps=30", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", mp4]);
    return true;
  } catch {
    return false;
  }
}

async function clips(browser: Browser) {
  mkdirSync(CLIPS, { recursive: true });
  for (const flow of FLOWS) {
    const tmp = join(CLIPS, `.tmp-${flow.name}`);
    rmSync(tmp, { recursive: true, force: true });
    const context: BrowserContext = await newContext(browser, VIDEO, tmp);
    const page = await context.newPage();
    try {
      await flow.run(page);
    } finally {
      await context.close(); // finishes writing the video
    }
    const webm = join(tmp, readdirSync(tmp)[0] ?? "");
    const mp4 = join(CLIPS, `${flow.name}.mp4`);
    if (toMp4(webm, mp4)) {
      console.log(`  ${mp4}`);
    } else {
      renameSync(webm, join(CLIPS, `${flow.name}.webm`));
      console.log(`  ${join(CLIPS, `${flow.name}.webm`)} (ffmpeg not found: kept as WebM)`);
    }
    rmSync(tmp, { recursive: true, force: true });
    await sleep(BETWEEN_FLOWS_MS);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const all = !args.has("--shots") && !args.has("--clips");
  // SwiftShader gives the headless browser WebGL, so the desktop shots can show the 3D hero.
  const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  try {
    if (all || args.has("--shots")) {
      console.log("Screenshots:");
      await screenshots(browser);
    }
    if (all || args.has("--clips")) {
      console.log("Recordings:");
      await clips(browser);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
