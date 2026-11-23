import {
  STATUS_LABEL,
  yearLabel,
  type ProjectStatus,
} from "@/components/project/project-meta";
import type { PublicProject } from "@/lib/schema";

/**
 * Everything a work card shows, and nothing else: no links, no body, no
 * facts, no visibility. Plain data, safe to hand to a client island (the
 * Phase 4 drum builds on the same cards).
 */
export type ProjectCardData = {
  slug: string;
  /** The site's catalogue number, e.g. `WEB//03`. */
  tag: string;
  title: string;
  summary: string;
  year: string;
  status: ProjectStatus;
  statusLabel: string;
  cover: { src: string; alt: string; w: number; h: number };
};

export function toCardData(
  project: PublicProject,
  tag: string
): ProjectCardData {
  const { slug, title, summary, date, end, status, cover } = project;
  return {
    slug,
    tag,
    title,
    summary,
    year: yearLabel(date, end),
    status,
    statusLabel: STATUS_LABEL[status],
    cover: { src: cover.src, alt: cover.alt, w: cover.w, h: cover.h },
  };
}

/** The project page's URL (the export writes folders: trailing slash). */
export function projectHref(slug: string): string {
  return `/projects/${slug}/`;
}
