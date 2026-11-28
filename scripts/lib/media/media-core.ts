/**
 * Pure parts of the media pipeline (no sharp, no fs): crop maths, the size
 * budget, the hidden-project refusal and the input hash. scripts/media.ts
 * does the I/O around these.
 */
import { createHash } from "node:crypto";

export const COVER = { w: 1600, h: 1000 } as const; // 16:10
export const OG = { w: 1200, h: 630 } as const;
export const COVER_QUALITY = 80;
export const COVER_BUDGET_BYTES = 180 * 1024;

/** Widths of the cover renditions; heights keep the 16:10 ratio. */
export const COVER_WIDTHS = [1600, 960, 640] as const;

export function variantName(width: number): string {
  return width === COVER.w ? "cover" : `cover-${width}`;
}

export function variantHeight(width: number): number {
  return Math.round((width * COVER.h) / COVER.w);
}

// ------------------------------------------------------------------ crop

export type Rect = { x: number; y: number; w: number; h: number };
/** sharp's `extract` shape. */
export type Extract = {
  left: number;
  top: number;
  width: number;
  height: number;
};

function isPosInt(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n > 0;
}

/** Validates a parsed crop.json. Throws a readable error. */
export function parseCrop(value: unknown): Rect {
  const v = value as Partial<Rect> | null;
  const ok =
    !!v &&
    typeof v === "object" &&
    typeof v.x === "number" &&
    Number.isInteger(v.x) &&
    v.x >= 0 &&
    typeof v.y === "number" &&
    Number.isInteger(v.y) &&
    v.y >= 0 &&
    isPosInt(v.w) &&
    isPosInt(v.h);
  if (!ok) {
    throw new Error(
      "crop.json must be {x,y,w,h}: x,y integers >= 0 and w,h positive integers (source px)"
    );
  }
  return { x: v.x!, y: v.y!, w: v.w!, h: v.h! };
}

/**
 * The source rectangle to extract so the result has `aspect` (w/h).
 * - no `crop`: the largest centred rectangle with that aspect;
 * - `crop`: it must lie inside the image; if it is not already `aspect` it is
 *   trimmed about its own centre (never grown), so the result always stays
 *   inside the crop the author drew.
 */
export function cropRect(
  srcW: number,
  srcH: number,
  aspect: number,
  crop?: Rect
): Extract {
  if (!isPosInt(srcW) || !isPosInt(srcH)) {
    throw new RangeError(`bad source size ${srcW}x${srcH}`);
  }
  if (!(aspect > 0)) throw new RangeError(`bad aspect ${aspect}`);
  const box: Rect = crop ?? { x: 0, y: 0, w: srcW, h: srcH };
  if (box.x + box.w > srcW || box.y + box.h > srcH) {
    throw new RangeError(
      `crop ${box.w}x${box.h}@${box.x},${box.y} falls outside the ${srcW}x${srcH} source`
    );
  }
  let width = box.w;
  let height = Math.round(width / aspect);
  if (height > box.h) {
    height = box.h;
    width = Math.round(height * aspect);
  }
  return {
    left: box.x + Math.floor((box.w - width) / 2),
    top: box.y + Math.floor((box.h - height) / 2),
    width,
    height,
  };
}

// --------------------------------------------------------- compose modes

export type Background = "night" | "paper";
export type CropSpec = {
  /** Source rectangle to use; the whole image when absent (contain only). */
  rect?: Rect;
  /**
   * `cover`: fill 1600x1000, trimming what does not fit (the default).
   * `contain`: keep the whole rectangle, scaled to fit inside the padded
   * canvas and centred on a night or paper background.
   */
  mode: "cover" | "contain";
  background: Background;
  /** contain: space kept clear on every side of the canvas, px. */
  padding: number;
  /** contain: largest scale factor allowed (1 = never upscale). */
  maxScale: number;
};

const SPEC_KEYS = new Set([
  "x",
  "y",
  "w",
  "h",
  "mode",
  "background",
  "padding",
  "maxScale",
]);

/** Parses a whole crop.json: a bare {x,y,w,h} (cover) or a contain spec. */
export function parseCropSpec(value: unknown): CropSpec {
  if (!value || typeof value !== "object") {
    throw new Error("crop.json must be an object");
  }
  const v = value as Record<string, unknown>;
  for (const k of Object.keys(v)) {
    if (!SPEC_KEYS.has(k)) throw new Error(`crop.json: unknown key "${k}"`);
  }
  const mode = v.mode ?? "cover";
  if (mode !== "cover" && mode !== "contain") {
    throw new Error('crop.json: mode must be "cover" or "contain"');
  }
  const background = v.background ?? "night";
  if (background !== "night" && background !== "paper") {
    throw new Error('crop.json: background must be "night" or "paper"');
  }
  const padding = v.padding ?? 0;
  if (
    typeof padding !== "number" ||
    !Number.isInteger(padding) ||
    padding < 0
  ) {
    throw new Error("crop.json: padding must be an integer >= 0");
  }
  const maxScale = v.maxScale ?? Infinity;
  if (typeof maxScale !== "number" || !(maxScale > 0)) {
    throw new Error("crop.json: maxScale must be a number > 0");
  }
  const hasRect = ["x", "y", "w", "h"].some((k) => k in v);
  if (mode === "cover" && !hasRect) {
    throw new Error("crop.json: cover mode needs {x,y,w,h}");
  }
  return {
    rect: hasRect ? parseCrop(v) : undefined,
    mode,
    background,
    padding,
    maxScale,
  };
}

export type ContainLayout = {
  width: number;
  height: number;
  left: number;
  top: number;
  scale: number;
};

/**
 * Where a srcW x srcH image goes on a canvas so it fits inside the padding,
 * is centred, and is never scaled past `maxScale`.
 */
export function containLayout(
  srcW: number,
  srcH: number,
  canvasW: number,
  canvasH: number,
  padding = 0,
  maxScale = Infinity
): ContainLayout {
  if (!isPosInt(srcW) || !isPosInt(srcH)) {
    throw new RangeError(`bad source size ${srcW}x${srcH}`);
  }
  const boxW = canvasW - 2 * padding;
  const boxH = canvasH - 2 * padding;
  if (boxW <= 0 || boxH <= 0) throw new RangeError("padding leaves no room");
  const scale = Math.min(boxW / srcW, boxH / srcH, maxScale);
  const width = Math.min(boxW, Math.round(srcW * scale));
  const height = Math.min(boxH, Math.round(srcH * scale));
  return {
    width,
    height,
    left: Math.round((canvasW - width) / 2),
    top: Math.round((canvasH - height) / 2),
    scale,
  };
}

// --------------------------------------------------------------- gallery

/** A gallery image keeps its own shape; this caps its long side, px. */
export const GALLERY_MAX_SIDE = 1600;
/** Extra rendition widths, largest first (the full size is `gallery-<name>`). */
export const GALLERY_WIDTHS = [960, 640] as const;
/** The largest a gallery WebP may be (a phone capture is 739x1600). */
export const GALLERY_BUDGET_BYTES = 300 * 1024;

export type GalleryVariant = {
  /** "" for the full size, else "-960" / "-640": the file-name suffix. */
  suffix: string;
  width: number;
  height: number;
};

/**
 * The renditions of one gallery image: the full size (the source's own shape,
 * never upscaled, long side at most GALLERY_MAX_SIDE), then each of
 * GALLERY_WIDTHS that is narrower than the full size and whose height stays
 * inside the long-side cap (a tall phone capture drops the 960).
 */
export function galleryVariants(srcW: number, srcH: number): GalleryVariant[] {
  if (!isPosInt(srcW) || !isPosInt(srcH)) {
    throw new RangeError(`bad source size ${srcW}x${srcH}`);
  }
  const k = Math.min(1, GALLERY_MAX_SIDE / Math.max(srcW, srcH));
  const full = {
    suffix: "",
    width: Math.max(1, Math.round(srcW * k)),
    height: Math.max(1, Math.round(srcH * k)),
  };
  const out: GalleryVariant[] = [full];
  for (const width of GALLERY_WIDTHS) {
    const height = Math.round((width * full.height) / full.width);
    if (width < full.width && height <= GALLERY_MAX_SIDE) {
      out.push({ suffix: `-${width}`, width, height });
    }
  }
  return out;
}

export function galleryFile(name: string, variant: GalleryVariant): string {
  return `gallery-${name}${variant.suffix}`;
}

export type GalleryEntry = {
  /** kebab-case; the files are gallery-<name>*. */
  name: string;
  /** Path under media-src/<slug>/, no `..`, no drive, no leading slash. */
  file: string;
  /** Source rectangle to keep; the whole image when absent. */
  rect?: Rect;
};

const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Validates a parsed media-src/<slug>/gallery.json: { "images": [...] }. */
export function parseGalleryManifest(value: unknown): GalleryEntry[] {
  const v = value as { images?: unknown } | null;
  if (!v || typeof v !== "object" || !Array.isArray(v.images)) {
    throw new Error('gallery.json must be {"images": [...]}');
  }
  if (v.images.length === 0) throw new Error("gallery.json lists no images");
  const seen = new Set<string>();
  return v.images.map((raw: unknown, i) => {
    const e = raw as Record<string, unknown>;
    const at = `gallery.json image ${i + 1}`;
    if (!e || typeof e !== "object") throw new Error(`${at}: not an object`);
    for (const k of Object.keys(e)) {
      if (!["name", "file", "x", "y", "w", "h"].includes(k)) {
        throw new Error(`${at}: unknown key "${k}"`);
      }
    }
    if (typeof e.name !== "string" || !NAME_RE.test(e.name)) {
      throw new Error(`${at}: name must be kebab-case (a-z, 0-9, -)`);
    }
    if (seen.has(e.name)) throw new Error(`${at}: duplicate name "${e.name}"`);
    seen.add(e.name);
    const f = e.file;
    if (
      typeof f !== "string" ||
      !f ||
      /^([a-zA-Z]:|[\/])/.test(f) ||
      f.split(/[\/]/).includes("..")
    ) {
      throw new Error(
        `${at}: file must be a relative path under media-src/<slug>/`
      );
    }
    const hasRect = ["x", "y", "w", "h"].some((k) => k in e);
    return {
      name: e.name,
      file: f,
      rect: hasRect ? parseCrop(e) : undefined,
    };
  });
}

// ------------------------------------------------------------ token colour

/** Token colours as OKLCH (src/styles/tokens.css): [L (0-1), C, hue deg]. */
export const TOKEN_OKLCH = {
  paper: [0.965, 0.004, 260],
  night: [0.12, 0.012, 265],
} as const;

/** OKLCH to 8-bit sRGB (clamped), for the canvases sharp paints itself. */
export function oklchToRgb(
  l: number,
  c: number,
  hueDeg: number
): { r: number; g: number; b: number } {
  const h = (hueDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const enc = (x: number) => {
    const v = Math.min(1, Math.max(0, x));
    const g = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(g * 255);
  };
  return { r: enc(lin[0]), g: enc(lin[1]), b: enc(lin[2]) };
}

export function backgroundRgb(bg: Background) {
  const [l, c, h] = TOKEN_OKLCH[bg];
  return oklchToRgb(l, c, h);
}

// ---------------------------------------------------------------- budget

export type BudgetResult = { ok: boolean; bytes: number; limit: number };

export function checkBudget(
  bytes: number,
  limit: number = COVER_BUDGET_BYTES
): BudgetResult {
  return { ok: bytes <= limit, bytes, limit };
}

export function assertBudget(
  what: string,
  bytes: number,
  limit: number = COVER_BUDGET_BYTES
): void {
  const r = checkBudget(bytes, limit);
  if (!r.ok) {
    throw new Error(
      `${what} is ${(bytes / 1024).toFixed(1)} KB, over the ${(limit / 1024).toFixed(0)} KB budget`
    );
  }
}

// ------------------------------------------------------------ visibility

export type Visibility = "public" | "no-link" | "hidden";

/**
 * Throws unless `slug` may be processed:
 * - a slug not on the allow-list is refused (so a hidden project with no
 *   entry yet still cannot get media);
 * - an entry whose visibility is `hidden` is refused;
 * - `entryVisibility === undefined` means no content entry exists yet (Task 8
 *   may not have landed), which is allowed for an allow-listed slug.
 */
export function assertProcessable(
  slug: string,
  entryVisibility: Visibility | undefined,
  allowed: readonly string[]
): void {
  if (!allowed.includes(slug)) {
    throw new Error(`refusing "${slug}": not one of the known media projects`);
  }
  if (entryVisibility === "hidden") {
    throw new Error(
      `refusing "${slug}": the project is hidden, so it gets no public media`
    );
  }
}

// ------------------------------------------------------------------ hash

/** Stable digest of a slug's inputs; the order of `parts` does not matter. */
export function hashInputs(
  parts: ReadonlyArray<{ name: string; data: Uint8Array | string }>
): string {
  const h = createHash("sha256");
  for (const p of [...parts].sort((a, b) => a.name.localeCompare(b.name))) {
    const len = typeof p.data === "string" ? p.data.length : p.data.byteLength;
    h.update(`${p.name}\0${len}\0`);
    h.update(p.data);
    h.update("\0");
  }
  return h.digest("hex");
}
