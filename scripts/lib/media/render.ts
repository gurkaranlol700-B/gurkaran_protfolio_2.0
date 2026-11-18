/**
 * Renders a self-contained HTML string to a PNG with Playwright's Chromium.
 * Used for the typographic covers, the Cambrian composition and the OG card.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser } from "@playwright/test";
import { TOKEN_CSS, escapeHtml, fillTemplate, fontFaceCss } from "./fonts";
import { projectBySlug, codeNameFor, codeTagFor } from "./project-meta";

const TEMPLATE_DIR = path.join(process.cwd(), "scripts", "cover-template");

export function readTemplate(name: string): string {
  return readFileSync(path.join(TEMPLATE_DIR, name), "utf8");
}

/** Bytes of the template files, so editing a template invalidates the hash. */
export function templateFingerprint(): string {
  return ["cover.html", "og.html", "cambrian.html"]
    .map((f) => readTemplate(f))
    .join("\n--\n");
}

export async function launch(): Promise<Browser> {
  return chromium.launch();
}

export async function renderHtml(
  browser: Browser,
  html: string,
  size: { w: number; h: number }
): Promise<Buffer> {
  const page = await browser.newPage({
    viewport: { width: size.w, height: size.h },
    deviceScaleFactor: 1,
  });
  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.waitForFunction(() => document.body.dataset.ready === "1");
    return await page.screenshot({
      type: "png",
      clip: { x: 0, y: 0, width: size.w, height: size.h },
    });
  } finally {
    await page.close();
  }
}

/** The 1600x1000 typographic cover for a `kind: "type"` slug. */
export async function renderTypeCover(
  browser: Browser,
  slug: string
): Promise<Buffer> {
  const p = projectBySlug(slug);
  if (!p || p.kind !== "type") {
    throw new Error(`"${slug}" is not a typographic-cover project`);
  }
  const html = fillTemplate(readTemplate("cover.html"), {
    FONTS: fontFaceCss(),
    TOKENS: TOKEN_CSS,
    SCENE: p.scene ?? "paper",
    TAG: escapeHtml(codeTagFor(slug)),
    KIND: escapeHtml(codeNameFor(slug)),
    TITLE: escapeHtml(p.title),
    STACK: escapeHtml(p.stack ?? ""),
  });
  return renderHtml(browser, html, { w: 1600, h: 1000 });
}

/** The 1200x630 OG card: cover centred on paper with a mono CODE// label. */
export async function renderOg(
  browser: Browser,
  slug: string,
  coverWebp: Buffer
): Promise<Buffer> {
  const html = fillTemplate(readTemplate("og.html"), {
    FONTS: fontFaceCss(),
    TOKENS: TOKEN_CSS,
    LABEL: escapeHtml(codeTagFor(slug)),
    COVER: `data:image/webp;base64,${coverWebp.toString("base64")}`,
  });
  return renderHtml(browser, html, { w: 1200, h: 630 });
}

/** Three book fronts side by side on paper (1600x1000). */
export async function renderThree(
  browser: Browser,
  fronts: [Buffer, Buffer, Buffer]
): Promise<Buffer> {
  const uri = (b: Buffer) => `data:image/jpeg;base64,${b.toString("base64")}`;
  const html = fillTemplate(readTemplate("cambrian.html"), {
    TOKENS: TOKEN_CSS,
    A: uri(fronts[0]),
    B: uri(fronts[1]),
    C: uri(fronts[2]),
  });
  return renderHtml(browser, html, { w: 1600, h: 1000 });
}
