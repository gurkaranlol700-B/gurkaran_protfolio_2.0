/**
 * Makes public/media/about/ from the recipe in about-media.ts:
 *
 *   npx tsx src/components/about/make-about-media.ts
 *
 * Input (git-ignored): media-src/about/backdrop.png and robot.png, copies of
 * blender-mcp/shot_cine1.png and robot_hero.png (1920x1080 each).
 * Output (committed): public/media/about/<name>[-<width>].(webp|avif) at
 * every ABOUT_WIDTHS width, 16:9. A Node script (sharp), never imported by
 * the site.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

import {
  ABOUT_AVIF_QUALITY,
  ABOUT_IMAGE,
  ABOUT_RECIPE,
  ABOUT_WEBP_BUDGET_BYTES,
  ABOUT_WEBP_QUALITY_STEPS,
  ABOUT_WIDTHS,
  aboutFile,
  type AboutImageName,
} from "./about-media";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "public", "media", "about");
const height = (width: number) => Math.round((width * 9) / 16);

async function make(name: AboutImageName) {
  const recipe = ABOUT_RECIPE[name];
  const prepared = (width: number) => {
    let image = sharp(path.join(ROOT, recipe.source)).flatten({
      background: "#000000",
    });
    if (recipe.grayscale) image = image.grayscale();
    if (recipe.linear) image = image.linear(...recipe.linear);
    return image
      .resize(width, height(width), { kernel: "lanczos3", fit: "cover" })
      .png()
      .toBuffer();
  };

  // the WebP quality: the highest step at which the base rendition fits
  const base = await prepared(ABOUT_IMAGE.w);
  let quality: number = ABOUT_WEBP_QUALITY_STEPS[0];
  for (const q of ABOUT_WEBP_QUALITY_STEPS) {
    quality = q;
    const webp = await sharp(base)
      .webp({ quality: q, effort: 6, smartSubsample: true })
      .toBuffer();
    if (webp.byteLength <= ABOUT_WEBP_BUDGET_BYTES) break;
  }

  for (const width of ABOUT_WIDTHS) {
    const master = await prepared(width);
    const webp = await sharp(master)
      .webp({ quality, effort: 6, smartSubsample: true })
      .toBuffer();
    if (webp.byteLength > ABOUT_WEBP_BUDGET_BYTES) {
      throw new Error(`${name} ${width}: ${webp.byteLength} B over budget`);
    }
    const avif = await sharp(master)
      .avif({ quality: ABOUT_AVIF_QUALITY, effort: 6 })
      .toBuffer();
    const file = aboutFile(name, width);
    writeFileSync(path.join(OUT, `${file}.webp`), webp);
    writeFileSync(path.join(OUT, `${file}.avif`), avif);
    console.log(
      `${file}: webp q${quality} ${(webp.byteLength / 1024).toFixed(1)} KB, avif ${(avif.byteLength / 1024).toFixed(1)} KB`
    );
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  for (const name of Object.keys(ABOUT_RECIPE) as AboutImageName[]) {
    await make(name);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
