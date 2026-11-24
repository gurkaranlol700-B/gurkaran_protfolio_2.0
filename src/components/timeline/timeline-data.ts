/**
 * The timeline's slides as plain data, built from the content getters'
 * output: one slide per month that has work in it (oldest first), then a
 * NOW slide of what shipped most recently. Pure (no content loading), so it
 * is unit-testable; the server component feeds it.
 *
 * Only what a slide shows leaves here: slug, CODE//NN, title, summary and
 * status. No links, bodies, facts or visibility.
 */
import { monthLabel, type TimelineGroup } from "@/lib/content-select";
import type { PublicProject } from "@/lib/schema";

import { projectHref, toCardData } from "@/components/works/ProjectCard.data";

/** How many recently shipped projects the NOW slide lists. */
export const NOW_COUNT = 3;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export type TimelineItem = {
  slug: string;
  /** The site's catalogue number, e.g. `GAME//02`. */
  tag: string;
  title: string;
  summary: string;
  href: string;
  /** Only for work that is not finished ("In progress", "Paused"). */
  statusLabel?: string;
};

export type TimelineSlide = {
  /** `"2026-07"`, or `"now"`. */
  key: string;
  /** The element id the month pills link to: `timeline-2026-07`. */
  id: string;
  /** The big word: `"July"`, `"Now"`. */
  word: string;
  /** The heading's accessible name: `"July 2026"`, `"Now"`. */
  heading: string;
  /** The giant ghost word behind it: `"JUL"`, `"NOW"`. */
  ghost: string;
  /** The month pill: `"Jul"` with `"2026"` for screen readers only. */
  pill: string;
  pillDetail?: string;
  /** Mono meta under the word: real data only (year, count, month). */
  meta: string[];
  items: TimelineItem[];
};

export type TimelineData = {
  /** The scene's mono kicker: the months covered and the project count. */
  meta: string[];
  slides: TimelineSlide[];
};

/** `"2026-07"` -> `"July"`. */
export function monthName(month: string): string {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
}

/** `"1 project"`, `"7 projects"`. */
export function projectCount(n: number): string {
  return `${n} ${n === 1 ? "project" : "projects"}`;
}

/**
 * The months covered: `"JUL–OCT 2026"` within a year, `"DEC 2025–JAN 2026"`
 * across one, `"JUL 2026"` for a single month. Months are `YYYY-MM`.
 */
export function rangeLabel(first: string, last: string): string {
  if (first === last) return monthLabel(first);
  const [fromMonth, fromYear] = monthLabel(first).split(" ");
  const [toMonth, toYear] = monthLabel(last).split(" ");
  return fromYear === toYear
    ? `${fromMonth}–${toMonth} ${toYear}`
    : `${monthLabel(first)}–${monthLabel(last)}`;
}

function tagOf(tags: ReadonlyMap<string, string>, slug: string): string {
  const tag = tags.get(slug);
  if (!tag) throw new Error(`No CODE//NN number for "${slug}"`);
  return tag;
}

function toItem(
  project: PublicProject,
  tags: ReadonlyMap<string, string>
): TimelineItem {
  const card = toCardData(project, tagOf(tags, project.slug));
  const unfinished = card.status === "in-progress" || card.status === "paused";
  return {
    slug: card.slug,
    tag: card.tag,
    title: card.title,
    summary: card.summary,
    href: projectHref(card.slug),
    ...(unfinished ? { statusLabel: card.statusLabel } : {}),
  };
}

export function buildTimeline({
  groups,
  recent,
  tags,
}: {
  /** getTimeline(): months ascending, each with its projects. */
  groups: readonly TimelineGroup<PublicProject>[];
  /** getRecentlyShipped(NOW_COUNT): the NOW slide. */
  recent: readonly PublicProject[];
  /** codeNumbers(getPublicProjects()): every project's CODE//NN. */
  tags: ReadonlyMap<string, string>;
}): TimelineData {
  const months = groups.filter((g) => g.projects.length > 0);
  const slides: TimelineSlide[] = months.map((group) => ({
    key: group.month,
    id: `timeline-${group.month}`,
    word: monthName(group.month),
    heading: `${monthName(group.month)} ${group.month.slice(0, 4)}`,
    ghost: group.label.slice(0, 3),
    pill: monthName(group.month).slice(0, 3),
    pillDetail: group.month.slice(0, 4),
    meta: [group.month.slice(0, 4), projectCount(group.projects.length)],
    items: group.projects.map((p) => toItem(p, tags)),
  }));

  if (recent.length > 0) {
    const newest = recent
      .map((p) => p.end ?? p.date)
      .reduce((a, b) => (b > a ? b : a));
    slides.push({
      key: "now",
      id: "timeline-now",
      word: "Now",
      heading: "Now",
      ghost: "NOW",
      pill: "Now",
      meta: ["Latest shipped", monthLabel(newest)],
      items: recent.map((p) => toItem(p, tags)),
    });
  }

  const count = months.reduce((n, g) => n + g.projects.length, 0);
  const meta =
    months.length > 0
      ? [
          rangeLabel(months[0].month, months[months.length - 1].month),
          projectCount(count),
        ]
      : [];
  return { meta, slides };
}
