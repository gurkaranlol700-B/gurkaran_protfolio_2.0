import { expect, test, type Page } from "@playwright/test";

// Scene 2, About / Studio: the growing card. Playwright serves out/ with the
// real headers (playwright.config.ts): build first with `npm run build`.
//
//   from 768px, motion allowed   the stage pins for 150svh; the card grows
//                                from inset(32% 38%) to inset(3% 3%), the
//                                words slide 40vw out, the content comes in
//   phones                       no pin: the static card, lines fade up
//   reduced motion, ?qa=freeze   no pin: the static card, all shown

const STAGE = "[data-about-stage]";

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function open(page: Page, width: number, height: number, url = "/") {
  await page.setViewportSize({ width, height });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
}

/** The engine has loaded and the About stage has switched to its pin. */
async function waitForPin(page: Page) {
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("lenis")
  );
  await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
}

/** Where the pin starts (the section's top) and how long it is, in px. */
function pinGeometry(page: Page) {
  return page.evaluate((selector) => {
    const section = document.getElementById("about")!;
    const stage = document.querySelector<HTMLElement>(selector)!;
    return {
      start: section.getBoundingClientRect().top + window.scrollY,
      stage: stage.offsetHeight,
      section: section.offsetHeight,
      vh: window.innerHeight,
      vw: window.innerWidth,
    };
  }, STAGE);
}

/** Scroll to this share of the pin (0 = start, 1 = end) and let the scrub settle. */
async function scrollPin(page: Page, share: number) {
  const { start, stage } = await pinGeometry(page);
  await page.evaluate(
    (y) => window.scrollTo(0, y),
    start + share * stage * 1.5
  );
  await page.waitForTimeout(1100); // scrub 0.5s, then the 0.6s entrance
}

/** The card's clip, read back: vertical and horizontal inset (%), radius (px). */
function cardInset(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector("[data-about-card]")!;
    const clip = getComputedStyle(card).clipPath;
    const n = (clip.match(/-?[\d.]+/g) ?? []).map(Number);
    // "inset(3% round 24px)" when both insets are equal
    const r = n.pop();
    return { y: n[0], x: n[1] ?? n[0], r, clip };
  });
}

/** The card picture's scale and the scrim's opacity, as drawn now. */
function framing(page: Page) {
  return page.evaluate(() => {
    const picture = document.querySelector("[data-about-card] picture")!;
    const scrim = document.querySelector("[data-about-scrim]")!;
    const robot = picture.querySelector("img")!.getBoundingClientRect();
    const card = document.querySelector("[data-about-card]")!;
    const box = card.getBoundingClientRect();
    return {
      scale: new DOMMatrix(getComputedStyle(picture).transform).a,
      scrim: Number(getComputedStyle(scrim).opacity),
      // the drawn picture, as shares of the stage
      picture: {
        w: robot.width / box.width,
        h: robot.height / box.height,
      },
    };
  });
}

/** The parts the pin animates, by name. */
const ANIMATED = {
  card: "[data-about-card]",
  picture: "[data-about-card] picture",
  left: '[data-about-word="left"]',
  right: '[data-about-word="right"]',
  shade: "[data-about-shade]",
  scrim: "[data-about-scrim]",
};

/**
 * Each animated part's inline transform, clip-path and opacity, as
 * "property: value" strings (none left: an empty list).
 */
function animatedInline(page: Page) {
  return page.evaluate((parts) => {
    const props = [
      "transform",
      "translate",
      "rotate",
      "scale",
      "clip-path",
      "opacity",
    ];
    return Object.fromEntries(
      Object.entries(parts).map(([name, selector]) => {
        const style = document.querySelector<HTMLElement>(selector)!.style;
        return [
          name,
          props
            .filter((p) => style.getPropertyValue(p) !== "")
            .map((p) => `${p}: ${style.getPropertyValue(p)}`),
        ];
      })
    );
  }, ANIMATED);
}

const NOTHING_INLINE = Object.fromEntries(
  Object.keys(ANIMATED).map((name) => [name, []])
);

/** After a revert: no inline styles left, and the words drawn untransformed. */
async function expectReverted(page: Page) {
  expect(await animatedInline(page)).toEqual(NOTHING_INLINE);
  for (const side of ["left", "right"]) {
    const drawn = await page
      .locator(`[data-about-word="${side}"]`)
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { transform: s.transform, translate: s.translate };
      });
    expect(drawn).toEqual({ transform: "none", translate: "none" });
  }
}

/** Log every data-mode the stage takes from the first paint ("static" for none). */
async function recordModes(page: Page) {
  await page.addInitScript((selector) => {
    const log: string[] = [];
    (window as unknown as { __aboutModes: string[] }).__aboutModes = log;
    const note = () => {
      const stage = document.querySelector(selector);
      if (!stage) return;
      const mode = stage.getAttribute("data-mode") ?? "static";
      if (log.at(-1) !== mode) log.push(mode);
    };
    new MutationObserver(note).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-mode"],
    });
  }, STAGE);
}

function modesSoFar(page: Page) {
  return page.evaluate(
    () => (window as unknown as { __aboutModes: string[] }).__aboutModes
  );
}

function modeNow(page: Page) {
  return page
    .locator(STAGE)
    .evaluate((el) => el.getAttribute("data-mode") ?? "static");
}

/**
 * Make ScrollTrigger refresh, as the intro ending and a resize do: the fit
 * guard re-checks after each.
 */
async function forceRefresh(page: Page, n: number) {
  await page.evaluate(
    (i) =>
      window.dispatchEvent(new Event(i % 2 === 0 ? "intro:end" : "resize")),
    n
  );
}

/**
 * How far the content overflows its pinned box at rest, in px, from the
 * drawn boxes of its rows (it fits at <= 1). Read with every line at rest
 * (no transform), so it is an independent check of the fit guard's answer.
 * A static stage is switched to the pin layout just for the reading.
 */
function restingOverflow(page: Page) {
  return page.locator(STAGE).evaluate((stage) => {
    const wasStatic = !stage.hasAttribute("data-mode");
    if (wasStatic) stage.setAttribute("data-mode", "pin");
    try {
      const content = stage.querySelector<HTMLElement>("[data-about-content]")!;
      const lines = Array.from(content.querySelectorAll("[data-about-line]"));
      const moved = lines.filter(
        (line) => getComputedStyle(line).translate !== "none"
      );
      if (moved.length > 0) return { overflow: NaN, moved: moved.length };
      const box = content.getBoundingClientRect();
      const bottom = Math.max(
        ...Array.from(content.children).map(
          (child) => child.getBoundingClientRect().bottom
        )
      );
      const padding = parseFloat(getComputedStyle(content).paddingBottom);
      return { overflow: bottom + padding - box.bottom, moved: 0 };
    } finally {
      if (wasStatic) stage.removeAttribute("data-mode");
    }
  });
}

function lineOpacities(page: Page) {
  return page
    .locator("[data-about-line]")
    .evaluateAll((lines) =>
      lines.map((line) => Number(getComputedStyle(line).opacity))
    );
}

function wordBoxes(page: Page) {
  return page.evaluate(() => {
    const box = (side: string) =>
      document
        .querySelector(`[data-about-word="${side}"]`)!
        .getBoundingClientRect();
    const left = box("left");
    const right = box("right");
    return {
      leftRight: left.right,
      rightLeft: right.left,
      vw: window.innerWidth,
    };
  });
}

test.describe("about: the pinned grow (desktop)", () => {
  test("pins for 150svh and grows the card as the words slide off", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);

    const geometry = await pinGeometry(page);
    expect(geometry.stage).toBe(geometry.vh);
    // the pin spacer adds 150svh under the 100svh stage
    expect(geometry.section).toBeCloseTo(geometry.stage * 2.5, -1);

    // the start: a small card between ABOUT and STUDIO, the content hidden
    await scrollPin(page, 0);
    expect(await cardInset(page)).toMatchObject({ y: 32, x: 38, r: 16 });
    const start = await wordBoxes(page);
    expect(start.leftRight).toBeGreaterThan(start.vw * 0.35);
    expect(start.rightLeft).toBeLessThan(start.vw * 0.65);
    expect(Math.max(...(await lineOpacities(page)))).toBe(0);
    // the whole robot in the small card: the picture drawn ~0.45x, no scrim
    const startFrame = await framing(page);
    expect(startFrame.scale).toBeGreaterThan(0.4);
    expect(startFrame.scale).toBeLessThan(0.5);
    expect(startFrame.scrim).toBe(0);

    // half-way through the grow: pinned, part grown, words on their way
    await scrollPin(page, 0.35);
    expect(
      await page.locator(STAGE).evaluate((el) => el.getBoundingClientRect().top)
    ).toBeCloseTo(0, 0);
    const mid = await cardInset(page);
    expect(mid.y).toBeLessThan(32);
    expect(mid.y).toBeGreaterThan(3);
    expect(mid.x).toBeLessThan(38);

    // the end: a near-full panel, the words gone, every line in
    await scrollPin(page, 0.95);
    expect(await cardInset(page)).toMatchObject({ y: 3, x: 3, r: 24 });
    const end = await wordBoxes(page);
    expect(end.leftRight).toBeLessThanOrEqual(0);
    expect(end.rightLeft).toBeGreaterThanOrEqual(end.vw);
    await expect
      .poll(async () => Math.min(...(await lineOpacities(page))))
      .toBe(1);
    expect(
      await page
        .locator("[data-about-shade]")
        .evaluate((el) => Number(getComputedStyle(el).opacity))
    ).toBeCloseTo(0.85, 2);
    expect(await framing(page)).toMatchObject({ scale: 1, scrim: 1 });

    // scrolling back below 90% grown hides the content again
    await scrollPin(page, 0.3);
    await expect(page.locator(STAGE)).toHaveAttribute("data-content", "hidden");

    // nothing pokes out sideways at any point
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("no transform, filter or contain on any ancestor of the pin", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.35);
    const offenders = await page.locator(STAGE).evaluate((stage) => {
      const bad: string[] = [];
      for (let el = stage.parentElement; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (
          s.transform !== "none" ||
          s.filter !== "none" ||
          (s.contain !== "none" && s.contain !== "")
        ) {
          bad.push(`${el.tagName}.${el.className}`);
        }
      }
      return bad;
    });
    expect(offenders).toEqual([]);
  });

  test("pins at 768px too, and the content fits the panel", async ({
    page,
  }) => {
    await open(page, 768, 1024);
    await waitForPin(page);
    await scrollPin(page, 0.95);
    const fit = await page
      .locator("[data-about-content]")
      .evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(fit).toBeLessThanOrEqual(1);
    await expect
      .poll(async () => Math.min(...(await lineOpacities(page))))
      .toBe(1);
  });

  test("keyboard focus in the hidden content jumps to the full card", async ({
    page,
  }) => {
    // a returning visitor: on a first visit the trailer intro holds the
    // scroll lock for six seconds, so the jump to the full card cannot run
    await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0);
    await page.getByRole("link", { name: "See the work" }).focus();
    await expect(page.locator(STAGE)).toHaveAttribute("data-content", "shown");
    await expect(
      page.getByRole("link", { name: "See the work" })
    ).toBeInViewport();
    await expect
      .poll(async () => Math.min(...(await lineOpacities(page))))
      .toBe(1);
  });

  test("the pills glide to the work and to contact", async ({ page }) => {
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.95);
    await page.getByRole("link", { name: "See the work" }).click();
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Math.abs(
              document.getElementById("work")!.getBoundingClientRect().top
            )
          ),
        { timeout: 6000 }
      )
      .toBeLessThan(2);

    await page.goto("/#about");
    await waitForPin(page);
    await scrollPin(page, 0.95);
    await page.getByRole("link", { name: "Hire the studio" }).click();
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            Math.abs(
              document.getElementById("contact")!.getBoundingClientRect().top
            )
          ),
        { timeout: 6000 }
      )
      .toBeLessThan(2);
  });

  test("leaving the pin's width, or turning motion off, puts the static card back", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.35);
    // mid-grow, every part carries its inline styles, the words included
    const during = await animatedInline(page);
    expect(during.left.join()).toMatch(/transform/);
    expect(during.right.join()).toMatch(/transform/);
    expect(during.card.join()).toMatch(/clip-path/);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expect(page.locator("#about .pin-spacer")).toHaveCount(0);
    await expectReverted(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
    await scrollPin(page, 0.35);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expect(page.locator("#about .pin-spacer")).toHaveCount(0);
    await expectReverted(page);
  });

  test("a window too short for the content drops to the static card, and pins again when taller", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.35);

    // the content cannot fit a 480px-tall panel: no clipped text, no pin,
    // and nothing the pin animated keeps an inline style
    await page.setViewportSize({ width: 1440, height: 480 });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expect(page.locator("#about .pin-spacer")).toHaveCount(0);
    await expectReverted(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
    // About's own spacer: other scenes pin further down the same page
    await expect(page.locator("#about .pin-spacer")).toHaveCount(1);
  });

  for (const [width, height] of [
    [1366, 657],
    [1280, 650],
  ] as const) {
    test(`${width}x${height}: one answer from the fit guard, however often it re-checks`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await recordModes(page);
      await open(page, width, height);
      await waitForPin(page);
      await page.waitForTimeout(1500); // past the fonts' and the load's refreshes

      // refreshes at the start, mid-grow, with the content in, on the way
      // back, and before the pin: the lines rise and drop between them
      let n = 0;
      for (const share of [0, 0.35, 0.95, 0.3, -0.3]) {
        await scrollPin(page, share);
        for (let i = 0; i < 3; i += 1) {
          await forceRefresh(page, n++);
          await page.waitForTimeout(i === 2 ? 700 : 80);
          expect(await modeNow(page)).toBe("pin");
        }
      }
      // since the first paint: the server's static card, then the pin, once
      expect(await modesSoFar(page)).toEqual(["static", "pin"]);

      // a fresh load of the same window gives the same answer
      for (let load = 0; load < 2; load += 1) {
        await page.reload();
        await page.evaluate(() => document.fonts.ready);
        await waitForPin(page);
        await page.waitForTimeout(800);
        await forceRefresh(page, 0);
        await page.waitForTimeout(300);
        expect(await modesSoFar(page)).toEqual(["static", "pin"]);
      }
    });

    test(`${width}px wide: the fit guard's threshold, from both sides`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const modeAt = async (h: number) => {
        await page.setViewportSize({ width, height: h });
        await page.waitForTimeout(800); // ScrollTrigger's resize refresh
        return modeNow(page);
      };

      // find the shortest window that pins (480 is known static)
      await recordModes(page);
      await open(page, width, height);
      await waitForPin(page);
      let fits: number = height;
      let short = 480;
      expect(await modeAt(short)).toBe("static");
      while (fits - short > 1) {
        const mid = Math.floor((fits + short) / 2);
        if ((await modeAt(mid)) === "pin") fits = mid;
        else short = mid;
      }

      // each side on a fresh load, re-checked: the same answer every time
      for (const [h, mode] of [
        [fits, "pin"],
        [short, "static"],
      ] as const) {
        await open(page, width, h);
        await page.waitForFunction(() =>
          document.documentElement.classList.contains("lenis")
        );
        await page.waitForTimeout(1200);
        for (let i = 0; i < 4; i += 1) {
          await forceRefresh(page, i);
          await page.waitForTimeout(i % 2 ? 700 : 80);
          expect(await modeNow(page), `${width}x${h}`).toBe(mode);
        }
        expect(await modesSoFar(page)).toEqual(
          mode === "pin" ? ["static", "pin"] : ["static"]
        );

        // and the answer is right: at rest, the pinned content fits its box
        // at `fits` and would overflow it a pixel shorter
        if (mode === "pin") {
          await scrollPin(page, 0.95);
          await expect
            .poll(async () => Math.min(...(await lineOpacities(page))))
            .toBe(1);
          await expect
            .poll(async () => (await restingOverflow(page)).moved)
            .toBe(0);
          expect((await restingOverflow(page)).overflow).toBeLessThanOrEqual(1);
        } else {
          const rest = await restingOverflow(page);
          expect(rest.moved).toBe(0);
          expect(rest.overflow).toBeGreaterThan(1);
        }
      }
    });
  }

  test("a portrait tablet asks for the large card image (cover-cropped)", async ({
    page,
  }) => {
    await open(page, 768, 1024);
    await waitForPin(page);
    await scrollPin(page, 0.95);
    const robot = page.locator('img[src="/media/about/robot.webp"]');
    await expect
      .poll(() => robot.evaluate((el: HTMLImageElement) => el.currentSrc))
      .toMatch(/robot(-1920)?\.(avif|webp)$/);
  });

  test("both images decode (AVIF where supported, else WebP)", async ({
    page,
    browserName,
  }) => {
    await open(page, 1440, 900);
    await scrollPin(page, 0.95);
    for (const name of ["robot", "backdrop"]) {
      const img = page.locator(`img[src="/media/about/${name}.webp"]`);
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
        .toBeGreaterThan(0);
      const current = await img.evaluate(
        (el: HTMLImageElement) => el.currentSrc
      );
      // Playwright's Windows WebKit cannot decode AVIF and skips the source
      expect(current).toMatch(
        browserName === "chromium" ? /\.avif$/ : /\.(avif|webp)$/
      );
    }
  });
});

test.describe("about: phones", () => {
  test("no pin: the static card, its lines fading up as they scroll in", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 390, 844);
    await page.waitForFunction(() =>
      document.documentElement.classList.contains("lenis")
    );
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expect(page.locator("#about .pin-spacer")).toHaveCount(0);

    // below the fold, the lines wait
    const pending = await page.locator('[data-reveal="pending"]').count();
    expect(pending).toBeGreaterThan(0);

    // scroll through the section: every line arrives
    const { start, section } = await pinGeometry(page);
    for (let y = start; y < start + section; y += 300) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(150);
    }
    await expect(page.locator('[data-reveal="pending"]')).toHaveCount(0);
    await expect
      .poll(async () => Math.min(...(await lineOpacities(page))))
      .toBe(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});

for (const [label, url, reduce] of [
  ["reduced motion", "/", true],
  ["?qa=freeze", "/?qa=freeze", false],
] as const) {
  test.describe(`about: ${label}`, () => {
    if (reduce) test.use({ reducedMotion: "reduce" });

    test("no pin: the full card, every line shown, words in the title row", async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await open(page, 1440, 900, url);
      await page.waitForTimeout(1200); // past the engine's load window
      await expect(page.locator("html")).not.toHaveClass(/lenis/);
      await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
      await expect(page.locator("#about .pin-spacer")).toHaveCount(0);
      await expect(page.locator("[data-reveal]")).toHaveCount(0);

      await page.locator("#about").scrollIntoViewIfNeeded();
      expect(Math.min(...(await lineOpacities(page)))).toBe(1);
      expect(
        await page
          .locator("[data-about-card]")
          .evaluate((el) => getComputedStyle(el).clipPath)
      ).toBe("none");
      await expect(page.locator('[data-about-word="left"]')).toBeVisible();
      await expect(page.locator('[data-about-word="right"]')).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
}

test.describe("screenshots (qa/phase-4/task-13)", () => {
  test("captures the grow at 1440, 1366x657, 1280x650, 768 and 390 (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(300_000);
    const dir = "qa/phase-4/task-13";
    for (const [width, height, label] of [
      [1440, 900, "1440"],
      [1366, 657, "1366x657"],
      [1280, 650, "1280x650"],
      [768, 1024, "768"],
      [390, 844, "390"],
    ] as const) {
      await open(page, width, height);
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("lenis")
      );
      if (width >= 768) {
        await waitForPin(page);
        for (const [n, share] of [
          [1, -0.4],
          [2, 0],
          [3, 0.2],
          [4, 0.4],
          [5, 0.6],
          [6, 0.95],
        ] as const) {
          await scrollPin(page, share);
          await page.screenshot({
            path: `${dir}/${label}-${n}-pin-${share}.png`,
          });
        }
      } else {
        const { start, section } = await pinGeometry(page);
        let n = 1;
        for (let y = start - 300; y < start + section; y += height * 0.6) {
          await page.evaluate((top) => window.scrollTo(0, top), y);
          await page.waitForTimeout(900);
          await page.screenshot({ path: `${dir}/${label}-${n}-static.png` });
          n += 1;
        }
      }
    }
    // the static layouts
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, 1440, 900);
    await page.waitForTimeout(1200);
    await page.locator("#about").scrollIntoViewIfNeeded();
    await page
      .locator("#about")
      .screenshot({ path: `${dir}/1440-reduced.png` });
  });
});
