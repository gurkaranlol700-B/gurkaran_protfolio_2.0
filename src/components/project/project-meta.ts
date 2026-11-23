/**
 * Pure helpers for the archive and the project pages: the site's CODE//NN
 * numbering, the "next project" walk, and the year and status labels. No
 * content loading here, so it is unit-testable and client-safe.
 */
import { CODES, formatTag, type Code } from "@/lib/codes";
import type { PublicProject } from "@/lib/schema";

type Numberable = { slug: string; code: Code; date: string; title: string };

/** Oldest first; a same-month tie goes by title, then slug (stable). */
function chronological(a: Numberable, b: Numberable): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const byTitle = a.title.localeCompare(b.title, "en");
  if (byTitle !== 0) return byTitle;
  return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

/**
 * The site's catalogue number for every project: `CODE//NN`, counted within
 * the project's primary `code` (tags never take a number), oldest first from
 * 01. New work is usually the newest, so it gets the next number and the
 * existing ones stay put. Pass the public list only: a project that is not
 * passed takes no number, so the sequence has no gap that would hint at it.
 */
export function codeNumbers<T extends Numberable>(
  list: readonly T[]
): Map<string, string> {
  const out = new Map<string, string>();
  for (const code of CODES) {
    list
      .filter((p) => p.code === code)
      .sort(chronological)
      .forEach((p, i) => out.set(p.slug, formatTag(code, i + 1)));
  }
  return out;
}

/**
 * The item after `slug` in `ordered`, wrapping to the first at the end, so
 * "next project" walks the whole archive. Undefined when `slug` is not in the
 * list or there is nothing else to go to.
 */
export function nextInOrder<T extends { slug: string }>(
  ordered: readonly T[],
  slug: string
): T | undefined {
  if (ordered.length < 2) return undefined;
  const at = ordered.findIndex((p) => p.slug === slug);
  return at < 0 ? undefined : ordered[(at + 1) % ordered.length];
}

/** `"2026-07"` -> `"2026"`; a range only when the end falls in a later year. */
export function yearLabel(date: string, end?: string): string {
  const from = date.slice(0, 4);
  const to = end?.slice(0, 4);
  return to && to !== from ? `${from}–${to}` : from;
}

export type ProjectStatus = PublicProject["status"];

export const STATUS_LABEL: Record<ProjectStatus, string> = {
  live: "Live",
  shipped: "Shipped",
  "in-progress": "In progress",
  paused: "Paused",
};
