import { expect, test, type Page } from "@playwright/test";

// /specimen is the Phase 1 sign-off page. Run against a served build:
//   npx serve out -l 3203
//   PW_BASE_URL=http://localhost:3203 npx playwright test e2e/specimen.spec.ts --project=chromium

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

test.describe("/specimen", () => {
  test("renders both hero options on paper and night", async ({ page }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/specimen/");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Specimen"
    );

    for (const option of ["A", "B"]) {
      for (const scene of ["paper", "night"]) {
        await expect(
          page.getByRole("figure", { name: `Option ${option} on ${scene}` })
        ).toBeVisible();
      }
    }

    const optionA = page.locator('[data-option="A"]');
    await expect(optionA).toHaveCount(2);
    await expect(optionA.first()).toContainText("I build things");
    await expect(optionA.first()).toContainText("with AI");

    const optionB = page.locator('[data-option="B"]');
    await expect(optionB).toHaveCount(2);
    await expect(optionB.first()).toContainText("Code, games,");
    await expect(optionB.first()).toContainText("agents, 3D");

    // each hero headline ends in a real coral dot element, not a glyph
    await expect(page.locator("[data-option] p [data-dot]")).toHaveCount(4);

    expect(errors).toEqual([]);
  });

  test("every rail button has an accessible name and the rail is operable", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/specimen/");

    const buttons = page.locator("[data-rail] button");
    const count = await buttons.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await expect(buttons.nth(i)).toHaveAttribute("aria-label", /\S/);
    }

    const rail = page.getByRole("group", { name: "Scenes, paper sample" });
    await expect(rail.locator("[data-rail-counter]")).toHaveText("03");
    await rail.getByRole("button", { name: "Studio" }).click();
    await expect(rail.locator("[data-rail-counter]")).toHaveText("05");
    await expect(rail.getByRole("button", { name: "Studio" })).toHaveAttribute(
      "aria-current",
      "step"
    );

    expect(errors).toEqual([]);
  });

  test("coral stays within its budget and nothing is yellow or lime", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/specimen/");
    await settle(page);

    const result = await page.evaluate(() => {
      // Normalise any CSS colour (oklch, color-mix, ...) to sRGB bytes.
      const ctx = document.createElement("canvas").getContext("2d")!;
      const rgba = (css: string) => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000";
        ctx.fillStyle = css;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return { r, g, b, a };
      };
      const isCoral = ({ r, g, b, a }: ReturnType<typeof rgba>) =>
        a > 0 && Math.abs(r - 251) + Math.abs(g - 92) + Math.abs(b - 61) < 12;
      const isYellow = ({ r, g, b, a }: ReturnType<typeof rgba>) => {
        if (a === 0) return false;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max - min < 40) return false; // greys
        const d = max - min;
        let h =
          max === r
            ? ((g - b) / d) % 6
            : max === g
              ? (b - r) / d + 2
              : (r - g) / d + 4;
        h = (h * 60 + 360) % 360;
        return h >= 45 && h <= 100; // yellow through acid lime
      };

      const yellow: string[] = [];
      for (const el of Array.from(document.querySelectorAll("*"))) {
        for (const pseudo of [null, "::before", "::after"] as const) {
          const cs = getComputedStyle(el, pseudo);
          for (const prop of [
            "color",
            "background-color",
            "border-top-color",
            "outline-color",
            "fill",
          ] as const) {
            const value = cs.getPropertyValue(prop);
            if (value && value !== "none" && isYellow(rgba(value))) {
              yellow.push(`${el.tagName}${pseudo ?? ""} ${prop} ${value}`);
            }
          }
        }
      }

      // Coral area inside the first hero stage (all coral marks are round).
      const stage = document.querySelector(
        'figure[data-option="A"][data-scene="light"] > div'
      )!;
      const box = stage.getBoundingClientRect();
      let coral = 0;
      for (const el of [stage, ...Array.from(stage.querySelectorAll("*"))]) {
        const rect = el.getBoundingClientRect();
        if (isCoral(rgba(getComputedStyle(el).backgroundColor))) {
          coral += (Math.PI / 4) * rect.width * rect.height;
        }
        for (const pseudo of ["::before", "::after"] as const) {
          const cs = getComputedStyle(el, pseudo);
          if (cs.content !== "none" && isCoral(rgba(cs.backgroundColor))) {
            coral +=
              (Math.PI / 4) * parseFloat(cs.width) * parseFloat(cs.height);
          }
        }
      }
      return {
        yellow,
        coralShare: coral / (box.width * box.height),
        stage: [box.width, box.height],
      };
    });

    test.info().annotations.push({
      type: "coral share (hero A, 1440x900)",
      description: `${(result.coralShare * 100).toFixed(3)}%`,
    });
    expect(result.stage).toEqual([1440, 900]);
    expect(result.yellow).toEqual([]);
    expect(result.coralShare).toBeGreaterThan(0);
    expect(result.coralShare).toBeLessThan(0.05);
  });

  for (const [width, height] of [
    [360, 800],
    [375, 812],
    [390, 844],
  ] as const) {
    test(`has no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/specimen/");
      await settle(page);

      const result = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        // anything wider than its own column, even if a gutter hides it
        wide: Array.from(document.querySelectorAll("table, [data-meta-item]"))
          .filter((el) => {
            const parent = el.parentElement!.getBoundingClientRect();
            return el.getBoundingClientRect().right > parent.right + 0.5;
          })
          .map((el) => el.tagName + " " + (el.textContent ?? "").slice(0, 40)),
      }));
      expect(result.overflow).toBeLessThanOrEqual(0);
      expect(result.wide).toEqual([]);
    });
  }

  test("captures full-page screenshots (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");

    for (const [width, height] of [
      [1440, 900],
      [1024, 768],
      [768, 1024],
      [390, 844],
      [375, 812],
      [360, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto("/specimen/");
      await settle(page);
      await page.screenshot({
        path: `qa/phase-1/specimen-${width}.png`,
        fullPage: true,
      });
    }
  });
});
