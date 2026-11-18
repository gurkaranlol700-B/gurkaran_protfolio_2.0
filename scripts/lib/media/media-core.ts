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
