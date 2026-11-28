import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  chromium,
  expect,
  test,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";
import sharp from "sharp";

import {
  MODEL_STAGE_POSTER_SIZE,
  MODEL_STAGE_SLUGS,
  MODEL_STAGES,
} from "../src/components/project/ModelStagePresets";

// The project model stages on the temporary /qa-models/ route, served with the
// production CSP (meshopt's WebAssembly, blob: model buffers).
//
// Two opt-in jobs live here too, both on the real GPU (Chromium + D3D11):
//   CAPTURE_POSTERS=1  renders each stage's poster from the live scene into
//                      public/models/<slug>/poster.webp (rebuild afterwards).
//   QA_SHOTS=1         writes the visual-QA screenshots to qa/phase-4/task-18/.
// e.g.  CAPTURE_POSTERS=1 PW_PORT=3218 npx playwright test model-stage --project=chromium

const GPU_ARGS = [
  "--use-angle=d3d11",
  "--enable-gpu-rasterization",
  "--ignore-gpu-blocklist",
];
const QA_DIR = path.join(process.cwd(), "qa", "phase-4", "task-18");

/**
 * `gpuPage`: a page in a Chromium launched with the GPU flags (launch options
 * cannot change per describe group, and WebKit must not get them). Chromium
 * project only; it falls back to software WebGL where there is no GPU.
 */
const gpu = test.extend<{
  gpuContext: BrowserContextOptions;
  gpuPage: Page;
}>({
  gpuContext: [{}, { option: true }],
  gpuPage: async ({ baseURL, gpuContext }, provide) => {
    // A browser server, so teardown can always kill the process: a GPU
    // Chromium closing with live WebGL canvases can hang on Windows.
    const server = await chromium.launchServer({ args: GPU_ARGS });
    try {
      const browser = await chromium.connect(server.wsEndpoint());
      const context = await browser.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
        ...gpuContext,
      });
      const page = await context.newPage();
      await provide(page);
      // Drop the canvases first, then give a clean close a few seconds.
      await page.goto("about:blank").catch(() => {});
      await Promise.race([
        browser.close(),
        new Promise((resolve) => setTimeout(resolve, 5_000)),
      ]);
    } finally {
      await server.kill();
    }
  },
});

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** The StageShell root (role="img") of one stage. */
function stageOf(page: Page, slug: string): Locator {
  return page.locator(`[data-model-stage="${slug}"] [data-status]`);
}

async function waitReady(stage: Locator, timeout = 45_000) {
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-status", "ready", { timeout });
}

/** Mean absolute difference of two same-size screenshots, 0..255. */
async function difference(a: Buffer, b: Buffer): Promise<number> {
  const [ra, rb] = await Promise.all(
    [a, b].map((png) => sharp(png).removeAlpha().raw().toBuffer())
  );
  let sum = 0;
  for (let i = 0; i < ra.length; i += 1) sum += Math.abs(ra[i] - rb[i]);
  return sum / ra.length;
}

/** How many pixels differ visibly (any channel by more than 10/255). */
async function changedPixels(a: Buffer, b: Buffer): Promise<number> {
  const [ra, rb] = await Promise.all(
    [a, b].map((png) => sharp(png).removeAlpha().raw().toBuffer())
  );
  let count = 0;
  for (let i = 0; i < ra.length; i += 3)
    if (
      Math.abs(ra[i] - rb[i]) > 10 ||
      Math.abs(ra[i + 1] - rb[i + 1]) > 10 ||
      Math.abs(ra[i + 2] - rb[i + 2]) > 10
    )
      count += 1;
  return count;
}

/**
 * Wait until a stage has stopped changing: two screenshots in a row are the
 * same picture. Polls instead of sleeping a fixed time, so a slow PC gets the
 * time it needs and a fast one does not wait for nothing.
 */
async function stable(stage: Locator, timeout = 30_000) {
  let previous = await stage.screenshot();
  await expect
    .poll(
      async () => {
        const next = await stage.screenshot();
        const changed = await changedPixels(previous, next);
        previous = next;
        return changed;
      },
      { timeout, intervals: [300] }
    )
    .toBeLessThan(5);
}

/** Wait until a stage shows (nearly) the picture `rest`: back at its resting pose. */
async function backAt(stage: Locator, rest: Buffer, timeout = 20_000) {
  await expect
    .poll(async () => difference(rest, await stage.screenshot()), {
      timeout,
      intervals: [300],
    })
    .toBeLessThan(0.5);
}

test.describe("model stages, posters first", () => {
  test("every stage shows its poster, and only its poster, under reduced motion", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/qa-models/");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      /noindex/
    );

    for (const slug of MODEL_STAGE_SLUGS) {
      const preset = MODEL_STAGES[slug];
      const stage = stageOf(page, slug);
      await stage.scrollIntoViewIfNeeded();
      await expect(stage).toHaveAttribute("role", "img");
      await expect(stage).toHaveAttribute(
        "aria-label",
        `Still render of ${preset.subject}.`
      );
      await expect(stage).toHaveAttribute("data-status", "idle");
      await expect(stage).not.toHaveAttribute("tabindex", /.*/);
      const poster = stage.locator("img");
      await expect(poster).toHaveAttribute("src", preset.poster.src);
      await expect
        .poll(() =>
          poster.evaluate((img: HTMLImageElement) => img.naturalWidth)
        )
        .toBe(MODEL_STAGE_POSTER_SIZE.width);
      // 4:3, from the poster's own size, before anything loads
      const box = (await stage.boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(4 / 3, 2);
    }
    await page.waitForTimeout(500);
    expect(await page.locator("canvas").count()).toBe(0);
    expect(errors).toEqual([]);
  });
});

gpu.describe("live model stages", () => {
  // Four GLB/HDR stages compile their shaders on first use: allow for a slow GPU.
  gpu.describe.configure({ timeout: 90_000 });
  gpu.skip(
    ({ browserName }) => browserName !== "chromium",
    "WebGL behaviour is checked in Chromium (on the GPU when there is one)"
  );

  gpu(
    "every stage goes live under the production CSP",
    async ({ gpuPage: page }) => {
      const errors = collectErrors(page);
      await page.goto("/qa-models/");
      for (const slug of MODEL_STAGE_SLUGS) {
        const stage = stageOf(page, slug);
        await waitReady(stage);
        await expect(stage).toHaveAttribute(
          "aria-label",
          `3D model of ${MODEL_STAGES[slug].subject}. Drag it, or use the left and right arrow keys, to turn it.`
        );
        await expect(stage).toHaveAttribute("tabindex", "0");
        // interactive, so a labelled group (the poster was the image)
        await expect(stage).toHaveAttribute("role", "group");
        // the canvas leaves vertical swipes to the page
        await expect(stage.locator("canvas")).toHaveCSS(
          "touch-action",
          "pan-y"
        );
      }
      expect(errors).toEqual([]);
    }
  );

  gpu(
    "turns with the arrow keys and eases back after Home",
    async ({ gpuPage: page }) => {
      await page.goto("/qa-models/");
      const stage = stageOf(page, "journey-of-words");
      await waitReady(stage);
      await stable(stage);
      const rest = await stage.screenshot();

      await stage.focus();
      await expect(
        page.locator('[data-model-stage="journey-of-words"] p')
      ).toHaveText(/← → to turn/);
      for (let i = 0; i < 4; i += 1) await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(300);
      const turned = await stage.screenshot();
      expect(await difference(rest, turned)).toBeGreaterThan(2);

      await page.keyboard.press("Home");
      await backAt(stage, rest);
    }
  );

  gpu(
    "turns when dragged, then returns to its resting pose",
    async ({ gpuPage: page }) => {
      await page.goto("/qa-models/");
      const stage = stageOf(page, "ai-3d-lab");
      await waitReady(stage);
      await stable(stage);
      const rest = await stage.screenshot();

      const box = (await stage.boundingBox())!;
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * 0.3, y);
      await page.mouse.down();
      for (let i = 1; i <= 10; i += 1)
        await page.mouse.move(box.x + box.width * (0.3 + i * 0.03), y);
      const dragged = await stage.screenshot();
      await page.mouse.up();
      expect(await difference(rest, dragged)).toBeGreaterThan(2);

      await backAt(stage, rest);
    }
  );

  gpu(
    "the robot's idle clip really animates, then settles and sleeps",
    async ({ gpuPage: page }) => {
      await page.goto("/qa-models/");
      const stage = stageOf(page, "blender-mcp-robot");
      await waitReady(stage);

      // moving: frames a moment apart are not the same picture
      let moved = 0;
      for (let i = 0; i < 6 && moved < 50; i += 1) {
        const a = await stage.screenshot();
        await page.waitForTimeout(250);
        moved = await changedPixels(a, await stage.screenshot());
      }
      expect(
        moved,
        "pixels that changed between two live frames"
      ).toBeGreaterThan(50);

      // it plays a few seconds, finishes its loop, parks and stops drawing
      await stable(stage, 40_000);
      const parked = await stage.screenshot();
      await page.waitForTimeout(1_500);
      expect(
        await changedPixels(parked, await stage.screenshot())
      ).toBeLessThan(5);

      // any input wakes the clip again (Home does not turn a model at rest, so
      // only the clip can be what moves)
      await stage.focus();
      await page.keyboard.press("Home");
      await page.waitForTimeout(150);
      const woken = await stage.screenshot();
      await page.waitForTimeout(250);
      expect(
        await changedPixels(woken, await stage.screenshot())
      ).toBeGreaterThan(50);
    }
  );

  gpu(
    "keeps the poster (no 3D) under ?qa=freeze",
    async ({ gpuPage: page }) => {
      await page.goto("/qa-models/?qa=freeze");
      await page.waitForTimeout(2_500);
      expect(await page.locator("canvas").count()).toBe(0);
      for (const slug of MODEL_STAGE_SLUGS)
        await expect(stageOf(page, slug)).toHaveAttribute(
          "data-status",
          "idle"
        );
    }
  );
});

gpu.describe("poster capture (CAPTURE_POSTERS=1)", () => {
  gpu.skip(
    ({ browserName }) =>
      !process.env.CAPTURE_POSTERS || browserName !== "chromium",
    "opt-in: CAPTURE_POSTERS=1, Chromium"
  );
  gpu.use({
    gpuContext: { viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 },
  });

  for (const slug of MODEL_STAGE_SLUGS) {
    gpu(
      `renders the ${slug} poster from the live scene`,
      async ({ gpuPage: page }) => {
        gpu.setTimeout(90_000);
        await page.goto(`/qa-models/?capture=${slug}`);
        const renderer = await page.evaluate(() => {
          const gl = document.createElement("canvas").getContext("webgl2");
          const info = gl?.getExtension("WEBGL_debug_renderer_info");
          return info
            ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL))
            : "";
        });
        console.log(`[poster] ${slug} on ${renderer}`);

        const stage = stageOf(page, slug);
        await waitReady(stage, 60_000);
        // the poster fades out over 400 ms; give the scene a few more frames
        await page.waitForTimeout(1_500);
        const png = await stage.screenshot({ omitBackground: true });
        const { width, height } = MODEL_STAGE_POSTER_SIZE;
        const meta = await sharp(png).metadata();
        expect([meta.width, meta.height]).toEqual([width, height]);

        const out = path.join(process.cwd(), "public", "models", slug);
        mkdirSync(out, { recursive: true });
        const webp = await sharp(png)
          .webp({ quality: 82, alphaQuality: 90, effort: 6 })
          .toBuffer();
        writeFileSync(path.join(out, "poster.webp"), webp);
        console.log(`[poster] ${slug}: ${webp.length} bytes`);
      }
    );
  }
});

gpu.describe("visual QA screenshots (QA_SHOTS=1)", () => {
  gpu.skip(
    ({ browserName }) => !process.env.QA_SHOTS || browserName !== "chromium",
    "opt-in: QA_SHOTS=1, Chromium"
  );

  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ] as const) {
    gpu(`/qa-models/ at ${width}`, async ({ gpuPage: page }) => {
      gpu.setTimeout(120_000);
      mkdirSync(QA_DIR, { recursive: true });
      await page.setViewportSize({ width, height });
      await page.goto("/qa-models/");
      // narrow screens wait for a first interaction before mounting 3D
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 40);
      for (const slug of MODEL_STAGE_SLUGS) {
        const stage = stageOf(page, slug);
        await waitReady(stage);
        await page.waitForTimeout(1_200);
        await stage.screenshot({
          path: path.join(QA_DIR, `stage-${slug}@${width}.png`),
        });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(800);
      await page.screenshot({
        path: path.join(QA_DIR, `qa-models@${width}x${height}.png`),
        fullPage: true,
      });
    });
  }

  gpu(
    "/qa-models/ under reduced motion (posters only) at 390",
    async ({ gpuPage: page }) => {
      mkdirSync(QA_DIR, { recursive: true });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/qa-models/");
      await page.waitForLoadState("networkidle");
      for (const slug of MODEL_STAGE_SLUGS)
        await stageOf(page, slug).scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(500);
      await page.screenshot({
        path: path.join(QA_DIR, "qa-models-reduced@390x844.png"),
        fullPage: true,
      });
    }
  );
});
