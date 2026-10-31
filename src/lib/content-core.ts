/**
 * Pure content logic (no fs, no `server-only`) so it is unit-testable and
 * usable from scripts. This module and `scripts/lib/pii.ts` are the privacy
 * boundary: hidden projects are dropped and `links`/`repo` are stripped in
 * `toPublic`, and nothing outside `content.server.ts` should ever hold a
 * non-public `Project`.
 */
import matter from "gray-matter";
import { marked } from "marked";
import { CODES, type Code } from "./codes";
import {
  GithubGenerated,
  ProjectFrontmatter,
  type GithubRepo,
  type Project,
  type PublicProject,
} from "./schema";

export const PLACEHOLDER_COVER = "/media/_placeholder/cover.svg";

// ---------------------------------------------------------------- parsing

export type ContentIssue = { line: number; message: string };

export type ParseResult =
  { ok: true; project: Project } | { ok: false; issues: ContentIssue[] };

function stem(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  return base.replace(/\.md$/i, "");
}

/** Best-effort line of a frontmatter key in the raw file (1-based). */
function locateKey(raw: string, key: string | undefined): number {
  if (!key) return 1;
  const lines = raw.split(/\r?\n/);
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^\\s*-?\\s*${escaped}\\s*:`);
  const i = lines.findIndex((l) => re.test(l));
  return i === -1 ? 1 : i + 1;
}

/** Non-throwing variant used by check-content (gives per-issue line numbers). */
export function validateProjectFile(
  filename: string,
  raw: string
): ParseResult {
  let parsed: matter.GrayMatterFile<string>;
  try {
    parsed = matter(raw);
  } catch (err) {
    return {
      ok: false,
      issues: [
        {
          line: 1,
          message: `frontmatter is not valid YAML: ${(err as Error).message}`,
        },
      ],
    };
  }

  const result = ProjectFrontmatter.safeParse(parsed.data);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const keys =
        issue.code === "unrecognized_keys"
          ? (issue.keys as string[])
          : undefined;
      const first = issue.path[0];
      const key = keys?.[0] ?? (typeof first === "string" ? first : undefined);
      const where = issue.path.length ? issue.path.join(".") : "(frontmatter)";
      return {
        line: locateKey(raw, key),
        message: `${where}: ${issue.message}`,
      };
    });
    return { ok: false, issues };
  }

  const fm = result.data;
  if (fm.slug !== stem(filename)) {
    return {
      ok: false,
      issues: [
        {
          line: locateKey(raw, "slug"),
          message: `slug "${fm.slug}" must equal the filename stem "${stem(filename)}"`,
        },
      ],
    };
  }

  const bodyHtml = (
    marked.parse(parsed.content, { async: false }) as string
  ).trim();
  return { ok: true, project: { ...fm, bodyHtml, source: "manual" } };
}

/** Parse one `content/projects/*.md`. Throws a readable error on any problem. */
export function parseProjectFile(filename: string, raw: string): Project {
  const r = validateProjectFile(filename, raw);
  if (r.ok) return r.project;
  const detail = r.issues
    .map((i) => `  - line ${i.line}: ${i.message}`)
    .join("\n");
  throw new Error(`Invalid project file ${filename}:\n${detail}`);
}

// ----------------------------------------------------------------- github

function kebab(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Markdown/HTML README text -> one line of plain text. */
export function toPlainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, "")
    .replace(/(\*\*|__|~~|\*)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncate to at most `max` chars on a word boundary, adding an ellipsis. */
export function truncateWords(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  if (space > 0) cut = cut.slice(0, space);
  return `${cut.replace(/[\s.,;:!?-]+$/, "")}…`;
}

function codeFromTopics(topics: string[]): Code {
  for (const t of topics) {
    const m = /^code-(.+)$/.exec(t.toLowerCase());
    if (m && (CODES as readonly string[]).includes(m[1])) return m[1] as Code;
  }
  return "web";
}

export function repoKey(owner: string, name: string): string {
  return `${owner}/${name}`;
}

/** Case-insensitive merge key (GitHub owner/name are case-insensitive). */
function norm(key: string): string {
  return key.toLowerCase();
}

/** `https://github.com/o/n(.git)(/...)` -> `o/n`, else undefined. */
export function repoKeyFromGithubUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (!/^(www\.)?github\.com$/i.test(u.hostname)) return undefined;
    const [owner, name] = u.pathname.split("/").filter(Boolean);
    if (!owner || !name) return undefined;
    return repoKey(owner, name.replace(/\.git$/i, ""));
  } catch {
    return undefined;
  }
}

function isHttpUrl(s: string | null): s is string {
  if (!s) return false;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Auto card for a public GitHub repo that has no manual entry. */
export function githubToProject(repo: GithubRepo): Project {
  const summarySource =
    toPlainText(repo.readmeExcerpt ?? "") ||
    toPlainText(repo.description ?? "");
  const summary = truncateWords(summarySource || repo.name, 140);
  const date = new Date(repo.pushedAt).toISOString().slice(0, 7);
  const homepage = isHttpUrl(repo.homepage) ? repo.homepage : undefined;
  return {
    slug: kebab(repo.name) || "repo",
    title: repo.name,
    summary,
    date,
    code: codeFromTopics(repo.topics),
    kind: "personal",
    status: homepage ? "live" : "shipped",
    visibility: "public",
    stack: [repo.language?.trim() || "—"],
    repo: repoKey(repo.owner, repo.name),
    links: {
      repo: `https://github.com/${repo.owner}/${repo.name}`,
      ...(homepage ? { live: homepage } : {}),
    },
    cover: repo.socialImage
      ? { src: repo.socialImage, alt: `${repo.name} cover`, w: 1200, h: 630 }
      : { src: PLACEHOLDER_COVER, alt: "Cover pending", w: 1200, h: 630 },
    bodyHtml: "",
    source: "github",
  };
}

// ------------------------------------------------------------------ merge

type Sortable = { date: string; title: string };

const cmpTitle = (a: Sortable, b: Sortable) =>
  a.title.localeCompare(b.title, "en");

/** date desc, then title asc. Returns a new array. */
export function sortProjects<T extends Sortable>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : cmpTitle(a, b)
  );
}

/**
 * Manual entries always win per `repo` key, including hidden and no-link
 * ones, whose auto card is suppressed (otherwise it would re-publish links).
 * Auto cards whose slug collides with an existing one get `-gh` appended.
 */
export function mergeProjects(
  manual: readonly Project[],
  github: readonly GithubRepo[]
): Project[] {
  // A manual entry claims its `repo` key AND any github.com repo it links to,
  // so a hidden/no-link entry that only has links.repo still suppresses the
  // public auto card for that repository.
  const claimed = new Set<string>();
  for (const p of manual) {
    if (p.repo) claimed.add(norm(p.repo));
    const fromLink = p.links?.repo && repoKeyFromGithubUrl(p.links.repo);
    if (fromLink) claimed.add(norm(fromLink));
  }
  const slugs = new Set(manual.map((p) => p.slug));
  const auto: Project[] = [];
  for (const repo of github) {
    if (claimed.has(norm(repoKey(repo.owner, repo.name)))) continue;
    const card = githubToProject(repo);
    let slug = card.slug;
    while (slugs.has(slug)) slug = `${slug}-gh`;
    slugs.add(slug);
    auto.push({ ...card, slug });
  }
  return sortProjects([...manual, ...auto]);
}

// --------------------------------------------------------------- publicity

/** Replace `<a ...>text</a>` with `text` (defence in depth for no-link bodies). */
function stripAnchors(html: string): string {
  // Attribute values may contain ">" (inside quotes), so match them explicitly.
  return html.replace(
    /<a\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/a\s*>/gi,
    "$1"
  );
}

/**
 * The privacy gate. Drops hidden projects, removes `repo`, keeps `links`
 * only for `public`, and unlinks any anchors in the body of `no-link` ones.
 */
export function toPublic(projects: readonly Project[]): PublicProject[] {
  const out: PublicProject[] = [];
  for (const p of projects) {
    if (p.visibility === "hidden") continue;
    const copy: Record<string, unknown> = { ...p };
    delete copy.repo;
    if (p.visibility !== "public") {
      delete copy.links;
      copy.bodyHtml = stripAnchors(p.bodyHtml);
    }
    out.push(copy as unknown as PublicProject);
  }
  return sortProjects(out);
}

/** Pure end-to-end build used by the server loader and the checker. */
export function buildContent(input: {
  projectFiles: readonly { filename: string; raw: string }[];
  githubJson: unknown;
}): { all: Project[]; public: PublicProject[] } {
  const manual = input.projectFiles.map((f) =>
    parseProjectFile(f.filename, f.raw)
  );
  const slugs = new Set<string>();
  for (const p of manual) {
    if (slugs.has(p.slug))
      throw new Error(`Duplicate project slug "${p.slug}"`);
    slugs.add(p.slug);
  }
  const gh = GithubGenerated.safeParse(input.githubJson);
  if (!gh.success) {
    const detail = gh.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid content/github.generated.json:\n${detail}`);
  }
  const all = mergeProjects(manual, gh.data.repos);
  const pub = toPublic(all);
  // Fail closed: stripping links/repo is not enough if the same values are
  // repeated in prose, facts, media paths, etc. The error names the project
  // and field, never the value.
  const leaks = findPublicLeaks(all, pub);
  if (leaks.length > 0) {
    const detail = leaks
      .map(
        (l) =>
          `  - ${l.slug}: field "${l.field}" still contains a link or repo value that is stripped from this project`
      )
      .join("\n");
    throw new Error(`Stripped link leak in public output:\n${detail}`);
  }
  return { all, public: pub };
}

/** Hosts shared by many projects: only host+path (never host alone) is a needle. */
const SHARED_HOSTS = new Set(["github.com", "gitlab.com", "bitbucket.org"]);

/**
 * Lower-case strings that must not appear anywhere in the public form of a
 * non-public project: its repo key, and for each stripped link its host
 * (without `www.`), host+path (no scheme, no trailing slash), and the
 * owner/name of a github.com link.
 */
function strippedNeedles(p: Project): string[] {
  const needles = new Set<string>();
  if (p.repo) needles.add(p.repo.toLowerCase());
  for (const value of [p.links?.live, p.links?.repo, p.links?.download]) {
    if (!value) continue;
    let u: URL;
    try {
      u = new URL(value);
    } catch {
      continue;
    }
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    if (!SHARED_HOSTS.has(host)) needles.add(host);
    if (path) needles.add(`${host}${path}`);
    const gh = repoKeyFromGithubUrl(value);
    if (gh) needles.add(gh);
  }
  return [...needles].filter((n) => n.length > 0);
}

/**
 * For every non-public project, scan the serialised *public* form of that
 * project (each top-level field separately) for its own stripped link/repo
 * values. Catches bare URLs, autolinks, `<a>`/`<img>` attributes, facts'
 * `source`, and scheme-less mentions. Returns `{ slug, field }` only.
 */
export function findPublicLeaks(
  all: readonly Project[],
  pub: readonly PublicProject[]
): { slug: string; field: string }[] {
  const bySlug = new Map(pub.map((p) => [p.slug, p]));
  const out: { slug: string; field: string }[] = [];
  for (const p of all) {
    if (p.visibility === "public") continue;
    const shown = bySlug.get(p.slug);
    if (!shown) continue; // hidden: never published
    const needles = strippedNeedles(p);
    for (const [field, value] of Object.entries(shown)) {
      const text = JSON.stringify(value)?.toLowerCase() ?? "";
      if (needles.some((n) => text.includes(n))) {
        out.push({ slug: p.slug, field });
      }
    }
  }
  return out;
}

// --------------------------------------------------------------- selectors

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
