import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import matter from "gray-matter";
import { buildContent } from "../src/lib/content-core";

// The trailer intro on the home page. It plays on the first home visit of a
// session (every test gets a fresh context, so a fresh session), is driven by
// CSS, and dismisses itself; JavaScript adds skip, replay and events.
// Timeline: desktop 6.2 s, phones (<768px) 4.93 s (intro.module.css).

const DESKTOP = { width: 1440, height: 900, total: 6200 };
const PHONE = { width: 390, height: 844, total: 4930 };
/** Slack for the first style resolve (~0.5 s locally) and the final frame. */
const SLACK = 900;

const ROOT = "[data-intro-root]";
const STAGE = "[data-intro-stage]";

type Probe = {
  starts: number;
  ends: { at: number; reason?: string }[];
  hiddenAt: number | null;
};

declare global {
  interface Window {
    __intro: Probe;
    __lcp: {
      at: number;
      size: number;
      tag: string;
      inH1: boolean;
      poster: boolean;
      img: string | null;
    }[];
    __cls: number;
  }
}

/** Record intro events and the moment the overlay stops showing. */
async function probe(page: Page) {
  await page.addInitScript(() => {
    const p: Probe = { starts: 0, ends: [], hiddenAt: null };
    window.__intro = p;
    window.addEventListener("intro:start", () => (p.starts += 1));
    window.addEventListener("intro:end", (e) =>
      p.ends.push({
        at: performance.now(),
        reason: (e as CustomEvent<{ reason?: string }>).detail?.reason,
      })
    );
    const watch = () => {
      const root = document.querySelector("[data-intro-root]");
      if (root) {
        const cs = getComputedStyle(root);
        const shown =
          cs.display !== "none" &&
          cs.visibility !== "hidden" &&
          !root.hasAttribute("data-skipped");
        if (!shown && p.hiddenAt === null) p.hiddenAt = performance.now();
        if (shown) p.hiddenAt = null;
      }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
}

const playing = (page: Page) =>
  page.evaluate(
    () => document.documentElement.getAttribute("data-intro") === "play"
  );

async function waitForEnd(page: Page, timeout: number) {
  await page.waitForFunction(() => window.__intro.hiddenAt !== null, null, {
    timeout,
  });
  return page.evaluate(() => window.__intro);
}

/** Titles of hidden projects, straight from the content files. */
function hiddenTitles(): string[] {
  const dir = path.join(process.cwd(), "content", "projects");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => matter(readFileSync(path.join(dir, f), "utf8")).data)
    .filter((d) => d.visibility === "hidden")
    .map((d) => String(d.title));
}

function publicCount(): number {
  const root = process.cwd();
  const dir = path.join(root, "content", "projects");
  return buildContent({
    projectFiles: readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .sort()
      .map((filename) => ({
        filename,
        raw: readFileSync(path.join(dir, filename), "utf8"),
      })),
    githubJson: JSON.parse(
      readFileSync(path.join(root, "content", "github.generated.json"), "utf8")
    ),
  }).public.length;
}

for (const view of [DESKTOP, PHONE]) {
  test(`plays on the first visit and ends by itself at ${view.width}px`, async ({
    page,
  }) => {
    await probe(page);
    await page.setViewportSize(view);
    await page.goto("/");
    expect(await playing(page)).toBe(true);
    await expect(page.locator(STAGE)).toBeVisible();
    // the hero h1 is underneath from the first frame
    await expect(page.locator("h1")).toBeVisible();

    const p = await waitForEnd(page, view.total + SLACK + 2000);
    test.info().annotations.push({
      type: `intro at ${view.width}px`,
      description: `hidden at ${Math.round(p.hiddenAt!)} ms`,
    });
    expect(p.hiddenAt!).toBeGreaterThan(view.total - 300);
    expect(p.hiddenAt!).toBeLessThanOrEqual(view.total + SLACK);
    expect(p.starts).toBe(1);
    expect(p.ends).toHaveLength(1);
    expect(p.ends[0].reason).toBe("complete");
    // taken down: the 3D mount gate sees no intro any more
    await expect.poll(() => playing(page)).toBe(false);
    await expect(page.locator(ROOT)).toBeHidden();
  });
}

test("does not replay on a second visit in the same session", async ({
  page,
}) => {
  await page.goto("/");
  expect(await playing(page)).toBe(true);
  await page.keyboard.press("Escape");
  await page.goto("/specimen/");
  await page.goto("/");
  expect(await playing(page)).toBe(false);
  await expect(page.locator(ROOT)).toBeHidden();
});

test("never plays on another page", async ({ page }) => {
  await page.goto("/specimen/");
  expect(await playing(page)).toBe(false);
  await expect(page.locator(ROOT)).toBeHidden();
});

test.describe("under reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("never shows, not even on replay", async ({ page }) => {
    await probe(page);
    await page.goto("/");
    expect(await playing(page)).toBe(false);
    await expect(page.locator(ROOT)).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event("intro:replay")));
    expect(await playing(page)).toBe(false);
    expect(await page.evaluate(() => window.__intro.starts)).toBe(0);
  });
});

test("?qa=freeze never plays it", async ({ page }) => {
  await page.goto("/?qa=freeze");
  expect(await playing(page)).toBe(false);
});

for (const [how, act] of [
  // a scroll key: keyboard scrolling is not blocked by the engine's lock,
  // so every key must end the intro
  ["a key (ArrowDown)", (page: Page) => page.keyboard.press("ArrowDown")],
  ["a click", (page: Page) => page.mouse.click(700, 450)],
  // A press skips on pointerdown, so the pill is gone before its click
  // lands (the overlay catches that click): force past the hit-target check.
  [
    "the SKIP pill",
    (page: Page) =>
      page.getByRole("button", { name: "Skip intro" }).click({ force: true }),
  ],
  // assistive tech activates a button with a bare click event
  [
    "activating SKIP without a pointer",
    (page: Page) =>
      page.getByRole("button", { name: "Skip intro" }).dispatchEvent("click"),
  ],
] as const) {
  test(`${how} skips it at once and fires intro:end`, async ({ page }) => {
    await probe(page);
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await page.waitForFunction(() => window.__intro.starts === 1);
    await page.waitForTimeout(300);
    // still playing when we act (a slow machine can hydrate late)
    expect(await playing(page)).toBe(true);
    expect(await page.evaluate(() => window.__intro.ends)).toEqual([]);
    const before = await page.evaluate(() => performance.now());
    await act(page);
    await expect(page.locator(STAGE)).toBeHidden();
    const p = await page.evaluate(() => window.__intro);
    expect(p.ends).toHaveLength(1);
    expect(p.ends[0].reason).toBe("skip");
    expect(p.ends[0].at - before).toBeLessThan(500);
    await expect.poll(() => playing(page)).toBe(false);
  });
}

for (const key of ["Space", "PageDown"]) {
  test(`${key} skips it without also scrolling past the hero`, async ({
    page,
  }) => {
    await probe(page);
    await page.setViewportSize(DESKTOP);
    await page.goto("/");
    await page.waitForFunction(() => window.__intro.starts === 1);
    await page.waitForTimeout(300);
    expect(await playing(page)).toBe(true);
    await page.keyboard.press(key);
    await expect(page.locator(STAGE)).toBeHidden();
    expect(
      (await page.evaluate(() => window.__intro.ends)).map((e) => e.reason)
    ).toEqual(["skip"]);
    // give a scroll every chance to happen (Lenis eases for ~1 s)
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    // the key is the page's again once the intro is over
    await page.keyboard.press(key);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  });
}

test("Tab skips it and still moves focus into the page", async ({ page }) => {
  await probe(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await page.waitForFunction(() => window.__intro.starts === 1);
  await page.waitForTimeout(300);
  expect(await playing(page)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(page.locator(STAGE)).toBeHidden();
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    return {
      body: el === document.body,
      inIntro: Boolean(el?.closest("[data-intro-root]")),
    };
  });
  expect(focus).toEqual({ body: false, inIntro: false });
});

test("if the app hydrates after the intro has ended, it only tidies up", async ({
  page,
}) => {
  // The head script plays it and CSS runs it to the end; the bundles arrive
  // later still (a slow network). No intro:start then: no scroll lock, no
  // "Intro playing" announcement, and the spent overlay is taken down.
  await page.route("**/_next/static/chunks/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 8000));
    await route.continue();
  });
  await probe(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/", { waitUntil: "commit" });
  const p = await waitForEnd(page, DESKTOP.total + SLACK + 2000);
  expect(p.starts).toBe(0);
  // only the controller removes the attribute: proof it has hydrated
  await expect.poll(() => playing(page), { timeout: 15_000 }).toBe(false);
  const after = await page.evaluate(() => window.__intro);
  expect(after.starts).toBe(0);
  expect(after.ends).toEqual([]);
  await expect(page.locator(`${ROOT} + [role="status"]`)).toHaveText("");
  // the wheel scrolls at once (no lock held for up to 9 s)
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, 900);
  await expect
    .poll(() => page.evaluate(() => scrollY), { timeout: 2000 })
    .toBeGreaterThan(100);
});

test("the footer's REPLAY INTRO plays it again, from the top", async ({
  page,
}) => {
  await probe(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await page.waitForFunction(() => window.__intro.starts === 1);
  await page.keyboard.press("Escape");
  await expect.poll(() => playing(page)).toBe(false);

  await page
    .getByRole("contentinfo")
    .getByRole("button", { name: "Replay intro" })
    .click();
  await expect.poll(() => playing(page)).toBe(true);
  await expect(page.locator(STAGE)).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const p = await waitForEnd(page, DESKTOP.total + SLACK + 2000);
  expect(p.starts).toBe(2);
  expect(p.ends.map((e) => e.reason)).toEqual(["skip", "complete"]);
});

test("the coral dot lands on the nav logo's dot", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  // When the doors open, finish the dot's flight at once and measure it.
  await page.addInitScript(() => {
    window.addEventListener(
      "animationstart",
      (event) => {
        const door = event.target as Element;
        const w = window as unknown as {
          __landing?: unknown;
          __probed?: boolean;
        };
        if (
          door.getAttribute?.("data-intro-door") !== "left" ||
          (event as AnimationEvent).pseudoElement ||
          w.__probed
        )
          return;
        w.__probed = true;
        setTimeout(() => {
          const dot = document.querySelector<HTMLElement>("[data-intro-dot]")!;
          const flight = dot
            .getAnimations()
            .find((a) => !("animationName" in a));
          flight?.finish();
          const a = dot.getBoundingClientRect();
          const b = document
            .querySelector("[data-logo-dot]")!
            .getBoundingClientRect();
          (window as unknown as { __landing: unknown }).__landing = {
            flew: Boolean(flight),
            dx: a.x + a.width / 2 - (b.x + b.width / 2),
            dy: a.y + a.height / 2 - (b.y + b.height / 2),
            dw: a.width - b.width,
          };
        }, 0);
      },
      true
    );
  });
  await page.goto("/");
  const landing = (await page
    .waitForFunction(
      () => (window as unknown as { __landing?: unknown }).__landing,
      null,
      { timeout: DESKTOP.total + 3000 }
    )
    .then((h) => h.jsonValue())) as {
    flew: boolean;
    dx: number;
    dy: number;
    dw: number;
  };
  expect(landing.flew).toBe(true);
  expect(Math.abs(landing.dx)).toBeLessThan(1.5);
  expect(Math.abs(landing.dy)).toBeLessThan(1.5);
  expect(Math.abs(landing.dw)).toBeLessThan(1);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the overlay never shows (the head script cannot ask for it)", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator(ROOT)).toBeHidden();
    await expect(page.locator("h1")).toBeVisible();
  });
});

test("if the app never hydrates, CSS alone dismisses the intro", async ({
  page,
}) => {
  // the inline head script runs; the React bundles never arrive
  await page.route("**/_next/static/chunks/**/*.js", (route) => route.abort());
  await probe(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  expect(await playing(page)).toBe(true);
  const p = await waitForEnd(page, DESKTOP.total + SLACK + 2000);
  expect(p.hiddenAt!).toBeLessThanOrEqual(DESKTOP.total + SLACK);
  expect(p.starts).toBe(0); // no controller, so no events
  // still "play": nothing removed it, the last keyframe hid it
  expect(await playing(page)).toBe(true);
  await expect(page.locator(ROOT)).toBeHidden();
  // and it no longer takes clicks
  expect(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("[data-intro-root]")!)
          .pointerEvents
    )
  ).toBe("none");
});

test("hidden projects never reach the overlay; N counts the public ones", async ({
  page,
  request,
}) => {
  const html = await (await request.get("/")).text();
  const hidden = hiddenTitles();
  expect(hidden.length).toBeGreaterThan(0);
  await page.goto("/");
  const overlay = await page.locator(ROOT).evaluate((el) => el.outerHTML);
  for (const title of hidden) {
    expect(overlay).not.toContain(title);
    expect(html).not.toContain(title);
  }
  const n = publicCount();
  await expect(page.locator(ROOT)).toContainText(
    `Loading ${n} ${n === 1 ? "project" : "projects"}`,
    { ignoreCase: true }
  );
});

for (const view of [DESKTOP, PHONE]) {
  test(`LCP stays fast and the page does not shift at ${view.width}px`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "LCP and layout-shift entries are Chromium-only"
    );
    await page.addInitScript(() => {
      window.__lcp = [];
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as Array<{
          startTime: number;
          size: number;
          element: Element | null;
          url: string;
        }>) {
          window.__lcp.push({
            at: e.startTime,
            size: e.size,
            tag: e.element?.tagName ?? "?",
            inH1: Boolean(e.element?.closest("h1")),
            // the hero robot's poster (Task 7): where it covers more of the
            // screen than a headline line, it is the page's own LCP
            poster: Boolean(e.element?.matches("[data-robot-stage] img")),
            img: e.element?.closest("[data-intro-root]") ? e.url : null,
          });
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as Array<{
          value: number;
          hadRecentInput: boolean;
        }>) {
          if (!e.hadRecentInput) window.__cls += e.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await probe(page);
    await page.setViewportSize(view);
    await page.goto("/");
    await waitForEnd(page, view.total + SLACK + 2000);
    await page.waitForTimeout(500);
    const { lcp, cls } = await page.evaluate(() => ({
      lcp: window.__lcp,
      cls: window.__cls,
    }));
    const last = lcp.at(-1)!;
    test.info().annotations.push({
      type: `LCP at ${view.width}px`,
      description: JSON.stringify({ last, cls, candidates: lcp.length }),
    });
    expect(last.at).toBeLessThan(2500);
    // The intro never takes the LCP: every candidate is the hero's own (the
    // h1 or the robot poster), or shot 1 (it waits under the doors so no
    // later shot can be larger: allowed since the owner's re-scope).
    for (const entry of lcp) {
      expect(
        entry.inH1 || entry.poster || (entry.img ?? "").includes("/shot-1-"),
        JSON.stringify(entry)
      ).toBe(true);
    }
    expect(cls).toBeLessThan(0.05);
  });
}

test("captures mid-sequence frames for review", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "frames are captured once");
  test.setTimeout(360_000);
  const dir = path.join(process.cwd(), "qa", "phase-2", "task-6");
  mkdirSync(dir, { recursive: true });
  // Reel shot N (0-based i) opens at 980 + i * 720 ms (phones: i * 500);
  // each frame is taken once its caption has landed.
  const beats: Record<string, [number, number]> = {
    // name: [desktop ms, phone ms]
    "01-boot": [380, 380],
    "02-singularity": [640, 640],
    "03-burst": [1100, 1100], // just after the flash peaks
    "04-reel-build": [1400, 1360],
    "05-reel-play": [2120, 1860],
    "06-reel-direct": [2840, 2360],
    "07-reel-design": [3560, 2860],
    "08-reel-ship": [4280, 3360],
    "09-lockup": [5420, 4230],
    "10-doors": [5880, 4580],
  };
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ] as const) {
    for (const [name, [desktopAt, phoneAt]] of Object.entries(beats)) {
      const context = await page
        .context()
        .browser()!
        .newContext({ viewport: { width, height } });
      const p = await context.newPage();
      await p.goto("/");
      await p.evaluate(() =>
        document.getAnimations().forEach((a) => a.pause())
      );
      await p.waitForFunction(() =>
        [...document.querySelectorAll("[data-intro-root] img")].every(
          (i) => (i as HTMLImageElement).complete
        )
      );
      await p.evaluate(() => document.fonts.ready);
      const at = width < 768 ? phoneAt : desktopAt;
      await p.evaluate((ms) => {
        for (const a of document.getAnimations()) {
          // only clock-timed animations: a scroll-driven one (the ribbon's
          // phone row) takes no time value and throws on one
          if (!(a.timeline instanceof DocumentTimeline)) continue;
          a.pause();
          a.currentTime = ms;
        }
      }, at);
      await p.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll("[data-intro-root] img")].map((i) =>
            (i as HTMLImageElement).decode().catch(() => {})
          )
        )
      );
      await p.waitForTimeout(200);
      await p.screenshot({ path: path.join(dir, `${width}-${name}.png`) });
      await context.close();
    }
  }
});
