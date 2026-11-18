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
  OG,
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
  what: string
): Promise<{ buf: Buffer; quality: number }> {
  let last = 0;
  for (const quality of QUALITY_STEPS) {
    const buf = await sharp(base)
      .webp({ quality, effort: 6, smartSubsample: true })
      .toBuffer();
    last = buf.byteLength;
    if (buf.byteLength <= COVER_BUDGET_BYTES) return { buf, quality };
  }
  assertBudget(what, last); // throws with the numbers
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
        const r = await processSlug(slug, { force, cache, getBrowser });
        if (r === "built") built++;
        else {
          skipped++;
          console.log(`skipped ${slug}  (inputs unchanged)`);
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
