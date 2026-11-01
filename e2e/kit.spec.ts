import { expect, test } from "@playwright/test";

// Kit behaviour that only a real browser can show: the cascade of the scene
// tokens, and media-query driven hit targets.

test.describe("data-scene-colors", () => {
  test("switches the semantic colours for its subtree without painting a background", async ({
    page,
  }) => {
    await page.goto("/");
    const r = await page.evaluate(() => {
      const host = document.createElement("div");
      host.innerHTML = `
        <div data-scene="light">
          <nav data-scene-colors="dark"><span>Work</span></nav>
          <section data-scene="dark"><span>Work</span></section>
        </div>
        <div data-scene="dark">
          <nav data-scene-colors="light"><span>Work</span></nav>
          <section data-scene="light"><span>Work</span></section>
        </div>`;
      document.body.append(host);
      const read = (el: Element) => {
        const cs = getComputedStyle(el);
        return {
          background: cs.backgroundColor,
          color: cs.color,
          childColor: getComputedStyle(el.firstElementChild!).color,
          bg: cs.getPropertyValue("--bg"),
          fgMuted: cs.getPropertyValue("--fg-muted"),
          focus: cs.getPropertyValue("--focus"),
        };
      };
      const [darkNav, lightNav] = Array.from(host.querySelectorAll("nav"));
      const [darkScene, lightScene] = Array.from(
        host.querySelectorAll("section")
      );
      return {
        darkNav: read(darkNav),
        darkScene: read(darkScene),
        lightNav: read(lightNav),
        lightScene: read(lightScene),
      };
    });

    for (const [nav, scene] of [
      [r.darkNav, r.darkScene],
      [r.lightNav, r.lightScene],
    ] as const) {
      // no background of its own: the page behind shows through
      expect(nav.background).toBe("rgba(0, 0, 0, 0)");
      expect(scene.background).not.toBe("rgba(0, 0, 0, 0)");
      // the same tokens and text colour as the full scene
      expect(nav.color).toBe(scene.color);
      expect(nav.childColor).toBe(scene.color);
      expect(nav.bg).toBe(scene.bg);
      expect(nav.fgMuted).toBe(scene.fgMuted);
      expect(nav.focus).toBe(scene.focus);
    }
    expect(r.darkNav.color).not.toBe(r.lightNav.color);
  });
});

test.describe("rail on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("gives every dot a 44px target and keeps the dots their size", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/specimen/");
    expect(
      await page.evaluate(() => matchMedia("(pointer: coarse)").matches)
    ).toBe(true);

    const rail = page.getByRole("group", { name: "Scenes, paper sample" });
    await rail.scrollIntoViewIfNeeded();
    const buttons = await rail.locator("button").evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        const dot = getComputedStyle(el, "::before");
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height / 2;
        return {
          width: box.width,
          height: box.height,
          dot: [dot.width, dot.height],
          active: el.getAttribute("aria-current") === "step",
          // 20px from the centre in each direction still hits this button
          hits: [
            [cx - 20, cy],
            [cx + 20, cy],
            [cx, cy - 20],
            [cx, cy + 20],
          ].every(([x, y]) => document.elementFromPoint(x, y) === el),
        };
      })
    );
    expect(buttons.length).toBe(6);
    for (const b of buttons) {
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.hits).toBe(true);
      expect(b.dot).toEqual(b.active ? ["9px", "9px"] : ["5px", "5px"]);
    }
  });
});

test("rail dots stay 28px with a mouse", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/specimen/");
  expect(
    await page.evaluate(() => matchMedia("(pointer: coarse)").matches)
  ).toBe(false);
  const sizes = await page
    .getByRole("group", { name: "Scenes, paper sample" })
    .locator("button")
    .evaluateAll((els) =>
      els.map((el) => {
        const box = el.getBoundingClientRect();
        return [box.width, box.height];
      })
    );
  expect(sizes).toEqual(Array(6).fill([28, 28]));
});
