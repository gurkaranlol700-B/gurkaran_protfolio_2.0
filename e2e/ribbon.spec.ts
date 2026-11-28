import { expect, test, type Locator, type Page } from "@playwright/test";

// Scene 4, Selected work (#work): the WebGL ribbon. Playwright serves out/
// with the real headers (playwright.config.ts): build first.
//
//   from 768px wide and 600px tall, motion allowed
//                      the stage pins for 200svh; the scrub runs the offset
//                      0 -> 7 over the eight featured projects; the DOM
//                      cards sit on a cylinder and, once the covers are on
//                      the GPU, the WebGL ribbon draws them (frameloop
//                      "always" only while pinned, mounted one viewport early)
//   phones, short windows, reduced motion, ?qa=freeze, no JavaScript
//                      the server's CSS scroll-snap row of real links
//
// Chromium runs everything (on the GPU where the machine has one, as the
// hero spec does); WebKit checks the layouts and the input.

const STAGE = "[data-ribbon-stage]";
const CARD = "#work [data-ribbon-card]";
const SPACER = "#work .pin-spacer";
const N = 8;
/** VEL_MAX in ribbon-math.ts: the RGB shift's clamp, UV units. */
const VEL_MAX = 0.012;

const GPU_ARGS =
  process.platform === "win32"
    ? ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]
    : [];

test.use({
  launchOptions: [
    async ({ browserName }, use) => {
      await use(browserName === "chromium" ? { args: GPU_ARGS } : {});
    },
    { scope: "worker" },
  ],
});

// A returning visitor: on a first visit the trailer intro holds the scroll
// lock for six seconds (e2e/intro.spec.ts covers it).
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
});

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

async function waitForEngine(page: Page) {
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("lenis")
  );
}

/** The engine has loaded and the ribbon has switched to its pin. */
async function waitForPin(page: Page) {
  await waitForEngine(page);
  await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
}

/** Where the pin starts (the section's top) and its sizes, in px. */
function pinGeometry(page: Page) {
  return page.evaluate((selector) => {
    const section = document.getElementById("work")!;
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

const offsetNow = (page: Page) =>
  page
    .locator(STAGE)
    .evaluate((el) => Number((el as HTMLElement).dataset.offset));

/** Wait for the scrub (or a glide) to bring the offset to `offset` (cards). */
async function settle(page: Page, offset: number) {
  await expect
    .poll(() => offsetNow(page), { timeout: 8000 })
    .toBeCloseTo(offset, 2);
}

type Cdp = Awaited<ReturnType<ReturnType<Page["context"]>["newCDPSession"]>>;

/**
 * A finger on the screen at x, y, moved by dx, dy in small steps, then
 * lifted: raw touch events (Chromium's synthesised scroll gesture does not
 * scroll a headless page; these do, as a finger would).
 */
async function swipe(
  cdp: Cdp,
  x: number,
  y: number,
  dx: number,
  dy: number,
  steps = 12
) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y }],
  });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: Math.round(x + (dx * i) / steps),
          y: Math.round(y + (dy * i) / steps),
        },
      ],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

/** Jump to this share of the pin (0 = start, 1 = end); let the scrub settle. */
async function scrollPin(page: Page, share: number) {
  const { start, stage } = await pinGeometry(page);
  await page.evaluate(
    (y) => window.scrollTo(0, y),
    Math.round(start + share * stage * 2)
  );
  if (share >= 0 && share <= 1) await settle(page, share * (N - 1));
  else await page.waitForTimeout(1200);
}

/** A card's drawn centre, relative to the viewport's centre line. */
function offCentre(card: Locator) {
  return card.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return box.left + box.width / 2 - window.innerWidth / 2;
  });
}

/** Frames the WebGL ribbon draws in `ms`. */
const framesDuring = (stage: Locator, ms: number) =>
  stage.evaluate(async (el, wait) => {
    const from = Number((el as HTMLElement).dataset.frames ?? 0);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return Number((el as HTMLElement).dataset.frames ?? 0) - from;
  }, ms);

/** Every inline style the pin wrote: each item's transform, the track's perspective. */
function pinInline(page: Page) {
  return page.locator(STAGE).evaluate((stage) => ({
    transforms: Array.from(
      stage.querySelectorAll<HTMLElement>("[data-ribbon-item]")
    ).map((item) => item.style.transform),
    perspective: stage.querySelector<HTMLElement>("[data-ribbon-track]")!.style
      .perspective,
  }));
}

/** The static row is back: no pin, no inline styles, no canvas, every caption. */
async function expectStaticRow(page: Page) {
  const stage = page.locator(STAGE);
  await expect(stage).not.toHaveAttribute("data-mode");
  await expect(stage).not.toHaveAttribute("data-active");
  await expect(stage).not.toHaveAttribute("data-rendering");
  await expect(stage).toHaveAttribute("data-gl", "idle");
  await expect(page.locator(SPACER)).toHaveCount(0);
  await expect(stage.locator("canvas")).toHaveCount(0);
  await expect(stage.locator("[data-ribbon-caption]")).toHaveCount(0);
  await expect(page.locator(`${CARD}[data-active]`)).toHaveCount(0);
  expect(await pinInline(page)).toEqual({
    transforms: Array(N).fill(""),
    perspective: "",
  });
  // the row's pictures load lazily (the pin made them eager)
  expect(
    new Set(
      await page
        .locator(`${CARD} img`)
        .evaluateAll((imgs) => imgs.map((img) => img.getAttribute("loading")))
    )
  ).toEqual(new Set(["lazy"]));
  // the track is a native sideways scroller again
  expect(
    await stage
      .locator("[data-ribbon-track]")
      .evaluate((el) => getComputedStyle(el).overflowX)
  ).toBe("auto");
  await expect(page.locator(CARD).first().locator("span").last()).toBeVisible();
}

/** Each card's own caption text (whitespace folded), as the shared caption shows it. */
const captionOf = (card: Locator) =>
  card.evaluate((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());

test.describe("ribbon: the pin (desktop)", () => {
  test("pins for 200svh; the scrub runs the offset 0 → 7 and the centre card and caption follow", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);
    await expect(page.locator(SPACER)).toHaveCount(1);

    const geometry = await pinGeometry(page);
    expect(geometry.stage).toBe(geometry.vh);
    // the pin spacer adds 200svh under the 100svh stage
    expect(geometry.section).toBeCloseTo(geometry.stage * 3, -1);

    await expect(page.locator(CARD)).toHaveCount(N);
    await expect(page.locator(`${STAGE} p`).first()).toHaveText(
      `${N} projects`
    );
    // a pinned row loads every picture up front, at low priority
    expect(
      await page
        .locator(`${CARD} img`)
        .evaluateAll((imgs) =>
          imgs.map(
            (img) =>
              `${img.getAttribute("loading")} ${img.getAttribute("fetchpriority")}`
          )
        )
    ).toEqual(Array(N).fill("eager low"));
    await expect
      .poll(() =>
        page
          .locator(`${CARD} img`)
          .evaluateAll((imgs) =>
            imgs.every((img) => (img as HTMLImageElement).complete)
          )
      )
      .toBe(true);

    const caption = page.locator("[data-ribbon-caption]");
    await expect(caption).toHaveAttribute("aria-hidden", "true");
    for (const i of [0, 2, 5, 7]) {
      await scrollPin(page, i / (N - 1));
      const card = page.locator(CARD).nth(i);
      await expect(page.locator(STAGE)).toHaveAttribute(
        "data-active",
        String(i)
      );
      await expect(card).toHaveAttribute("data-active", "");
      await expect(page.locator(`${CARD}[data-active]`)).toHaveCount(1);
      expect(Math.abs(await offCentre(card))).toBeLessThan(2);
      await expect(card).toBeInViewport();
      // title · summary · 03 / 08, as the card's own (screen-reader) caption
      const own = await captionOf(card);
      const count = `${String(i + 1).padStart(2, "0")} / 08`;
      expect(own.endsWith(` · ${count}`)).toBe(true);
      expect((await caption.textContent())?.replace(/\s+/g, " ").trim()).toBe(
        own
      );
      // pinned: the stage holds the viewport's top
      expect(
        await page
          .locator(STAGE)
          .evaluate((el) => el.getBoundingClientRect().top)
      ).toBeCloseTo(0, 0);
    }

    // the neighbours sit on the cylinder: turned, and further away
    await scrollPin(page, 3 / (N - 1));
    const turns = await page
      .locator("#work [data-ribbon-item]")
      .evaluateAll((items) =>
        items.map((item) => {
          const m = new DOMMatrix(getComputedStyle(item).transform);
          return { z: Math.round(m.m43), turned: Math.abs(m.m13) > 0.01 };
        })
      );
    expect(turns[3]).toEqual({ z: 0, turned: false });
    expect(turns[4].turned && turns[4].z < 0).toBe(true);
    expect(turns[2].turned && turns[2].z < 0).toBe(true);

    // nothing pokes out sideways
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("pins at 768x1024 too, with the cards inside the band", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 768, 1024);
    await waitForPin(page);
    await scrollPin(page, 0.5);
    const fit = await page.locator(STAGE).evaluate((stage) => {
      const band = stage.querySelector("[data-ribbon-band]")!;
      const card = stage.querySelector("[data-ribbon-card][data-active]")!;
      const b = band.getBoundingClientRect();
      const c = card.getBoundingClientRect();
      const s = stage.getBoundingClientRect();
      const hint = stage.lastElementChild!.lastElementChild!;
      return {
        inBand: c.top >= b.top && c.bottom <= b.bottom,
        hintInside: hint.getBoundingClientRect().bottom <= s.bottom,
      };
    });
    expect(fit).toEqual({ inBand: true, hintInside: true });
    expect(errors).toEqual([]);
  });

  test("no transform, filter or contain on any ancestor of the pin", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.4);
    const offenders = await page.locator(STAGE).evaluate((stage) => {
      const bad: string[] = [];
      for (let el = stage.parentElement; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (
          s.transform !== "none" ||
          s.filter !== "none" ||
          (s.contain !== "none" && s.contain !== "") ||
          (s.contentVisibility !== undefined &&
            s.contentVisibility !== "" &&
            s.contentVisibility !== "visible")
        ) {
          bad.push(`${el.tagName}.${el.className}`);
        }
      }
      return bad;
    });
    expect(offenders).toEqual([]);
  });

  test("Tab onto a card glides it to the centre; the arrows move along", async ({
    page,
    browserName,
  }) => {
    const errors = collectErrors(page);
    // Playwright's WebKit never tabs onto links (Safari's default; its
    // Option+Tab does not reach it on Windows): there the card is focused
    // as Tab would focus it, and the arrows below are real keys
    const tabTo = async (i: number, back = false) => {
      if (browserName === "webkit") await page.locator(CARD).nth(i).focus();
      else await page.keyboard.press(back ? "Shift+Tab" : "Tab");
    };
    await open(page, 1440, 900);
    await waitForPin(page);

    // from the top of the page: focus lands on card 6, which glides into
    // the pin's centre
    await page.locator(CARD).nth(5).focus();
    await tabTo(6);
    const six = page.locator(CARD).nth(6);
    await expect(six).toBeFocused();
    await settle(page, 6);
    await expect(page.locator(STAGE)).toHaveAttribute("data-active", "6");
    await expect(six).toBeInViewport();
    expect(Math.abs(await offCentre(six))).toBeLessThan(2);

    // back along the row
    await tabTo(5, true);
    await expect(page.locator(CARD).nth(5)).toBeFocused();
    await settle(page, 5);
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(CARD).nth(4)).toBeFocused();
    await settle(page, 4);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(CARD).nth(6)).toBeFocused();
    await settle(page, 6);
    await expect(page.locator(STAGE)).toHaveAttribute("data-active", "6");
    // the focus ring is drawn on the centre card, inside the band
    const ring = await six.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(ring).toBe("solid");

    // Enter follows the link
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/projects\/[a-z0-9-]+\/?$/);
    expect(errors).toEqual([]);
  });

  test("a sideways drag moves the ribbon; a neighbour's click glides it in; the centre's opens it", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 3 / (N - 1));
    const url = page.url();

    // drag one pitch and a bit to the left, then hold still and let go
    const band = await page.locator("#work [data-ribbon-band]").boundingBox();
    const pitch = await page
      .locator(CARD)
      .first()
      .evaluate((el) => el.getBoundingClientRect().width * 1.08);
    const y = band!.y + band!.height / 2;
    const x0 = band!.x + band!.width / 2;
    await page.mouse.move(x0, y);
    await page.mouse.down();
    await page.mouse.move(x0 - pitch * 0.6, y, { steps: 8 });
    await page.mouse.move(x0 - pitch * 1.2, y, { steps: 8 });
    await page.waitForTimeout(150);
    await page.mouse.move(x0 - pitch * 1.2 - 1, y);
    await page.waitForTimeout(150);
    await page.mouse.move(x0 - pitch * 1.2, y);
    await page.mouse.up();
    await settle(page, 4);
    await expect(page.locator(STAGE)).toHaveAttribute("data-active", "4");
    // the click that ended the drag did not follow the link
    expect(page.url()).toBe(url);

    // a click on the next card glides it to the centre (no navigation)
    const next = page.locator(CARD).nth(5);
    const box = await next.boundingBox();
    await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await settle(page, 5);
    expect(page.url()).toBe(url);

    // a click on the centre card opens its page
    const href = await next.getAttribute("href");
    const centre = await next.boundingBox();
    await page.mouse.click(
      centre!.x + centre!.width / 2,
      centre!.y + centre!.height / 2
    );
    await expect(page).toHaveURL(new RegExp(`${href}/?$`));
    expect(errors).toEqual([]);
  });

  test("leaving the pin's size, or turning motion off, puts the static row back", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.4);
    const during = await pinInline(page);
    expect(during.transforms.every((t) => t.startsWith("translate3d("))).toBe(
      true
    );
    expect(during.perspective).toMatch(/px$/);

    // a phone's width
    await page.setViewportSize({ width: 390, height: 844 });
    await expectStaticRow(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
    await expect(page.locator(SPACER)).toHaveCount(1);

    // a window too short for the card (a phone on its side, a squat window)
    await page.setViewportSize({ width: 1440, height: 560 });
    await expectStaticRow(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "pin");
    await scrollPin(page, 0.4);
    await expect(page.locator(STAGE)).toHaveAttribute("data-active", "3");

    // motion switched off
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expectStaticRow(page);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
    expect(errors).toEqual([]);
  });
});

test.describe("ribbon: WebGL (chromium)", () => {
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "WebGL runs in chromium; WebKit checks layout and input"
  );

  test("mounts one viewport early, draws every frame only while pinned, and the RGB shift follows the velocity", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);
    const stage = page.locator(STAGE);
    const { start, vh } = await pinGeometry(page);

    // far away: nothing mounted; with the stage's top 1.2 screens under the
    // fold, still nothing
    await expect(stage.locator("canvas")).toHaveCount(0);
    await page.evaluate((y) => window.scrollTo(0, y), start - vh * 2.2);
    await page.waitForTimeout(800);
    await expect(stage.locator("canvas")).toHaveCount(0);

    // within one screen of the fold: the canvas mounts, loads the covers
    // and draws them once, off screen, then pauses
    await page.evaluate((y) => window.scrollTo(0, y), start - vh * 1.9);
    await expect(stage.locator("canvas")).toHaveCount(1, { timeout: 15_000 });
    await expect(stage).toHaveAttribute("data-gl", "ready", {
      timeout: 20_000,
    });
    await expect(stage).toHaveAttribute("data-rendering", "paused");
    await page.waitForTimeout(100);
    expect(await framesDuring(stage, 800)).toBe(0);

    // the canvas is decoration: hidden from assistive tech, no pointer
    // events, the band's size (a fixed CSS size, resize.scroll off)
    const canvas = await stage.locator("canvas").evaluate((el) => {
      const band = el.closest("[data-ribbon-band]")!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        hidden: el.closest('[aria-hidden="true"]') !== null,
        pointer: getComputedStyle(el).pointerEvents,
        w: Math.round(box.width - band.width),
        h: Math.round(box.height - band.height),
      };
    });
    expect(canvas).toEqual({ hidden: true, pointer: "none", w: 0, h: 0 });

    // pinned: every frame; the DOM cards' pictures fade out over the WebGL
    await scrollPin(page, 0.2);
    await expect(stage).toHaveAttribute("data-rendering", "always");
    expect(await framesDuring(stage, 600)).toBeGreaterThan(5);
    await expect
      .poll(() =>
        stage
          .locator("[data-ribbon-card] picture")
          .first()
          .evaluate((el) => Number(getComputedStyle(el.parentElement!).opacity))
      )
      .toBe(0);

    // a fast scroll: the shift rises (clamped), then settles back to 0
    await stage.evaluate((el) => {
      const w = window as unknown as { __maxShift: number };
      w.__maxShift = 0;
      new MutationObserver(() => {
        const shift = Math.abs(Number((el as HTMLElement).dataset.shift));
        w.__maxShift = Math.max(w.__maxShift, shift);
      }).observe(el, { attributes: true, attributeFilter: ["data-shift"] });
    });
    await scrollPin(page, 0.8);
    const maxShift = await page.evaluate(
      () => (window as unknown as { __maxShift: number }).__maxShift
    );
    test.info().annotations.push({
      type: "largest RGB shift in a 4-card jump",
      description: maxShift.toFixed(4),
    });
    expect(maxShift).toBeGreaterThan(0.002);
    expect(maxShift).toBeLessThanOrEqual(VEL_MAX + 1e-4);
    await expect(stage).toHaveAttribute("data-shift", "0.0000", {
      timeout: 4000,
    });

    // past the pin's end, the band still on screen: on demand only
    await scrollPin(page, 1.3);
    await expect(stage).toHaveAttribute("data-rendering", "demand");
    await page.waitForTimeout(300);
    expect(await framesDuring(stage, 800)).toBe(0);

    // far below: paused
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(stage).toHaveAttribute("data-rendering", "paused");
    expect(errors).toEqual([]);
  });

  test("one canvas renders at a time: the robot pauses while the ribbon draws, and the reverse", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    const robot = page.locator("[data-robot-stage]");
    const ribbon = page.locator(STAGE);
    await expect(robot).toHaveAttribute("data-status", "ready", {
      timeout: 30_000,
    });
    await expect(robot).not.toHaveAttribute("data-rendering", "paused");
    await waitForPin(page);

    // in the pin: the ribbon draws every frame; the robot draws none
    await scrollPin(page, 0.4);
    await expect(ribbon).toHaveAttribute("data-gl", "ready", {
      timeout: 20_000,
    });
    await expect(ribbon).toHaveAttribute("data-rendering", "always");
    await expect(robot).toHaveAttribute("data-rendering", "paused");
    const both = await page.evaluate(async () => {
      const r = document.querySelector<HTMLElement>("[data-robot-stage]")!;
      const s = document.querySelector<HTMLElement>("[data-ribbon-stage]")!;
      const from = [Number(r.dataset.frames), Number(s.dataset.frames)];
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return {
        robot: Number(r.dataset.frames) - from[0],
        ribbon: Number(s.dataset.frames) - from[1],
      };
    });
    expect(both.robot).toBe(0);
    expect(both.ribbon).toBeGreaterThan(5);

    // back at the hero: the robot is live again; the ribbon draws nothing
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(robot).not.toHaveAttribute("data-rendering", "paused");
    await expect(ribbon).toHaveAttribute("data-rendering", "paused");
    await expect(ribbon.locator("canvas")).toHaveCount(1);
    await page.waitForTimeout(200);
    expect(await framesDuring(ribbon, 1000)).toBe(0);
    expect(errors).toEqual([]);
  });

  test.describe("on a touch screen", () => {
    test.use({ hasTouch: true });

    test("touch: a vertical swipe on the band scrolls the page through the pin; a sideways one drags", async ({
      page,
    }) => {
      test.setTimeout(90_000);
      const errors = collectErrors(page);
      await open(page, 1024, 768);
      await waitForPin(page);
      await scrollPin(page, 0.2);
      const cdp = await page.context().newCDPSession(page);
      const band = (await page
        .locator("#work [data-ribbon-band]")
        .boundingBox())!;
      const x = Math.round(band.x + band.width / 2);
      const y = Math.round(band.y + band.height / 2);

      // up the screen, starting on the band: the page scrolls, the scrub follows
      const before = await page.evaluate(() => window.scrollY);
      const offsetBefore = await offsetNow(page);
      await swipe(cdp, x, y, 0, -400);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(before + 300);
      await expect
        .poll(() => offsetNow(page))
        .toBeGreaterThan(offsetBefore + 0.5);
      await expect(
        page.locator("#work [data-ribbon-band]")
      ).not.toHaveAttribute("data-dragging");
      // nothing trapped: a swipe the other way comes back
      await swipe(cdp, x, y - 200, 0, 400);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeLessThan(before + 100);
      await page.waitForTimeout(1500); // any fling, then the scrub

      // sideways: the ribbon moves on (a drag), and settles on a card
      const settledAt = await offsetNow(page);
      await swipe(cdp, x, y, -Math.round(band.width * 0.3), 0);
      await expect
        .poll(() => offsetNow(page), { timeout: 8000 })
        .toBeGreaterThan(settledAt + 0.5);
      // the drag's touch did not open a project
      expect(page.url()).toMatch(/\/$/);
      await expect
        .poll(async () => {
          const o = await offsetNow(page);
          return Math.abs(o - Math.round(o));
        })
        .toBeLessThan(0.05);
      expect(errors).toEqual([]);
    });
  });
});

test.describe("ribbon: phones and short windows", () => {
  test("no pin, no WebGL: the snap row of links, each card with its caption", async ({
    page,
    browserName,
  }) => {
    const errors = collectErrors(page);
    await open(page, 390, 844);
    await waitForEngine(page);
    // a first touch-like interaction opens the 3D gates; still no canvas here
    await page.locator("#work").scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(1500);
    await expectStaticRow(page);

    const track = page.locator("#work [data-ribbon-track]");
    expect(
      await track.evaluate((el) => getComputedStyle(el).scrollSnapType)
    ).toMatch(/^x mandatory/);
    await expect(page.locator(CARD)).toHaveCount(N);
    for (let i = 0; i < N; i += 1) {
      const text = await captionOf(page.locator(CARD).nth(i));
      expect(text).toMatch(
        new RegExp(` · .+ · ${String(i + 1).padStart(2, "0")} / 08$`)
      );
      await expect(page.locator(CARD).nth(i)).toHaveAttribute(
        "href",
        /^\/projects\/[a-z0-9-]+\/?$/
      );
    }

    // the row scrolls sideways and snaps to a card
    await track.evaluate((el) =>
      el.scrollTo({ left: el.clientWidth * 0.9, behavior: "instant" })
    );
    await expect
      .poll(() =>
        track.evaluate((el) => {
          const first = el.querySelector("li")!;
          const pitch =
            (el.querySelectorAll("li")[1] as HTMLElement).offsetLeft -
            first.offsetLeft;
          const r = el.scrollLeft / pitch;
          return Math.abs(r - Math.round(r));
        })
      )
      .toBeLessThan(0.05);

    // each card turns as it crosses the row (a scroll-driven animation)
    if (browserName === "chromium") {
      const media = page.locator("#work [data-ribbon-card] > span").first();
      expect(
        await media.evaluate((el) => getComputedStyle(el).animationName)
      ).toMatch(/ribbon-turn/);
      const turns = await page
        .locator("#work [data-ribbon-card] > span")
        .evaluateAll((spans) =>
          spans.map((s) => {
            const m = new DOMMatrix(getComputedStyle(s).transform);
            return Math.abs(m.m13) > 0.01;
          })
        );
      expect(turns.some(Boolean)).toBe(true);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("a phone on its side (844x390) keeps the row too", async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, 844, 390);
    await waitForEngine(page);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await expectStaticRow(page);
    const card = await page
      .locator(CARD)
      .first()
      .evaluate((el) => el.getBoundingClientRect().width);
    expect(card).toBeGreaterThan(200);
    expect(errors).toEqual([]);
  });
});

for (const [label, url, reduce] of [
  ["reduced motion", "/", true],
  ["?qa=freeze", "/?qa=freeze", false],
] as const) {
  test.describe(`ribbon: ${label}`, () => {
    if (reduce) test.use({ reducedMotion: "reduce" });

    test("no pin, no canvas, no turning: the static row", async ({ page }) => {
      const errors = collectErrors(page);
      await open(page, 1440, 900, url);
      await page.waitForTimeout(1200); // past the engine's load window
      await expect(page.locator("html")).not.toHaveClass(/lenis/);
      await page.locator("#work").scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await expectStaticRow(page);
      const names = await page
        .locator("#work [data-ribbon-card] > span")
        .evaluateAll((spans) =>
          spans.map((s) => getComputedStyle(s).animationName)
        );
      expect(new Set(names)).toEqual(new Set(["none"]));
      for (let i = 0; i < N; i += 1) {
        await expect(
          page.locator(CARD).nth(i).locator("span").last()
        ).toHaveText(`${String(i + 1).padStart(2, "0")} / 08`);
      }
      expect(errors).toEqual([]);
    });
  });
}

test.describe("ribbon: no JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the server's row reads on its own: eight links with pictures and captions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    const stage = page.locator(STAGE);
    await expect(stage).not.toHaveAttribute("data-mode");
    await expect(page.locator(SPACER)).toHaveCount(0);
    await expect(stage.locator("canvas")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 2, name: "Selected work" })
    ).toBeVisible();
    await expect(page.locator(CARD)).toHaveCount(N);
    for (let i = 0; i < N; i += 1) {
      const card = page.locator(CARD).nth(i);
      await expect(card).toHaveAttribute("href", /^\/projects\/[a-z0-9-]+\/?$/);
      await expect(card.locator("img")).toHaveAttribute("src", /^\/media\//);
      await expect(card.locator("span").last()).toHaveText(
        `${String(i + 1).padStart(2, "0")} / 08`
      );
    }
    await page.locator("#work").scrollIntoViewIfNeeded();
    await expect(page.locator(CARD).first()).toBeInViewport();
    await expect(page.locator(CARD).first().locator("img")).toBeVisible();
  });
});

// "All work →" (Task 19): one link to the /work archive in the heading row.
// Server markup, so it is there on every layout and with no JavaScript; it is
// not one of the ribbon's cards.
const ARCHIVE = "#work [data-ribbon-archive]";

async function expectArchiveLink(page: Page) {
  const link = page.locator(ARCHIVE);
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", "/work/");
  await expect(link).toHaveAccessibleName("All work");
  await expect(link).toBeVisible();
  // outside the track: not a card, and the cards are still eight
  await expect(
    page.locator("#work [data-ribbon-track] a[href='/work/']")
  ).toHaveCount(0);
  await expect(page.locator(CARD)).toHaveCount(N);
  await link.focus();
  await expect(link).toBeFocused();
}

test.describe("ribbon: the All work link", () => {
  test("desktop: visible while pinned, reached by keyboard, goes to /work/", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.5);
    await expectArchiveLink(page);
    await expect(page.locator(ARCHIVE)).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/work\/$/);
    expect(errors).toEqual([]);
  });

  test("phone: in the heading row above the static row", async ({ page }) => {
    await open(page, 390, 844);
    await waitForEngine(page);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await expectArchiveLink(page);
    await expect(page.locator(ARCHIVE)).toBeInViewport();
    const box = await page.locator(ARCHIVE).boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  });

  test("reduced motion: the static row has the link", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, 1440, 900);
    await page.waitForTimeout(1200);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await expectArchiveLink(page);
  });

  test.describe("no JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the server's heading row carries the link", async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/");
      await expectArchiveLink(page);
    });
  });
});

test.describe("screenshots (qa/phase-4/task-15)", () => {
  test("captures the ribbon at 1440, 768 and 390, and through the pin (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(300_000);
    const dir = "qa/phase-4/task-15";
    for (const [width, height, label] of [
      [1440, 900, "1440"],
      [768, 1024, "768"],
    ] as const) {
      await open(page, width, height);
      await waitForPin(page);
      for (const [n, share, name] of [
        [1, -0.3, "before"],
        [2, 0, "pin-start"],
        [3, 0.5, "pin-middle"],
        [4, 1, "pin-end"],
        [5, 1.2, "after"],
      ] as const) {
        await scrollPin(page, share);
        if (share >= 0 && share <= 1) {
          await expect(page.locator(STAGE)).toHaveAttribute(
            "data-gl",
            "ready",
            {
              timeout: 20_000,
            }
          );
          await expect(page.locator(STAGE)).toHaveAttribute(
            "data-shift",
            "0.0000"
          );
        }
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${dir}/${label}-${n}-${name}.png` });
      }
    }

    // mid-motion at 1440: the RGB shift while the scrub is still moving
    await open(page, 1440, 900);
    await waitForPin(page);
    await scrollPin(page, 0.15);
    await expect(page.locator(STAGE)).toHaveAttribute("data-gl", "ready", {
      timeout: 20_000,
    });
    const { start, stage } = await pinGeometry(page);
    await page.evaluate((y) => window.scrollTo(0, y), start + 0.6 * stage * 2);
    await page.waitForFunction(
      (s) =>
        Math.abs(
          Number(document.querySelector<HTMLElement>(s)!.dataset.shift)
        ) > 0.008,
      STAGE
    );
    await page.screenshot({ path: `${dir}/1440-6-moving.png` });

    // phones: the static row, then scrolled along
    await open(page, 390, 844);
    await waitForEngine(page);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -window.innerHeight * 0.1));
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${dir}/390-1-row.png` });
    await page
      .locator("#work [data-ribbon-track]")
      .evaluate((el) => el.scrollTo({ left: el.clientWidth * 1.6 }));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${dir}/390-2-row-scrolled.png` });

    // a phone on its side, and reduced motion at 1440: the static row
    await open(page, 844, 390);
    await waitForEngine(page);
    await page.locator("#work [data-ribbon-track]").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${dir}/844x390-row.png` });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, 1440, 900);
    await page.waitForTimeout(1200);
    await page.locator("#work").scrollIntoViewIfNeeded();
    await page.locator("#work").screenshot({ path: `${dir}/1440-reduced.png` });
  });
});
