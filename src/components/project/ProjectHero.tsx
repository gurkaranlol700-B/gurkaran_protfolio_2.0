import type { ReactNode } from "react";

import { Arrow } from "./Arrow";
import { ProjectCover } from "./ProjectCover";
import styles from "./ProjectHero.module.css";

export type ProjectHeroProps = {
  slug: string;
  title: string;
  summary: string;
  cover: { src: string; alt: string; w: number; h: number };
  /** Sits between the summary and the cover (the facts strip). */
  children?: ReactNode;
};

/**
 * The top of a project page: a way back to the archive, the title (the
 * page's h1), the one-line summary, then the cover at full measure. The
 * cover is the page's main image: AVIF/WebP at 640-1600w, loaded first.
 */
export function ProjectHero({
  slug,
  title,
  summary,
  cover,
  children,
}: ProjectHeroProps) {
  return (
    <header className={styles.hero}>
      {/* Plain page links, not next/link: on a Windows build, Next 16.4's
          export writes the segment-prefetch files under the wrong names, so
          the client router's prefetches 404. A static page loads fast anyway. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className={styles.back} href="/work/">
        <Arrow direction="back" className={styles.arrow} />
        All work
      </a>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.summary}>{summary}</p>
      {children}
      <ProjectCover
        className={styles.cover}
        slug={slug}
        cover={cover}
        widths={[640, 960, 1600]}
        sizes="(min-width: 1760px) 1600px, 92vw"
        priority
      />
    </header>
  );
}
