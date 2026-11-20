import { mkdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

// GPU captures of the hero robot, rendered from the real scene in headed
// Chromium on the machine's GPU (the V4 poster method). Skipped unless asked:
//
//   PORTFOLIO_CAPTURE_POSTERS=1 PW_PORT=3207 npx playwright test e2e/hero-poster.spec.ts --project=chromium
//     writes public/media/hero/robot-poster.webp (commit it) and the QA frames;
//   PORTFOLIO_GPU=1 ...   only the QA frames (qa/phase-2/task-7/, git-ignored).
//
// Build first (`npm run build`): Playwright serves out/.

/** Where the hero lives until it moves into the home page's #top slot. */
const ROUTE = "/qa-hero/";

const POSTER = path.join(process.cwd(), "public/media/hero/robot-poster.webp");
const QA_DIR = path.join(process.cwd(), "qa/phase-2/task-7");
const POSTER_SIZE = { width: 1200, height: 1500 };
const POSTER_MAX_BYTES = 80 * 1024;

const capturePoster = process.env.PORTFOLIO_CAPTURE_POSTERS === "1";
const gpuShots = capturePoster || process.env.PORTFOLIO_GPU === "1";

test.skip(
  ({ browserName }) => !gpuShots || browserName !== "chromium",
  "GPU captures: set PORTFOLIO_CAPTURE_POSTERS=1 or PORTFOLIO_GPU=1 (chromium only)"
);

test.use({
  headless: false,
  launchOptions: {
    args: [
      "--use-angle=d3d11",
      "--enable-gpu-rasterization",
      "--ignore-gpu-blocklist",
      // Off-screen, so the desk's real mouse and keys never reach the
      // window (they scrolled it and moved the robot mid-capture), and
      // still drawing while it is out of sight.
      "--window-position=-2600,0",
      "--disable-features=CalculateNativeWinOcclusion",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
  },
});

const STAGE = "[data-robot-stage]";

async function liveRobot(page: Page) {
  await page.goto(ROUTE);
  await expect(page.locator(STAGE)).toHaveAttribute("data-status", "ready", {
    timeout: 30_000,
  });
  const renderer = await page.locator(`${STAGE} canvas`).evaluate((el) => {
    const gl = (el as HTMLCanvasElement).getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  });
  // A software rasteriser would make a flat, noisy poster: insist on the GPU.
  expect(renderer, "WebGL renderer").not.toMatch(/swiftshader|software/i);
  return renderer;
}

/** Wait until the core's breath is at its brightest (it peaks every 3.2 s). */
async function atBreathPeak(page: Page) {
  await page.waitForFunction(() => performance.now() % 3200 > 3120, null, {
    polling: 10,
    timeout: 5_000,
  });
}

test.describe("poster", () => {
  // Tall enough that the 600x750 stage never scrolls; 2x for 1200x1500.
  test.use({ viewport: { width: 1440, height: 1600 }, deviceScaleFactor: 2 });

  test("the live robot at rest, transparent, 1200x1500", async ({ page }) => {
    await capture(page);
  });
});

async function capture(page: Page) {
  test.skip(!capturePoster, "set PORTFOLIO_CAPTURE_POSTERS=1 to rewrite it");
  test.info().annotations.push({
    type: "renderer",
    description: await liveRobot(page),
  });

  // Only the canvas shows, on nothing: no page, grid, type or floor fade.
  await page.addStyleTag({
    content: `
      html, body, [data-scene], [data-hero-root] { background: transparent !important; }
      [data-hero-root] { overflow: visible !important; }
      body * { visibility: hidden !important; }
      ${STAGE} canvas { visibility: visible !important; }
      ${STAGE} { width: ${POSTER_SIZE.width / 2}px !important; height: ${POSTER_SIZE.height / 2}px !important; }
    `,
  });
  await expect
    .poll(() =>
      page
        .locator(`${STAGE} canvas`)
        .evaluate((el) => [
          (el as HTMLCanvasElement).width,
          (el as HTMLCanvasElement).height,
        ])
    )
    .toEqual([POSTER_SIZE.width, POSTER_SIZE.height]);
  // at rest: no pointer has moved, nothing turns
  await expect(page.locator(STAGE)).toHaveAttribute("data-rendering", "idle");
  await expect(page.locator(STAGE)).toHaveAttribute("data-yaw", "0.00");
  await atBreathPeak(page);

  // A clip, not an element shot: the stage root itself is visibility:hidden.
  const clip = await page.locator(STAGE).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  const png = await page.screenshot({ clip, omitBackground: true });
  mkdirSync(QA_DIR, { recursive: true });
  writeFileSync(path.join(QA_DIR, "robot-poster-capture.png"), png);

  const meta = await sharp(png).metadata();
  expect([meta.width, meta.height]).toEqual([
    POSTER_SIZE.width,
    POSTER_SIZE.height,
  ]);
  expect(meta.hasAlpha).toBe(true);

  await sharp(png)
    .webp({ quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true })
    .toFile(POSTER);
  const bytes = statSync(POSTER).size;
  test.info().annotations.push({
    type: "poster bytes",
    description: String(bytes),
  });
  expect(bytes).toBeLessThanOrEqual(POSTER_MAX_BYTES);
}

test("QA: GPU frames of the live robot at 1440", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await liveRobot(page);
  await expect(page.locator(STAGE)).toHaveAttribute("data-rendering", "idle");
  await atBreathPeak(page);
  mkdirSync(QA_DIR, { recursive: true });
  await page.screenshot({ path: path.join(QA_DIR, "gpu-1440-live.png") });

  // Settled on a real GPU, only the breath draws: at most 30 fps.
  const idle = await page.locator(STAGE).evaluate(async (el) => {
    const stage = el as HTMLElement;
    const from = Number(stage.dataset.frames);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return {
      frames: Number(stage.dataset.frames) - from,
      mode: stage.dataset.rendering,
    };
  });
  test.info().annotations.push({
    type: "idle frames in 2 s (GPU)",
    description: String(idle.frames),
  });
  expect(idle.mode).toBe("idle");
  expect(idle.frames).toBeGreaterThan(20); // it breathes...
  expect(idle.frames).toBeLessThanOrEqual(62); // ...at no more than 30 fps

  // The pointer to the upper right: the body follows, the head looks at it.
  await page.mouse.move(1200, 180, { steps: 8 });
  await expect(page.locator(STAGE)).toHaveAttribute("data-rendering", "idle", {
    timeout: 6_000,
  });
  await page.screenshot({ path: path.join(QA_DIR, "gpu-1440-follow.png") });

  // Dragged slowly about a third of a turn (no flick): a three-quarter view,
  // held for 2.5 s after the release.
  const box = (await page.locator(STAGE).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height * 0.35;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) {
    await page.mouse.move(x - i * 4, y);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(120); // stop the hand before letting go
  await page.mouse.up();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(QA_DIR, "gpu-1440-drag.png") });
});
