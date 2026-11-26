import { coverImage, type CoverImage } from "@/components/project/cover";
import { projectHref } from "@/components/works/ProjectCard.data";

/**
 * One ribbon card, as plain data: what the server row draws and what the
 * client island needs for its textures and caption. No links, body, facts
 * or visibility: safe to hand to a client component.
 */
export type RibbonItem = {
  slug: string;
  /** The project's page on this site. */
  href: string;
  title: string;
  summary: string;
  /** The DOM card's picture: 640 and 960 renditions (never above 1280). */
  cover: CoverImage;
  /**
   * The WebGL texture's source when the DOM image has not picked one yet:
   * the 960 WebP, or the cover itself (downscaled to 1280 if larger).
   */
  texture: string;
};

/** The widths the ribbon offers: both under the 1280px texture cap. */
export const RIBBON_WIDTHS = [640, 960] as const;

type ProjectLike = {
  slug: string;
  title: string;
  summary: string;
  cover: { src: string; alt: string; w: number; h: number };
};

/** The featured projects (already public, in rank order) as ribbon cards. */
export function ribbonItems(projects: readonly ProjectLike[]): RibbonItem[] {
  return projects.map(({ slug, title, summary, cover }) => {
    const image = coverImage({ slug, cover }, RIBBON_WIDTHS);
    const largest = image.srcSet
      ? `/media/${slug}/cover-${RIBBON_WIDTHS.at(-1)}.webp`
      : image.src;
    return {
      slug,
      href: projectHref(slug),
      title,
      summary,
      cover: image,
      texture: largest,
    };
  });
}
