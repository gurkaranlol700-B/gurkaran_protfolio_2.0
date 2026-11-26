/**
 * Builds the five full-bleed shots of the trailer intro's work reel
 * (src/components/intro). Run by hand when a shot changes; the outputs are
 * committed:
 *
 *   npx tsx scripts/intro-shots.ts
 *
 * Every shot has two framings of the same subject:
 *   wide  16:9  public/media/intro/shot-N-{1280,1920,2560}.{avif,webp}
 *   tall  9:16  public/media/intro/shot-N-tall-{720,1080}.{avif,webp}
 * A width is only written when the master is big enough (see MAX_UPSCALE),
 * so a shot from a 1920px source has no 2560w file. Each file is held under
 * a byte cap (CAP); the script prints what one visitor downloads.
 * It also writes src/components/intro/shots.generated.ts (captions, URLs,
 * dimensions, bytes).
 *
 * The sources are the owner's own renders and captures, outside this repo.
 * Every one was looked at before use: public projects only, no editor
 * widgets, no prices, nothing personal.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { Code } from "../src/lib/codes";
import type {
  IntroShotFile,
  IntroShotSet,
} from "../src/components/intro/types";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "media", "intro");
const GENERATED = path.join(
  ROOT,
  "src",
  "components",
  "intro",
  "shots.generated.ts"
);

const CLAUDE = "C:/Users/Intel/Desktop/claude";
const CAMBRIAN = `${CLAUDE}/traverse-site/img`;
/** SEAWALL's corridor, captured from the game (see the shot). */
const SEAWALL = `${CLAUDE}/portfolio-media-src/captures/seawall/corridor-3840.png`;
/** The corridor is a dark frame: lift it, and let the light clip. */
const SEAWALL_TONE = { a: 1.9, b: -6 };

/** Night, oklch(12% 0.012 265), as sRGB: the intro's background. */
const NIGHT_HEX = "#04060a";

const FRAMINGS = {
  wide: { widths: [1280, 1920, 2560], ratio: 9 / 16 },
  tall: { widths: [720, 1080], ratio: 16 / 9 },
} as const;
type Framing = keyof typeof FRAMINGS;

/** Byte cap per output width. Shot 1 at 1920w must stay under 160 KB. */
const CAP: Record<number, number> = {
  720: 70 * 1024,
  1080: 150 * 1024,
  1280: 90 * 1024,
  1920: 160 * 1024,
  2560: 240 * 1024,
};
/** Write a width only if it enlarges the master by at most this much. */
const MAX_UPSCALE = 1.25;

type Region = { left: number; top: number; width: number; height: number };
/** A linear level after the grade: out = a * in + b. */
type Tone = { a: number; b: number };
type Master = { image: Buffer; width: number; maxUpscale?: number };

type ShotSpec = {
  code: Code;
  /** For this file only: never written to the client data. */
  title: string;
  verb: string;
  line: string;
  wide: () => Promise<Master>;
  tall: () => Promise<Master>;
};

// ------------------------------------------------------------------ helpers

async function crop(
  file: string,
  region: Region,
  grade: "mono" | "color",
  tone: Tone = { a: 1, b: 0 },
  maxUpscale?: number
): Promise<Master> {
  const base = sharp(file).extract(region);
  const graded =
    grade === "mono" ? base.grayscale() : base.modulate({ saturation: 0.9 });
  // sharp runs a pipeline's steps in its own order: level in a fresh one
  const image = await sharp(await graded.png().toBuffer())
    .linear(tone.a, tone.b)
    .png()
    .toBuffer();
  return { image, width: region.width, maxUpscale };
}

/** A night canvas with a soft pool of light centred on (cx, cy). */
function stage(w: number, h: number, cx: number, cy: number, r: number) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<defs><radialGradient id="g" cx="${cx}" cy="${cy}" r="${r}" gradientUnits="userSpaceOnUse">` +
      `<stop offset="0" stop-color="#d9dde6" stop-opacity="0.2"/>` +
      `<stop offset="0.55" stop-color="#d9dde6" stop-opacity="0.05"/>` +
      `<stop offset="1" stop-color="#d9dde6" stop-opacity="0"/></radialGradient></defs>` +
      `<rect width="${w}" height="${h}" fill="${NIGHT_HEX}"/>` +
      `<rect width="${w}" height="${h}" fill="url(#g)"/></svg>`
  );
}

/** A soft elliptical floor shadow. */
function floorShadow(w: number, h: number, cx: number, cy: number, rx: number) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<defs><radialGradient id="s"><stop offset="0" stop-color="#000" stop-opacity="0.85"/>` +
      `<stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>` +
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${Math.round(rx / 9)}" fill="url(#s)"/></svg>`
  );
}

/** The V4 solitaire poster (a transparent PNG-like render) lit on night. */
async function ring(
  w: number,
  h: number,
  size: number,
  cx: number,
  cy: number
): Promise<Master> {
  const poster = await sharp(
    `${CLAUDE}/vaid-jewellers/public/v4/posters/solitaire-ring-white.webp`
  )
    .resize(size, size, { kernel: "lanczos3" })
    .png()
    .toBuffer();
  const image = await sharp(stage(w, h, cx, cy - size * 0.05, size * 0.75))
    .composite([
      { input: floorShadow(w, h, cx, cy + size * 0.42, size * 0.3) },
      {
        input: poster,
        left: Math.round(cx - size / 2),
        top: Math.round(cy - size / 2),
      },
    ])
    .png()
    .toBuffer();
  // the poster is 1200px: anything above that is an enlargement of it
  return { image, width: w, maxUpscale: (1200 / size) * MAX_UPSCALE * 1.0001 };
}

type CoverPlacement = {
  file: string;
  height: number;
  dx: number;
  dy: number;
  angle: number;
};

/** Front covers of the anthology, fanned on night (drawn in array order). */
async function fan(
  w: number,
  h: number,
  covers: readonly CoverPlacement[]
): Promise<Master> {
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const layers: OverlayOptions[] = [];
  for (const { file, height, dx, dy, angle } of covers) {
    const cover = await sharp(file)
      .resize({ height, kernel: "lanczos3" })
      .png()
      .toBuffer({ resolveWithObject: true });
    const { width: cw, height: ch } = cover.info;
    const pad = 80;
    // sharp runs composite after blur and rotate in one pipeline, so each
    // step gets its own: shadow shape, blur, card, rotate.
    const shape = await sharp({
      create: {
        width: cw + pad * 2,
        height: ch + pad * 2,
        channels: 4,
        background: clear,
      },
    })
      .composite([
        {
          input: {
            create: {
              width: cw,
              height: ch,
              channels: 4,
              background: { r: 0, g: 0, b: 0, alpha: 0.8 },
            },
          },
          left: pad,
          top: pad + 24,
        },
      ])
      .png()
      .toBuffer();
    const shadow = await sharp(shape).blur(34).png().toBuffer();
    const card = await sharp(shadow)
      .composite([{ input: cover.data, left: pad, top: pad }])
      .png()
      .toBuffer();
    const turned = await sharp(card)
      .rotate(angle, { background: clear })
      .png()
      .toBuffer({ resolveWithObject: true });
    layers.push({
      input: turned.data,
      left: Math.round(w / 2 + dx - turned.info.width / 2),
      top: Math.round(h / 2 + dy - turned.info.height / 2),
    });
  }
  const image = await sharp(stage(w, h, w / 2, h * 0.45, w * 0.6))
    .composite(layers)
    .png()
    .toBuffer();
  // the covers are drawn at about their own size (1150px tall)
  return { image, width: w, maxUpscale: 1.0001 };
}

async function still(file: string, width: number): Promise<Master> {
  return { image: await sharp(file).png().toBuffer(), width };
}

// -------------------------------------------------------------------- shots

const SHOTS: readonly ShotSpec[] = [
  {
    // The V4 3D ring (its own poster render: no shop UI, no prices), lit on
    // night. White gold, so nothing reads as yellow. Wide: the ring sits
    // right of centre and a little high, clear of the verb (bottom-left).
    code: "web",
    title: "Vaid Jewellers V4",
    verb: "Build",
    line: "a store you can hold",
    wide: () => ring(2560, 1440, 1380, 1760, 640),
    tall: () => ring(1080, 1920, 1060, 540, 820),
  },
  {
    // The game's first corridor, straight down to its one ceiling light, in
    // black and white. A 3840x2160 HighResShot from a standalone -game run
    // (Lumen with ray tracing; no editor, no HUD), so nothing is enlarged.
    // Wide: the corridor sits in the left third, so the caption (bottom-
    // right) lies on the dark near wall, clear of the corridor's lit jamb.
    // Tall: the full height, centred on the corridor.
    code: "game",
    title: "SEAWALL",
    verb: "Play",
    line: "an island that fights back",
    wide: () =>
      crop(
        SEAWALL,
        { left: 1120, top: 160, width: 2688, height: 1512 },
        "mono",
        SEAWALL_TONE
      ),
    tall: () =>
      crop(
        SEAWALL,
        { left: 1342, top: 0, width: 1215, height: 2160 },
        "mono",
        SEAWALL_TONE
      ),
  },
  {
    // The robot built through the Blender MCP server, re-rendered from its
    // own .blend as a hero shot (Cycles; portfolio-media-src/_tools/intro/
    // render_robot_direct.py): low camera, hard rims, coral glow, night.
    code: "auto",
    title: "Blender MCP robot",
    verb: "Direct",
    line: "a robot made by talking to Blender",
    wide: () =>
      still(
        `${CLAUDE}/portfolio-media-src/renders/robot-direct-wide.png`,
        2560
      ),
    tall: () =>
      still(
        `${CLAUDE}/portfolio-media-src/renders/robot-direct-tall.png`,
        1080
      ),
  },
  {
    // Five (wide) or three (tall) of the anthology's front covers: cool ones,
    // so no yellow reaches the reel.
    code: "design",
    title: "Cambrian Quill covers",
    verb: "Design",
    line: "covers for a real anthology",
    wide: () =>
      // smaller and lifted: every cover ends above 58% of the frame, so the
      // caption (bottom-right: tag, then verb from about 62%) stays clear
      fan(2560, 1440, [
        {
          file: `${CAMBRIAN}/06-voices-front.jpg`,
          height: 620,
          dx: -760,
          dy: -235,
          angle: -12,
        },
        {
          file: `${CAMBRIAN}/07-imprint-front.jpg`,
          height: 620,
          dx: 760,
          dy: -235,
          angle: 12,
        },
        {
          file: `${CAMBRIAN}/03-ridges-front.jpg`,
          height: 690,
          dx: -405,
          dy: -255,
          angle: -6,
        },
        {
          file: `${CAMBRIAN}/09-core-front.jpg`,
          height: 690,
          dx: 405,
          dy: -255,
          angle: 6,
        },
        {
          file: `${CAMBRIAN}/q08-the-monolith-front.jpg`,
          height: 760,
          dx: 0,
          dy: -265,
          angle: 0,
        },
      ]),
    // the same lift on phones: the cover ends above the caption
    tall: () =>
      fan(1080, 1920, [
        {
          file: `${CAMBRIAN}/03-ridges-front.jpg`,
          height: 860,
          dx: -440,
          dy: -200,
          angle: -8,
        },
        {
          file: `${CAMBRIAN}/09-core-front.jpg`,
          height: 860,
          dx: 440,
          dy: -200,
          angle: 8,
        },
        {
          file: `${CAMBRIAN}/q08-the-monolith-front.jpg`,
          height: 1000,
          dx: 0,
          dy: -260,
          angle: 0,
        },
      ]),
  },
  {
    // The AI01 sentinel, rendered on the GPU from its GLB (Blender Cycles;
    // portfolio-media-src/_tools/intro/render_ai01.py), coral emissive.
    code: "ai",
    title: "AI01 sentinel",
    verb: "Ship",
    line: "the robot that guards this site",
    wide: () =>
      still(`${CLAUDE}/portfolio-media-src/renders/ai01-wide.png`, 2560),
    tall: () =>
      still(`${CLAUDE}/portfolio-media-src/renders/ai01-tall.png`, 1080),
  },
];

// ----------------------------------------------------------------- encoding

async function encode(
  master: Buffer,
  format: "avif" | "webp",
  width: number,
  height: number
): Promise<Buffer> {
  const resized = await sharp(master)
    .resize(width, height, { fit: "cover", kernel: "lanczos3" })
    .toBuffer();
  const cap = CAP[width];
  for (let q = format === "avif" ? 54 : 76; q >= 26; q -= 4) {
    const out =
      format === "avif"
        ? await sharp(resized).avif({ quality: q, effort: 6 }).toBuffer()
        : await sharp(resized).webp({ quality: q, effort: 6 }).toBuffer();
    if (out.length <= cap) return out;
  }
  throw new Error(`${width}w ${format}: cannot fit under ${cap} B`);
}

async function framing(
  n: number,
  kind: Framing,
  master: Master
): Promise<IntroShotSet> {
  const { widths, ratio } = FRAMINGS[kind];
  const limit = master.width * (master.maxUpscale ?? MAX_UPSCALE);
  const fit = widths.filter((w) => w <= limit);
  if (fit.length === 0) throw new Error(`shot ${n} ${kind}: master too small`);
  const set: { avif: IntroShotFile[]; webp: IntroShotFile[] } = {
    avif: [],
    webp: [],
  };
  for (const format of ["avif", "webp"] as const) {
    for (const width of fit) {
      const height = Math.round(width * ratio);
      const data = await encode(master.image, format, width, height);
      const suffix = kind === "tall" ? "-tall" : "";
      const name = `shot-${n}${suffix}-${width}.${format}`;
      writeFileSync(path.join(OUT_DIR, name), data);
      set[format].push({
        src: `/media/intro/${name}`,
        width,
        height,
        bytes: data.length,
      });
      console.log(`${name.padEnd(26)} ${(data.length / 1024).toFixed(1)} KB`);
    }
  }
  return set;
}

/** What one visitor downloads: the largest file of each shot, one format. */
function visitor(sets: IntroShotSet[], format: "avif" | "webp") {
  return sets.reduce(
    (sum, s) => sum + s[format][s[format].length - 1].bytes,
    0
  );
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of readdirSync(OUT_DIR)) rmSync(path.join(OUT_DIR, f));
  const entries: string[] = [];
  const wides: IntroShotSet[] = [];
  const talls: IntroShotSet[] = [];
  for (const [i, spec] of SHOTS.entries()) {
    const n = i + 1;
    const wide = await framing(n, "wide", await spec.wide());
    const tall = await framing(n, "tall", await spec.tall());
    wides.push(wide);
    talls.push(tall);
    entries.push(
      `  ${JSON.stringify({
        n,
        code: spec.code,
        verb: spec.verb,
        line: spec.line,
        wide,
        tall,
      })},`
    );
  }
  const kb = (b: number) => `${(b / 1024).toFixed(0)} KB`;
  console.log(
    `one visitor, largest files: wide avif ${kb(visitor(wides, "avif"))}, wide webp ${kb(visitor(wides, "webp"))}, tall avif ${kb(visitor(talls, "avif"))}, tall webp ${kb(visitor(talls, "webp"))}`
  );
  writeFileSync(
    GENERATED,
    `// Generated by scripts/intro-shots.ts: do not edit by hand. Re-run\n//   npx tsx scripts/intro-shots.ts\nimport type { IntroShot } from "./types";\n\nexport const INTRO_SHOTS: readonly IntroShot[] = [\n${entries.join("\n")}\n];\n`
  );
  console.log(`wrote ${path.relative(ROOT, GENERATED)}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
