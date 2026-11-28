import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

import { site } from "../content/site";
import { CODE_LABEL } from "../src/lib/codes";
import { buildContent } from "../src/lib/content-core";

// /projects/[slug]: one static page per public or no-link project, and none
// for a hidden one. Playwright serves out/ with the production headers, so
// every page here runs under the real CSP: build first with `npm run build`.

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
/** Raw entries of no-link projects: their links are what must never ship. */
const noLink = content.all.filter((p) => p.visibility === "no-link");
const PROFILE_URLS = new Set(site.contact.github.map((g) => g.url));
// Must match metadataBase in src/app/layout.tsx (the live Vercel alias).
const ORIGIN =
  process.env.NEXT_PUBLIC_SITE_URL ??
  "https://gurkaran-portfolio-psi.vercel.app";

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

const facts = (page: Page) =>
  page.getByRole("region", { name: "Project facts" });

/** Every file under `dir`, recursively. */
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

test.describe("project pages", () => {
  test("exactly the public and no-link projects are generated", () => {
    const out = path.join(process.cwd(), "out", "projects");
    const generated = readdirSync(out).filter((name) =>
      existsSync(path.join(out, name, "index.html"))
    );
    expect(generated.sort()).toEqual(projects.map((p) => p.slug).sort());
    expect(hidden.length).toBeGreaterThan(0);
    for (const p of hidden) expect(generated).not.toContain(p.slug);
  });

  test("every page renders: title, summary, cover, facts, story, next, metadata", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors = collectErrors(page);
    for (const project of projects) {
      const route = `/projects/${project.slug}/`;
      await open(page, route);

      await expect(page).toHaveTitle(`${project.title} · Gurkaran`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        project.title
      );
      await expect(page.locator("main")).toContainText(project.summary);

      // the hero cover: AVIF source + WebP img at a fixed 1600x1000, decoded
      const hero = page.locator("main header picture").first();
      await expect(hero.locator("source")).toHaveAttribute(
        "type",
        "image/avif"
      );
      const img = hero.locator("img");
      await expect(img).toHaveAttribute("alt", project.cover.alt);
      await expect(img).toHaveAttribute("width", "1600");
      await expect(img).toHaveAttribute("height", "1000");
      await expect(img).toHaveAttribute("fetchpriority", "high");
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), {
          message: `${route} cover decodes`,
        })
        .toBeGreaterThan(0);

      // facts strip: CODE//NN, year, stack, status
      await expect(facts(page)).toContainText(
        new RegExp(`${CODE_LABEL[project.code]}//\\d{2}`)
      );
      await expect(facts(page)).toContainText(project.date.slice(0, 4));
      await expect(facts(page)).toContainText(project.stack[0]);
      if (project.role) await expect(facts(page)).toContainText(project.role);

      // the story's four parts, numbered from the markdown's h2s
      if (project.bodyHtml) {
        await expect(page.locator("[data-story] h2")).not.toHaveCount(0);
      }

      // the next project: a public page
      const next = page
        .getByRole("navigation", { name: "Next project" })
        .getByRole("link");
      const href = await next.getAttribute("href");
      expect(projects.map((p) => `/projects/${p.slug}/`)).toContain(href);
      expect(href).not.toBe(route);

      // metadata: description, canonical, OG image (og.png, 1200x630)
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        project.summary
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        `${ORIGIN}${route}`
      );
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        "content",
        `${ORIGIN}/media/${project.slug}/og.png`
      );
      await expect(
        page.locator('meta[property="og:image:width"]')
      ).toHaveAttribute("content", "1200");
    }
    expect(errors).toEqual([]);
  });

  test("public pages link Live / Repo / Download exactly as their entry says", async ({
    page,
  }) => {
    for (const project of projects.filter((p) => p.visibility === "public")) {
      await open(page, `/projects/${project.slug}/`);
      const expected = (
        [
          ["live", "Live"],
          ["repo", "Repo"],
          ["download", "Download"],
        ] as const
      ).flatMap(([key, label]) =>
        project.links?.[key] ? [[label, project.links[key]]] : []
      );
      const got = await facts(page)
        .getByRole("link")
        .evaluateAll((links) =>
          links.map((a) => [a.textContent, a.getAttribute("href")])
        );
      expect(got, project.slug).toEqual(expected);
    }
  });

  test("no-link pages carry no repo, live or download link anywhere", async ({
    page,
    request,
  }) => {
    expect(noLink.length).toBeGreaterThan(0);
    for (const project of noLink) {
      const route = `/projects/${project.slug}/`;
      await open(page, route);
      await expect(facts(page).getByRole("link")).toHaveCount(0);
      await expect(page.locator("[data-project-link]")).toHaveCount(0);

      // the only off-site links on the page are the site's GitHub profiles
      const external = await page
        .locator('a[href^="http"]')
        .evaluateAll((links) => links.map((a) => a.getAttribute("href")!));
      for (const href of external) {
        expect(PROFILE_URLS.has(href), `${route}: ${href}`).toBe(true);
      }
      await expect(page.locator('main a[href^="http"]')).toHaveCount(0);

      // and the entry's own link values are in neither the HTML nor the RSC
      // payload a client navigation fetches
      const files = [
        route,
        `${route}index.txt`,
        `${route}__next._full.txt`,
        `${route}__next.projects/$d$slug/__PAGE__.txt`,
      ];
      for (const file of files) {
        const res = await request.get(file);
        expect(res.status(), file).toBe(200);
        const body = await res.text();
        for (const value of Object.values(project.links ?? {})) {
          expect(body, file).not.toContain(value);
        }
        if (project.repo) expect(body, file).not.toContain(project.repo);
      }
    }
  });

  test("nothing in out/ mentions a hidden project (HTML, _next, RSC .txt)", () => {
    const files = walk(path.join(process.cwd(), "out")).filter((f) =>
      /\.(html|txt|js|json|css|xml|webmanifest|map)$/i.test(f)
    );
    expect(files.some((f) => f.includes(`${path.sep}_next${path.sep}`))).toBe(
      true
    );
    expect(files.some((f) => f.endsWith(".txt"))).toBe(true);
    const needles = hidden.flatMap((p) => [p.slug, p.title]);
    expect(needles.length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8").toLowerCase();
      for (const needle of needles) {
        if (text.includes(needle.toLowerCase())) {
          hits.push(`${path.relative(process.cwd(), file)}: ${needle}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  test("Next project walks the whole archive in date order and wraps", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const errors = collectErrors(page);
    await open(page, `/projects/${projects[0].slug}/`);
    const visited: string[] = [];
    for (let i = 0; i < projects.length; i++) {
      visited.push(
        (await page.getByRole("heading", { level: 1 }).textContent()) ?? ""
      );
      const next = page
        .getByRole("navigation", { name: "Next project" })
        .getByRole("link");
      const title = (await next.textContent()) ?? "";
      await next.click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
      // a client navigation lands at the top of the new page
      await expect
        .poll(() => page.evaluate(() => window.scrollY))
        .toBeLessThan(2);
    }
    expect(visited).toEqual(projects.map((p) => p.title));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      projects[0].title
    );
    expect(errors).toEqual([]);
  });

  test("All work goes back to the archive", async ({ page }) => {
    await open(page, `/projects/${projects[0].slug}/`);
    // the footer has an "All work" link too: this is the one above the title
    await page
      .getByRole("main")
      .getByRole("link", { name: "All work" })
      .click();
    await expect(page).toHaveURL(/\/work\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Work");
  });

  for (const width of [360, 390, 768, 1440]) {
    test(`no horizontal overflow at ${width}px on any project page`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      for (const project of projects) {
        const route = `/projects/${project.slug}/`;
        await open(page, route, width, 900);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        expect(overflow, route).toBeLessThanOrEqual(0);
      }
    });
  }
});

// The Vaid Jewellers gallery (Task 19): six demo captures, each in its own
// shape (phones are tall, desktops 16:10), lazily loaded.
test.describe("Vaid Jewellers gallery", () => {
  const GALLERY = "section[aria-labelledby=gallery-title] img";

  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
  ]) {
    test(`six images, true to their shape, inside the page at ${width}px`, async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await open(page, "/projects/vaid-jewellers/", width, height);
      const imgs = page.locator(GALLERY);
      await expect(imgs).toHaveCount(6);
      await expect(
        page.getByRole("heading", { level: 2, name: "Gallery" })
      ).toBeVisible();
      // lazy: bring each one in, then check what was drawn
      for (let i = 0; i < 6; i += 1) {
        await imgs.nth(i).scrollIntoViewIfNeeded();
        await expect
          .poll(() =>
            imgs.nth(i).evaluate((el) => (el as HTMLImageElement).naturalWidth)
          )
          .toBeGreaterThan(0);
      }
      const shapes = await imgs.evaluateAll((els) =>
        els.map((el) => {
          const img = el as HTMLImageElement;
          const box = img.getBoundingClientRect();
          return {
            alt: img.alt,
            lazy: img.loading,
            natural: [img.naturalWidth, img.naturalHeight],
            attrs: [
              Number(img.getAttribute("width")),
              Number(img.getAttribute("height")),
            ],
            drawn: [box.width, box.height],
            right: box.right,
          };
        })
      );
      for (const s of shapes) {
        expect(s.lazy).toBe("lazy");
        expect(s.natural).toEqual(s.attrs);
        expect(Math.max(...s.natural)).toBeLessThanOrEqual(1600);
        // not stretched: the drawn shape is the image's own, within 1%
        expect(s.drawn[0] / s.drawn[1]).toBeCloseTo(
          s.natural[0] / s.natural[1],
          1
        );
        expect(s.right).toBeLessThanOrEqual(width);
        expect(s.drawn[1]).toBeLessThanOrEqual(600);
        expect(s.alt).toMatch(/^Version [1-4] of the Vaid Jewellers/);
        // no price and no phone number in the words
        expect(s.alt).not.toMatch(/₹|\bRs\b|\d{5}|\+91/);
        // no shop address either: only "Tanda, Punjab" may name a place
        expect(s.alt).not.toMatch(/City Centre|Urmar/i);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        )
      ).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });
  }

  test("every gallery file is in out/ with its AVIF and 640 renditions", () => {
    const dir = path.join(process.cwd(), "out", "media", "vaid-jewellers");
    const names = projects
      .find((p) => p.slug === "vaid-jewellers")!
      .gallery!.map((g) => path.basename(g.src, ".webp"));
    expect(names).toHaveLength(6);
    for (const name of names) {
      for (const f of [name, `${name}-640`]) {
        for (const ext of ["webp", "avif"]) {
          expect(existsSync(path.join(dir, `${f}.${ext}`)), `${f}.${ext}`).toBe(
            true
          );
        }
      }
    }
  });
});

test.describe("screenshots (qa/phase-3/task-12)", () => {
  // a public client demo, a public game, a no-link app
  const SHOTS = ["vaid-jewellers", "seawall", "beacon"];

  test("captures 3 project pages at 1440 and 390 (chromium)", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "screenshots are chromium-only");
    test.setTimeout(120_000);
    for (const slug of SHOTS) {
      for (const [width, height] of [
        [1440, 900],
        [390, 844],
      ] as const) {
        await open(page, `/projects/${slug}/?qa=freeze`, width, height);
        // decode every image first (the next project's thumb is lazy)
        for (const img of await page.locator("main img").all()) {
          await img.scrollIntoViewIfNeeded();
          await expect
            .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
            .toBeGreaterThan(0);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(300);
        const file = `qa/phase-3/task-12/project-${slug}-${width}`;
        await page.screenshot({ path: `${file}.png` });
        await page.screenshot({ path: `${file}-full.png`, fullPage: true });
      }
    }
  });
});
