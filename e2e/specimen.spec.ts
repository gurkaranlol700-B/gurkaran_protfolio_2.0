import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

// /specimen is the Phase 1 sign-off page. Playwright serves out/ itself (see
// playwright.config.ts); build first with `npm run build`.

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

/** The chosen hero, as a full-viewport mock-up on paper. */
const HERO_B = 'figure[data-option="B"][data-scene="light"]';

const WIDTHS = [
  [1440, 900],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [375, 812],
  [360, 800],
] as const;

test.describe("/specimen", () => {
  test("renders headline B on paper and night, and A as the alternative", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/specimen/");

    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Specimen"
    );

    for (const scene of ["paper", "night"]) {
      await expect(
        page.getByRole("figure", { name: `Option B on ${scene}` })
      ).toBeVisible();
    }
    const optionB = page.locator('[data-option="B"]');
    await expect(optionB).toHaveCount(2);
    await expect(optionB.first()).toContainText("Code, games,");
    await expect(optionB.first()).toContainText("agents, 3D");

    const optionA = page.getByRole("figure", {
      name: "Option A, the alternative",
    });
    await expect(optionA).toBeVisible();
    await expect(optionA).toContainText("I build things");
    await expect(optionA).toContainText("with AI");

    // each headline ends in a real coral dot element, not a glyph
    await expect(page.locator("[data-option] p [data-dot]")).toHaveCount(3);

    // the display face really is Archivo at 125% width
    const display = await page
      .locator(`${HERO_B} p`)
      .first()
      .evaluate((el) => {
        const cs = getComputedStyle(el);
        return { family: cs.fontFamily, stretch: cs.fontStretch };
      });
    expect(display.family).toMatch(/^"?archivo"?,/i);
    expect(display.stretch).toBe("125%");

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

  test("coral stays within its budget, as stated, and nothing is yellow or lime", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/specimen/");
    await settle(page);

    const result = await page.evaluate((heroSelector) => {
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

      // Coral area inside the chosen hero's stage (all coral marks are round).
      const stage = document.querySelector(`${heroSelector} > div`)!;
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
        stated: document.querySelector("[data-coral-share]")?.textContent,
      };
    }, HERO_B);

    test.info().annotations.push({
      type: "coral share (hero B, 1440x900)",
      description: `${(result.coralShare * 100).toFixed(3)}%`,
    });
    expect(result.stage).toEqual([1440, 900]);
    expect(result.yellow).toEqual([]);
    expect(result.coralShare).toBeGreaterThan(0);
    expect(result.coralShare).toBeLessThan(0.05);
    // the page states the measured figure, so it cannot drift
    expect(result.stated).toBe(`${(result.coralShare * 100).toFixed(2)}%`);
  });

  for (const [width, height] of WIDTHS) {
    test(`headline B keeps two lines inside the gutters and clear of the rail at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/specimen/");
      await settle(page);

      const result = await page.evaluate((heroSelector) => {
        const stage = document.querySelector(`${heroSelector} > div`)!;
        const cs = getComputedStyle(stage);
        const box = stage.getBoundingClientRect();
        const inner = {
          left: box.left + parseFloat(cs.paddingLeft),
          right: box.right - parseFloat(cs.paddingRight),
        };
        const rail = stage.querySelector("[data-rail]")!;
        const railBox =
          getComputedStyle(rail).display === "none"
            ? null
            : rail.getBoundingClientRect();
        const lines = Array.from(stage.querySelector("p")!.children);
        return lines.map((line) => {
          // line boxes of the text itself (the dot is an inline-block)
          const rects: DOMRect[] = [];
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(n);
            rects.push(
              ...Array.from(range.getClientRects()).filter((r) => r.width > 0)
            );
          }
          const lineBoxes = new Set(rects.map((r) => Math.round(r.top))).size;
          const dot = line.querySelector("[data-dot]");
          if (dot) rects.push(dot.getBoundingClientRect());
          const left = Math.min(...rects.map((r) => r.left));
          const right = Math.max(...rects.map((r) => r.right));
          const top = Math.min(...rects.map((r) => r.top));
          const bottom = Math.max(...rects.map((r) => r.bottom));
          const sharesRailBand =
            railBox !== null && top < railBox.bottom && bottom > railBox.top;
          return {
            lineBoxes,
            spareLeft: left - inner.left,
            spareRight: inner.right - right,
            railGap: sharesRailBand ? railBox.left - right : null,
          };
        });
      }, HERO_B);

      expect(result).toHaveLength(2);
      for (const line of result) {
        expect(line.lineBoxes).toBe(1);
        expect(line.spareLeft).toBeGreaterThanOrEqual(0);
        expect(line.spareRight).toBeGreaterThanOrEqual(0);
        if (line.railGap !== null)
          expect(line.railGap).toBeGreaterThanOrEqual(16);
      }
    });

    test(`headline B glyphs never touch across the two lines at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/specimen/");
      await settle(page);

      // Paint line 1 pure red and line 2 pure blue and multiply them: wherever
      // their ink meets, red x blue is black. Everything else is hidden.
      await page.addStyleTag({
        content: `
          ${HERO_B} > div * { visibility: hidden !important; }
          ${HERO_B} p, ${HERO_B} p * { visibility: visible !important; }
          ${HERO_B} p > span { mix-blend-mode: multiply; }
          ${HERO_B} p > span:nth-child(1) { color: #f00 !important; }
          ${HERO_B} p > span:nth-child(2), ${HERO_B} p > span:nth-child(2) * {
            background: none !important; color: #00f !important; -webkit-text-fill-color: #00f !important;
          }
          ${HERO_B} p [data-dot] { background: #00f !important; }
        `,
      });
      const headline = page.locator(`${HERO_B} p`).first();
      await headline.scrollIntoViewIfNeeded();
      const box = (await headline.boundingBox())!;
      const pad = 24;
      const png = await page.screenshot({
        clip: {
          x: Math.max(0, box.x - pad),
          y: Math.max(0, box.y - pad),
          width: Math.min(
            width - Math.max(0, box.x - pad),
            box.width + 2 * pad
          ),
          height: box.height + 2 * pad,
        },
      });
      const { data, info } = await sharp(png)
        .raw()
        .toBuffer({ resolveWithObject: true });
      let red = 0;
      let blue = 0;
      let both = 0;
      for (let i = 0; i < data.length; i += info.channels) {
        const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
        if (r > 200 && g < 60 && b < 60) red += 1;
        if (b > 200 && g < 60 && r < 60) blue += 1;
        if (r < 200 && g < 200 && b < 200) both += 1; // any shared pixel
      }
      // the probe really saw both lines
      expect(red).toBeGreaterThan(1000);
      expect(blue).toBeGreaterThan(1000);
      expect(both).toBe(0);
    });
  }

  for (const [width, height] of WIDTHS) {
    test(`coral budget samples stay on one line inside their cells at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/specimen/");
      await settle(page);

      const cells = await page
        .locator('section[aria-labelledby="budget-title"] ol > li')
        .evaluateAll((items) =>
          items.map((li) => {
            const cell = li.getBoundingClientRect();
            const demo = li.firstElementChild!;
            const demoBox = demo.getBoundingClientRect();
            const sample = demo.firstElementChild!;
            const box = sample.getBoundingClientRect();
            // one line: the text sits on one line box and every dot sits
            // on that line (a wrapped full stop drops below it)
            const text: DOMRect[] = [];
            const walker = document.createTreeWalker(
              sample,
              NodeFilter.SHOW_TEXT
            );
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              if (!n.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              text.push(
                ...Array.from(range.getClientRects()).filter((r) => r.width > 0)
              );
            }
            const band = text.length
              ? {
                  top: Math.min(...text.map((r) => r.top)),
                  bottom: Math.max(...text.map((r) => r.bottom)),
                }
              : box;
            const dotsOnLine = Array.from(
              sample.querySelectorAll("[data-dot]")
            ).every((dot) => {
              const r = dot.getBoundingClientRect();
              const middle = (r.top + r.bottom) / 2;
              return middle >= band.top && middle <= band.bottom;
            });
            const name = li.children[1].getBoundingClientRect();
            return {
              name: li.children[1].textContent,
              lines:
                (new Set(text.map((r) => Math.round(r.top))).size || 1) +
                (dotsOnLine ? 0 : 1),
              insideCell:
                box.left >= cell.left - 0.5 && box.right <= cell.right + 0.5,
              insideDemo:
                box.top >= demoBox.top - 0.5 &&
                box.bottom <= demoBox.bottom + 0.5,
              clearOfName: box.bottom <= name.top + 0.5,
            };
          })
        );
      expect(cells).toHaveLength(5);
      for (const c of cells) {
        expect(c, c.name ?? "").toMatchObject({
          lines: 1,
          insideCell: true,
          insideDemo: true,
          clearOfName: true,
        });
      }
    });
  }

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

    for (const [width, height] of WIDTHS) {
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
