/**
 * Pure selectors over already-public projects: sorting, grouping, picking.
 * No parser stack (gray-matter, marked, zod) and no fs, so a client island can
 * import these without shipping any of it. Parsing, merging and the privacy
 * gate live in content-core.ts, which re-exports everything here.
 */
import { CODES, type Code } from "./codes";

type Sortable = { date: string; title: string };

const cmpTitle = (a: Sortable, b: Sortable) =>
  a.title.localeCompare(b.title, "en");

/** date desc, then title asc. Returns a new array. */
export function sortProjects<T extends Sortable>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : cmpTitle(a, b)
  );
}

/** Projects whose primary `code` is `code`, or that list it in `tags`. */
export function byCode<T extends Sortable & { code: Code; tags?: Code[] }>(
  list: readonly T[],
  code: Code
): T[] {
  return sortProjects(
    list.filter((p) => p.code === code || p.tags?.includes(code))
  );
}

/** One flagship per code (first by sort order), in CODES order. */
export function flagships<
  T extends Sortable & { code: Code; flagship?: boolean },
>(list: readonly T[]): T[] {
  const sorted = sortProjects(list);
  const out: T[] = [];
  for (const code of CODES) {
    const hit = sorted.find((p) => p.flagship === true && p.code === code);
    if (hit) out.push(hit);
  }
  return out;
}

/** Projects with a `featured` rank, ascending by rank. */
export function featured<T extends Sortable & { featured?: number }>(
  list: readonly T[]
): T[] {
  return sortProjects(list)
    .filter((p) => p.featured !== undefined)
    .sort((a, b) => (a.featured as number) - (b.featured as number));
}

const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

/** `"2026-07"` -> `"JUL 2026"`. */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export type TimelineGroup<T> = { month: string; label: string; projects: T[] };

/** Ascending by month; a project with `end` appears in its start month only. */
export function timeline<T extends Sortable>(
  list: readonly T[]
): TimelineGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const p of sortProjects(list)) {
    const g = groups.get(p.date);
    if (g) g.push(p);
    else groups.set(p.date, [p]);
  }
  return [...groups.keys()].sort().map((month) => ({
    month,
    label: monthLabel(month),
    projects: groups.get(month) as T[],
  }));
}

/** Live/shipped projects by `end ?? date` desc (paused/in-progress are not "shipped"). */
export function recentlyShipped<
  T extends Sortable & {
    end?: string;
    status: "live" | "shipped" | "in-progress" | "paused";
  },
>(list: readonly T[], n: number): T[] {
  const when = (p: T) => p.end ?? p.date;
  return list
    .filter((p) => p.status === "live" || p.status === "shipped")
    .sort((a, b) =>
      when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : cmpTitle(a, b)
    )
    .slice(0, Math.max(0, n));
}

/**
 * The newest day (`YYYY-MM-DD`) among the projects' `updated` and the repos'
 * GitHub `pushedAt` (cut to its UTC day), or null when nothing is dated. Pass
 * only what may be published: public projects, and repos no hidden project
 * claims (buildContent does this).
 */
export function lastSynced(
  projects: readonly { updated?: string }[],
  repos: readonly { pushedAt: string }[]
): string | null {
  const days = [
    ...projects.flatMap((p) => (p.updated ? [p.updated] : [])),
    ...repos.map((r) => new Date(r.pushedAt).toISOString().slice(0, 10)),
  ];
  // YYYY-MM-DD sorts as text
  return days.length === 0 ? null : days.reduce((a, b) => (b > a ? b : a));
}
