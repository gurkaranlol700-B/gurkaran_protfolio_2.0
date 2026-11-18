/**
 * Pure parts of the GitHub sync (no network, no disk), so tests can feed
 * them fixture JSON. `scripts/sync-github.ts` does the I/O around these.
 */
import { createHash } from "node:crypto";
import { toPlainText } from "../../../src/lib/content-core";
import { GithubGenerated, type GithubRepo } from "../../../src/lib/schema";
import { scanText, unescapeJsonWhitespace, type PiiFinding } from "../pii";

/** The two accounts whose repos are considered. */
export const ACCOUNTS = ["gurkaranlol800-oss", "gurkaranlol700-B"] as const;
/** A repo only appears on the site if it carries this GitHub topic. */
export const TOPIC = "portfolio";
export const EXCERPT_MAX = 400;
/** Where downloaded social images are written, relative to `public/`. */
export const IMAGE_DIR = "media/gh";

/** The few fields we read from GitHub's `GET /users/{u}/repos` items. */
export type RawRepo = {
  name: string;
  owner: { login: string };
  private?: boolean;
  description?: string | null;
  homepage?: string | null;
  language?: string | null;
  pushed_at?: string | null;
  topics?: string[];
};

/** Public repos that carry the `portfolio` topic (case-insensitive). */
export function filterPortfolioRepos(raw: readonly RawRepo[]): RawRepo[] {
  return raw.filter(
    (r) =>
      r.private !== true &&
      (r.topics ?? []).some((t) => t.toLowerCase() === TOPIC)
  );
}

/** Decode the base64 `content` field of `GET /repos/{o}/{r}/readme`. */
export function decodeReadme(base64: string): string {
  return Buffer.from(base64.replace(/\s+/g, ""), "base64").toString("utf8");
}

/** Cut at a word boundary and add an ellipsis; the result never exceeds `max`. */
export function capText(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s.,;:!?-]+$/, "")}…`;
}

/**
 * First real paragraph of a README as plain text, at most `max` characters.
 * Skips headings, badge rows, tables, rules, comments and code fences, so the
 * excerpt is the sentence a visitor would actually want to read.
 */
export function readmeExcerpt(
  markdown: string,
  max = EXCERPT_MAX
): string | null {
  const cleaned = markdown
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "\n\n")
    .replace(/```[\s\S]*?```/g, "\n\n")
    .replace(/~~~[\s\S]*?~~~/g, "\n\n");

  for (const block of cleaned.split(/\n\s*\n/)) {
    const lines = block
      .split("\n")
      .filter((l) => !/^\s{0,3}#{1,6}(\s|$)/.test(l)) // ATX headings
      .filter((l) => !/^\s{0,3}(?:=+|-+|\*{3,}|_{3,})\s*$/.test(l)); // setext / rules
    if (lines.length === 0) continue;
    if (/^\s*\|/.test(lines[0])) continue; // table
    const text = toPlainText(lines.join("\n"));
    if (!/\p{L}/u.test(text)) continue; // badge rows, emoji-only lines
    return capText(text, max);
  }
  return null;
}

/** `homepage` is only kept when it is an http(s) URL. */
export function cleanHomepage(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:" ? v : null;
  } catch {
    return null;
  }
}

export type BuildInput = {
  raw: RawRepo;
  /** Base64 README content from the API, or null when the repo has none. */
  readmeBase64: string | null;
  /** Site-relative path such as `/media/gh/owner-repo.png`, or null. */
  socialImage: string | null;
};

/** One `GithubRepo` with every field set explicitly (stable key order). */
export function buildRepo({
  raw,
  readmeBase64,
  socialImage,
}: BuildInput): GithubRepo {
  const pushed = raw.pushed_at ? new Date(raw.pushed_at) : null;
  if (!pushed || Number.isNaN(pushed.getTime())) {
    throw new Error(
      `${raw.owner.login}/${raw.name}: missing or invalid pushed_at`
    );
  }
  const description = raw.description?.trim();
  const language = raw.language?.trim();
  return {
    owner: raw.owner.login,
    name: raw.name,
    description: description ? description : null,
    homepage: cleanHomepage(raw.homepage),
    language: language ? language : null,
    pushedAt: pushed.toISOString(),
    topics: [...(raw.topics ?? [])].sort(),
    readmeExcerpt: readmeBase64
      ? readmeExcerpt(decodeReadme(readmeBase64))
      : null,
    socialImage,
  };
}

/** Deterministic order: owner, then name, case-insensitive. */
export function sortRepos(repos: readonly GithubRepo[]): GithubRepo[] {
  return [...repos].sort(
    (a, b) =>
      a.owner.toLowerCase().localeCompare(b.owner.toLowerCase(), "en") ||
      a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "en")
  );
}

/** Validate against the shared zod schema and return the sorted document. */
export function toDocument(repos: readonly GithubRepo[]): GithubGenerated {
  return GithubGenerated.parse({ repos: sortRepos(repos) });
}

/** Pre-prettier text: 2-space indent, trailing newline. */
export function serialize(doc: GithubGenerated): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

/** File name for a repo's downloaded social image. */
export function imageFileName(owner: string, name: string): string {
  return `${`${owner}-${name}`.replace(/[^A-Za-z0-9._-]/g, "_")}.png`;
}

export function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Run the PII lint over the document exactly as `check:content` would.
 * Returns line + reason only (never the matched text).
 */
export function scanDocument(
  doc: GithubGenerated,
  denylist: readonly string[]
): PiiFinding[] {
  return scanText(unescapeJsonWhitespace(serialize(doc)), {
    allowedEmails: [],
    denylist,
  });
}

/** True when two documents mean the same thing (so no file write is needed). */
export function sameDocument(a: unknown, b: GithubGenerated): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
