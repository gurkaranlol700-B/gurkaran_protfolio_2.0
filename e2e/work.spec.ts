import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { CODES, CODE_LABEL, CODE_NAME, type Code } from "../src/lib/codes";
import { buildContent, byCode } from "../src/lib/content-core";

// The /work archive and its six code pages: the server-rendered list (the
// accessible, crawlable baseline the Phase 4 drum builds on). Playwright
// serves out/ with the production headers, so every page here runs under the
// real CSP: build first with `npm run build`.

/** The content as the build sees it (the same pure loader, same files). */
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

const content = loadContent();
const projects = content.public;
const hidden = content.all.filter((p) => p.visibility === "hidden");

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

async function open(page: Page, route: string, width = 1440, height = 900) {
  await page.setViewportSize({ width, height });
  const response = await page.goto(route);
  expect(response?.status(), route).toBe(200);
  await page.evaluate(() => document.fonts.ready);
}

const list = (page: Page) => page.locator("main ol").first();
const rows = (page: Page) => list(page).locator("article");

/**
 * With motion allowed the drum (Phase 4) is the default view and the list
 * is hidden behind its "List" toggle: switch to it before using the rows.
 */
async function showList(page: Page) {
  const toggle = page.getByRole("button", { name: "List", exact: true });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(list(page)).toBeVisible();
}

/** [tag, title, href] for every row, in order. */
function readRows(page: Page) {
  return rows(page).evaluateAll((articles) =>
    articles.map((a) => {
      const link = a.querySelector("h2 a")!;
      return [
        a.querySelector("[data-card-tag]")?.textContent ?? "",
        link.textContent ?? "",
        link.getAttribute("href") ?? "",
      ];
    })
  );
}

/** Scroll each thumbnail into view (they are lazy) and wait for it to decode. */
async function expectThumbnailsDecode(page: Page) {
  const images = list(page).locator("img");
  const n = await images.count();
  for (let i = 0; i < n; i++) {
    const img = images.nth(i);
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), {
        message: `thumbnail ${i} decodes`,
      })
      .toBeGreaterThan(0);
  }
}

test.describe("/work", () => {
  test("lists every public project newest first, each linking to its page", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await open(page, "/work/");

    await expect(page).toHaveTitle("Work · Gurkaran");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Work");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("main")).toContainText(
      `${projects.length} projects`
    );

    const got = await readRows(page);
    expect(got.map(([, title]) => title)).toEqual(projects.map((p) => p.title));
    expect(got.map(([, , href]) => href)).toEqual(
      projects.map((p) => `/projects/${p.slug}/`)
    );
    for (const [tag] of got) expect(tag).toMatch(/^[A-Z0-9]+\/\/\d{2}$/);

    // every row: the cover-640 thumbnail (AVIF optional), year and status
    const first = rows(page).first();
    await expect(first.locator("picture source")).toHaveAttribute(
      "type",
      "image/avif"
    );
    await expect(first.locator("img")).toHaveAttribute(
      "src",
      `/media/${projects[0].slug}/cover-640.webp`
    );
    await expect(first.locator("img")).toHaveAttribute("width", "1600");
    await expect(first.locator("img")).toHaveAttribute("height", "1000");
    await expect(first).toContainText(projects[0].date.slice(0, 4));

    // the shell is the home page's
    await expect(
      page.getByRole("navigation", { name: "Primary" })
    ).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText("Let’s build");

    await showList(page);
    await expectThumbnailsDecode(page);
    expect(errors).toEqual([]);
  });

  test("the code tabs: ALL and the six codes, the current one marked", async ({
    page,
  }) => {
    await open(page, "/work/");
    const tabs = page
      .getByRole("navigation", { name: "Filter by code" })
      .getByRole("link");
    await expect(tabs).toHaveText([
      "All",
      ...CODES.map((c) => `${CODE_LABEL[c]}//`),
    ]);
    await expect(
      page.locator('[aria-current="page"][data-code-tab]')
    ).toHaveText("All");

    await tabs.filter({ hasText: "GAME//" }).click();
    await expect(page).toHaveURL(/\/work\/game\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      CODE_NAME.game
    );
    await expect(
      page.locator('[aria-current="page"][data-code-tab]')
    ).toHaveText("GAME//");
  });

  for (const code of CODES) {
    test(`/work/${code}/ lists the ${CODE_LABEL[code]}// projects (code or tag)`, async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await open(page, `/work/${code}/`);
      const expected = byCode(projects, code as Code);
      expect(expected.length).toBeGreaterThan(0);

      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        CODE_NAME[code]
      );
      await expect(page).toHaveTitle(
        `${CODE_NAME[code]} (${CODE_LABEL[code]}//) · Work · Gurkaran`
      );
      const got = await readRows(page);
      expect(got.map(([, title]) => title)).toEqual(
        expected.map((p) => p.title)
      );
      await expect(
        page.locator('[aria-current="page"][data-code-tab]')
      ).toHaveText(`${CODE_LABEL[code]}//`);
      expect(errors).toEqual([]);
    });
  }

  test("CODE//NN: one number per project, the same on every page, no gaps", async ({
    page,
  }) => {
    await open(page, "/work/");
    const all = new Map(
      (await readRows(page)).map(([tag, , href]) => [href, tag])
    );
    // within each code the numbers run 01..n
    for (const code of CODES) {
      const numbers = projects
        .filter((p) => p.code === code)
        .map((p) => all.get(`/projects/${p.slug}/`)!)
        .sort();
      expect(numbers).toEqual(
        numbers.map(
          (_, i) => `${CODE_LABEL[code]}//${String(i + 1).padStart(2, "0")}`
        )
      );
    }
    // a filtered page shows the same number
    for (const code of CODES) {
      await page.goto(`/work/${code}/`);
      for (const [tag, , href] of await readRows(page)) {
        expect(tag, href).toBe(all.get(href));
      }
    }
  });

  test("a row opens its project page", async ({ page }) => {
    const errors = collectErrors(page);
    await open(page, "/work/");
    await showList(page);
    const target = projects[2];
    await rows(page)
      .nth(2)
      .getByRole("link", { name: target.title, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/projects/${target.slug}/$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      target.title
    );
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeLessThan(2);
    expect(errors).toEqual([]);
  });

  test("an unknown code and a hidden project have no page", async ({
    request,
  }) => {
    expect((await request.get("/work/nope/")).status()).toBe(404);
    for (const p of hidden) {
      expect((await request.get(`/projects/${p.slug}/`)).status()).toBe(404);
    }
    const html = await (await request.get("/work/")).text();
    for (const p of hidden) {
      expect(html).not.toContain(p.slug);
      expect(html).not.toContain(p.title);
    }
  });

  for (const width of [360, 390, 768, 1440]) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      for (const route of ["/work/", "/work/design/"]) {
        await open(page, route, width, 900);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, route).toBeLessThanOrEqual(0);
      }
    });
  }
});

test.describe("screenshots (qa/phase-3/task-12)", () => {
  test("captures /work at 1440 and 390 (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(120_000);
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      await open(page, "/work/?qa=freeze", width, height);
      await expectThumbnailsDecode(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const file = `qa/phase-3/task-12/work-${width}`;
      await page.screenshot({ path: `${file}.png` });
      await page.screenshot({ path: `${file}-full.png`, fullPage: true });
    }
  });
});
