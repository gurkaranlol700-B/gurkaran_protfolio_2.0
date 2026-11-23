import type { ServiceId } from "@/lib/schema";
import { sortProjects } from "@/lib/content-select";

/** What the selector needs from a project (a PublicProject satisfies it). */
type ProofSource = {
  slug: string;
  title: string;
  date: string;
  /** The type of a PublicProject never holds "hidden"; checked anyway. */
  visibility: string;
  proofFor?: readonly ServiceId[];
};

/** A "Proof:" chip: a project that backs a service up. */
export type ProofChip = { slug: string; title: string; href: string };

/** The page a chip opens (trailing slash: the site is a static export). */
export function proofHref(slug: string): string {
  return `/projects/${slug}/`;
}

/**
 * The projects that prove `service`: those listing it in `proofFor`, public
 * and no-link only (a hidden project never becomes a chip), newest first.
 * Both kinds link to their project page; the page itself decides what a
 * no-link project may show.
 */
export function proofChips(
  projects: readonly ProofSource[],
  service: ServiceId
): ProofChip[] {
  const shown = projects.filter(
    (p) =>
      (p.visibility === "public" || p.visibility === "no-link") &&
      p.proofFor?.includes(service) === true
  );
  return sortProjects(shown).map((p) => ({
    slug: p.slug,
    title: p.title,
    href: proofHref(p.slug),
  }));
}
