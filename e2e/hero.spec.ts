import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import sharp from "sharp";

// The robot hero. Chromium runs everything (on the GPU where the machine has
// one: see GPU_ARGS); WebKit checks layout only. Build first: Playwright
// serves out/ with the production headers (CSP included).

/** The hero is the home page's #top panel. */
const ROUTE = "/";
const STAGE = "[data-robot-stage]";
const QA_DIR = path.join(process.cwd(), "qa/phase-2/task-7");
const KEYS_HINT = "Use left and right arrow keys to turn the robot.";

/**
 * Headless Chromium draws WebGL with SwiftShader (~200 ms a frame for this
 * scene); on Windows these flags give it the real GPU through D3D11. Where
 * there is none, it falls back to software and the tests allow for that.
 */
const GPU_ARGS =
  process.platform === "win32"
    ? ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]
    : [];

// Per engine (a launch option is per worker, so it is set for the file).
test.use({
  launchOptions: [
    async ({ browserName }, use) => {
      await use(browserName === "chromium" ? { args: GPU_ARGS } : {});
    },
    { scope: "worker" },
  ],
});

// A returning visitor: on a first home visit the trailer intro
// (e2e/intro.spec.ts) covers the page for six seconds, locks the scroll and
// takes the pointer, and the 3D waits for it to end.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
});

const SIZES = [
  [1440, 900],
  [768, 1024],
  [390, 844],
] as const;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

/** LCP candidates, layout shifts and the moment the 3D went live, from the first byte. */
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const lcp: Array<Record<string, unknown>> = [];
    const shifts: number[] = [];
    w.__lcp = lcp;
    w.__shifts = shifts;
    // When the headline's own text first painted (HeroLayout's elementtiming).
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as Array<
        PerformanceEntry & { identifier: string; renderTime: number }
      >) {
        if (e.identifier === "hero-headline") w.__h1At ??= e.renderTime;
      }
    }).observe({ type: "element", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as Array<
        PerformanceEntry & { size: number; element: Element | null }
      >) {
        lcp.push({
          time: e.startTime,
          size: e.size,
          inH1: Boolean(e.element?.closest("h1")),
          poster: Boolean(e.element?.matches("[data-robot-stage] img")),
          tag: e.element?.tagName ?? null,
        });
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as Array<
        PerformanceEntry & { value: number; hadRecentInput: boolean }
      >) {
        if (!e.hadRecentInput) shifts.push(e.value);
      }
    }).observe({ type: "layout-shift", buffered: true });
    new MutationObserver(() => {
      const stage = document.querySelector("[data-robot-stage]");
      if (w.__readyAt == null && stage?.getAttribute("data-status") === "ready")
        w.__readyAt = performance.now();
    }).observe(document, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-status"],
    });
  });
}

type Lcp = {
  time: number;
  size: number;
  inH1: boolean;
  poster: boolean;
  tag: string | null;
};

const measures = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as {
      __lcp: Lcp[];
      __shifts: number[];
      __readyAt?: number;
      __h1At?: number;
    };
    return {
      lcp: w.__lcp,
      cls: w.__shifts.reduce((a, b) => a + b, 0),
      readyAt: w.__readyAt ?? null,
      h1At: w.__h1At ?? null,
    };
  });

async function waitLive(page: Page) {
  await expect(page.locator(STAGE)).toHaveAttribute("data-status", "ready", {
    timeout: 30_000,
  });
}

/** "software" when WebGL is drawn on the CPU (then the breath is off). */
async function rasteriser(stage: Locator): Promise<"gpu" | "software"> {
  const name = await stage.locator("canvas").evaluate((el) => {
    const gl = (el as HTMLCanvasElement).getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  });
  return /swiftshader|llvmpipe|software|basic render/i.test(name)
    ? "software"
    : "gpu";
}

/** Frames the stage draws in `ms`. */
const framesDuring = (stage: Locator, ms: number) =>
  stage.evaluate(async (el, wait) => {
    const from = Number((el as HTMLElement).dataset.frames);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return Number((el as HTMLElement).dataset.frames) - from;
  }, ms);

/** Open the phone mount gate the way a visitor does: a real scroll. */
async function scrollNudge(page: Page) {
  await page.mouse.move(20, 20);
  await page.mouse.wheel(0, 120);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  await page.mouse.wheel(0, -120);
}

const shot = (name: string) => path.join(QA_DIR, name);

/** Press Tab until `target` has focus, as a keyboard user gets there. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("Tab never reached the robot stage");
}

// ---------------------------------------------------------------------------
// Chromium: the live robot.
// ---------------------------------------------------------------------------

test.describe("robot hero (chromium)", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "chromium only");

  test("the h1 paints no later than LCP, and the 3D adds nothing to LCP or CLS", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await instrument(page);
    await page.goto(ROUTE);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText("Code, games, agents, 3D");
    // full opacity, nothing animating it
    expect(
      await h1.evaluate((el) => ({
        opacity: getComputedStyle(el).opacity,
        animations: el.getAnimations({ subtree: true }).length,
      }))
    ).toEqual({ opacity: "1", animations: 0 });

    await waitLive(page);
    await page.waitForTimeout(1000);
    const { lcp, cls, readyAt, h1At } = await measures(page);
    const final = lcp.at(-1)!;
    test.info().annotations.push({
      type: "LCP (1440x900)",
      description: `${lcp
        .map(
          (e) =>
            `${e.inH1 ? "h1 line" : "poster"} ${Math.round(e.size)} px² at ${Math.round(e.time)} ms`
        )
        .join(" → ")}; h1 text painted at ${Math.round(h1At ?? NaN)} ms`,
    });

    // Only the headline or the poster ever compete (the canvas is never a
    // candidate), and every candidate was scored before the 3D went live.
    expect(lcp.length).toBeGreaterThan(0);
    for (const entry of lcp) expect(entry.inH1 || entry.poster).toBe(true);
    for (const entry of lcp) expect(entry.time).toBeLessThan(readyAt!);
    // The headline's text is painted no later than the LCP: when the poster
    // wins on area (it covers more than a line of type at most widths: see
    // the Task 7 report), it is fetched at high priority and lands with or
    // right behind the text.
    expect(h1At).not.toBeNull();
    expect(h1At!).toBeLessThanOrEqual(final.time + 1);
    if (final.poster) expect(final.time - h1At!).toBeLessThan(500);

    test.info().annotations.push({
      type: "CLS (1440x900, load + 3D mount)",
      description: cls.toFixed(4),
    });
    expect(cls).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test("CLS stays under 0.05 on a phone, through the first-touch 3D mount", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await instrument(page);
    await page.goto(ROUTE);
    await page.evaluate(() => document.fonts.ready);
    await scrollNudge(page);
    await waitLive(page);
    await page.waitForTimeout(800);
    const { cls } = await measures(page);
    test.info().annotations.push({
      type: "CLS (390x844, load + 3D mount)",
      description: cls.toFixed(4),
    });
    expect(cls).toBeLessThan(0.05);
    expect(errors).toEqual([]);
  });

  test("the poster shows before the 3D; desktop mounts the canvas after idle", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ROUTE, { waitUntil: "domcontentloaded" });
    const stage = page.locator(STAGE);
    const poster = stage.locator("img");
    // server HTML: the poster, no canvas, nothing live
    await expect(stage).toHaveAttribute("data-status", "idle");
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(poster).toBeVisible();
    await expect
      .poll(() =>
        poster.evaluate((img) => (img as HTMLImageElement).naturalWidth)
      )
      .toBe(1200);
    expect(
      await poster.evaluate(
        (img) => getComputedStyle(img.parentElement!).opacity
      )
    ).toBe("1");

    // then, once the page is idle, the live robot crossfades in
    await waitLive(page);
    await expect(stage.locator("canvas")).toHaveCount(1);
    await expect
      .poll(() =>
        poster.evaluate((img) => getComputedStyle(img.parentElement!).opacity)
      )
      .toBe("0");
    // the hint appears only now, for the mouse
    await expect(page.locator("[data-hero-callout]")).toHaveCSS("opacity", "1");
    expect(errors).toEqual([]);
  });

  test("a phone keeps the poster until the first touch or scroll", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(ROUTE);
    await page.waitForTimeout(2500); // well past load + idle
    const stage = page.locator(STAGE);
    await expect(stage).toHaveAttribute("data-status", "idle");
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(stage.locator("img")).toBeVisible();
    // no pointer hint on a narrow screen
    await expect(page.locator("[data-hero-callout]")).toBeHidden();
    // touch-action: vertical scrolling stays native over the robot
    await expect(stage).toHaveCSS("touch-action", "pan-y");

    await scrollNudge(page);
    await waitLive(page);
    expect(errors).toEqual([]);
  });

  test("keyboard: the stage is focusable, arrows turn it, Home sends it back", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ROUTE);
    await waitLive(page);
    const stage = page.locator(STAGE);
    await expect(stage).toHaveAttribute("tabindex", "0");
    await expect(stage).toHaveAccessibleName(
      "AI01, a 3D robot built for this site"
    );
    await expect(stage).toHaveAccessibleDescription(KEYS_HINT);

    // reached with Tab, after the skip link and the nav
    await tabTo(page, stage);
    await expect(stage).toHaveCSS("outline-style", "solid");

    await expect(stage).toHaveAttribute("data-yaw", "0.00");
    await page.keyboard.press("ArrowRight");
    await expect(stage).toHaveAttribute("data-yaw", "0.15");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(stage).toHaveAttribute("data-yaw", "-0.15");
    // arrows turn the robot, not the page
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.keyboard.press("Home");
    await expect(stage).toHaveAttribute("data-yaw", "0.00", { timeout: 4000 });
    expect(errors).toEqual([]);
  });

  test("frames stop when settled, and when the hero is off-screen", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ROUTE);
    await waitLive(page);
    const stage = page.locator(STAGE);
    const gpu = (await rasteriser(stage)) === "gpu";

    // Last input: a nudge. The pose is held 2.5 s without a moving frame
    // (one timer, not identical frames), then it eases back and settles.
    await tabTo(page, stage);
    // Installed before the key is pressed; t0 is the keydown itself.
    await stage.evaluate(
      (el, limit) => {
        (window as unknown as Record<string, unknown>).__timeline =
          new Promise<{ movedAt: number; settledAt: number }>(
            (resolve, reject) => {
              const s = el as HTMLElement;
              let t0 = -1;
              let movedAt = -1;
              s.addEventListener(
                "keydown",
                (event) => {
                  t0 = event.timeStamp;
                },
                { once: true, capture: true }
              );
              const check = () => {
                if (t0 < 0) return;
                const at = performance.now() - t0;
                if (movedAt < 0 && s.dataset.rendering === "moving")
                  movedAt = at;
                if (
                  movedAt >= 0 &&
                  s.dataset.rendering === "idle" &&
                  s.dataset.yaw === "0.00"
                ) {
                  observer.disconnect();
                  resolve({ movedAt, settledAt: at });
                }
              };
              const observer = new MutationObserver(check);
              observer.observe(s, { attributes: true });
              setTimeout(() => {
                observer.disconnect();
                reject(new Error(`not settled: ${JSON.stringify(s.dataset)}`));
              }, limit);
            }
          );
      },
      gpu ? 6000 : 15_000
    );
    await page.keyboard.press("ArrowRight");
    await expect(stage).toHaveAttribute("data-yaw", "0.15");
    const { movedAt, settledAt } = await page.evaluate(
      () =>
        (window as unknown as Record<string, unknown>).__timeline as Promise<{
          movedAt: number;
          settledAt: number;
        }>
    );
    test.info().annotations.push({
      type: `nudge → moves again → settled (${gpu ? "GPU" : "software"})`,
      description: `held still until ${Math.round(movedAt)} ms, idle at its pose at ${Math.round(settledAt)} ms`,
    });
    // held: nothing moved during the 2.5 s hold
    expect(movedAt).toBeGreaterThan(2400);
    // settled within 4 s of the last input (software frames take ~200 ms:
    // allow them longer)
    expect(settledAt).toBeLessThan(gpu ? 4000 : 10_000);

    // settled: only the breath, at most 30 fps (none on a software rasteriser)
    const idleFrames = await framesDuring(stage, 2000);
    test.info().annotations.push({
      type: "frames in 2 s while settled",
      description: String(idleFrames),
    });
    if (gpu) expect(idleFrames).toBeLessThanOrEqual(62);
    else expect(idleFrames).toBe(0);

    // scrolled away: nothing at all
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(stage).toHaveAttribute("data-rendering", "paused");
    await page.waitForTimeout(100); // a frame already requested may still land
    expect(await framesDuring(stage, 1000)).toBe(0);
    await expect(stage).toHaveAttribute("data-rendering", "paused");

    // and back: it draws again
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(stage).not.toHaveAttribute("data-rendering", "paused");
    expect(errors).toEqual([]);
  });

  test("drag turns the robot; the pointer over the hero turns body and head", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(ROUTE);
    await waitLive(page);
    const stage = page.locator(STAGE);
    await expect(stage).toHaveCSS("cursor", "grab");

    // follow: the pointer far right turns it towards the pointer (≤ 0.11 rad);
    // a software rasteriser has no ambient motion, so it stays put there
    const gpu = (await rasteriser(stage)) === "gpu";
    await page.mouse.move(1380, 300, { steps: 4 });
    if (gpu) {
      await expect
        .poll(async () => Number(await stage.getAttribute("data-yaw")))
        .toBeGreaterThan(0.05);
      expect(Number(await stage.getAttribute("data-yaw"))).toBeLessThanOrEqual(
        0.11
      );
    } else {
      await page.waitForTimeout(500);
      await expect(stage).toHaveAttribute("data-yaw", "0.00");
    }

    // drag left by 100 px: about -0.8 rad (0.008 rad per px)
    const box = (await stage.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.3;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(stage).toHaveAttribute("data-dragging", "");
    for (let i = 1; i <= 10; i++) await page.mouse.move(x - i * 10, y);
    await page.waitForTimeout(150);
    const dragged = Number(await stage.getAttribute("data-yaw"));
    await page.mouse.up();
    await expect(stage).not.toHaveAttribute("data-dragging", "");
    expect(dragged).toBeLessThan(-0.5);
    expect(errors).toEqual([]);
  });

  test("reduced motion and ?qa=freeze: the poster only", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const variant of ["reduced-motion", "qa-freeze"] as const) {
      if (variant === "reduced-motion") {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(ROUTE);
      } else {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.goto(`${ROUTE}?qa=freeze`);
      }
      await page.waitForTimeout(2500);
      const stage = page.locator(STAGE);
      await expect(stage, variant).toHaveAttribute("data-status", "idle");
      await expect(stage.locator("canvas"), variant).toHaveCount(0);
      await expect(stage.locator("img"), variant).toBeVisible();
      // nothing promises interaction it cannot give
      await expect(stage, variant).not.toHaveAttribute("tabindex", /.*/);
      await expect(page.locator("[data-hero-callout]"), variant).toHaveCSS(
        "opacity",
        "0"
      );
    }
    expect(errors).toEqual([]);
  });

  test("QA screenshots: poster and live at 1440, 768 and 390; coral budget", async ({
    page,
  }) => {
    mkdirSync(QA_DIR, { recursive: true });
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(ROUTE);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator(`${STAGE} img`)).toBeVisible();
      await expect
        .poll(() =>
          page
            .locator(`${STAGE} img`)
            .evaluate((img) => (img as HTMLImageElement).complete)
        )
        .toBe(true);
      await page.screenshot({ path: shot(`chromium-${width}-poster.png`) });

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto(ROUTE);
      await page.evaluate(() => document.fonts.ready);
      if (width < 1024) await scrollNudge(page);
      await waitLive(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(page.locator(STAGE)).toHaveAttribute(
        "data-rendering",
        "idle",
        { timeout: 6000 }
      );
      const png = await page.screenshot({
        path: shot(`chromium-${width}-live.png`),
      });

      // Coral ≤ 5% of the viewport, the robot's light included.
      const { data, info } = await sharp(png)
        .raw()
        .toBuffer({ resolveWithObject: true });
      let coral = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r > 170 && r - g > 90 && r - b > 100) coral++;
      }
      const share = coral / (info.width * info.height);
      test.info().annotations.push({
        type: `coral share (${width}x${height}, live)`,
        description: `${(share * 100).toFixed(2)}%`,
      });
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThan(0.05);
    }
  });
});

// ---------------------------------------------------------------------------
// Both engines: layout (the poster stands where the live robot will).
// ---------------------------------------------------------------------------

test.describe("robot hero layout", () => {
  for (const [width, height] of SIZES) {
    test(`robot in front of line 2, nothing overflows at ${width}px`, async ({
      page,
      browserName,
    }) => {
      const errors = collectErrors(page);
      await page.setViewportSize({ width, height });
      // the poster state: identical layout, no 3D timing in the picture
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(ROUTE);
      await page.evaluate(() => document.fonts.ready);
      await expect
        .poll(() =>
          page
            .locator(`${STAGE} img`)
            .evaluate((img) => (img as HTMLImageElement).naturalWidth)
        )
        .toBe(1200);

      const layout = await page.evaluate((stageSelector) => {
        const h1 = document.querySelector("h1")!;
        const [line1, line2] = Array.from(h1.children).map((line) => {
          // the line boxes of the text itself (the dot is an inline-block)
          const rects: DOMRect[] = [];
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(n);
            rects.push(
              ...Array.from(range.getClientRects()).filter((r) => r.width > 0)
            );
          }
          return {
            boxes: new Set(rects.map((r) => Math.round(r.top))).size,
            top: Math.min(...rects.map((r) => r.top)),
            bottom: Math.max(...rects.map((r) => r.bottom)),
          };
        });
        // Line 2's glyphs: the baseline (a zero-size probe sitting on it)
        // and how far its letters rise above it (cap height of "3D").
        const line2El = h1.children[1] as HTMLElement;
        const probe = document.createElement("span");
        probe.style.cssText =
          "display:inline-block;width:0;height:0;vertical-align:baseline";
        line2El.append(probe);
        const baseline = probe.getBoundingClientRect().bottom;
        probe.remove();
        const cs = getComputedStyle(line2El);
        const ctx = document.createElement("canvas").getContext("2d")!;
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const ascent = ctx.measureText(
          line2El.textContent ?? ""
        ).actualBoundingBoxAscent;

        // The robot's visible top: the poster's first opaque row (the
        // stage's transparent headroom does not count). The poster fills the
        // stage at its own aspect, so rows map straight onto the stage box.
        const stage = document.querySelector(stageSelector)!;
        const img = stage.querySelector("img")!;
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const g = canvas.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const alpha = g.getImageData(0, 0, canvas.width, canvas.height).data;
        let row = -1;
        for (let y = 0; y < canvas.height && row < 0; y++)
          for (let x = 0; x < canvas.width; x++)
            if (alpha[(y * canvas.width + x) * 4 + 3] > 128) {
              row = y;
              break;
            }
        const imgBox = img.getBoundingClientRect();
        const robotTop = imgBox.top + (row / canvas.height) * imgBox.height;

        const box = stage.getBoundingClientRect();
        return {
          line1,
          line2,
          glyphs: { baseline, ascent },
          robotTop,
          stage: { top: box.top, bottom: box.bottom, height: box.height },
          stageBackground: getComputedStyle(stage).backgroundColor,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      }, STAGE);

      expect(layout.line1.boxes, "line 1 on one line").toBe(1);
      expect(layout.line2.boxes, "line 2 on one line").toBe(1);
      expect(layout.overflow, "horizontal overflow").toBeLessThanOrEqual(0);
      // a see-through stage: the type behind it is never painted over
      expect(layout.stageBackground).toBe("rgba(0, 0, 0, 0)");
      // In front of line 2: how far the robot's crown rises into its
      // letters, as a share of their height above the baseline (0: it stops
      // at the baseline, 1: it reaches the top of "3D").
      const { baseline, ascent } = layout.glyphs;
      const crossing = (baseline - layout.robotTop) / ascent;
      test.info().annotations.push({
        type: `crown into line 2 (${browserName} ${width}px)`,
        description: `${(crossing * 100).toFixed(0)}% of the letters' height`,
      });
      expect(ascent).toBeGreaterThan(0);
      // never up into line 1
      expect(layout.robotTop).toBeGreaterThan(layout.line1.bottom);
      if (width < 768) {
        // phones: smaller and lower, but the crown crosses into the lower
        // part of the letters, at most half, so the line still reads
        expect(crossing).toBeGreaterThan(0.1);
        expect(crossing).toBeLessThan(0.5);
        expect(layout.stage.height).toBeLessThan(470);
      } else {
        // desktop and tablet: the head rises over the lower half of line 2
        expect(crossing).toBeGreaterThan(0.3);
        expect(crossing).toBeLessThan(0.75);
      }

      mkdirSync(QA_DIR, { recursive: true });
      await page.screenshot({
        path: shot(`${browserName}-${width}-layout.png`),
      });
      expect(errors).toEqual([]);
    });
  }
});
