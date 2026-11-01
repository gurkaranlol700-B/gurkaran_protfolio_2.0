import { expect, test, type Page } from "@playwright/test";

// Archivo is font-display: swap. Until it arrives the browser draws the tuned
// Arial fallbacks from tokens.css; when it lands, nothing may re-wrap or move.
// The font response is held back on purpose so the swap happens in view.

const HERO_B = 'figure[data-option="B"][data-scene="light"]';

type Shift = { value: number; hadRecentInput: boolean; sources: string[] };

declare global {
  interface Window {
    __shifts: Shift[];
  }
}

/** Geometry of headline B: the paragraph box and each line's text extent. */
function headlineGeometry(page: Page) {
  return page.evaluate((heroSelector) => {
    const p = document.querySelector(`${heroSelector} p`)!;
    const box = p.getBoundingClientRect();
    const lines = Array.from(p.children).map((line) => {
      const rects: DOMRect[] = [];
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        rects.push(
          ...Array.from(range.getClientRects()).filter((r) => r.width > 0)
        );
      }
      return {
        lineBoxes: new Set(rects.map((r) => Math.round(r.top))).size,
        width:
          Math.max(...rects.map((r) => r.right)) -
          Math.min(...rects.map((r) => r.left)),
      };
    });
    return {
      top: box.top,
      height: box.height,
      centre: box.left + box.width / 2,
      lines,
    };
  }, HERO_B);
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
] as const) {
  test(`a late Archivo swap neither re-wraps nor shifts headline B at ${width}px (CLS < 0.05)`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== "chromium",
      "the Layout Instability API is Chromium-only"
    );
    await page.setViewportSize({ width, height });

    let releaseFonts!: () => void;
    const fontsHeld = new Promise<void>((resolve) => {
      releaseFonts = resolve;
    });
    await page.route("**/*.woff2", async (route) => {
      await fontsHeld;
      await route.continue();
    });
    await page.addInitScript(() => {
      window.__shifts = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as unknown as Array<{
          value: number;
          hadRecentInput: boolean;
          sources?: Array<{ node?: Node | null }>;
        }>) {
          window.__shifts.push({
            value: entry.value,
            hadRecentInput: entry.hadRecentInput,
            sources: (entry.sources ?? []).map((s) =>
              s.node instanceof Element
                ? `${s.node.tagName}.${s.node.className}`
                : String(s.node?.nodeName)
            ),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await page.goto("/specimen/#option-b", { waitUntil: "domcontentloaded" });
    await page.locator(`${HERO_B} p`).first().waitFor();
    // let the fallback paint settle, then confirm Archivo is still pending
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 300)))
    );
    expect(
      await page.evaluate(() => document.fonts.check("650 16px archivo"))
    ).toBe(false);
    const fallback = await headlineGeometry(page);
    const shiftsBeforeSwap = await page.evaluate(() => window.__shifts.length);

    releaseFonts();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.fonts.check("650 16px archivo"))
    ).toBe(true);
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 300)))
    );
    const swapped = await headlineGeometry(page);
    const shifts = await page.evaluate(() => window.__shifts);
    const swapShifts = shifts.slice(shiftsBeforeSwap);
    const cls = swapShifts
      .filter((s) => !s.hadRecentInput)
      .reduce((sum, s) => sum + s.value, 0);

    test.info().annotations.push({
      type: `font swap at ${width}px`,
      description: JSON.stringify({ cls, fallback, swapped, swapShifts }),
    });

    // no re-wrap: each line is still one line box
    expect(fallback.lines.map((l) => l.lineBoxes)).toEqual([1, 1]);
    expect(swapped.lines.map((l) => l.lineBoxes)).toEqual([1, 1]);
    // the block does not move or change height; it stays centred
    expect(Math.abs(swapped.top - fallback.top)).toBeLessThan(1);
    expect(Math.abs(swapped.height - fallback.height)).toBeLessThan(1);
    expect(Math.abs(swapped.centre - fallback.centre)).toBeLessThan(1);
    // the fallback's line widths are within 3% of Archivo's
    swapped.lines.forEach((line, i) => {
      expect(
        Math.abs(line.width - fallback.lines[i].width) / line.width
      ).toBeLessThan(0.03);
    });
    expect(cls).toBeLessThan(0.05);
  });
}
