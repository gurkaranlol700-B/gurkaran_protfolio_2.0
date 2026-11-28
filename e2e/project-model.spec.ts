import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  chromium,
  expect,
  test,
  type BrowserContextOptions,
  type Locator,
  type Page,
} from "@playwright/test";

import {
  MODEL_STAGE_POSTER_SIZE,
  MODEL_STAGE_SLUGS,
  MODEL_STAGES,
  stageForProject,
} from "../src/components/project/ModelStagePresets";
import { buildContent } from "../src/lib/content-core";

// The live 3D model on /projects/<slug> (Task 18b): the four projects that have
// one show a stage under the story (poster first, then the turntable); every
// other project page is unchanged. Served with the production headers.
//
// The live tests run in Chromium on the real GPU when there is one (the same
// launch flags as model-stage.spec.ts), and fall back to software WebGL.
//   QA_SHOTS=1  writes the visual-QA frames to qa/phase-4/task-18b/.

const GPU_ARGS = [
  "--use-angle=d3d11",
  "--enable-gpu-rasterization",
  "--ignore-gpu-blocklist",
];
const QA_DIR = path.join(process.cwd(), "qa", "phase-4", "task-18b");

function loadContent() {
  const dir = path.join(process.cwd(), "content", "projects");
  return buildContent({
    projectFiles: readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .map((filename) => ({
        filename,
        raw: readFileSync(path.join(dir, filename), "utf8"),
      })),
    githubJson: JSON.parse(
      readFileSync(
        path.join(process.cwd(), "content", "github.generated.json"),
        "utf8"
      )
    ),
  }).public;
}

const projects = loadContent();
const withStage = projects.filter((p) => stageForProject(p) !== null);
const withoutStage = projects.filter((p) => stageForProject(p) === null);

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

const route = (slug: string) => `/projects/${slug}/`;
const sectionOf = (page: Page, slug: string) =>
  page.locator(`[data-project-model="${slug}"]`);
/** The StageShell root of the page's stage. */
const stageOf = (page: Page) =>
  page.locator("[data-model-stage] [data-status]");

async function waitReady(stage: Locator, timeout = 60_000) {
  await stage.scrollIntoViewIfNeeded();
  await expect(stage).toHaveAttribute("data-status", "ready", { timeout });
}

test.describe("project pages: which ones have a model", () => {
  test("exactly the four 3D projects get a stage, from their content", () => {
    expect(withStage.map((p) => p.slug).sort()).toEqual(
      [...MODEL_STAGE_SLUGS].sort()
    );
    // the three GLB projects name their files in the frontmatter; Vaid is procedural
    for (const slug of ["blender-mcp-robot", "journey-of-words", "ai-3d-lab"])
      expect(projects.find((p) => p.slug === slug)?.model, slug).toBeDefined();
    expect(
      projects.find((p) => p.slug === "vaid-jewellers")?.model
    ).toBeUndefined();
  });
});

test.describe("project pages: poster first (reduced motion, no 3D)", () => {
  for (const project of withStage) {
    const preset = stageForProject(project)!;

    test(`${project.slug}: a labelled "In 3D" section with its poster`, async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      const response = await page.goto(route(project.slug));
      expect(response?.status()).toBe(200);

      const section = sectionOf(page, project.slug);
      await expect(section).toHaveCount(1);
      await expect(
        section.getByRole("heading", { level: 2, name: "In 3D" })
      ).toBeVisible();
      // under the story, above the next-project link
      const story = page.locator("[data-story]");
      const storyBox = (await story.boundingBox())!;
      const sectionBox = (await section.boundingBox())!;
      expect(sectionBox.y).toBeGreaterThan(storyBox.y);

      const stage = stageOf(page);
      await stage.scrollIntoViewIfNeeded();
      await expect(stage).toHaveAttribute("role", "img");
      await expect(stage).toHaveAttribute(
        "aria-label",
        `Still render of ${preset.subject}.`
      );
      await expect(stage).toHaveAttribute("data-status", "idle");
      const poster = stage.locator("img");
      await expect(poster).toHaveAttribute("src", preset.poster.src);
      await expect
        .poll(() =>
          poster.evaluate((img: HTMLImageElement) => img.naturalWidth)
        )
        .toBe(MODEL_STAGE_POSTER_SIZE.width);
      const box = (await stage.boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(4 / 3, 2);

      await page.waitForTimeout(400);
      expect(await page.locator("canvas").count()).toBe(0);
      expect(errors).toEqual([]);
    });

    test(`${project.slug}: no horizontal scroll at 390`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route(project.slug));
      await stageOf(page).scrollIntoViewIfNeeded();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("a project without a model has no stage and no 3D section", async ({
    page,
  }) => {
    const sample = withoutStage.slice(0, 3);
    expect(sample.length).toBeGreaterThan(0);
    for (const project of sample) {
      await page.goto(route(project.slug));
      await expect(page.locator("[data-model-stage]")).toHaveCount(0);
      await expect(page.locator("[data-project-model]")).toHaveCount(0);
      await expect(page.locator("canvas")).toHaveCount(0);
    }
  });

  test("keeps the poster under ?qa=freeze, with no canvas", async ({
    page,
  }) => {
    await page.goto(`${route("blender-mcp-robot")}?qa=freeze`);
    const stage = stageOf(page);
    await stage.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1_500);
    await expect(stage).toHaveAttribute("data-status", "idle");
    expect(await page.locator("canvas").count()).toBe(0);
  });
});

gpu.describe("project pages: live 3D", () => {
  gpu.describe.configure({ timeout: 120_000 });
  gpu.skip(
    ({ browserName }) => browserName !== "chromium",
    "WebGL behaviour is checked in Chromium (on the GPU when there is one)"
  );

  for (const slug of MODEL_STAGE_SLUGS) {
    gpu(
      `${slug}: goes live as the only canvas, under the production CSP`,
      async ({ gpuPage: page }) => {
        const errors = collectErrors(page);
        const hdrs: string[] = [];
        page.on("request", (req) => {
          if (req.url().includes("/three/hdri/")) hdrs.push(req.url());
        });
        await page.goto(route(slug));
        const stage = stageOf(page);
        await waitReady(stage);
        await expect(stage).toHaveAttribute("role", "group");
        await expect(stage).toHaveAttribute(
          "aria-label",
          `3D model of ${MODEL_STAGES[slug].subject}. Drag it, or use the left and right arrow keys, to turn it.`
        );
        await expect(stage).toHaveAttribute("tabindex", "0");
        await expect(stage.locator("canvas")).toHaveCSS(
          "touch-action",
          "pan-y"
        );
        expect(await page.locator("canvas").count()).toBe(1);
        expect(errors).toEqual([]);

        // the studio HDR is for the ring's page only, and it is the 512 px one
        if (slug === "vaid-jewellers")
          expect(hdrs.map((u) => new URL(u).pathname)).toEqual([
            "/three/hdri/studio_small_03_512.hdr",
          ]);
        else expect(hdrs).toEqual([]);
      }
    );
  }

  gpu.describe("on a phone", () => {
    gpu.use({
      gpuContext: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      },
    });

    gpu(
      "waits for a first touch, then goes live without trapping the page's scroll",
      async ({ gpuPage: page }) => {
        const errors = collectErrors(page);
        await page.goto(route("blender-mcp-robot"));
        expect(
          await page.evaluate(() => matchMedia("(pointer: coarse)").matches)
        ).toBe(true);

        // nothing loads until the visitor touches the page
        await page.waitForTimeout(2_500);
        expect(await page.locator("canvas").count()).toBe(0);

        const cdp = await page.context().newCDPSession(page);
        // A real touch drag, finger moving up by `distance` px (the page scrolls down).
        const swipe = async (x: number, y: number, distance: number) => {
          const touch = (
            type: "touchStart" | "touchMove" | "touchEnd",
            dy: number
          ) =>
            cdp.send("Input.dispatchTouchEvent", {
              type,
              touchPoints: type === "touchEnd" ? [] : [{ x, y: y - dy }],
            });
          await touch("touchStart", 0);
          for (let i = 1; i <= 12; i += 1) {
            await touch("touchMove", (distance * i) / 12);
            await page.waitForTimeout(16);
          }
          await touch("touchEnd", distance);
        };
        await swipe(195, 600, 300);
        const stage = stageOf(page);
        await waitReady(stage);
        expect(await page.locator("canvas").count()).toBe(1);

        // a vertical swipe that starts on the model still scrolls the page
        const box = (await stage.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = Math.min(box.y + box.height / 2, 700);
        const before = await page.evaluate(() => window.scrollY);
        await swipe(x, y, 260);
        await expect
          .poll(() => page.evaluate(() => window.scrollY), { timeout: 10_000 })
          .toBeGreaterThan(before + 100);
        expect(errors).toEqual([]);
      }
    );
  });
});

/** Scroll an element to the middle of the viewport (clear of the sticky nav). */
const centre = (el: Locator) =>
  el.evaluate((node) => node.scrollIntoView({ block: "center" }));

gpu.describe("visual QA frames (QA_SHOTS=1)", () => {
  gpu.describe.configure({ timeout: 180_000 });
  gpu.skip(
    ({ browserName }) => !process.env.QA_SHOTS || browserName !== "chromium",
    "opt-in: QA_SHOTS=1, Chromium"
  );

  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ] as const) {
    for (const slug of MODEL_STAGE_SLUGS) {
      gpu(
        `${slug} at ${width}: poster, then live`,
        async ({ gpuPage: page }) => {
          mkdirSync(QA_DIR, { recursive: true });
          await page.setViewportSize({ width, height });
          // The poster frame: held back with reduced motion (the same layout, 3D off).
          await page.emulateMedia({ reducedMotion: "reduce" });
          await page.goto(route(slug));
          const section = sectionOf(page, slug);
          await centre(section);
          const poster = stageOf(page).locator("img");
          await expect
            .poll(() =>
              poster.evaluate((img: HTMLImageElement) => img.naturalWidth)
            )
            .toBeGreaterThan(0);
          await page.waitForTimeout(400);
          await page.screenshot({
            path: path.join(QA_DIR, `${slug}-poster@${width}.png`),
          });

          // The live frame: a fresh load with motion on; narrow screens need a touch.
          await page.emulateMedia({ reducedMotion: "no-preference" });
          await page.goto(route(slug));
          await page.mouse.move(width / 2, height / 2);
          await page.mouse.wheel(0, 40);
          // The wheel starts the smooth scroll (Lenis), which would pull a
          // jump to the section back up: let it land, then jump, and keep the
          // section centred until the model is live.
          await page.waitForTimeout(1_200);
          const stage = stageOf(page);
          await expect
            .poll(
              async () => {
                await centre(section);
                return stage.getAttribute("data-status");
              },
              { timeout: 60_000 }
            )
            .toBe("ready");
          await page.waitForTimeout(1_200);
          await page.screenshot({
            path: path.join(QA_DIR, `${slug}-live@${width}.png`),
          });
        }
      );
    }
  }
});
