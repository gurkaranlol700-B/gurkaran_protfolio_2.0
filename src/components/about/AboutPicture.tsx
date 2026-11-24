/** The About scene's images, as made into public/media/about/. */
export const ABOUT_MEDIA = "/media/about";
export const ABOUT_IMAGE = { w: 1600, h: 900 } as const;
export const ABOUT_WIDTHS = [640, 960, 1600] as const;

export type AboutImageName = "backdrop" | "robot";

/** `robot` -> `/media/about/robot-640.webp 640w, …, /media/about/robot.webp 1600w`. */
export function aboutSrcSet(
  name: AboutImageName,
  ext: "avif" | "webp"
): string {
  return ABOUT_WIDTHS.map((w) => {
    const file = w === ABOUT_IMAGE.w ? name : `${name}-${w}`;
    return `${ABOUT_MEDIA}/${file}.${ext} ${w}w`;
  }).join(", ");
}

/**
 * AVIF first, WebP as the fallback (the img). The scene is pinned, so both
 * load eagerly at low priority rather than lazily mid-pin (master plan 12);
 * the boxes are sized by CSS, so neither can shift the layout.
 */
export function AboutPicture({
  name,
  alt,
  sizes,
  className,
}: {
  name: AboutImageName;
  alt: string;
  sizes: string;
  className?: string;
}) {
  return (
    <picture className={className}>
      <source
        type="image/avif"
        srcSet={aboutSrcSet(name, "avif")}
        sizes={sizes}
      />
      <img
        src={`${ABOUT_MEDIA}/${name}.webp`}
        srcSet={aboutSrcSet(name, "webp")}
        sizes={sizes}
        width={ABOUT_IMAGE.w}
        height={ABOUT_IMAGE.h}
        alt={alt}
        loading="eager"
        fetchPriority="low"
        decoding="async"
      />
    </picture>
  );
}
