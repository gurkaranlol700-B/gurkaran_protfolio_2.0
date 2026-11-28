import type { CSSProperties } from "react";

import type { PublicProject } from "@/lib/schema";

import styles from "./Gallery.module.css";

export type GalleryProps = {
  images?: PublicProject["gallery"];
  /** The section's heading. */
  title?: string;
};

/**
 * The project's `gallery` images, each at its stated size (no layout
 * shift), lazily loaded. Renders nothing when the project has none.
 *
 * The images keep their own shapes (a phone capture is ~1:2.2, a desktop
 * one 16:10), so the grid is rows of equal height: each item's `--ar`
 * (width / height) sets its flex basis and growth, and a cap on its width
 * keeps a lone phone from stretching to the full row.
 */
export function Gallery({ images, title = "Gallery" }: GalleryProps) {
  if (!images || images.length === 0) return null;
  return (
    <section className={styles.gallery} aria-labelledby="gallery-title">
      <h2 id="gallery-title" className={styles.title}>
        {title}
      </h2>
      <ul className={styles.grid}>
        {images.map((image) => (
          <li
            key={image.src}
            className={styles.item}
            style={{ "--ar": image.w / image.h } as CSSProperties}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- static export: no image optimiser */}
            <img
              src={image.src}
              alt={image.alt}
              width={image.w}
              height={image.h}
              loading="lazy"
              decoding="async"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
