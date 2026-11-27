import { expect, test, type Page } from "@playwright/test";

// Scene 3, Where I've been: the horizontal timeline. Playwright serves out/
// with the real headers (playwright.config.ts): build first with
// `npm run build`.
//
//   from 768px, motion allowed   the stage pins (<= 300svh) and a track of
//                                months moves sideways; ghost words drift at
//                                0.5x; a velocity smear leans the type
//   phones                       no pin: a vertical list, sticky month headers
//   reduced motion, ?qa=freeze   no pin: the same list
//   no JavaScript                the same list
//
// Every test but the intro's own opens the page as a returning visitor:
// on a first visit the trailer intro holds the scroll lock for six seconds.

const STAGE = "[data-timeline-stage]";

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

/** The engine has loaded and the stage has switched to its track layout. */
async function waitForTrack(page: Page) {
  await waitForEngine(page);
  await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "track");
}

function modeNow(page: Page) {
  return page
    .locator(STAGE)
    .evaluate((el) => el.getAttribute("data-mode") ?? "list");
}

/** Where the pin starts (the section's top) and how long it is, in px. */
function pinGeometry(page: Page) {
  return page.evaluate((selector) => {
    const section = document.getElementById("timeline")!;
    const stage = document.querySelector<HTMLElement>(selector)!;
    return {
      start: section.getBoundingClientRect().top + window.scrollY,
      stage: stage.offsetHeight,
      section: section.offsetHeight,
      pin: section.offsetHeight - stage.offsetHeight,
      vh: window.innerHeight,
    };
  }, STAGE);
}

/** Scroll to this share of the pin (0 = start, 1 = end) and let the scrub settle. */
async function scrollPin(page: Page, share: number) {
  const { start, pin } = await pinGeometry(page);
  await page.evaluate((y) => window.scrollTo(0, y), start + share * pin);
  await page.waitForTimeout(1200); // scrub 0.6s, then the smear's decay
}

/** The track's and the ghost's travel so far, in px (positive = moved left). */
function travel(page: Page) {
  return page.evaluate(() => {
    const x = (selector: string) =>
      -new DOMMatrix(
        getComputedStyle(document.querySelector(selector)!).transform
      ).e;
    return {
      track: x("[data-timeline-track]"),
      ghost: x("[data-timeline-ghost]"),
      progress: new DOMMatrix(
        getComputedStyle(document.querySelector("[data-timeline-progress]")!)
          .transform
      ).a,
    };
  });
}

function counter(page: Page) {
  return page.locator("[data-timeline-counter]").textContent();
}

function currentPill(page: Page) {
  return page
    .locator('[data-timeline-pill][aria-current="true"]')
    .allTextContents();
}

/** Everything the motion writes inline, by name. */
const ANIMATED = {
  track: "[data-timeline-track]",
  ghost: "[data-timeline-ghost]",
  progress: "[data-timeline-progress]",
  red: '[data-smear="red"]',
  blue: '[data-smear="blue"]',
  ghostWord: "[data-timeline-ghost-word]",
  stage: STAGE,
};

/** Every animated element's inline style, as "property: value" lines (none: empty). */
function animatedInline(page: Page) {
  return page.evaluate((parts) => {
    return Object.fromEntries(
      Object.entries(parts).map(([name, selector]) => [
        name,
        Array.from(document.querySelectorAll<HTMLElement>(selector)).flatMap(
          (el) => {
            const style = el.style;
            return Array.from({ length: style.length }, (_, i) => {
              const property = style.item(i);
              return `${property}: ${style.getPropertyValue(property)}`;
            });
          }
        ),
      ])
    );
  }, ANIMATED);
}

const NOTHING_INLINE = Object.fromEntries(
  Object.keys(ANIMATED).map((name) => [name, []])
);

/** After a revert: no inline style left anywhere, and nothing drawn transformed. */
async function expectReverted(page: Page) {
  expect(await animatedInline(page)).toEqual(NOTHING_INLINE);
  const drawn = await page.evaluate((parts) => {
    return Object.entries(parts)
      .filter(([name]) => name !== "stage")
      .flatMap(([name, selector]) =>
        Array.from(document.querySelectorAll<HTMLElement>(selector)).map(
          (el) => {
            const s = getComputedStyle(el);
            return `${name}: ${s.transform} / ${s.translate} / ${s.opacity}`;
          }
        )
      );
  }, ANIMATED);
  for (const line of drawn) {
    // copies are transparent at rest; nothing is moved
    expect(line).toMatch(/: none \/ none \/ (0|1)$/);
  }
  await expect(page.locator("#timeline .pin-spacer")).toHaveCount(0);
  await expect(page.locator("[data-timeline-slide][tabindex]")).toHaveCount(0);
  await expect(page.locator("[data-timeline-pill][aria-current]")).toHaveCount(
    0
  );
}

/** Log every data-mode the stage takes from the first paint ("list" for none). */
async function recordModes(page: Page) {
  await page.addInitScript((selector) => {
    const log: string[] = [];
    (window as unknown as { __modes: string[] }).__modes = log;
    const note = () => {
      const stage = document.querySelector(selector);
      if (!stage) return;
      const mode = stage.getAttribute("data-mode") ?? "list";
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
    () => (window as unknown as { __modes: string[] }).__modes
  );
}

/** Make ScrollTrigger refresh, as the intro ending and a resize do. */
async function forceRefresh(page: Page, n: number) {
  await page.evaluate(
    (i) =>
      window.dispatchEvent(new Event(i % 2 === 0 ? "intro:end" : "resize")),
    n
  );
}

/** Ancestors of the stage that carry a transform, filter or contain. */
function pinAncestorOffenders(page: Page) {
  return page.locator(STAGE).evaluate((stage) => {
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
}

function noSidewaysOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
}

test.describe("timeline: the pinned track (desktop)", () => {
  test("pins for at most 300svh, scrubs the track, drifts the ghost at half speed", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForTrack(page);

    const geometry = await pinGeometry(page);
    expect(geometry.stage).toBe(geometry.vh);
    expect(geometry.pin).toBeGreaterThan(geometry.vh); // a real pin
    expect(geometry.pin).toBeLessThanOrEqual(3 * geometry.vh + 1);
    await expect(page.locator("#timeline .pin-spacer")).toHaveCount(1);

    // the start: nothing has travelled, the title leads, the counter says 00
    await scrollPin(page, 0);
    const first = await travel(page);
    expect(first.track).toBeCloseTo(0, 0);
    expect(first.ghost).toBeCloseTo(0, 0);
    expect(first.progress).toBeCloseTo(0, 2);
    expect(await counter(page)).toBe("00 / 05");
    expect(await currentPill(page)).toEqual([]);
    expect(
      await page.locator(STAGE).evaluate((el) => el.getBoundingClientRect().top)
    ).toBeCloseTo(0, 0);

    // part-way: the track is moving, the ghost at half its speed
    await scrollPin(page, 0.5);
    const mid = await travel(page);
    expect(mid.track).toBeGreaterThan(300);
    expect(mid.ghost / mid.track).toBeCloseTo(0.5, 2);
    expect(mid.progress).toBeGreaterThan(0.4);
    expect(mid.progress).toBeLessThan(0.6);
    expect(
      await page.locator(STAGE).evaluate((el) => el.getBoundingClientRect().top)
    ).toBeCloseTo(0, 0);

    // the end: the whole track has travelled, NOW is current
    await scrollPin(page, 1);
    const end = await travel(page);
    const distance = await page.evaluate(() => {
      const track = document.querySelector<HTMLElement>(
        "[data-timeline-track]"
      )!;
      const viewport = document.querySelector<HTMLElement>(
        "[data-timeline-viewport]"
      )!;
      return track.offsetWidth - viewport.clientWidth;
    });
    expect(end.track).toBeCloseTo(distance, 0);
    expect(end.ghost / end.track).toBeCloseTo(0.5, 2);
    expect(end.progress).toBeCloseTo(1, 2);
    expect(await counter(page)).toBe("05 / 05");
    expect(await currentPill(page)).toEqual(["Now"]);

    // back to the start: everything returns
    await scrollPin(page, 0);
    expect((await travel(page)).track).toBeCloseTo(0, 0);
    expect(await counter(page)).toBe("00 / 05");

    expect(await noSidewaysOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("the slides come from the content: months oldest first, then NOW", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    const slides = await page
      .locator("[data-timeline-slide]")
      .evaluateAll((els) =>
        els.map((el) => ({
          id: el.id,
          links: Array.from(el.querySelectorAll<HTMLAnchorElement>("li a")).map(
            (a) => a.getAttribute("href")
          ),
        }))
      );
    expect(slides.map((s) => s.id)).toEqual([
      "timeline-2026-07",
      "timeline-2026-08",
      "timeline-2026-09",
      "timeline-2026-10",
      "timeline-now",
    ]);
    // each month's heading reads "July 2026", once (the colour copies are hidden)
    const names = [
      "July 2026",
      "August 2026",
      "September 2026",
      "October 2026",
      "Now",
    ];
    for (const [i, name] of names.entries()) {
      await expect(
        page.locator("[data-timeline-slide] h3").nth(i)
      ).toHaveAccessibleName(name);
    }
    for (const slide of slides) {
      expect(slide.links.length).toBeGreaterThan(0);
      for (const href of slide.links.filter((h) => h !== "/work/")) {
        expect(href).toMatch(/^\/projects\/[a-z0-9-]+\/$/);
      }
    }
    // the NOW slide offers the whole archive
    await expect(
      page.locator("#timeline-now").getByRole("link", {
        name: "See all the work",
      })
    ).toHaveAttribute("href", "/work/");
  });

  test("each month heading is read once: the colour copies are hidden from the page", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    expect(
      await page
        .locator("[data-smear]")
        .evaluateAll((els) =>
          els.every((el) => el.getAttribute("aria-hidden") === "true")
        )
    ).toBe(true);
    expect(await page.locator("[data-smear]").count()).toBe(2 * 6); // title + 5 months
    await expect(page.getByRole("heading", { name: "July 2026" })).toHaveCount(
      1
    );
    await expect(
      page.getByRole("heading", { level: 2, name: "Where I’ve been" })
    ).toHaveCount(1);
    await expect(page.locator("[data-timeline-ghost]")).toHaveAttribute(
      "aria-hidden",
      "true"
    );
  });

  test("the smear leans the type and splits the colour copies within 6deg and 3px, then rests", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0);
    await page.mouse.move(700, 450);

    // sample the drawn smear on every frame while a hard wheel flick runs
    await page.evaluate(() => {
      const w = window as unknown as { __smear: object[]; __stop: boolean };
      w.__smear = [];
      w.__stop = false;
      const read = () => {
        const m = (el: Element) =>
          new DOMMatrix(getComputedStyle(el).transform);
        const track = document.querySelector("[data-timeline-track]")!;
        const red = document.querySelector('[data-smear="red"]')!;
        const blue = document.querySelector('[data-smear="blue"]')!;
        w.__smear.push({
          skew: (Math.atan(m(track).c) * 180) / Math.PI,
          red: m(red).e,
          blue: m(blue).e,
          opacity: Number(getComputedStyle(red).opacity),
          blueOpacity: Number(getComputedStyle(blue).opacity),
        });
        if (!w.__stop) requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    });
    for (let i = 0; i < 8; i += 1) {
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(40);
    }
    await page.waitForTimeout(500);
    const samples = await page.evaluate(() => {
      const w = window as unknown as {
        __smear: {
          skew: number;
          red: number;
          blue: number;
          opacity: number;
          blueOpacity: number;
        }[];
        __stop: boolean;
      };
      w.__stop = true;
      return w.__smear;
    });

    const most = (pick: (s: (typeof samples)[number]) => number) =>
      Math.max(...samples.map((s) => Math.abs(pick(s))));
    // it happened
    expect(most((s) => s.skew)).toBeGreaterThan(0.5);
    expect(most((s) => s.red)).toBeGreaterThan(0.3);
    expect(most((s) => s.opacity)).toBeGreaterThan(0.1);
    // and within the limits, red and blue apart in opposite directions
    expect(most((s) => s.skew)).toBeLessThanOrEqual(6.01);
    expect(most((s) => s.red)).toBeLessThanOrEqual(3.01);
    expect(most((s) => s.blue)).toBeLessThanOrEqual(3.01);
    expect(most((s) => s.opacity)).toBeLessThanOrEqual(1);
    const apart = samples.find((s) => Math.abs(s.red) > 0.5)!;
    expect(Math.sign(apart.red)).toBe(-Math.sign(apart.blue));

    // when the scroll stops, it all eases back to rest
    await expect
      .poll(
        async () =>
          page.evaluate(() => {
            const track = document.querySelector("[data-timeline-track]")!;
            const red = document.querySelector('[data-smear="red"]')!;
            return {
              skew: Math.abs(
                (Math.atan(new DOMMatrix(getComputedStyle(track).transform).c) *
                  180) /
                  Math.PI
              ),
              opacity: Number(getComputedStyle(red).opacity),
            };
          }),
        { timeout: 4000 }
      )
      .toEqual({ skew: expect.closeTo(0, 1), opacity: expect.closeTo(0, 2) });
  });

  test("no transform, filter or contain on any ancestor of the pin", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0.5);
    expect(await pinAncestorOffenders(page)).toEqual([]);
  });

  test("the month pills sit bottom-left, light up the current month, and glide to a month", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0);

    const box = await page
      .getByRole("navigation", { name: "Timeline months" })
      .boundingBox();
    expect(box!.x).toBeLessThan(120);
    expect(box!.y).toBeGreaterThan(900 * 0.8);
    await expect(
      page
        .getByRole("navigation", { name: "Timeline months" })
        .getByRole("link")
    ).toHaveText(["Jul 2026", "Aug 2026", "Sep 2026", "Oct 2026", "Now"]);

    await page
      .getByRole("navigation", { name: "Timeline months" })
      .getByRole("link", { name: "Sep 2026" })
      .click();
    await expect
      .poll(() => currentPill(page), { timeout: 8000 })
      .toEqual(["Sep 2026"]);
    // September's slide is at the left edge of the window
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              document
                .getElementById("timeline-2026-09")!
                .getBoundingClientRect().left
          ),
        { timeout: 8000 }
      )
      .toBeLessThan(120);
    expect(await page.evaluate(() => location.hash)).toBe("#timeline-2026-09");
    expect(await counter(page)).toBe("03 / 05");
  });

  test("keyboard focus on a project off to the side brings it into view", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0);

    const link = page.locator("#timeline-now li a").first();
    await link.focus();
    await expect(link).toBeInViewport({ ratio: 0.9 });
    // the clipped window was never scrolled sideways under the track
    expect(
      await page.evaluate(() => {
        const viewport = document.querySelector<HTMLElement>(
          "[data-timeline-viewport]"
        )!;
        const stage = document.querySelector<HTMLElement>(
          "[data-timeline-stage]"
        )!;
        return [viewport.scrollLeft, stage.scrollLeft];
      })
    ).toEqual([0, 0]);
  });

  test("nothing runs after teardown: reverting the pin mid-glide throws nothing", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0);
    await page
      .getByRole("navigation", { name: "Timeline months" })
      .getByRole("link", { name: "Oct 2026" })
      .click();
    // tear the pin down in the middle of the glide
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(1500);
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expectReverted(page);
    expect(errors).toEqual([]);
  });

  test("pins at 768px too, and at laptop heights, within the pin budget", async ({
    page,
  }) => {
    for (const [width, height] of [
      [768, 1024],
      [1366, 768],
    ] as const) {
      await open(page, width, height);
      await waitForTrack(page);
      const geometry = await pinGeometry(page);
      expect(geometry.pin, `${width}x${height}`).toBeLessThanOrEqual(
        3 * geometry.vh + 1
      );
      await scrollPin(page, 1);
      // the scrub may still be catching up on a loaded machine: poll
      await expect.poll(() => counter(page), { timeout: 8000 }).toBe("05 / 05");
      expect(await noSidewaysOverflow(page)).toBeLessThanOrEqual(0);
    }
  });
});

test.describe("timeline: reverting cleanly", () => {
  test("narrowing to a phone, or turning motion off, mid-pin leaves no inline style", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0.5);

    // mid-pin the animated parts do carry inline styles
    const during = await animatedInline(page);
    expect(during.track.join()).toMatch(/transform/);
    expect(during.ghost.join()).toMatch(/transform/);
    expect(during.progress.join()).toMatch(/transform/);
    expect(during.ghostWord.join()).toMatch(/left/);

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expectReverted(page);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "track");
    await scrollPin(page, 0.5);
    expect((await travel(page)).track).toBeGreaterThan(300);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expectReverted(page);
  });

  test("a window too short for the track drops to the list, and pins again when taller", async ({
    page,
  }) => {
    await open(page, 1440, 900);
    await waitForTrack(page);
    await scrollPin(page, 0.5);

    await page.setViewportSize({ width: 1440, height: 380 });
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expectReverted(page);
    // the list is whole: every month and project is still on the page
    await expect(page.locator("[data-timeline-slide]")).toHaveCount(5);

    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator(STAGE)).toHaveAttribute("data-mode", "track");
    await expect(page.locator("#timeline .pin-spacer")).toHaveCount(1);
  });

  for (const [width, height] of [
    [1366, 657],
    [1280, 650],
    [1024, 600],
  ] as const) {
    test(`${width}x${height}: one answer from the fit guard, however often it re-checks`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await recordModes(page);
      await open(page, width, height);
      await waitForEngine(page);
      await page.waitForTimeout(1500); // past the fonts' and the load's refreshes
      const settled = await modeNow(page);
      const log = await modesSoFar(page);
      // the server's list, then at most one switch to the track
      expect(log).toEqual(settled === "track" ? ["list", "track"] : ["list"]);

      let n = 0;
      for (const share of settled === "track" ? [0, 0.5, 1, 0.3] : [0]) {
        if (settled === "track") await scrollPin(page, share);
        for (let i = 0; i < 3; i += 1) {
          await forceRefresh(page, n++);
          await page.waitForTimeout(i === 2 ? 700 : 80);
          expect(await modeNow(page)).toBe(settled);
        }
      }
      expect(await modesSoFar(page)).toEqual(log);

      // a fresh load of the same window gives the same answer
      for (let load = 0; load < 2; load += 1) {
        await page.reload();
        await page.evaluate(() => document.fonts.ready);
        await waitForEngine(page);
        await page.waitForTimeout(1200);
        await forceRefresh(page, 0);
        await page.waitForTimeout(300);
        expect(await modeNow(page)).toBe(settled);
        expect(await modesSoFar(page)).toEqual(log);
      }
    });
  }
});

test.describe("timeline: touch", () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1180 } });

  test("nothing in the stage takes touch-action: pan-y is the page's own", async ({
    page,
  }) => {
    await open(page, 820, 1180);
    expect(
      await page.evaluate(() => matchMedia("(pointer: coarse)").matches)
    ).toBe(true);
    await waitForTrack(page);
    const blocked = await page.locator(STAGE).evaluate((stage) =>
      [stage, ...Array.from(stage.querySelectorAll("*"))]
        .concat(
          (() => {
            const up: Element[] = [];
            for (let el = stage.parentElement; el; el = el.parentElement)
              up.push(el);
            return up;
          })()
        )
        .filter((el) => {
          const action = getComputedStyle(el).touchAction;
          return action !== "auto" && action !== "manipulation";
        })
        .map((el) => `${el.tagName}.${el.className}`)
    );
    expect(blocked).toEqual([]);
  });

  test("a swipe moves through the pin and out the far side, and back", async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "touch drags are sent over CDP, which only Chromium has"
    );
    test.setTimeout(90_000);
    await open(page, 820, 1180);
    await waitForTrack(page);
    const { start, pin } = await pinGeometry(page);
    await page.evaluate((y) => window.scrollTo(0, y), start - 300);
    await page.waitForTimeout(600);

    // a real touch drag through the browser's input pipeline (CDP touch
    // events): distance > 0 scrolls the page down (the finger moves up)
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (distance: number) => {
      const from = distance > 0 ? 900 : 300;
      const steps = 12;
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: 410, y: from }],
      });
      for (let i = 1; i <= steps; i += 1) {
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: 410, y: from - (distance * i) / steps }],
        });
        await page.waitForTimeout(16);
      }
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(800);
    };
    const scrollY = () => page.evaluate(() => window.scrollY);

    // down: into the pin (the track moves), then out of its far end
    let moved = 0;
    let y = await scrollY();
    for (let i = 0; i < 14 && y < start + pin + 300; i += 1) {
      await swipe(600);
      const next = await scrollY();
      expect(next, `swipe ${i} moved the page`).toBeGreaterThan(y);
      y = next;
      if (y > start + pin * 0.4 && moved === 0) {
        moved = (await travel(page)).track;
      }
    }
    expect(moved).toBeGreaterThan(300);
    expect(y).toBeGreaterThanOrEqual(start + pin);
    expect(await pinAncestorOffenders(page)).toEqual([]);

    // up: back through the pin and out of its near end
    for (let i = 0; i < 14 && y > start - 100; i += 1) {
      await swipe(-600);
      const next = await scrollY();
      expect(next, `swipe back ${i} moved the page`).toBeLessThan(y);
      y = next;
    }
    expect(y).toBeLessThanOrEqual(start - 100);
    await page.waitForTimeout(1000);
    expect((await travel(page)).track).toBeCloseTo(0, 0);
  });
});

test.describe("timeline: phones", () => {
  test("no pin: a vertical list with sticky month headers", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 390, 844);
    await waitForEngine(page);
    await page.waitForTimeout(800);
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    await expect(page.locator("#timeline .pin-spacer")).toHaveCount(0);
    await expectReverted(page);

    // the heads are sticky, under the floating nav (24px + 44px)
    const heads = await page
      .locator("[data-timeline-slide] > div:first-child")
      .evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return { position: s.position, top: s.top };
        })
      );
    expect(heads).toHaveLength(5);
    for (const head of heads)
      expect(head).toEqual({ position: "sticky", top: "68px" });

    // scroll into August: its header is stuck just under the nav, July's is gone
    await page.evaluate(() => {
      const august = document.getElementById("timeline-2026-08")!;
      window.scrollTo(0, august.getBoundingClientRect().top + scrollY + 220);
    });
    await page.waitForTimeout(700);
    const stuck = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLElement>("[data-timeline-slide] h3")
      ).map((h) => Math.round(h.getBoundingClientRect().top))
    );
    expect(stuck[1]).toBeGreaterThanOrEqual(60);
    expect(stuck[1]).toBeLessThan(110);

    // the pills (the track's navigation) are not shown on the list
    await expect(
      page.getByRole("navigation", { name: "Timeline months" })
    ).toBeHidden();
    expect(await noSidewaysOverflow(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
});

for (const [label, url, reduce] of [
  ["reduced motion", "/", true],
  ["?qa=freeze", "/?qa=freeze", false],
] as const) {
  test.describe(`timeline: ${label}`, () => {
    if (reduce) test.use({ reducedMotion: "reduce" });

    test("no pin: the list, every month shown, nothing moved", async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await open(page, 1440, 900, url);
      await page.waitForTimeout(1200); // past the engine's load window
      await expect(page.locator("html")).not.toHaveClass(/lenis/);
      await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
      await expect(page.locator("#timeline .pin-spacer")).toHaveCount(0);
      await expectReverted(page);

      await page.locator("#timeline").scrollIntoViewIfNeeded();
      for (const name of [
        "July 2026",
        "August 2026",
        "September 2026",
        "October 2026",
        "Now",
      ]) {
        await expect(page.getByRole("heading", { name })).toBeVisible();
      }
      expect(await noSidewaysOverflow(page)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  });
}

test.describe("timeline: without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the server's list reads correctly and its links work", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 2, name: "Where I’ve been" })
    ).toBeVisible();
    await expect(page.locator(STAGE)).not.toHaveAttribute("data-mode");
    for (const name of ["July 2026", "October 2026", "Now"]) {
      await expect(page.getByRole("heading", { name })).toBeAttached();
    }
    // every month's projects are in the page, each linking to its page
    const links = await page
      .locator("#timeline-2026-07 li a")
      .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
    expect(links.length).toBeGreaterThan(3);
    for (const href of links) expect(href).toMatch(/^\/projects\//);
  });
});

test.describe("timeline: voice", () => {
  test("speaks as I, never we or our", async ({ page }) => {
    await open(page, 1440, 900, "/?qa=freeze");
    const text = await page.locator("#timeline").innerText();
    expect(text).not.toMatch(/\b(we|our|ours|us)\b/i);
    expect(text).toMatch(/\bI built\b/);
  });
});

test.describe("screenshots (qa/phase-4/task-14)", () => {
  test("captures the pin at 1440, 768 and 390 (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(300_000);
    const dir = "qa/phase-4/task-14";
    for (const [width, height, label] of [
      [1440, 900, "1440"],
      [768, 1024, "768"],
    ] as const) {
      await open(page, width, height);
      await waitForTrack(page);
      for (const [name, share] of [
        ["1-start", 0],
        ["2-quarter", 0.25],
        ["3-mid", 0.5],
        ["4-three-quarters", 0.75],
        ["5-end", 1],
      ] as const) {
        await scrollPin(page, share);
        await page.screenshot({ path: `${dir}/${label}-${name}.png` });
      }
    }

    // phone: the list, with a sticky header mid-way
    await open(page, 390, 844);
    await waitForEngine(page);
    const { start, section } = await pinGeometry(page);
    let n = 1;
    for (let y = start; y < start + section; y += 1000) {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${dir}/390-${n}-list.png` });
      n += 1;
    }

    // the reduced-motion list on a wide screen
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, 1440, 900);
    await page.waitForTimeout(1200);
    await page.locator("#timeline").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/1440-reduced.png` });
  });
});
