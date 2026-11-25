/**
 * The About scene's facts, counted from the public projects (never typed in
 * by hand, so they stay true as projects are added). Pure: the server
 * component passes in `getPublicProjects()`.
 */

import { CODES, CODE_NAME, type Code } from "@/lib/codes";
import { byCode, sortProjects } from "@/lib/content-select";

type Countable = { date: string; title: string; code: Code; tags?: Code[] };

export type CodeCount = { code: Code; name: string; count: number };

/**
 * Projects per code, in display order, counted the way /work/[code] filters
 * them: a project's primary code and its tags (so one project can count
 * twice). Codes with no projects are left out.
 */
export function codeCounts(projects: readonly Countable[]): CodeCount[] {
  return CODES.map((code) => ({
    code,
    name: CODE_NAME[code],
    count: byCode(projects, code).length,
  })).filter((entry) => entry.count > 0);
}

type Described = { date: string; title: string; slug: string; summary: string };

export type ClientWork = { slug: string; title: string; summary: string };

/** The client projects (kind "client"), newest first, as plain props. */
export function clientWork(
  projects: readonly (Described & { kind: string })[]
): ClientWork[] {
  return sortProjects(projects.filter((p) => p.kind === "client")).map(
    ({ slug, title, summary }) => ({ slug, title, summary })
  );
}

/** Does any project count under a code besides its primary one? */
export function anyMultiCoded(projects: readonly Countable[]): boolean {
  return projects.some((p) => p.tags?.some((tag) => tag !== p.code) ?? false);
}

export type AboutFacts = {
  /** Public projects on the site. */
  total: number;
  counts: CodeCount[];
  /** Some project counts twice, so the counts add up to more than `total`. */
  multiCoded: boolean;
  clients: ClientWork[];
};

export function aboutFacts(
  projects: readonly (Countable & Described & { kind: string })[]
): AboutFacts {
  return {
    total: projects.length,
    counts: codeCounts(projects),
    multiCoded: anyMultiCoded(projects),
    clients: clientWork(projects),
  };
}
