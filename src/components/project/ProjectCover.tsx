import { coverImage, type CoverWidth } from "./cover";

export type ProjectCoverProps = {
  slug: string;
  cover: { src: string; alt: string; w: number; h: number };
  /** Rendition widths to offer, ascending (the smallest is the <img> src). */
  widths: readonly CoverWidth[];
  /** The <img> sizes attribute for the layout it sits in. */
  sizes: string;
  /** "" marks it decorative (the title next to it says the same). */
  alt?: string;
  /** The page's main image: load it first, never lazily. */
  priority?: boolean;
  className?: string;
};

/**
 * A project cover as a <picture>: AVIF as an optional source, WebP as the
 * <img> (some browsers cannot decode AVIF). Fixed width/height from the
 * cover's intrinsic size, so the box is reserved before the image arrives.
 */
export function ProjectCover({
  slug,
  cover,
  widths,
  sizes,
  alt = cover.alt,
  priority = false,
  className,
}: ProjectCoverProps) {
  const image = coverImage({ slug, cover }, widths);
  return (
    <picture className={className}>
      {image.avifSrcSet ? (
        <source type="image/avif" srcSet={image.avifSrcSet} sizes={sizes} />
      ) : null}
      {/* A plain <img>, not next/image: a static export cannot optimise,
          and the media pipeline already wrote every rendition. */}
      <img
        src={image.src}
        srcSet={image.srcSet}
        sizes={image.srcSet ? sizes : undefined}
        width={image.w}
        height={image.h}
        alt={alt}
        decoding="async"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
      />
    </picture>
  );
}
