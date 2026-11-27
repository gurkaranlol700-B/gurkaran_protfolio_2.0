import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { CODES, type Code } from "../src/lib/codes";
import { buildContent, byCode, flagships } from "../src/lib/content-core";

// WORKS '26: the home ring -> drum (#works) and the /work archive drum
// (master plan section 6 scene 5, section 8). Playwright serves out/ with
// the production headers: build first with `npm run build`.

function loadContent() {
  const dir = path.join(process.cwd(), "content", "projects");
  const projectFiles = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((filename) => ({
      filename,
      raw: readFileSync(path.join(dir, filename), "utf8"),
    }));
  const githubJson: unknown = JSON.parse(
    readFileSync(
      path.join(process.cwd(), "content", "github.generated.json"),
      "utf8"
    )
  );
  return buildContent({ projectFiles, githubJson });
}

const projects = loadContent().public;
const flagshipList = flagships(projects);
const N = projects.length;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function open(page: Page, route: string, width = 1440, height = 900) {
  // a returning visitor: the cinematic intro (first visit to /) holds the
  // scroll for about 6 s and is not what these specs are about
  await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
  await page.setViewportSize({ width, height });
  const response = await page.goto(route);
  expect(response?.status(), route).toBe(200);
  await page.evaluate(() => document.fonts.ready);
}

async function waitForEngine(page: Page) {
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("lenis")
  );
}

const status = (scope: Locator) => scope.locator('[role="status"]');
const faces = (scope: Locator) => scope.locator("[data-face-index]");
const face = (scope: Locator, index: number) =>
  scope.locator(`[data-face-index="${index}"]`);

/** Every rendered face: [index, visibility, inert, opacity]. */
function faceStates(scope: Locator) {
  return scope
    .locator("[data-face-index]")
    .evaluateAll((els) =>
      els.map((el) => [
        Number((el as HTMLElement).dataset.faceIndex),
        getComputedStyle(el).visibility,
        (el as HTMLElement).inert,
        Number(getComputedStyle(el).opacity),
      ])
    ) as Promise<[number, string, boolean, number][]>;
}

/** The preserve-3d parent must carry nothing that flattens it in Safari. */
async function expectSafariSafeAssembly(scope: Locator) {
  const style = await scope.locator("[data-drum-assembly]").evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      transformStyle: s.transformStyle,
      opacity: s.opacity,
      overflow: s.overflow,
      clipPath: s.clipPath,
      filter: s.filter,
    };
  });
  expect(style).toEqual({
    transformStyle: "preserve-3d",
    opacity: "1",
    overflow: "visible",
    clipPath: "none",
    filter: "none",
  });
}

/** Faces are either shown and live, or hidden AND inert: never half. */
async function expectFacingRules(scope: Locator) {
  for (const [index, visibility, inert, opacity] of await faceStates(scope)) {
    if (visibility === "hidden") {
      expect(inert, `face ${index} hidden but not inert`).toBe(true);
    } else {
      expect(inert, `face ${index} shown but inert`).toBe(false);
      expect(opacity, `face ${index}`).toBeGreaterThan(0);
    }
  }
}

/**
 * Click the card `offset` places from the front, by where the drum puts it:
 * the front card sits at the viewport's centre, a 60 deg neighbour about
 * 0.74 card heights above (-1: below). Not locator.click(): that scrolls
 * the element "into view" first (which turns the pinned home drum under the
 * pointer), and WebKit reports wrong boxes for preserve-3d children.
 */
async function clickCard(page: Page, scope: Locator, offset: number) {
  const viewport = (await scope.locator("[data-drum-viewport]").boundingBox())!;
  const h = await scope
    .locator("[data-face-index]")
    .first()
    .evaluate((el: HTMLElement) => el.offsetHeight);
  await page.mouse.click(
    viewport.x + viewport.width / 2,
    viewport.y + viewport.height / 2 - offset * 0.74 * h
  );
}

/*
 * Playwright's WebKit on Windows (WinCairo) does not render CSS perspective
 * or preserve-3d (a bare `perspective` + `rotateX` page renders flat there
 * too), so its hit-testing of drum faces says nothing about Safari's. In
 * WebKit the clicks go to the face elements themselves; Chromium clicks by
 * position like a person.
 */
async function clickNeighbour(
  page: Page,
  browserName: string,
  scope: Locator,
  index: number
) {
  if (browserName === "chromium") await clickCard(page, scope, 1);
  else await face(scope, index).dispatchEvent("click");
}

/** Open the (settled) front card: a click in Chromium, Enter in WebKit. */
async function openFront(
  page: Page,
  browserName: string,
  scope: Locator,
  index: number
) {
  if (browserName === "chromium") {
    await clickCard(page, scope, 0);
    return;
  }
  await face(scope, index).focus();
  await page.keyboard.press("Enter");
}

/**
 * A pointer drag dispatched inside the page with exact timing (automation
 * round-trips, slow in WebKit, would otherwise read as a hold before the
 * release): down at (x, y), a move to each y offset every `gapMs`, then up
 * at once.
 */
async function quickDrag(
  page: Page,
  target: Locator,
  x: number,
  y: number,
  offsets: number[],
  gapMs: number
) {
  await target.evaluate(
    async (el, { x, y, offsets, gapMs }) => {
      const fire = (type: string, clientY: number) =>
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 99,
            pointerType: "mouse",
            isPrimary: true,
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            clientX: x,
            clientY,
          })
        );
      const wait = (ms: number) => {
        const end = performance.now() + ms;
        while (performance.now() < end) {
          // busy-wait: timers are too coarse for a flick
        }
      };
      fire("pointerdown", y);
      for (const dy of offsets) {
        wait(gapMs);
        fire("pointermove", y + dy);
      }
      fire("pointerup", y + offsets[offsets.length - 1]);
    },
    { x, y, offsets, gapMs }
  );
}

/* --- home ------------------------------------------------------------------ */

const works = (page: Page) => page.locator("#works");
const stage = (page: Page) => page.locator("[data-works-stage]");

/** The pinned stage, its pin start (px) and one segment's length (px). */
async function pinGeometry(page: Page) {
  return page.evaluate(() => {
    const section = document.getElementById("works")!;
    const top = section.getBoundingClientRect().top + window.scrollY;
    return { top, segment: window.innerHeight * 0.5 };
  });
}

/** Jump (no smoothing) to the middle of segment `s` of the home pin. */
async function toSegment(page: Page, s: number) {
  // Other pins above (About) can still be re-measuring and move this one, so
  // a single jump may land short: repeat until the page really sits in the
  // middle of segment s under the section's current position.
  await expect
    .poll(async () => {
      const first = await pinGeometry(page);
      await page.evaluate(
        (y) => window.scrollTo(0, y),
        first.top + (s + 0.5) * first.segment
      );
      await page.waitForTimeout(60);
      const now = await pinGeometry(page);
      const y = await page.evaluate(() => window.scrollY);
      return Math.abs(y - (now.top + (s + 0.5) * now.segment)) < 2;
    })
    .toBe(true);
}

async function openHomeStage(page: Page, width = 1440, height = 900) {
  await open(page, "/", width, height);
  await waitForEngine(page);
  await expect(stage(page)).toBeAttached();
  // The pin has measured and added its spacing (the section grows from one
  // screen to 4.5): until then a jump to "segment s" lands in the wrong place.
  await page.waitForFunction(
    () =>
      document.getElementById("works")!.offsetHeight >=
      window.innerHeight * 4.5 - 2
  );
}

test.describe("home: WORKS '26 ring -> drum", () => {
  test("pins a hex ring that folds into a drum, one card per 50svh", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openHomeStage(page);
    const scene = works(page);
    await expect(scene).toHaveAttribute("data-scene", "light");
    await expect(faces(scene)).toHaveCount(6);
    await expectSafariSafeAssembly(scene);

    // the pin: 50svh of ring + 6 x 50svh
    const height = await scene.evaluate((el: HTMLElement) => el.offsetHeight);
    expect(height).toBeGreaterThanOrEqual(900 * 4.5 - 2);

    await toSegment(page, 0);
    await expect(stage(page)).toHaveAttribute("data-state", "ring");
    await expect(
      scene.getByRole("heading", { level: 2, name: "Works ’26" })
    ).toBeVisible();
    // every ring face faces the viewer
    for (const [, visibility, inert] of await faceStates(scene)) {
      expect(visibility).toBe("visible");
      expect(inert).toBe(false);
    }

    for (let s = 1; s <= 6; s++) {
      await toSegment(page, s);
      const index = s - 1;
      await expect(stage(page)).toHaveAttribute("data-state", "drum");
      await expect(status(scene)).toHaveText(
        `Project ${s} of 6: ${flagshipList[index].title}`
      );
      await expect(face(scene, index)).toHaveAttribute("data-front", "");
      await expect(scene.locator('button[aria-current="true"]')).toContainText(
        flagshipList[index].title
      );
      await expectFacingRules(scene);
    }

    // six cards on a 60 deg drum: the front card and one each side face
    // the viewer; the other three are hidden and inert (Safari hit-tests
    // back faces otherwise)
    await toSegment(page, 3);
    await expect(face(scene, 2)).toHaveAttribute("data-front", "");
    const hidden = (await faceStates(scene))
      .filter(([, visibility]) => visibility === "hidden")
      .map(([index]) => index);
    expect(hidden.sort()).toEqual([0, 4, 5]);
    await expectSafariSafeAssembly(scene);

    // scrolling back up unfolds the ring
    await toSegment(page, 0);
    await expect(stage(page)).toHaveAttribute("data-state", "ring");
    expect(errors).toEqual([]);
  });

  test("pin budget and pin ancestors: 50 + 6 x 50svh, nothing that breaks position: fixed", async ({
    page,
  }) => {
    await openHomeStage(page);
    // the section is the stage (100svh) plus the pin's 50 + 6 x 50svh
    const height = await works(page).evaluate(
      (el: HTMLElement) => el.offsetHeight
    );
    expect(height).toBeGreaterThanOrEqual(900 * 4.5 - 2);
    expect(height).toBeLessThanOrEqual(900 * 4.5 + 2);

    // while pinned the stage is fixed; every ancestor up to <html> is free
    // of transform, filter, contain, perspective and will-change (each of
    // them would make the pinned box scroll away with it)
    await toSegment(page, 2);
    // (the fold is a gsap tween: on a saturated machine gsap's lag smoothing
    // stretches it far past its 0.55 s)
    await expect(stage(page)).toHaveAttribute("data-state", "drum", {
      timeout: 20_000,
    });
    expect(
      await stage(page).evaluate((el) => getComputedStyle(el).position)
    ).toBe("fixed");
    const offenders = await stage(page).evaluate((el) => {
      const bad: string[] = [];
      for (let n = el.parentElement; n; n = n.parentElement) {
        const s = getComputedStyle(n);
        const label = `${n.tagName.toLowerCase()}${n.id ? "#" + n.id : ""}`;
        const checks: [string, string, string][] = [
          ["transform", s.transform, "none"],
          ["translate", s.translate, "none"],
          ["rotate", s.rotate, "none"],
          ["scale", s.scale, "none"],
          ["filter", s.filter, "none"],
          ["backdrop-filter", s.backdropFilter, "none"],
          ["perspective", s.perspective, "none"],
          ["contain", s.contain, "none"],
          ["will-change", s.willChange, "auto"],
        ];
        for (const [name, value, ok] of checks) {
          if (value !== ok) bad.push(`${label} ${name}: ${value}`);
        }
      }
      return bad;
    });
    expect(offenders).toEqual([]);
  });

  test("keys: up/down from a card step the drum (and the scroll)", async ({
    page,
  }) => {
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 1);
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
    await face(scene, 0).focus();

    await page.keyboard.press("ArrowDown");
    await expect(status(scene)).toHaveText(
      `Project 2 of 6: ${flagshipList[1].title}`
    );
    await page.keyboard.press("ArrowDown");
    await expect(status(scene)).toHaveText(/^Project 3 of 6/);
    await page.keyboard.press("ArrowUp");
    await expect(status(scene)).toHaveText(/^Project 2 of 6/);
    // the scroll followed: the pin's progress is in segment 2
    const { top, segment } = await pinGeometry(page);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(top + 2 * segment);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeLessThan(top + 3 * segment);
  });

  test("keys within one frame: the scroll and the drum both end where the LAST key said", async ({
    page,
  }) => {
    // Lenis ignores a scrollTo whose target equals its (not yet advanced)
    // target and leaves the previous animation running, so a reversal inside
    // one frame (a slow or loaded browser, a key repeat) used to leave the
    // page scrolled to the first key's card with the drum on the second's.
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 1);
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
    const { top, segment } = await pinGeometry(page);
    await face(scene, 0).evaluate((el: HTMLElement) => {
      el.focus();
      for (const key of ["ArrowDown", "ArrowUp"]) {
        el.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
        );
      }
    });
    // net: 1 -> 2 -> back to 1: card 1, segment 1
    await page.waitForTimeout(1600);
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
    await expect(face(scene, 0)).toHaveAttribute("data-front", "");
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBeGreaterThan(top + segment);
    expect(y).toBeLessThan(top + 2 * segment);
    // and it stays there: nothing is still in flight
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
  });

  test("leaving mid-scroll: a scroll still in flight touches nothing after the scene is gone", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 1);
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
    // start a scroll, then leave for /work before it completes
    await face(scene, 0).evaluate((el: HTMLElement) => {
      el.focus();
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "ArrowDown",
          bubbles: true,
          cancelable: true,
        })
      );
    });
    await scene.getByRole("link", { name: "Open archive" }).click();
    await expect(page).toHaveURL(/\/work\/$/);
    await expect(archive(page)).toBeVisible();
    // past the old scroll's end and the 1.5 s settle timer
    await page.waitForTimeout(1800);
    expect(await page.locator("[data-works-stage]").count()).toBe(0);
    expect(errors).toEqual([]);
  });

  test("drag: turns under the pointer and snaps; a pull folds the ring", async ({
    page,
  }) => {
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 0);
    await expect(stage(page)).toHaveAttribute("data-state", "ring");

    // a pull down on the ring folds it into the drum
    await page.mouse.move(720, 300);
    await page.mouse.down();
    await page.mouse.move(720, 420, { steps: 8 });
    await page.mouse.up();
    await expect(stage(page)).toHaveAttribute("data-state", "drum");
    await expect(status(scene)).toHaveText(/^Project 1 of 6/);
    await expect(face(scene, 0)).toHaveAttribute("data-front", "");

    // a slow drag of about two cards, held still before release: no flick
    const stepPx = await face(scene, 0).evaluate((el: HTMLElement) =>
      Math.max(60, Math.round(el.offsetHeight * 0.55))
    );
    await page.mouse.move(720, 250);
    await page.mouse.down();
    await page.mouse.move(720, 250 + stepPx * 2.2, { steps: 20 });
    await page.waitForTimeout(600); // held still: release velocity is sampled over the last 100 ms
    await page.mouse.up();
    await expect(status(scene)).toHaveText(
      `Project 3 of 6: ${flagshipList[2].title}`
    );
  });

  test("a neighbour turns to the front; the front card opens its page", async ({
    page,
    browserName,
  }) => {
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 1);
    await expect(face(scene, 0)).toHaveAttribute("data-front", "");

    await clickNeighbour(page, browserName, scene, 1);
    await expect(status(scene)).toHaveText(/^Project 2 of 6/);
    await expect(face(scene, 1)).toHaveAttribute("data-front", "");
    expect(new URL(page.url()).pathname).toBe("/");

    await openFront(page, browserName, scene, 1);
    await expect(page).toHaveURL(
      new RegExp(`/projects/${flagshipList[1].slug}/$`)
    );
  });

  test("the index list turns the drum; OPEN ARCHIVE goes to /work", async ({
    page,
  }) => {
    await openHomeStage(page);
    const scene = works(page);
    await toSegment(page, 1);
    await scene
      .getByRole("button", { name: new RegExp(flagshipList[4].title) })
      .click();
    await expect(status(scene)).toHaveText(/^Project 5 of 6/);

    const archive = scene.getByRole("link", { name: "Open archive" });
    await expect(archive).toHaveAttribute("href", "/work/");
    await archive.click();
    await expect(page).toHaveURL(/\/work\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Work");
  });

  test("phone: stacked flagship cards with sticky names, no pin", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, "/", 390, 844);
    await waitForEngine(page);
    const scene = works(page);
    await expect(scene.locator("[data-works-stage]")).toHaveCount(0);
    await expect(scene.locator("[data-works-mode=list]")).toBeVisible();

    const names = scene.locator("[data-flagship-name]");
    await expect(names).toHaveText(flagshipList.map((p) => p.title));
    expect(
      await names.evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).position)
      )
    ).toEqual(flagshipList.map(() => "sticky"));

    // a name sticks at the top (its paper band under the nav) while its
    // card scrolls past
    const second = scene.locator("[data-flagship]").nth(1);
    await second.evaluate((el) => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, top + 120);
    });
    await expect
      .poll(() =>
        second
          .locator("[data-flagship-name]")
          .evaluate((el) => Math.round(el.getBoundingClientRect().top))
      )
      .toBe(0);

    await expect(
      scene.getByRole("link", { name: "Open archive" })
    ).toHaveAttribute("href", "/work/");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test.describe("touch tablet (820 x 1180)", () => {
    test.use({ hasTouch: true });

    test("the drum leaves a finger to the page: pan-y, and touch pointers never drag it", async ({
      page,
    }) => {
      await openHomeStage(page, 820, 1180);
      const scene = works(page);
      await toSegment(page, 0);
      await expect(stage(page)).toHaveAttribute("data-state", "ring");
      const viewport = scene.locator("[data-drum-viewport]");
      // a finger may scroll vertically over the whole stage: no touch-action: none
      expect(
        await viewport.evaluate((el) => getComputedStyle(el).touchAction)
      ).toBe("pan-y");

      // touch pointers (a swipe that the page scrolls) do nothing to the
      // drum: a pull down used to fold the ring, a pull up used to be eaten
      const moved = await viewport.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2;
        const y = box.top + box.height * 0.4;
        const fire = (type: string, clientY: number) => {
          const event = new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 7,
            pointerType: "touch",
            isPrimary: true,
            clientX: x,
            clientY,
          });
          el.dispatchEvent(event);
          return event.defaultPrevented;
        };
        fire("pointerdown", y);
        const prevented = [
          fire("pointermove", y + 60),
          fire("pointermove", y + 120),
        ];
        fire("pointerup", y + 120);
        return prevented;
      });
      expect(moved).toEqual([false, false]);
      await page.waitForTimeout(300);
      await expect(stage(page)).toHaveAttribute("data-state", "ring");
    });

    test("a finger scrolls into, through and out of the pin, in both directions", async ({
      page,
      browserName,
    }) => {
      test.skip(
        browserName !== "chromium",
        "needs CDP touch input (Chromium only)"
      );
      test.setTimeout(120_000);
      await openHomeStage(page, 820, 1180);
      const scene = works(page);
      const cdp = await page.context().newCDPSession(page);
      /**
       * One finger swipe through Chromium's real input pipeline (so
       * touch-action is honoured): a negative distance scrolls down.
       */
      const swipe = async (dy: number) => {
        const x = 410;
        const from = dy < 0 ? 1000 : 200;
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y: from }],
        });
        for (let i = 1; i <= 12; i++) {
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: from + (dy * i) / 12 }],
          });
          await page.waitForTimeout(16);
        }
        await cdp.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
        await page.waitForTimeout(150);
      };
      const scrollY = () => page.evaluate(() => window.scrollY);
      const { top } = await pinGeometry(page);
      const pinEnd = top + 3.5 * 1180;

      // down: from the top of the page, through the pin, out the other side
      await page.evaluate((y) => window.scrollTo(0, y), top - 600);
      const seen = new Set<string>();
      let last = await scrollY();
      for (let i = 0; i < 60 && last < pinEnd + 300; i++) {
        await swipe(-600);
        const now = await scrollY();
        // every swipe moves the page: a finger is never stuck in the pin
        expect(now, `swipe ${i} at ${last}`).toBeGreaterThan(last + 50);
        last = now;
        const text = await status(scene).textContent();
        if (text) seen.add(text.slice(0, 9));
        if (now > top + 1180 && now < pinEnd) {
          // inside the pin the stage is held on screen
          const box = (await stage(page).boundingBox())!;
          expect(Math.abs(box.y)).toBeLessThan(2);
        }
      }
      expect(last).toBeGreaterThanOrEqual(pinEnd);
      // the thresholds turned the drum on the way through
      expect(seen.size).toBeGreaterThan(2);

      // and back up, out of the top of the pin
      for (let i = 0; i < 60 && last > top - 300; i++) {
        await swipe(600);
        const now = await scrollY();
        expect(now, `swipe up ${i} at ${last}`).toBeLessThan(last - 50);
        last = now;
      }
      expect(last).toBeLessThanOrEqual(top);
      await expect(stage(page)).toHaveAttribute("data-state", "ring");
    });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the static list, no drum", async ({ page }) => {
      await open(page, "/");
      await page.waitForTimeout(1200); // past the engine's load window
      const scene = works(page);
      await expect(scene.locator("[data-works-stage]")).toHaveCount(0);
      await expect(scene.locator("[data-flagship-name]")).toHaveText(
        flagshipList.map((p) => p.title)
      );
      await expect(
        scene.getByRole("heading", { level: 2, name: "Works ’26" })
      ).toBeVisible();
      await expect(
        scene.getByRole("link", { name: "Open archive" })
      ).toBeVisible();
    });
  });

  test("?qa=freeze: the static list, no pin, native scroll", async ({
    page,
  }) => {
    await open(page, "/?qa=freeze");
    await page.waitForTimeout(1200);
    const scene = works(page);
    await expect(scene.locator("[data-works-stage]")).toHaveCount(0);
    await expect(scene.locator("[data-works-mode=list]")).toBeVisible();
    await expect(scene.locator("[data-flagship-name]")).toHaveText(
      flagshipList.map((p) => p.title)
    );
    expect(
      await scene.evaluate((el: HTMLElement) => el.offsetHeight)
    ).toBeLessThan(900 * 4.5 - 2);
    await expect(page.locator("html")).not.toHaveClass(/lenis/);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the server-rendered list links every flagship and the archive", async ({
      page,
    }) => {
      await open(page, "/");
      const scene = works(page);
      const links = scene.locator("[data-flagship-name] a");
      await expect(links).toHaveText(flagshipList.map((p) => p.title));
      expect(
        await links.evaluateAll((els) =>
          els.map((el) => el.getAttribute("href"))
        )
      ).toEqual(flagshipList.map((p) => `/projects/${p.slug}/`));
      await expect(
        scene.getByRole("link", { name: "Open archive" })
      ).toHaveAttribute("href", "/work/");
    });
  });
});

/* --- /work ----------------------------------------------------------------- */

const archive = (page: Page) => page.locator("[data-archive-stage]");
const indexParam = (page: Page) => new URL(page.url()).searchParams.get("i");

async function openArchive(
  page: Page,
  route = "/work/",
  width = 1440,
  height = 900
) {
  await open(page, route, width, height);
  await expect(archive(page)).toBeVisible();
  // the drum holds the page's scroll
  await expect(page.locator("html")).toHaveClass(/lenis-stopped/);
}

test.describe("/work: the archive drum", () => {
  test("is the default view and the page: list hidden, scroll held", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openArchive(page);
    const drum = archive(page);
    await expect(drum).toHaveAttribute("aria-label", "All projects");
    await expect(page.locator("[data-archive-list]")).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Drum", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    // 17 cards: a fixed 30 deg step and only the front +-3 rendered
    expect(N).toBeGreaterThan(12);
    await expect(faces(drum)).toHaveCount(7);
    await expect(drum.locator("[data-drum-counter]")).toHaveText(
      `01 / ${String(N).padStart(2, "0")}`
    );
    await expectSafariSafeAssembly(drum);
    await expectFacingRules(drum);
    // the cards at +-90 deg (3 steps away) are edge-on: hidden and inert
    const hidden = (await faceStates(drum))
      .filter(([, visibility]) => visibility === "hidden")
      .map(([index]) => index)
      .sort((a, b) => a - b);
    expect(hidden).toEqual([3, N - 3].sort((a, b) => a - b));

    // the wheel turns the drum, never the page
    await page.mouse.move(720, 500);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("keys: up/down, PgUp/PgDn, Home/End; ?i= and aria-live follow", async ({
    page,
  }) => {
    await openArchive(page);
    const drum = archive(page);
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => indexParam(page)).toBe("2");
    await expect(status(drum)).toHaveText(
      `Project 2 of ${N}: ${projects[1].title}`
    );
    await expect(drum.locator('button[aria-current="true"]')).toContainText(
      projects[1].title
    );

    await page.keyboard.press("End");
    await expect.poll(() => indexParam(page)).toBe(String(N));
    // 17 >= N': it wraps
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => indexParam(page)).toBe("1");
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => indexParam(page)).toBe(String(N));
    await page.keyboard.press("Home");
    await expect.poll(() => indexParam(page)).toBe("1");
    await page.keyboard.press("PageDown");
    await expect.poll(() => indexParam(page)).toBe("4");
    await expect(status(drum)).toHaveText(
      `Project 4 of ${N}: ${projects[3].title}`
    );
    await page.keyboard.press("PageUp");
    await expect.poll(() => indexParam(page)).toBe("1");
    await expect(page.locator("[data-face-index][data-front]")).toHaveAttribute(
      "data-face-index",
      "0"
    );
  });

  test("wheel: one step per gesture, re-armed after 150 ms of quiet", async ({
    page,
  }) => {
    await openArchive(page);
    await page.mouse.move(720, 520);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => indexParam(page)).toBe("2");
    // inertia: a stream of events 16 ms apart (dispatched in the page, so
    // the gaps are exact) does nothing more, however long it runs
    await page.waitForTimeout(300);
    await page.locator("main").evaluate((el) => {
      const fire = () =>
        el.dispatchEvent(
          new WheelEvent("wheel", {
            deltaY: 40,
            bubbles: true,
            cancelable: true,
          })
        );
      const start = performance.now();
      fire();
      let last = start;
      while (performance.now() - start < 600) {
        if (performance.now() - last >= 16) {
          last = performance.now();
          fire();
        }
      }
    });
    await page.waitForTimeout(300);
    expect(indexParam(page)).toBe("3");
    // after a quiet gap, the next notch steps again, either way
    await page.mouse.wheel(0, 100);
    await expect.poll(() => indexParam(page)).toBe("4");
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, -100);
    await expect.poll(() => indexParam(page)).toBe("3");
    // a small delta waits for 60 px
    await page.waitForTimeout(300);
    await page.mouse.wheel(0, 30);
    await page.waitForTimeout(300);
    expect(indexParam(page)).toBe("3");
  });

  test("drag: turns under the pointer, snaps, and a flick carries on", async ({
    page,
  }) => {
    await openArchive(page);
    const drum = archive(page);
    const stepPx = await face(drum, 0).evaluate((el: HTMLElement) =>
      Math.max(60, Math.round(el.offsetHeight * 0.55))
    );
    const box = (await drum.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.3;

    // slow, held still before release: settles on the nearest card
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + stepPx * 2.2, { steps: 24 });
    await page.waitForTimeout(600); // held still: release velocity is sampled over the last 100 ms
    await page.mouse.up();
    await expect.poll(() => indexParam(page)).toBe("3");
    await expect(status(drum)).toHaveText(/^Project 3 of /);

    // a short fast flick up (well under half a card) still moves back at
    // least one card, and at most three (MAX_CARRY); 17 cards wrap
    await page.waitForTimeout(700);
    const offsets = [1, 2, 3, 4].map((i) => -stepPx * 0.1 * i);
    await quickDrag(
      page,
      drum.locator("[data-drum-viewport]"),
      x,
      y,
      offsets,
      12
    );
    await expect
      .poll(() => indexParam(page))
      .toMatch(new RegExp(`^(2|1|${N})$`));
  });

  test("?i= opens on that card", async ({ page }) => {
    await openArchive(page, "/work/?i=5");
    const drum = archive(page);
    await expect(drum.locator("[data-drum-counter]")).toHaveText(
      `05 / ${String(N).padStart(2, "0")}`
    );
    await expect(page.locator("[data-face-index][data-front]")).toHaveAttribute(
      "data-face-index",
      "4"
    );
    await expect(drum.locator('button[aria-current="true"]')).toContainText(
      projects[4].title
    );
  });

  test("a neighbour turns to the front; the front card opens", async ({
    page,
    browserName,
  }) => {
    await openArchive(page);
    const drum = archive(page);
    await clickNeighbour(page, browserName, drum, 1);
    await expect.poll(() => indexParam(page)).toBe("2");
    await expect(face(drum, 1)).toHaveAttribute("data-front", "");
    await openFront(page, browserName, drum, 1);
    await expect(page).toHaveURL(new RegExp(`/projects/${projects[1].slug}/$`));
  });

  test("a code page with fewer than six cards clamps at both ends", async ({
    page,
  }) => {
    const code = CODES.find((c) => byCode(projects, c as Code).length < 6)!;
    const count = byCode(projects, code as Code).length;
    await openArchive(page, `/work/${code}/`);
    const drum = archive(page);
    await expect(faces(drum)).toHaveCount(count);
    await page.keyboard.press("ArrowUp");
    await page.waitForTimeout(300);
    expect(indexParam(page)).toBeNull(); // no move, nothing written
    await page.keyboard.press("End");
    await expect.poll(() => indexParam(page)).toBe(String(count));
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(300);
    expect(indexParam(page)).toBe(String(count));
    await expectFacingRules(drum);
    await expectSafariSafeAssembly(drum);
  });

  test("the List toggle swaps to the list and back, keeping the card", async ({
    page,
  }) => {
    await openArchive(page, "/work/?i=3");
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(archive(page)).toHaveCount(0);
    await expect(page.locator("[data-archive-list]")).toBeVisible();
    await expect(page.locator("html")).not.toHaveClass(/lenis-stopped/);
    await expect(
      page.getByRole("button", { name: "List", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    // the list scrolls the page again
    await page.mouse.move(720, 600);
    await page.mouse.wheel(0, 600);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(100);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("button", { name: "Drum", exact: true }).click();
    await expect(archive(page)).toBeVisible();
    await expect(archive(page).locator("[data-drum-counter]")).toHaveText(
      /^03 \//
    );
  });

  test("phone: a swipe drum plus the List toggle", async ({ page }) => {
    const errors = collectErrors(page);
    await openArchive(page, "/work/", 390, 844);
    const drum = archive(page);
    await expect(
      page.getByRole("button", { name: "List", exact: true })
    ).toBeVisible();
    const box = (await drum.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    // a vertical swipe on the drum turns it
    const stepPx = await face(drum, 0).evaluate((el: HTMLElement) =>
      Math.max(60, Math.round(el.offsetHeight * 0.55))
    );
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.35;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + stepPx * 1.2, { steps: 16 });
    await page.waitForTimeout(600); // held still: release velocity is sampled over the last 100 ms
    await page.mouse.up();
    await expect.poll(() => indexParam(page)).toBe("2");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });

  test("?qa=freeze: the list is the default, the toggle is offered, the page scrolls natively", async ({
    page,
  }) => {
    await open(page, "/work/?qa=freeze");
    await page.waitForTimeout(1200);
    await expect(archive(page)).toHaveCount(0);
    await expect(page.locator("[data-archive-list]")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "List", exact: true })
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "Drum", exact: true })
    ).toBeVisible();
    await expect(
      page.locator("main ol").first().locator("article")
    ).toHaveCount(N);
    await page.mouse.move(720, 600);
    await page.mouse.wheel(0, 600);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(100);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("the server-rendered list is the page: every project, no drum, no toggle", async ({
      page,
    }) => {
      await open(page, "/work/");
      await expect(page.locator("[data-archive-list]")).toBeVisible();
      await expect(archive(page)).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "List", exact: true })
      ).toHaveCount(0);
      const links = page.locator("main ol").first().locator("article a");
      expect(await links.count()).toBeGreaterThanOrEqual(N);
      // the document is taller than the screen: the browser scrolls it
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight - window.innerHeight
        )
      ).toBeGreaterThan(200);
    });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the list is the default; the Drum toggle is offered and steps instantly", async ({
      page,
    }) => {
      await open(page, "/work/");
      await page.waitForTimeout(1200); // past the engine's load window
      await expect(archive(page)).toHaveCount(0);
      await expect(page.locator("[data-archive-list]")).toBeVisible();
      const toggleList = page.getByRole("button", {
        name: "List",
        exact: true,
      });
      await expect(toggleList).toHaveAttribute("aria-pressed", "true");

      await page.getByRole("button", { name: "Drum", exact: true }).click();
      const drum = archive(page);
      await expect(drum).toBeVisible();
      await expect(drum).toHaveAttribute("data-still", "");
      await expect(page.locator("[data-archive-list]")).toBeHidden();
      // no engine: nothing holds the page's scroll
      await expect(page.locator("html")).not.toHaveClass(/lenis/);
      await expectSafariSafeAssembly(drum);
      await expectFacingRules(drum);

      // no animation: the CSS roll is instant, and a key press has the new
      // front card in place within the same task (a tween would take
      // 0.55 s to settle it)
      expect(
        await drum
          .locator('[class*="roll"]')
          .first()
          .evaluate((el) => getComputedStyle(el).animationDuration)
      ).toBe("0s");
      const frontNow = await face(drum, 0).evaluate((el: HTMLElement) => {
        el.focus();
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "ArrowDown",
            bubbles: true,
            cancelable: true,
          })
        );
        return document
          .querySelector("[data-face-index='1']")!
          .hasAttribute("data-front");
      });
      expect(frontNow).toBe(true);
      await expect.poll(() => indexParam(page)).toBe("2");
      await expect(status(drum)).toHaveText(
        `Project 2 of ${N}: ${projects[1].title}`
      );

      // clicking an index row turns it too; End goes to the last card
      await drum
        .getByRole("button", { name: new RegExp(projects[4].title) })
        .click();
      await expect.poll(() => indexParam(page)).toBe("5");
      await face(drum, 4).focus();
      await page.keyboard.press("End");
      await expect.poll(() => indexParam(page)).toBe(String(N));

      // the wheel is the page's, not the drum's
      await page.mouse.move(720, 500);
      await page.mouse.wheel(0, 600);
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeGreaterThan(100);
      expect(indexParam(page)).toBe(String(N));

      await toggleList.click();
      await expect(archive(page)).toHaveCount(0);
      await expect(page.locator("[data-archive-list]")).toBeVisible();
    });
  });
});

/* --- screenshots ------------------------------------------------------------ */

test.describe("screenshots (qa/phase-4/task-16)", () => {
  test("home ring, mid-fold and drum; /work drum and list (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(180_000);
    const dir = "qa/phase-4/task-16";
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ] as const) {
      await open(page, "/", width, height);
      await waitForEngine(page);
      const pinned = (await stage(page).count()) > 0;
      if (pinned) {
        await toSegment(page, 0);
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${dir}/home-${width}-1-ring.png` });
        await toSegment(page, 1);
        await page.waitForTimeout(180);
        await page.screenshot({ path: `${dir}/home-${width}-2-midfold.png` });
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${dir}/home-${width}-3-drum.png` });
        await toSegment(page, 3);
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${dir}/home-${width}-4-turning.png` });
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${dir}/home-${width}-5-drum3.png` });
        await toSegment(page, 6);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${dir}/home-${width}-6-end.png` });
      } else {
        await works(page).scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${dir}/home-${width}-1-list.png` });
        const second = works(page).locator("[data-flagship]").nth(1);
        await second.evaluate((el: HTMLElement) =>
          window.scrollTo(
            0,
            el.getBoundingClientRect().top + window.scrollY + 160
          )
        );
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${dir}/home-${width}-2-sticky.png` });
      }

      await openArchive(page, "/work/", width, height);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${dir}/work-${width}-1-drum.png` });
      await page.keyboard.press("ArrowDown");
      await page.waitForTimeout(180);
      await page.screenshot({ path: `${dir}/work-${width}-2-turning.png` });
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${dir}/work-${width}-3-drum2.png` });
      await page.getByRole("button", { name: "List", exact: true }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/work-${width}-4-list.png` });
    }
  });
});
