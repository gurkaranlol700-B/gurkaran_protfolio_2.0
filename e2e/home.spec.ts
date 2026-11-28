import { expect, test, type Page } from "@playwright/test";

import { site } from "../content/site";
import { HOME_SCENES } from "../src/components/shell/scenes";

// The home shell: nav, skip link, in-page links, the scene rail, the footer,
// native scrolling under reduced motion. Playwright serves out/ with the real
// headers (see playwright.config.ts): build first with `npm run build`.

const NAV = ["work", "about", "timeline", "studio", "contact"] as const;
const RAIL = [
  ["top", "Intro"],
  ["about", "About"],
  ["timeline", "Timeline"],
  ["work", "Selected work"],
  ["works", "Works '26"],
  ["studio", "Studio"],
  ["contact", "Contact"],
] as const;
const SCENES = {
  top: "light",
  about: "dark",
  timeline: "dark",
  work: "light",
  works: "light",
  studio: "light",
  ticker: "light",
  contact: "dark",
} as const;

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function open(page: Page, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

/** Lenis is on (motion allowed): the engine marks <html class="lenis">. */
async function waitForEngine(page: Page) {
  await page.waitForFunction(() =>
    document.documentElement.classList.contains("lenis")
  );
}

/** The section's top edge, relative to the viewport. */
function topOf(page: Page, id: string) {
  return page.evaluate(
    (target) => document.getElementById(target)!.getBoundingClientRect().top,
    id
  );
}

async function expectAtTop(page: Page, id: string) {
  await expect
    .poll(async () => Math.abs(await topOf(page, id)), { timeout: 6000 })
    .toBeLessThan(2);
}

/** Jump (no smoothing) so the section's top meets the viewport's top. */
async function jumpTo(page: Page, id: string) {
  await page.evaluate((target) => {
    const el = document.getElementById(target)!;
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY);
  }, id);
}

/** Jump so the section's middle meets the viewport's centre line. */
async function centre(page: Page, id: string) {
  await page.evaluate((target) => {
    const box = document.getElementById(target)!.getBoundingClientRect();
    const middle = box.top + box.height / 2 + window.scrollY;
    window.scrollTo(0, middle - window.innerHeight / 2);
  }, id);
}

const railButton = (page: Page, label: string) =>
  page.getByRole("group", { name: "Sections" }).getByRole("button", {
    name: label,
    exact: true,
  });

test.describe("home shell", () => {
  test("renders the nav, the hero h1, every scene and the footer, error-free", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page);

    const banner = page.getByRole("banner");
    await expect(
      banner.getByRole("link", { name: "Gurkaran", exact: true })
    ).toHaveAttribute("href", "/#top");
    const primary = page.getByRole("navigation", { name: "Primary" });
    await expect(primary.getByRole("link")).toHaveText([
      "Work",
      "About",
      "Timeline",
      "Studio",
      "Contact",
    ]);
    for (const { handle, url } of site.contact.github) {
      await expect(
        banner.getByRole("link", { name: `GitHub (${handle})` })
      ).toHaveAttribute("href", url);
    }
    // the intro's landing target: exactly one, inside the nav wordmark
    await expect(page.locator("[data-logo-dot]")).toHaveCount(1);
    await expect(banner.locator("[data-logo-dot][data-dot]")).toHaveCount(1);

    await expect(
      page.getByRole("heading", { level: 1, name: "Code, games, agents, 3D" })
    ).toBeVisible();

    // every scene, in order, with its tone
    const scenes = await page
      .locator("[data-panel]")
      .evaluateAll((els) =>
        els.map((el) => [el.id, el.getAttribute("data-scene")])
      );
    expect(scenes).toEqual(Object.entries(SCENES));
    await expect(page.locator("#top")).toHaveAttribute("data-slot", "hero");
    await expect(page.locator("#contact")).toHaveJSProperty(
      "tagName",
      "FOOTER"
    );
    // every scene from scenes.ts is on the page; whichever scenes are still
    // placeholders show the honest "coming" line (the count shrinks as each
    // Phase 4 scene lands, so it is not asserted)
    expect(scenes.map(([id]) => id)).toEqual(HOME_SCENES.map((s) => s.id));
    const placeholderPanels = await page
      .getByText("Coming in phase 4")
      .evaluateAll((els) =>
        els.map((el) => el.closest("[data-panel]")?.id ?? null)
      );
    for (const id of placeholderPanels) {
      expect(HOME_SCENES.map((s) => s.id)).toContain(id);
      expect(id).not.toBe("top");
      expect(id).not.toBe("contact");
    }

    // the hero h1 paints at full opacity from the start
    expect(
      await page.locator("h1").evaluate((h1) => getComputedStyle(h1).opacity)
    ).toBe("1");

    await waitForEngine(page);
    expect(errors).toEqual([]);
  });

  test("the skip link appears on Tab and moves focus to main", async ({
    page,
    browserName,
  }) => {
    await open(page);
    const skip = page.getByRole("link", { name: "Skip to content" });
    if (browserName === "webkit") {
      // Safari's Tab skips links unless the visitor enables it
      await skip.focus();
    } else {
      await page.keyboard.press("Tab");
    }
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();

    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
    expect(await page.evaluate(() => location.hash)).toBe("#main");
  });

  test("every nav link glides its section to the top and moves focus there", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    // a returning visitor: on a first visit the trailer intro covers the page
    // for six seconds, and a click that skips it is held back from the link
    await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
    await open(page);
    await waitForEngine(page);
    const primary = page.getByRole("navigation", { name: "Primary" });

    for (const id of NAV) {
      await primary.locator(`a[href="/#${id}"]`).click();
      await expectAtTop(page, id);
      await expect(page.locator(`#${id}`)).toBeFocused();
      expect(await page.evaluate(() => location.hash)).toBe(`#${id}`);
      await expect(page.getByRole("banner")).toHaveAttribute(
        "data-scene-colors",
        SCENES[id]
      );
    }

    // the wordmark goes back to the very top
    await page.getByRole("link", { name: "Gurkaran", exact: true }).click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(1);
    expect(errors).toEqual([]);
  });

  test("the rail's active dot and colours follow the scene at the centre", async ({
    page,
  }) => {
    await open(page);
    await waitForEngine(page);
    const holder = page.locator("[data-scene-rail]");

    await expect(railButton(page, "Intro")).toHaveAttribute(
      "aria-current",
      "step"
    );
    for (const [id, label] of RAIL) {
      await jumpTo(page, id);
      await expect(railButton(page, label)).toHaveAttribute(
        "aria-current",
        "step"
      );
      await expect(page.locator("[aria-current=step]")).toHaveCount(1);
      await expect(holder).toHaveAttribute("data-scene-colors", SCENES[id]);
    }

    // the ticker has no dot of its own: Studio stays lit
    await centre(page, "ticker");
    await expect(railButton(page, "Studio")).toHaveAttribute(
      "aria-current",
      "step"
    );

    // a dot scrolls to its scene
    await railButton(page, "Timeline").click();
    await expectAtTop(page, "timeline");
    await expect(railButton(page, "Timeline")).toHaveAttribute(
      "aria-current",
      "step"
    );
  });

  test("the intro holds scrolling between intro:start and intro:end", async ({
    page,
  }) => {
    await open(page);
    await waitForEngine(page);
    await page.mouse.move(700, 450);

    await page.evaluate(() => window.dispatchEvent(new Event("intro:start")));
    await page.mouse.wheel(0, 800);
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => scrollY)).toBe(0);

    await page.evaluate(() => window.dispatchEvent(new Event("intro:end")));
    await page.mouse.wheel(0, 800);
    await expect
      .poll(() => page.evaluate(() => scrollY), { timeout: 4000 })
      .toBeGreaterThan(100);
  });

  test("the footer: pills, a legal row, and the email only on click", async ({
    page,
    request,
  }) => {
    const errors = collectErrors(page);
    // stub the mail app: record the link instead of following it
    await page.addInitScript(() => {
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        (window as unknown as { __opened: string }).__opened = this.href;
      };
    });
    await open(page);

    // the address never ships as one string
    const html = await (await request.get("/")).text();
    expect(html).not.toContain(site.contact.email);

    const footer = page.getByRole("contentinfo");
    await expect(
      footer.getByRole("heading", { name: "Let’s build" })
    ).toBeVisible();
    for (const { handle, url } of site.contact.github) {
      await expect(
        footer.getByRole("link", { name: `GitHub (${handle})` })
      ).toHaveAttribute("href", url);
    }
    await expect(
      footer.getByRole("link", { name: "All work" })
    ).toHaveAttribute("href", "/work/");
    await expect(
      footer.getByRole("button", { name: "Replay intro" })
    ).toBeEnabled();

    const legal = footer.locator("p").last();
    const year = new Date().getUTCFullYear();
    await expect(legal).toHaveText(
      new RegExp(
        `^© ${year} Gurkaran · Boost Channel( · last synced \\d{2} [A-Z]{3} \\d{4})?$`
      )
    );

    await footer.getByRole("button", { name: "Email" }).click();
    await expect(footer.getByRole("status")).toHaveText(site.contact.email);
    expect(
      await page.evaluate(
        () => (window as unknown as { __opened: string }).__opened
      )
    ).toBe(`mailto:${site.contact.email}`);

    // REPLAY INTRO asks the intro to play again
    await page.evaluate(() => {
      sessionStorage.setItem("intro-seen", "1");
      window.addEventListener("intro:replay", () => {
        (window as unknown as { __replayed: boolean }).__replayed = true;
      });
    });
    await footer.getByRole("button", { name: "Replay intro" }).click();
    expect(
      await page.evaluate(() => ({
        seen: sessionStorage.getItem("intro-seen"),
        replayed: (window as unknown as { __replayed?: boolean }).__replayed,
      }))
    ).toEqual({ seen: null, replayed: true });

    expect(errors).toEqual([]);
  });

  for (const width of [360, 390, 768, 1440]) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await open(page, width, 900);
      const overflow = () =>
        page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
      expect(await overflow()).toBeLessThanOrEqual(0);
      await jumpTo(page, "contact");
      expect(await overflow()).toBeLessThanOrEqual(0);
      // the rail lives from 768px; the MENU pill below it
      await expect(page.getByRole("group", { name: "Sections" })).toBeVisible({
        visible: width >= 768,
      });
      await expect(
        page.getByRole("banner").getByRole("button", { name: "Menu" })
      ).toBeVisible({ visible: width < 768 });
    });
  }
});

test.describe("phone menu", () => {
  test("opens a sheet, a link closes it and glides to the section", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, 390, 844);
    await waitForEngine(page);
    const trigger = page.getByRole("button", { name: "Menu" });
    await trigger.click();

    const sheet = page.getByRole("dialog", { name: "Menu" });
    await expect(sheet).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    // a modal: focus is inside the sheet
    expect(
      await sheet.evaluate((d) => d.contains(document.activeElement))
    ).toBe(true);

    await sheet.getByRole("link", { name: "Studio" }).click();
    await expect(sheet).toBeHidden();
    await expectAtTop(page, "studio");
    await expect(page.locator("#studio")).toBeFocused();

    // Esc closes it and scrolling works again
    await trigger.click();
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("html")).not.toHaveClass(/lenis-stopped/);

    // no overflow with the sheet open, at the narrowest phone
    await page.setViewportSize({ width: 360, height: 740 });
    await trigger.click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
    ).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("renders every scene with native scrolling and instant jumps", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page);
    await page.waitForTimeout(1200); // past the engine's load window
    await expect(page.locator("html")).not.toHaveClass(/lenis/);

    for (const id of Object.keys(SCENES)) {
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    for (const id of NAV) {
      await page
        .getByRole("navigation", { name: "Primary" })
        .locator(`a[href="/#${id}"]`)
        .click();
      // no glide: the very next frame is already there
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(Math.abs(await topOf(page, id))).toBeLessThan(2);
    }
    // the intro never plays here, so its replay pill is held back: disabled,
    // and invisible (so out of the accessibility tree) while keeping its place
    const replay = page
      .getByRole("contentinfo")
      .getByRole("button", { name: "Replay intro", includeHidden: true });
    await expect(replay).toBeDisabled();
    await expect(replay).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test.describe("screenshots (qa/phase-2/task-5)", () => {
  test("captures the shell at 1440, 768 and 390 (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(120_000);
    for (const [width, height] of [
      [1440, 900],
      [768, 1024],
      [390, 844],
    ] as const) {
      await open(page, width, height);
      await waitForEngine(page);
      const dir = `qa/phase-2/task-5/${width}`;
      await page.screenshot({ path: `${dir}-1-hero.png` });
      await page.screenshot({ path: `${dir}-0-full.png`, fullPage: true });
      for (const [n, id] of [
        [2, "about"],
        [3, "work"],
        [4, "ticker"],
        [5, "contact"],
      ] as const) {
        await jumpTo(page, id);
        await page.waitForTimeout(400); // the token transition
        await page.screenshot({ path: `${dir}-${n}-${id}.png` });
      }
      if (width < 768) {
        await page.getByRole("button", { name: "Menu" }).click();
        await page.waitForTimeout(200);
        await page.screenshot({ path: `${dir}-6-menu.png` });
        await page.keyboard.press("Escape");
      }
    }
  });
});
