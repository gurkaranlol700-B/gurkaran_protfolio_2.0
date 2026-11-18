import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

// Checks the processed covers in public/media the way a browser sees them:
// every listed slug decodes as 1600x1000 WebP and AVIF, the renditions keep
// 16:10, og.png is 1200x630, and no hidden project has a media folder. The
// Windows WebKit build Playwright ships cannot decode AVIF at all, so AVIF is
// only decoded under Chromium; WebKit still checks the WebP and PNG files and
// that every AVIF twin exists (the site serves AVIF as an optional <source>). No site build or server
// is needed: the images are opened straight from disk.

const MEDIA = path.join(process.cwd(), "public", "media");
const manifest = JSON.parse(
  readFileSync(path.join(MEDIA, "covers.json"), "utf8")
) as Record<string, { kind: "photo" | "type" }>;
const slugs = Object.keys(manifest);

const FILES: Array<[string, number, number]> = [
  ["cover.webp", 1600, 1000],
  ["cover.avif", 1600, 1000],
  ["cover-960.webp", 960, 600],
  ["cover-960.avif", 960, 600],
  ["cover-640.webp", 640, 400],
  ["cover-640.avif", 640, 400],
  ["og.png", 1200, 630],
];

test("the manifest lists the 17 media projects with a valid kind", () => {
  expect(slugs).toHaveLength(17);
  for (const s of slugs) expect(["photo", "type"]).toContain(manifest[s].kind);
});

test("a hidden project has no media folder", () => {
  expect(existsSync(path.join(MEDIA, "wukong-ngplus-research"))).toBe(false);
  expect(slugs).not.toContain("wukong-ngplus-research");
});

for (const slug of slugs) {
  test(`${slug}: covers decode at their stated sizes`, async ({
    page,
    browserName,
  }) => {
    await page.goto("about:blank");
    for (const [file, w, h] of FILES) {
      const full = path.join(MEDIA, slug, file);
      expect(existsSync(full), `${slug}/${file} exists`).toBe(true);
      if (file.endsWith(".avif") && browserName === "webkit") continue;
      const bytes = readFileSync(full).toString("base64");
      const mime = file.endsWith(".png")
        ? "image/png"
        : file.endsWith(".avif")
          ? "image/avif"
          : "image/webp";
      const got = await page.evaluate(
        async ([src]) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          return [img.naturalWidth, img.naturalHeight] as [number, number];
        },
        [`data:${mime};base64,${bytes}`]
      );
      expect(got, `${slug}/${file}`).toEqual([w, h]);
    }
  });
}

test("cover.webp stays inside the 180 KB budget", () => {
  for (const slug of slugs) {
    const { size } = statSync(path.join(MEDIA, slug, "cover.webp"));
    expect(size, `${slug}/cover.webp`).toBeLessThanOrEqual(180 * 1024);
  }
});
