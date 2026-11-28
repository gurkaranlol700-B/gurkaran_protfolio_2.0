// @vitest-environment node
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  copySite,
  isQaPath,
  stripQaFromSitemap,
  toVercelConfig,
  toVercelSource,
} from "./deploy-vercel";

describe("toVercelSource", () => {
  it("maps the Netlify catch-all to Vercel's regex form", () => {
    expect(toVercelSource("/*")).toBe("/(.*)");
  });

  it("maps a nested wildcard", () => {
    expect(toVercelSource("/media/*")).toBe("/media/(.*)");
  });
});

describe("toVercelConfig", () => {
  it("keeps every header and turns on trailing slashes", () => {
    const config = toVercelConfig([
      {
        path: "/*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
    ]);
    expect(config.trailingSlash).toBe(true);
    expect(config.headers).toEqual([
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "default-src 'self'" },
        ],
      },
    ]);
  });
});

describe("isQaPath", () => {
  it("matches the QA routes' folders, pages and payloads", () => {
    for (const p of [
      "specimen",
      "specimen/index.html",
      "specimen/index.txt",
      "specimen/__next.specimen/__PAGE__.txt",
      "qa-models",
      "qa-models/index.html",
      String.raw`qa-models\__next._full.txt`,
      "specimen.html",
      "specimen.txt",
      "qa-models.html",
    ]) {
      expect(isQaPath(p), p).toBe(true);
    }
  });

  it("keeps real pages, even ones that mention a QA word", () => {
    for (const p of [
      "",
      "index.html",
      "work/index.html",
      "projects/vaid-jewellers/index.html",
      "_next/static/chunks/specimen.js",
      "media/specimen/cover.webp",
      "specimens/index.html",
      "qa-models-extra/index.html",
    ]) {
      expect(isQaPath(p), p).toBe(false);
    }
  });
});

describe("stripQaFromSitemap", () => {
  it("removes only the QA entries", () => {
    const xml = `<urlset>
  <url><loc>https://example.com/work/</loc></url>
  <url>
    <loc>https://example.com/specimen/</loc>
    <lastmod>2026-01-01</lastmod>
  </url>
  <url><loc>https://example.com/qa-models/</loc></url>
  <url><loc>https://example.com/projects/vaid-jewellers/</loc></url>
</urlset>`;
    const out = stripQaFromSitemap(xml);
    expect(out).not.toContain("specimen");
    expect(out).not.toContain("qa-models");
    expect(out).toContain("https://example.com/work/");
    expect(out).toContain("https://example.com/projects/vaid-jewellers/");
  });
});

describe("copySite", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  function build() {
    const base = mkdtempSync(path.join(tmpdir(), "deploy-vercel-"));
    dirs.push(base);
    const source = path.join(base, "out");
    const files = [
      "index.html",
      "work/index.html",
      "work/index.txt",
      "projects/vaid-jewellers/index.html",
      "projects/vaid-jewellers/index.txt",
      "specimen/index.html",
      "specimen/index.txt",
      "specimen/__next.specimen/__PAGE__.txt",
      "qa-models/index.html",
      "qa-models/index.txt",
      "qa-models/__next._tree.txt",
      "_next/static/app.js",
    ];
    for (const f of files) {
      mkdirSync(path.dirname(path.join(source, f)), { recursive: true });
      writeFileSync(path.join(source, f), f);
    }
    writeFileSync(
      path.join(source, "sitemap.xml"),
      `<urlset>\n<url><loc>https://x.test/work/</loc></url>\n<url><loc>https://x.test/specimen/</loc></url>\n<url><loc>https://x.test/qa-models/</loc></url>\n</urlset>\n`
    );
    return { source, target: path.join(base, "stage") };
  }

  it("leaves /specimen and /qa-models out of the upload", () => {
    const { source, target } = build();
    copySite(source, target);
    for (const gone of [
      "specimen",
      "specimen/index.html",
      "specimen/index.txt",
      "specimen/__next.specimen/__PAGE__.txt",
      "qa-models",
      "qa-models/index.html",
      "qa-models/index.txt",
      "qa-models/__next._tree.txt",
    ]) {
      expect(existsSync(path.join(target, gone)), gone).toBe(false);
    }
    const sitemap = readFileSync(path.join(target, "sitemap.xml"), "utf8");
    expect(sitemap).not.toMatch(/specimen|qa-models/);
    expect(sitemap).toContain("https://x.test/work/");
  });

  it("keeps the real pages and assets", () => {
    const { source, target } = build();
    copySite(source, target);
    for (const kept of [
      "index.html",
      "work/index.html",
      "work/index.txt",
      "projects/vaid-jewellers/index.html",
      "projects/vaid-jewellers/index.txt",
      "_next/static/app.js",
    ]) {
      expect(existsSync(path.join(target, kept)), kept).toBe(true);
    }
  });

  it("does not touch the source build (the e2e suite still has both pages)", () => {
    const { source, target } = build();
    copySite(source, target);
    expect(existsSync(path.join(source, "specimen/index.html"))).toBe(true);
    expect(existsSync(path.join(source, "qa-models/index.html"))).toBe(true);
  });
});
