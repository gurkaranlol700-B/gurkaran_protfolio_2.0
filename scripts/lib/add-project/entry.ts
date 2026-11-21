/**
 * Building a new content/projects/<slug>.md and the checks around it.
 * Pure: the caller does the reading and writing.
 */
import { PLACEHOLDER_COVER } from "../../../src/lib/content-core";
import type { Code } from "../../../src/lib/codes";
import type { Project } from "../../../src/lib/schema";
import { scanText } from "../pii";
import type { Kind, Status, Visibility } from "./args";
import type { ReadmeFact } from "./extract";

/** Marks every line a person (or Claude) still has to write. */
export const TODO = "TODO(portfolio-add)";

export type Cover = { src: string; alt: string; w: number; h: number };

export type EntryInput = {
  slug: string;
  title: string;
  summary: string;
  date: string;
  /** YYYY-MM-DD */
  updated: string;
  code: Code;
  kind: Kind;
  status: Status;
  visibility: Visibility;
  stack: string[];
  /** `owner/name`; only written for public projects. */
  repo?: string;
  /** Only written for public projects. */
  live?: string;
  cover: Cover;
  featured?: number;
  flagship?: boolean;
  body: string;
};

export function coverFor(
  slug: string,
  title: string,
  visibility: Visibility,
  photoAlt?: string
): { cover: Cover; media: "photo" | "type" | "none" } {
  if (visibility === "hidden") {
    // hidden projects get no public media at all
    return {
      cover: {
        src: PLACEHOLDER_COVER,
        alt: "Cover image pending",
        w: 1200,
        h: 630,
      },
      media: "none",
    };
  }
  const src = `/media/${slug}/cover.webp`;
  if (photoAlt !== undefined) {
    return { cover: { src, alt: photoAlt, w: 1600, h: 1000 }, media: "photo" };
  }
  return {
    cover: {
      src,
      alt: `Typographic cover with the project name, ${title}, set in large type`,
      w: 1600,
      h: 1000,
    },
    media: "type",
  };
}

const q = (s: string) => JSON.stringify(s);

/**
 * The whole file. `repo` and `links` are written for public projects only:
 * a no-link or hidden entry never carries a link, whatever it was given.
 */
export function buildEntryFile(e: EntryInput): string {
  const isPublic = e.visibility === "public";
  const fm: string[] = [
    `slug: ${e.slug}`,
    `title: ${q(e.title)}`,
    `summary: ${q(e.summary)}`,
    `date: ${q(e.date)}`,
    `updated: ${q(e.updated)}`,
    `code: ${e.code}`,
    `kind: ${e.kind}`,
    `status: ${e.status}`,
    `visibility: ${e.visibility}`,
    `stack: [${e.stack.map(q).join(", ")}]`,
  ];
  if (isPublic) {
    if (e.repo) fm.push(`repo: ${q(e.repo)}`);
    const links: string[] = [];
    if (e.live) links.push(`  live: ${q(e.live)}`);
    if (e.repo) links.push(`  repo: ${q(`https://github.com/${e.repo}`)}`);
    if (links.length) fm.push("links:", ...links);
  }
  fm.push(
    "cover:",
    `  src: ${e.cover.src}`,
    `  alt: ${q(e.cover.alt)}`,
    `  w: ${e.cover.w}`,
    `  h: ${e.cover.h}`
  );
  if (e.featured !== undefined) fm.push(`featured: ${e.featured}`);
  if (e.flagship) fm.push("flagship: true");
  return `---\n${fm.join("\n")}\n---\n\n${e.body.trim()}\n`;
}

// ---------------------------------------------------------------- skeleton

export type SkeletonInput = {
  paragraph?: string;
  facts: ReadmeFact[];
  /** e.g. `snake-game/README.md` */
  source: string;
  kind: Kind;
  visibility: Visibility;
};

/**
 * The four-section body, filled only with what the README says. Every gap
 * is a TODO line; nothing is made up.
 */
export function buildSkeleton(s: SkeletonInput): string {
  if (s.visibility === "hidden") {
    // kept minimal on purpose: the file is still readable in the repo
    return "Private entry. It is never listed, never linked and never rendered on the site.";
  }
  const built = s.kind === "client" ? "What we built" : "What I built";
  const out: string[] = ["## What it is", ""];
  if (s.paragraph) {
    out.push(
      s.paragraph,
      "",
      `${TODO}: rewrite the paragraph above in plain first person. It is copied from ${s.source}.`
    );
  } else {
    out.push(
      `${TODO}: two or three sentences on what it is and who it is for.`
    );
  }
  out.push("", `## ${built}`, "");
  if (s.facts.length > 0) {
    out.push(
      `${TODO}: turn these facts from ${s.source} into a paragraph ("I built..."), then delete the list.`,
      "",
      ...s.facts.map((f) => `- ${f.text}`)
    );
  } else {
    out.push(
      `${TODO}: what you built and how it fits together, from the project's own files.`
    );
  }
  out.push(
    "",
    "## The hard part",
    "",
    `${TODO}: one real problem and how it was solved. Facts only from the project's files or its memory note.`,
    "",
    "## Result",
    "",
    `${TODO}: where it stands now: shipped, live or in progress, and what it does for people.`
  );
  return out.join("\n");
}

export function countTodos(text: string): number {
  return text.split(TODO).length - 1;
}

// ----------------------------------------------------- collisions, ranking

export type ExistingEntry = {
  file: string;
  /** Undefined when the file does not parse. */
  project?: Pick<
    Project,
    "slug" | "code" | "repo" | "featured" | "flagship" | "title"
  >;
};

export type Review = { refusals: string[]; warnings: string[] };

/**
 * Refuses a slug or repo that another entry already has; warns when the
 * featured rank or the flagship spot is taken.
 */
export function reviewAgainstExisting(
  existing: readonly ExistingEntry[],
  p: {
    slug: string;
    code: Code;
    repo?: string;
    featured?: number;
    flagship?: boolean;
  }
): Review {
  const refusals: string[] = [];
  const warnings: string[] = [];
  const stem = (f: string) =>
    (f.split(/[\\/]/).pop() ?? f).replace(/\.md$/i, "");

  const sameSlug = existing.find(
    (e) => stem(e.file) === p.slug || e.project?.slug === p.slug
  );
  if (sameSlug) {
    refusals.push(
      `the slug "${p.slug}" is taken: content/projects/${stem(sameSlug.file)}.md already exists. ` +
        `Pick another --slug, or edit that file if it is the same project.`
    );
  }
  if (p.repo) {
    const key = p.repo.toLowerCase();
    const sameRepo = existing.find(
      (e) => e.project?.repo?.toLowerCase() === key
    );
    if (sameRepo && sameRepo !== sameSlug) {
      refusals.push(
        `that GitHub repo is already on the site as "${sameRepo.project!.slug}". Edit content/projects/${stem(sameRepo.file)}.md instead.`
      );
    }
  }
  if (p.featured !== undefined) {
    const rank = existing.filter((e) => e.project?.featured === p.featured);
    if (rank.length > 0) {
      warnings.push(
        `featured ${p.featured} is also used by ${rank.map((e) => e.project!.slug).join(", ")}; the ribbon shows both, in date order.`
      );
    }
  }
  if (p.flagship) {
    const flag = existing.filter(
      (e) => e.project?.flagship === true && e.project.code === p.code
    );
    if (flag.length > 0) {
      warnings.push(
        `${flag.map((e) => e.project!.slug).join(", ")} is already the ${p.code} flagship. The home page shows one per code (the newest), so remove flagship from the other entry if this one should win.`
      );
    }
  }
  return { refusals, warnings };
}

// ------------------------------------------------------------------ privacy

/**
 * For a project that is not public: the places its body or summary still
 * names its repo (key, URL or a distinctive repo name). Links are stripped
 * from such projects, so naming the repo in prose would leak it.
 */
export function repoMentions(
  text: string,
  repo: { owner: string; name: string } | undefined
): number[] {
  if (!repo) return [];
  const needles = [
    `${repo.owner}/${repo.name}`.toLowerCase(),
    `github.com/${repo.owner}`.toLowerCase(),
  ];
  // a repo name like "classic-snake" is distinctive; "game" or "site" is not
  if (/[-_.]/.test(repo.name) && repo.name.length >= 8) {
    needles.push(repo.name.toLowerCase());
  }
  const lines: number[] = [];
  text.split(/\r?\n/).forEach((l, i) => {
    const low = l.toLowerCase();
    if (needles.some((n) => low.includes(n))) lines.push(i + 1);
  });
  return lines;
}

/**
 * Problems that stop a run: privacy findings anywhere in the file, and, for
 * a project that is not public, URLs or its repo named in the copy (title,
 * summary, body). Reported by line number only, never by the text found.
 */
export function privacyProblems(
  raw: string,
  visibility: Visibility,
  denylist: readonly string[],
  repo?: { owner: string; name: string }
): string[] {
  const problems = scanText(raw, { allowedEmails: [], denylist }).map(
    (f) => `line ${f.line}: ${f.reason}`
  );
  if (visibility !== "public") {
    const lines = raw.split(/\r?\n/);
    const fmEnd = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
    // the copy only: title/summary lines and the body (not slug or cover paths)
    const copy = lines.map((l, i) =>
      i > fmEnd || /^(title|summary):/.test(l) ? l : ""
    );
    copy.forEach((l, i) => {
      if (/https?:\/\/|www\.|github\.com\//i.test(l)) {
        problems.push(
          `line ${i + 1}: a ${visibility} entry names no URLs (links are stripped from it)`
        );
      }
    });
    for (const line of repoMentions(copy.join("\n"), repo)) {
      problems.push(
        `line ${line}: names the project's repo, which a ${visibility} entry must not`
      );
    }
  }
  return [...new Set(problems)];
}

/** True when a README fact should not go into a draft at all. */
export function factIsUnsafe(text: string, visibility: Visibility): boolean {
  if (visibility === "public") return false;
  return /https?:\/\/|www\.|github\.com/i.test(text);
}

// ---------------------------------------------------------------- copy lint

export type CopyWarning = { line: number; reason: string };

const COPY_RULES: ReadonlyArray<{ re: RegExp; reason: string }> = [
  {
    re: /\bfrom scratch\b|\bby hand\b|\bhand[- ]?(built|made|written|coded|crafted|drawn|typeset|rolled)\b/i,
    reason:
      'process claim ("from scratch", "by hand", "hand-built"): the owner wants none',
  },
  {
    re: /\b(claude|chatgpt|copilot|cursor (ai|editor|ide)|gpt-?\d|ai[- ](assisted|generated|helped|help))\b|co-authored-by|vibe[- ]?cod/i,
    reason:
      "mentions AI help? Fine only when AI is what the project is about, never as who wrote it",
  },
  {
    re: /—/,
    reason:
      "em dash: the site's copy uses none; use a comma, colon or full stop",
  },
  { re: /\bINC\.?(?=\s|$)/, reason: '"INC.": the studio is never called that' },
  {
    re: /₹|\bRs\.?\s?\d|\$\s?\d|\bINR\b|\bprice[sd]?\b/i,
    reason: "price: the site shows no prices",
  },
  {
    re: /\b(he|she|they) (built|made|wrote|designed)\b|\bGurkaran (built|made|wrote|designed)\b/i,
    reason: 'third person: write "I built"',
  },
];

/** Style and honesty warnings for drafted copy (summary + body). */
export function copyLint(text: string): CopyWarning[] {
  const out: CopyWarning[] = [];
  text.split(/\r?\n/).forEach((l, i) => {
    if (l.includes(TODO)) return;
    for (const r of COPY_RULES) {
      if (r.re.test(l)) out.push({ line: i + 1, reason: r.reason });
    }
  });
  return out;
}

// ------------------------------------------------- media pipeline registry

export type MediaEntry = {
  slug: string;
  code: Code;
  kind: "photo" | "type";
  title: string;
  stack?: string;
  scene?: "paper" | "night";
};

export function hasMediaSlug(source: string, slug: string): boolean {
  return new RegExp(`slug:\\s*"${slug.replace(/-/g, "\\-")}"`).test(source);
}

/**
 * scripts/lib/media/project-meta.ts with one more MEDIA_PROJECTS entry at
 * the end. The media pipeline only processes slugs listed there.
 */
export function registerMediaProject(source: string, m: MediaEntry): string {
  if (hasMediaSlug(source, m.slug)) {
    throw new Error(`"${m.slug}" is already in MEDIA_PROJECTS`);
  }
  const start = source.indexOf("export const MEDIA_PROJECTS");
  if (start === -1)
    throw new Error("MEDIA_PROJECTS not found in project-meta.ts");
  const close = source.indexOf("\n];", start);
  if (close === -1) throw new Error("end of MEDIA_PROJECTS not found");
  const fields = [
    `    slug: ${q(m.slug)},`,
    `    code: ${q(m.code)},`,
    `    kind: ${q(m.kind)},`,
    `    title: ${q(m.title)},`,
  ];
  if (m.stack) fields.push(`    stack: ${q(m.stack)},`);
  if (m.scene) fields.push(`    scene: ${q(m.scene)},`);
  const block = `\n  {\n${fields.join("\n")}\n  },`;
  return source.slice(0, close) + block + source.slice(close);
}
