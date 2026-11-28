import { expect, test, type Page } from "@playwright/test";

import { HOME_SCENES } from "../src/components/shell/scenes";

// The nav backdrop: a solid fill behind the fixed nav once the page has
// scrolled away from its top, in the nav's own scene colours. Playwright
// serves out/ (build first with `npm run build`).

type Sample = {
  shown: string | null;
  opacity: number;
  alpha: number;
  luminance: number;
  tone: string | null;
  zIndex: string;
  position: string;
  filter: string;
  top: number;
  bottom: number;
};

/** The backdrop's computed state, its colour read through a 1px canvas. */
function sample(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const header = document.querySelector("header")!;
    const el = header.querySelector("[data-nav-backdrop]") as HTMLElement;
    const style = getComputedStyle(el);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = style.backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    const box = el.getBoundingClientRect();
    return {
      shown: el.getAttribute("data-shown"),
      opacity: Number(style.opacity),
      alpha: a / 255,
      luminance: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255,
      tone: header.getAttribute("data-scene-colors"),
      zIndex: getComputedStyle(header).zIndex,
      position: getComputedStyle(header).position,
      filter: style.backdropFilter || "none",
      top: box.top,
      bottom: box.bottom,
    };
  });
}

/** The backdrop is on, opaque, and in the colours of the nav's own scene. */
function expectOpaqueBackdrop(s: Sample) {
  expect(s.shown).toBe("true");
  expect(s.opacity).toBe(1);
  expect(s.alpha).toBeGreaterThanOrEqual(0.98);
  // night behind paper text, paper behind ink text
  if (s.tone === "dark") expect(s.luminance).toBeLessThan(0.15);
  else expect(s.luminance).toBeGreaterThan(0.85);
  expect(s.filter).toBe("none"); // no backdrop-filter over the WebGL canvases
  // it spans the nav's whole 68px bar
  expect(s.top).toBeLessThanOrEqual(0);
  expect(s.bottom).toBeGreaterThanOrEqual(68);
}

async function open(page: Page, path: string, width: number, height = 900) {
  // a returning visitor: the trailer intro would cover the page otherwise
  await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

async function jumpTo(page: Page, id: string) {
  await page.evaluate((target) => {
    const el = document.getElementById(target)!;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY);
  }, id);
}

const opacityOf = async (page: Page) => (await sample(page)).opacity;

/** Headings of the page that reach into the nav's bar right now. */
function headingsUnderNav(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector("header")!.getBoundingClientRect();
    const hits: { text: string; top: number; bottom: number }[] = [];
    for (const h of document.querySelectorAll("main h1, main h2, main h3")) {
      const r = h.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom > nav.top && r.top < nav.bottom) {
        hits.push({
          text: (h.textContent ?? "").trim().slice(0, 30),
          top: r.top,
          bottom: r.bottom,
        });
      }
    }
    return hits;
  });
}

for (const width of [1440, 390]) {
  test.describe(`home at ${width}`, () => {
    test("no backdrop at the very top of the hero", async ({ page }) => {
      await open(page, "/", width);
      const s = await sample(page);
      expect(s.shown).toBe("false");
      expect(s.opacity).toBe(0);
    });

    test("every scene's top has an opaque backdrop in the nav's colours", async ({
      page,
    }) => {
      await open(page, "/", width);
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("lenis")
      );
      for (const scene of HOME_SCENES) {
        if (scene.id === "top") continue;
        await jumpTo(page, scene.id);
        // fades in over 300ms; the nav's tone follows the scene beneath it
        await expect.poll(() => opacityOf(page), { timeout: 4000 }).toBe(1);
        await expect
          .poll(async () => (await sample(page)).tone, { timeout: 4000 })
          .toBe(scene.scene);
        // let the 300ms colour glide settle before reading the fill
        await expect
          .poll(
            async () => {
              const s = await sample(page);
              return scene.scene === "dark"
                ? s.luminance < 0.15
                : s.luminance > 0.85;
            },
            { timeout: 4000 }
          )
          .toBe(true);
        const s = await sample(page);
        expectOpaqueBackdrop(s);
        expect(s.zIndex).toBe("50");
        expect(s.position).toBe("sticky");

        // anything of the scene that reaches into the bar sits under it
        for (const h of await headingsUnderNav(page)) {
          expect(h.bottom, `${scene.id}: ${h.text}`).toBeGreaterThan(0);
        }
      }
    });

    test("scrolling back to the top removes it", async ({ page }) => {
      await open(page, "/", width);
      await jumpTo(page, "work");
      await expect.poll(async () => (await sample(page)).shown).toBe("true");
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => opacityOf(page), { timeout: 4000 }).toBe(0);
    });

    test("a nav link still lands the section's heading below the nav", async ({
      page,
    }) => {
      await open(page, "/", width);
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("lenis")
      );
      if (width < 768) {
        await page.getByRole("button", { name: "Menu" }).click();
        await page
          .locator("dialog")
          .getByRole("link", { name: /About/ })
          .click();
      } else {
        await page
          .getByRole("navigation", { name: "Primary" })
          .locator('a[href="/#about"]')
          .click();
      }
      await expect
        .poll(
          async () =>
            Math.abs(
              await page.evaluate(
                () =>
                  document.getElementById("about")!.getBoundingClientRect().top
              )
            ),
          { timeout: 6000 }
        )
        .toBeLessThan(2);
      // About's visible headings are its two h3 labels (the h2 is the
      // scene's own title, set apart from the flow)
      const heading = await page.evaluate(
        () => document.querySelector("#about h3")!.getBoundingClientRect().top
      );
      expect(heading).toBeGreaterThanOrEqual(68);
      await expect.poll(() => opacityOf(page), { timeout: 4000 }).toBe(1);
    });
  });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the backdrop appears at once, with no transition", async ({ page }) => {
    await open(page, "/", 1440);
    const durations = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("[data-nav-backdrop]")!)
          .transitionDuration
    );
    expect(durations.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
    await jumpTo(page, "work");
    await page.waitForFunction(
      () =>
        document
          .querySelector("[data-nav-backdrop]")!
          .getAttribute("data-shown") === "true"
    );
    expectOpaqueBackdrop(await sample(page));
  });
});

test.describe("/work and a project page", () => {
  for (const [path, label] of [
    ["/work/", "/work"],
    ["/projects/vaid-jewellers/", "a project page"],
  ] as const) {
    test(`${label} at 390: bare at the top, opaque all the way down`, async ({
      page,
    }) => {
      await open(page, path, 390, 844);
      await page.waitForFunction(() =>
        document.documentElement.classList.contains("lenis")
      );
      expect((await sample(page)).shown).toBe("false");

      // the page's height settles as it hydrates: read it afresh each step
      const total = () =>
        page.evaluate(
          () => document.documentElement.scrollHeight - window.innerHeight
        );
      for (let y = 400; y < Math.min(await total(), 6000); y += 500) {
        await page.evaluate((to) => window.scrollTo(0, to), y);
        await expect
          .poll(() => page.evaluate(() => Math.round(window.scrollY)))
          .toBe(y);
        await expect.poll(() => opacityOf(page), { timeout: 4000 }).toBe(1);
        expectOpaqueBackdrop(await sample(page));
      }
    });
  }
});

test("the backdrop is out of flow: the page does not grow when it appears", async ({
  page,
}) => {
  await open(page, "/projects/vaid-jewellers/", 1440);
  const height = () =>
    page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  await page.evaluate(() => window.scrollTo(0, 500));
  await expect.poll(() => opacityOf(page)).toBe(1);
  expect(await height()).toBe(before);
});
