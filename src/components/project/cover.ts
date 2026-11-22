/**
 * Where a project's cover files live. The media pipeline writes, for every
 * project with a conventional cover (`/media/<slug>/cover.webp`, 1600x1000):
 * `cover-640` / `cover-960` / `cover` in WebP and AVIF, plus `og.png`
 * (1200x630). Any other cover (a GitHub card's social image, the placeholder)
 * is served as it is: no renditions are assumed for it.
 */

type CoverOf = {
  slug: string;
  cover: { src: string; alt: string; w: number; h: number };
};

/** The rendition widths the pipeline writes; 1600 is `cover.*` itself. */
export type CoverWidth = 640 | 960 | 1600;

export type CoverImage = {
  /** The <img> src (WebP, the smallest width asked for). */
  src: string;
  /** WebP srcset; absent for a non-conventional cover. */
  srcSet?: string;
  /** AVIF srcset for an optional <source>; absent for a non-conventional cover. */
  avifSrcSet?: string;
  /** Intrinsic size, for the width/height attributes (no layout shift). */
  w: number;
  h: number;
};

function isConventional({ slug, cover }: CoverOf): boolean {
  return cover.src === `/media/${slug}/cover.webp`;
}

function file(slug: string, width: CoverWidth, ext: "webp" | "avif") {
  const name = width === 1600 ? "cover" : `cover-${width}`;
  return `/media/${slug}/${name}.${ext}`;
}

/** The cover's sources at these widths (ascending), or the cover as it is. */
export function coverImage(
  project: CoverOf,
  widths: readonly CoverWidth[]
): CoverImage {
  const { slug, cover } = project;
  if (!isConventional(project) || widths.length === 0) {
    return { src: cover.src, w: cover.w, h: cover.h };
  }
  const set = (ext: "webp" | "avif") =>
    widths.map((w) => `${file(slug, w, ext)} ${w}w`).join(", ");
  return {
    src: file(slug, widths[0], "webp"),
    srcSet: set("webp"),
    avifSrcSet: set("avif"),
    w: cover.w,
    h: cover.h,
  };
}

export type OgImage = {
  url: string;
  width: number;
  height: number;
  alt: string;
};

/**
 * The share image: `og.png` for a conventional cover; otherwise the cover
 * itself when it is a local raster file; else none (the site default).
 */
export function ogImage(project: CoverOf): OgImage | undefined {
  const { slug, cover } = project;
  if (isConventional(project)) {
    return {
      url: `/media/${slug}/og.png`,
      width: 1200,
      height: 630,
      alt: cover.alt,
    };
  }
  if (/^\/[^/].*\.(png|jpe?g|webp)$/i.test(cover.src)) {
    return { url: cover.src, width: cover.w, height: cover.h, alt: cover.alt };
  }
  return undefined;
}
