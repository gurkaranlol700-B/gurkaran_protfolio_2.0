/**
 * Media pipeline: raw covers in, web-ready covers out.
 *
 *   npx tsx scripts/media.ts [slug ...] [--force]
 *
 * Input  (git-ignored): media-src/<slug>/cover.(png|jpg|jpeg|webp)
 *                       media-src/<slug>/crop.json   optional, one of:
 *                         {x,y,w,h}                  cover: crop to 16:10 (source px)
 *                         {"mode":"contain", "background":"night|paper",
 *                          "padding":N, "maxScale":S, x,y,w,h optional}
 *                                                    contain: keep the whole image
 *                                                    (or the x,y,w,h part of it) on
 *                                                    a token-coloured canvas
 * Output (committed):   public/media/<slug>/cover.webp      1600x1000, q80, <= 180 KB
 *                                            cover-960.webp, cover-640.webp
 *                                            cover.avif, cover-960.avif, cover-640.avif
 *                                            og.png           1200x630, cover on paper + CODE// label
 *                       public/media/covers.json   slug -> { kind: "photo" | "type" }
 *
 * Gallery mode (additive; the covers are untouched):
 *
 *   npx tsx scripts/media.ts --gallery [slug ...] [--force]    galleries only
 *   A plain run does the covers, then the gallery of any slug that has one.
 *
 * Input  (git-ignored): media-src/<slug>/gallery.json
 *                         {"images":[{"name":"v1-mobile","file":"gallery/v1-mobile.png",
 *                                     "x":0,"y":130,"w":2880,"h":1670}, ...]}
 *                       name is kebab-case; file is relative to media-src/<slug>/;
 *                       x,y,w,h (source px) are optional (the whole image otherwise).
 * Output (committed):   public/media/<slug>/gallery-<name>.{webp,avif}: the image's
 *                       own shape, long side <= 1600, never upscaled; plus
 *                       gallery-<name>-960 and -640 (by width) wherever narrower
 *                       than the full size and no taller than 1600 px.
 *
 * Rules: idempotent (a slug whose inputs hash the same, and whose outputs
 * exist, is skipped); hidden projects are refused (visibility is read with
 * content-core's parser; a project file that fails to parse also refuses);
 * `typographic` covers are drawn first by scripts/cover-template/render-covers.ts.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { validateProjectFile } from "../src/lib/content-core";
import {
  COVER,
  COVER_BUDGET_BYTES,
  COVER_QUALITY,
  COVER_WIDTHS,
  GALLERY_BUDGET_BYTES,
  OG,
  galleryFile,
  galleryVariants,
  parseGalleryManifest,
  assertBudget,
  assertProcessable,
  cropRect,
  hashInputs,
  parseCropSpec,
  containLayout,
  backgroundRgb,
  TOKEN_OKLCH,
  variantHeight,
  variantName,
  type Visibility,
} from "./lib/media/media-core";
import { TOKEN_CSS, fontFaceCss } from "./lib/media/fonts";
import {
  MEDIA_PROJECTS,
  MEDIA_SLUGS,
  codeTagFor,
} from "./lib/media/project-meta";
import { launch, renderOg, templateFingerprint } from "./lib/media/render";

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, "media-src");
const OUT_DIR = path.join(ROOT, "public", "media");
const CONTENT_DIR = path.join(ROOT, "content", "projects");
const CACHE_FILE = path.join(SRC_DIR, ".media-cache.json");

/** Bump when the encoding settings or the OG layout change. */
const PIPELINE_VERSION = "1";
const AVIF_QUALITY = 55;
const QUALITY_STEPS = [COVER_QUALITY, 75, 70, 65, 60];
const SRC_EXTS = ["png", "jpg", "jpeg", "webp"];

// ------------------------------------------------------------------ inputs

/** Visibility from content/projects/<slug>.md; undefined when no entry yet. */
function entryVisibility(slug: string): Visibility | undefined {
  const file = path.join(CONTENT_DIR, `${slug}.md`);
  if (!existsSync(file)) return undefined;
  const r = validateProjectFile(`${slug}.md`, readFileSync(file, "utf8"));
  if (!r.ok) {
    // fail closed: an entry we cannot read might be a hidden one
    throw new Error(
      `refusing "${slug}": content/projects/${slug}.md does not parse (${r.issues[0]?.message})`
    );
  }
  return r.project.visibility;
}

function findSource(slug: string): string {
  for (const ext of SRC_EXTS) {
    const f = path.join(SRC_DIR, slug, `cover.${ext}`);
    if (existsSync(f)) return f;
  }
  throw new Error(`no media-src/${slug}/cover.(${SRC_EXTS.join("|")}) found`);
}

function outputsOf(slug: string): string[] {
  const dir = path.join(OUT_DIR, slug);
  const files = [path.join(dir, "og.png")];
  for (const w of COVER_WIDTHS) {
    for (const ext of ["webp", "avif"]) {
      files.push(path.join(dir, `${variantName(w)}.${ext}`));
    }
  }
  return files;
}

type Cache = Record<string, string>;
function readCache(): Cache {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, "utf8")) as Cache;
  } catch {
    return {};
  }
}

// ------------------------------------------------------------------ encode

async function encodeCover(
  base: Buffer,
  what: string,
  budget: number = COVER_BUDGET_BYTES
): Promise<{ buf: Buffer; quality: number }> {
  let last = 0;
  for (const quality of QUALITY_STEPS) {
    const buf = await sharp(base)
      .webp({ quality, effort: 6, smartSubsample: true })
      .toBuffer();
    last = buf.byteLength;
    if (buf.byteLength <= budget) return { buf, quality };
  }
  assertBudget(what, last, budget); // throws with the numbers
  throw new Error("unreachable");
}

type Result = "built" | "skipped";

async function processSlug(
  slug: string,
  opts: {
    force: boolean;
    cache: Cache;
    getBrowser: () => ReturnType<typeof launch>;
  }
): Promise<Result> {
  assertProcessable(slug, entryVisibility(slug), MEDIA_SLUGS);

  const srcFile = findSource(slug);
  const cropFile = path.join(SRC_DIR, slug, "crop.json");
  const cropText = existsSync(cropFile) ? readFileSync(cropFile, "utf8") : "";
  const srcBytes = readFileSync(srcFile);

  const hash = hashInputs([
    { name: "cover", data: srcBytes },
    { name: "crop", data: cropText },
    { name: "tag", data: codeTagFor(slug) },
    { name: "version", data: PIPELINE_VERSION },
    { name: "templates", data: templateFingerprint() },
    // the OG label's fonts and the token values the templates and canvases use
    { name: "fonts", data: fontFaceCss() + TOKEN_CSS },
    {
      name: "encode",
      data: JSON.stringify({
        COVER_QUALITY,
        QUALITY_STEPS,
        AVIF_QUALITY,
        COVER_BUDGET_BYTES,
        TOKEN_OKLCH,
      }),
    },
  ]);
  const complete = outputsOf(slug).every((f) => existsSync(f));
  if (!opts.force && complete && opts.cache[slug] === hash) return "skipped";

  const meta = await sharp(srcBytes).metadata();
  if (!meta.width || !meta.height) throw new Error(`cannot read ${srcFile}`);
  const spec = cropText ? parseCropSpec(JSON.parse(cropText)) : undefined;

  // Lossless 1600x1000 master; every rendition is made from it.
  let master: Buffer;
  let describe: string;
  if (spec?.mode === "contain") {
    // keep the whole rectangle, centred on a night/paper canvas
    const box = spec.rect ?? { x: 0, y: 0, w: meta.width, h: meta.height };
    cropRect(meta.width, meta.height, box.w / box.h, box); // bounds check
    const lay = containLayout(
      box.w,
      box.h,
      COVER.w,
      COVER.h,
      spec.padding,
      spec.maxScale
    );
    const piece = await sharp(srcBytes)
      .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
      .resize(lay.width, lay.height, { kernel: "lanczos3" })
      .png()
      .toBuffer();
    master = await sharp({
      create: {
        width: COVER.w,
        height: COVER.h,
        channels: 3,
        background: backgroundRgb(spec.background),
      },
    })
      .composite([{ input: piece, left: lay.left, top: lay.top }])
      .png()
      .toBuffer();
    describe = `contain ${box.w}x${box.h}@${box.x},${box.y} -> ${lay.width}x${lay.height} (x${lay.scale.toFixed(2)}) on ${spec.background}`;
  } else {
    const rect = cropRect(
      meta.width,
      meta.height,
      COVER.w / COVER.h,
      spec?.rect
    );
    master = await sharp(srcBytes)
      .extract(rect)
      .resize(COVER.w, COVER.h, { kernel: "lanczos3" })
      .png()
      .toBuffer();
    describe = `crop ${rect.width}x${rect.height}@${rect.left},${rect.top}`;
  }

  const outDir = path.join(OUT_DIR, slug);
  mkdirSync(outDir, { recursive: true });

  const main = await encodeCover(master, `public/media/${slug}/cover.webp`);
  const written: string[] = [];
  for (const w of COVER_WIDTHS) {
    const name = variantName(w);
    const scaled =
      w === COVER.w
        ? master
        : await sharp(master)
            .resize(w, variantHeight(w), { kernel: "lanczos3" })
            .png()
            .toBuffer();
    const webp =
      w === COVER.w
        ? main.buf
        : await sharp(scaled)
            .webp({ quality: main.quality, effort: 6, smartSubsample: true })
            .toBuffer();
    const avif = await sharp(scaled)
      .avif({ quality: AVIF_QUALITY, effort: 6 })
      .toBuffer();
    writeFileSync(path.join(outDir, `${name}.webp`), webp);
    writeFileSync(path.join(outDir, `${name}.avif`), avif);
    written.push(`${name}.webp ${(webp.byteLength / 1024).toFixed(0)}K`);
  }

  const browser = await opts.getBrowser();
  const ogRaw = await renderOg(browser, slug, main.buf);
  const og = await sharp(ogRaw)
    .resize(OG.w, OG.h)
    .png({ compressionLevel: 9, palette: true, quality: 92, effort: 10 })
    .toBuffer();
  writeFileSync(path.join(outDir, "og.png"), og);
  written.push(`og.png ${(og.byteLength / 1024).toFixed(0)}K`);

  opts.cache[slug] = hash;
  console.log(
    `built   ${slug}  (q${main.quality}, ${describe})  ${written.join("  ")}`
  );
  return "built";
}

// ----------------------------------------------------------------- gallery

const GALLERY_VERSION = "1";

function galleryManifestPath(slug: string): string {
  return path.join(SRC_DIR, slug, "gallery.json");
}

type Variants = ReturnType<typeof galleryVariants>;

type GalleryJob = {
  name: string;
  src: Buffer;
  extract: { left: number; top: number; width: number; height: number };
  variants: Variants;
};

/** Reads gallery.json and its images, and works out each one's renditions. */
async function readGallery(
  slug: string
): Promise<{ text: string; jobs: GalleryJob[] }> {
  const text = readFileSync(galleryManifestPath(slug), "utf8");
  const dir = path.resolve(SRC_DIR, slug);
  const jobs: GalleryJob[] = [];
  for (const e of parseGalleryManifest(JSON.parse(text))) {
    const file = path.resolve(dir, e.file);
    if (!file.startsWith(dir + path.sep)) {
      throw new Error(
        `gallery image "${e.name}": ${e.file} is outside media-src/${slug}`
      );
    }
    if (!existsSync(file)) {
      throw new Error(
        `gallery image "${e.name}": media-src/${slug}/${e.file} not found`
      );
    }
    const src = readFileSync(file);
    const meta = await sharp(src).metadata();
    if (!meta.width || !meta.height) {
      throw new Error(`gallery image "${e.name}": cannot read ${e.file}`);
    }
    const box = e.rect ?? { x: 0, y: 0, w: meta.width, h: meta.height };
    if (box.x + box.w > meta.width || box.y + box.h > meta.height) {
      throw new Error(
        `gallery image "${e.name}": crop ${box.w}x${box.h}@${box.x},${box.y} falls outside the ${meta.width}x${meta.height} source`
      );
    }
    jobs.push({
      name: e.name,
      src,
      extract: { left: box.x, top: box.y, width: box.w, height: box.h },
      variants: galleryVariants(box.w, box.h),
    });
  }
  return { text, jobs };
}

async function processGallery(
  slug: string,
  opts: { force: boolean; cache: Cache }
): Promise<Result> {
  assertProcessable(slug, entryVisibility(slug), MEDIA_SLUGS);
  const { text, jobs } = await readGallery(slug);
  const outDir = path.join(OUT_DIR, slug);

  const hash = hashInputs([
    { name: "manifest", data: text },
    ...jobs.map((j) => ({ name: `img:${j.name}`, data: j.src })),
    { name: "version", data: GALLERY_VERSION },
    {
      name: "encode",
      data: JSON.stringify({
        COVER_QUALITY,
        QUALITY_STEPS,
        AVIF_QUALITY,
        GALLERY_BUDGET_BYTES,
      }),
    },
  ]);
  const key = `gallery:${slug}`;
  const complete = jobs.every((j) =>
    j.variants.every((v) =>
      ["webp", "avif"].every((ext) =>
        existsSync(path.join(outDir, `${galleryFile(j.name, v)}.${ext}`))
      )
    )
  );
  if (!opts.force && complete && opts.cache[key] === hash) return "skipped";

  mkdirSync(outDir, { recursive: true });
  for (const j of jobs) {
    const full = j.variants[0];
    // lossless master at the full size; every rendition is made from it
    const master = await sharp(j.src)
      .extract(j.extract)
      .resize(full.width, full.height, { kernel: "lanczos3" })
      .png()
      .toBuffer();
    const main = await encodeCover(
      master,
      `public/media/${slug}/gallery-${j.name}.webp`,
      GALLERY_BUDGET_BYTES
    );
    const written: string[] = [];
    for (const v of j.variants) {
      const scaled =
        v === full
          ? master
          : await sharp(master)
              .resize(v.width, v.height, { kernel: "lanczos3" })
              .png()
              .toBuffer();
      const webp =
        v === full
          ? main.buf
          : await sharp(scaled)
              .webp({
                quality: main.quality,
                effort: 6,
                smartSubsample: true,
              })
              .toBuffer();
      const avif = await sharp(scaled)
        .avif({ quality: AVIF_QUALITY, effort: 6 })
        .toBuffer();
      const base = galleryFile(j.name, v);
      writeFileSync(path.join(outDir, `${base}.webp`), webp);
      writeFileSync(path.join(outDir, `${base}.avif`), avif);
      written.push(
        `${v.width}x${v.height} ${(webp.byteLength / 1024).toFixed(0)}K`
      );
    }
    console.log(
      `built   ${slug}/gallery-${j.name}  (q${main.quality})  ${written.join("  ")}`
    );
  }
  opts.cache[key] = hash;
  return "built";
}

// ---------------------------------------------------------------- manifest

/** public/media/covers.json: which covers are real and which are drawn. */
function writeManifest(): void {
  const manifest: Record<string, { kind: "photo" | "type" }> = {};
  for (const p of MEDIA_PROJECTS) {
    if (existsSync(path.join(OUT_DIR, p.slug, "cover.webp"))) {
      manifest[p.slug] = { kind: p.kind };
    }
  }
  writeFileSync(
    path.join(OUT_DIR, "covers.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );
}

// -------------------------------------------------------------------- main

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const galleryOnly = args.includes("--gallery");
  const wanted = args.filter((a) => !a.startsWith("--"));
  const slugs = wanted.length ? wanted : [...MEDIA_SLUGS];

  const cache = readCache();
  let browserPromise: ReturnType<typeof launch> | undefined;
  const getBrowser = () => (browserPromise ??= launch());

  let failed = 0;
  let built = 0;
  let skipped = 0;
  try {
    for (const slug of slugs) {
      try {
        if (!galleryOnly) {
          const r = await processSlug(slug, { force, cache, getBrowser });
          if (r === "built") built++;
          else {
            skipped++;
            console.log(`skipped ${slug}  (inputs unchanged)`);
          }
        }
        // a slug with a gallery.json also gets its gallery
        if (existsSync(galleryManifestPath(slug))) {
          const r = await processGallery(slug, { force, cache });
          if (r === "built") built++;
          else {
            skipped++;
            console.log(`skipped ${slug} gallery  (inputs unchanged)`);
          }
        } else if (galleryOnly) {
          console.log(`no gallery for ${slug}`);
        }
      } catch (err) {
        failed++;
        console.error(
          `FAILED  ${slug}: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  } finally {
    if (browserPromise) await (await browserPromise).close();
  }

  mkdirSync(SRC_DIR, { recursive: true });
  writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2) + "\n");
  mkdirSync(OUT_DIR, { recursive: true });
  writeManifest();
  console.log(`\n${built} built, ${skipped} skipped, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
