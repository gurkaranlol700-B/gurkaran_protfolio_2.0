import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { site } from "../content/site";

// The Studio services accordion (#studio) and the Recently shipped ticker
// (#ticker). Playwright serves out/ with the real headers: build first.

const PROJECTS = path.join(process.cwd(), "content", "projects");

/** Slugs of the projects marked `visibility: hidden` (they must never show). */
function hiddenSlugs(): string[] {
  return readdirSync(PROJECTS)
    .filter((f) => f.endsWith(".md"))
    .map((f) => readFileSync(path.join(PROJECTS, f), "utf8"))
    .filter((raw) => /^visibility:\s*hidden\s*$/m.test(raw))
    .map((raw) => /^slug:\s*(\S+)\s*$/m.exec(raw)?.[1] ?? "")
    .filter(Boolean);
}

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
  // a returning visitor: the trailer intro (e2e/intro.spec.ts) would cover
  // the page for its first six seconds and take the raw mouse moves
  await page.addInitScript(() => sessionStorage.setItem("intro-seen", "1"));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
}

const rowButton = (page: Page, title: string) =>
  page.locator("#studio").getByRole("button", { name: title, exact: true });

const panelOf = (page: Page, id: string) =>
  page.locator(`#service-${id}-panel`);

test.describe("studio accordion", () => {
  test("every service is a button[aria-expanded] that controls its panel", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page);
    const studio = page.locator("#studio");
    await expect(studio).toHaveAttribute("data-scene", "light");
    await expect(
      studio.getByRole("heading", { level: 2, name: "Services I provide" })
    ).toBeVisible();

    const buttons = studio.locator("button[aria-expanded]");
    await expect(buttons).toHaveCount(site.services.length);
    for (const service of site.services) {
      const button = rowButton(page, service.title);
      await expect(button).toHaveAttribute(
        "aria-controls",
        `service-${service.id}-panel`
      );
      await expect(panelOf(page, service.id)).toHaveAttribute(
        "aria-labelledby",
        (await button.getAttribute("id")) as string
      );
    }
    // the first row starts open, the rest shut
    await expect(buttons.first()).toHaveAttribute("aria-expanded", "true");
    await expect(buttons.nth(1)).toHaveAttribute("aria-expanded", "false");
    // the section is written in the first person singular
    expect(await studio.textContent()).not.toMatch(/\b(we|our|ours|us)\b/i);
    expect(errors).toEqual([]);
  });

  test("works from the keyboard: Enter, Space and the arrow keys", async ({
    page,
  }) => {
    await open(page);
    const [first, second, third] = site.services;
    const a = rowButton(page, first.title);
    const b = rowButton(page, second.title);

    await a.focus();
    await page.keyboard.press("ArrowDown");
    await expect(b).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(b).toHaveAttribute("aria-expanded", "true");
    await expect(a).toHaveAttribute("aria-expanded", "false");
    await expect(panelOf(page, second.id)).toBeVisible();
    await expect(panelOf(page, first.id)).toBeHidden();

    await page.keyboard.press("Space");
    await expect(b).toHaveAttribute("aria-expanded", "false");
    await expect(panelOf(page, second.id)).toBeHidden();

    await page.keyboard.press("End");
    await expect(
      rowButton(page, site.services[site.services.length - 1].title)
    ).toBeFocused();
    await page.keyboard.press("Home");
    await expect(a).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(rowButton(page, third.title)).toBeFocused();

    // Tab leaves the row buttons for the open panel's own controls (WebKit
    // skips links with Tab by default, so any control in the panel will do)
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await expect(panelOf(page, third.id).locator(":focus")).toHaveCount(1);
  });

  test("the panel grows to its content and Proof lists real, non-hidden projects", async ({
    page,
  }) => {
    await open(page);
    const hidden = hiddenSlugs();
    expect(hidden.length).toBeGreaterThan(0);

    for (const service of site.services) {
      const button = rowButton(page, service.title);
      // the first row starts open: a click would shut it
      if ((await button.getAttribute("aria-expanded")) !== "true") {
        await button.click();
      }
      await expect(button).toHaveAttribute("aria-expanded", "true");
      const panel = panelOf(page, service.id);
      await expect(panel).toBeVisible();
      await expect(panel).toContainText(service.description);
      // the 0fr -> 1fr animation settles at the content's own height
      await expect
        .poll(async () => (await panel.boundingBox())?.height ?? 0)
        .toBeGreaterThan(60);

      const links = panel.getByRole("link");
      const hrefs = await links.evaluateAll((els) =>
        els.map((el) => el.getAttribute("href"))
      );
      for (const href of hrefs) {
        expect(href).toMatch(/^\/projects\/[a-z0-9-]+\/$/);
        expect(hidden.map((s) => `/projects/${s}/`)).not.toContain(href);
      }
      if (hrefs.length > 0) {
        await expect(panel.getByText("Proof:")).toBeVisible();
      }
      await expect(
        panel.getByRole("button", { name: "Enquire ↗" })
      ).toBeVisible();
    }

    // at least one service has real proof
    await rowButton(page, "AI agents & automation").click();
    expect(
      await panelOf(page, "ai-automation").getByRole("link").count()
    ).toBeGreaterThan(0);
  });

  test("the open row fills with ink", async ({ page }) => {
    await open(page);
    const row = page.locator('#studio li[data-service="websites"]');
    await expect
      .poll(() => row.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toBe("rgba(0, 0, 0, 0)");
    const shut = page.locator('#studio li[data-service="games"]');
    expect(
      await shut.evaluate((el) => getComputedStyle(el).backgroundColor)
    ).toBe("rgba(0, 0, 0, 0)");
  });

  test("the heading has an aria-hidden mirrored echo", async ({ page }) => {
    await open(page);
    const studio = page.locator("#studio");
    const echo = studio.locator('span[aria-hidden="true"]', {
      hasText: "Services I provide",
    });
    await expect(echo).toHaveCount(1);
    expect(await echo.evaluate((el) => getComputedStyle(el).transform)).toBe(
      "matrix(1, 0, 0, -1, 0, 0)"
    );
    // the heading's accessible name is not doubled
    await expect(
      studio.getByRole("heading", { name: "Services I provide", exact: true })
    ).toHaveCount(1);
  });

  test("Enquire opens a mailto built on click; the address is never in the HTML", async ({
    page,
    request,
  }) => {
    await page.addInitScript(() => {
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        (window as unknown as { __opened: string }).__opened = this.href;
      };
    });
    await open(page);

    const html = await (await request.get("/")).text();
    expect(html).not.toContain(site.contact.email);

    const panel = panelOf(page, "websites");
    await panel.getByRole("button", { name: "Enquire ↗" }).click();
    const opened = await page.evaluate(
      () => (window as unknown as { __opened: string }).__opened
    );
    expect(opened).toBe(
      `mailto:${site.contact.email}?subject=Enquiry%3A%20${encodeURIComponent(
        site.services[0].title
      )}`
    );
  });

  test("the layout holds with no horizontal overflow on a phone", async ({
    page,
  }) => {
    await open(page, 390, 844);
    for (const service of site.services) {
      await rowButton(page, service.title).click();
      await expect(panelOf(page, service.id)).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
    }
  });
});

test.describe("studio accordion, reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("opens instantly: no transition on the panel", async ({ page }) => {
    await open(page);
    const second = site.services[1];
    const panel = panelOf(page, second.id);
    expect(
      await panel.evaluate((el) => getComputedStyle(el).transitionDuration)
    ).toMatch(/^0s(, 0s)*$/);

    await rowButton(page, second.title).click();
    // no waiting: the very next read already sees the open panel
    const height = await panel.evaluate(
      (el) => el.getBoundingClientRect().height
    );
    expect(height).toBeGreaterThan(60);
  });
});

test.describe("recently shipped ticker", () => {
  test("is a mono marquee of the latest five entries", async ({ page }) => {
    const errors = collectErrors(page);
    await open(page);
    const ticker = page.locator("#ticker");
    await expect(ticker).toHaveAttribute("data-scene", "light");
    await expect(
      ticker.getByRole("heading", { level: 2, name: "Recently shipped" })
    ).toBeVisible();

    // the second copy is for the seamless loop only: hidden and unfocusable
    const copy = ticker.locator('[aria-hidden="true"]');
    await expect(copy).toHaveCount(1);
    await expect(copy).toHaveAttribute("inert", "");

    const links = ticker.getByRole("link");
    await expect(links).toHaveCount(5);
    const hidden = hiddenSlugs().map((s) => `/projects/${s}/`);
    for (const href of await links.evaluateAll((els) =>
      els.map((el) => el.getAttribute("href"))
    )) {
      expect(href).toMatch(/^\/projects\/[a-z0-9-]+\/$/);
      expect(hidden).not.toContain(href);
    }
    const running = await page
      .locator("#ticker ul")
      .first()
      .evaluate((el) => {
        const track = el.parentElement as HTMLElement;
        const style = getComputedStyle(track);
        return [style.animationName, style.animationPlayState];
      });
    expect(running[0]).not.toBe("none");
    expect(running[1]).toBe("running");
    expect(errors).toEqual([]);
  });

  test("pauses on hover and on focus, and runs again after", async ({
    page,
  }) => {
    await open(page);
    const ticker = page.locator("#ticker");
    await ticker.scrollIntoViewIfNeeded();
    const track = ticker.locator("ul").first().locator("xpath=..");
    const state = () =>
      track.evaluate((el) => getComputedStyle(el).animationPlayState);
    expect(await state()).toBe("running");

    // the track is moving, so hover by pointer position, not by element
    const box = (await ticker.locator("ul").first().boundingBox())!;
    // it drifts left from page load, so aim at a point that is on screen
    await page.mouse.move(Math.max(box.x, 0) + 40, box.y + box.height / 2);
    await expect.poll(state).toBe("paused");
    await page.mouse.move(2, 2);
    await expect.poll(state).toBe("running");

    await ticker.getByRole("link").first().focus();
    await expect.poll(state).toBe("paused");
    await ticker.getByRole("link").first().blur();
    await expect.poll(state).toBe("running");
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("is a static list: no animation, one copy", async ({ page }) => {
      await open(page);
      const ticker = page.locator("#ticker");
      const track = ticker.locator("ul").first().locator("xpath=..");
      expect(
        await track.evaluate((el) => getComputedStyle(el).animationName)
      ).toBe("none");
      await expect(ticker.locator('[aria-hidden="true"]')).toBeHidden();
      await expect(ticker.getByRole("link")).toHaveCount(5);
      for (const link of await ticker.getByRole("link").all()) {
        await expect(link).toBeVisible();
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth
        )
      ).toBe(true);
    });

    test("the static list clears the fixed scene rail at 768", async ({
      page,
    }) => {
      await open(page, 768, 1024);
      const ticker = page.locator("#ticker");
      await ticker.scrollIntoViewIfNeeded();
      const rail = page.locator("[data-scene-rail]");
      await expect(rail).toBeVisible();
      const railLeft = (await rail.boundingBox())!.x;
      const links = ticker.getByRole("link");
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(railLeft);
      }
    });
  });
});
