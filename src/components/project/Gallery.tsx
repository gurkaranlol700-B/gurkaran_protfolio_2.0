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
          <li key={image.src} className={styles.item}>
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
