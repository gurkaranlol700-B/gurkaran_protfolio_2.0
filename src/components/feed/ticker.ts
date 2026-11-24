import { CODE_LABEL, type Code } from "@/lib/codes";
import { monthLabel } from "@/lib/content-select";

/** What an entry needs to become a ticker item (a PublicProject satisfies it). */
type TickerSource = {
  slug: string;
  title: string;
  date: string;
  end?: string;
  code: Code;
  visibility: "public" | "no-link" | "hidden";
};

export type TickerItem = {
  slug: string;
  title: string;
  /** "OCT 2026": when it shipped (its end month, else its start). */
  when: string;
  /** "WEB", "3D" ... */
  code: string;
  /** The project page (public and no-link projects both have one). */
  href: string;
};

/**
 * Ticker items for already-selected entries (getRecentlyShipped). A hidden
 * entry is dropped if one ever slips in. Every item opens
 * its project page; "no-link" only means the page carries no outbound links.
 */
export function tickerItems(projects: readonly TickerSource[]): TickerItem[] {
  return projects
    .filter((p) => p.visibility !== "hidden")
    .map((p) => ({
      slug: p.slug,
      title: p.title,
      when: monthLabel(p.end ?? p.date),
      code: CODE_LABEL[p.code],
      href: `/projects/${p.slug}/`,
    }));
}
