import "server-only";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  buildContent,
  byCode,
  featured,
  flagships,
  recentlyShipped,
  timeline,
} from "./content-core";
import type { Code } from "./codes";
import type { PublicProject } from "./schema";

/**
 * Build-time content loader. Only `PublicProject`s ever leave this module:
 * hidden projects, `repo` keys and stripped `links` stay inside `buildContent`.
 */
const CONTENT_DIR = path.join(process.cwd(), "content");

let cache: { public: PublicProject[]; lastSynced: string | null } | undefined;

function build() {
  if (cache) return cache;
  const dir = path.join(CONTENT_DIR, "projects");
  const projectFiles = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((filename) => ({
      filename,
      raw: readFileSync(path.join(dir, filename), "utf8"),
    }));
  const githubJson: unknown = JSON.parse(
    readFileSync(path.join(CONTENT_DIR, "github.generated.json"), "utf8")
  );
  const built = buildContent({ projectFiles, githubJson });
  cache = { public: built.public, lastSynced: built.lastSynced };
  return cache;
}

function load(): PublicProject[] {
  return build().public;
}

export function getPublicProjects(): PublicProject[] {
  return load();
}
export function getProject(slug: string): PublicProject | undefined {
  return load().find((p) => p.slug === slug);
}
export function getByCode(code: Code): PublicProject[] {
  return byCode(load(), code);
}
export function getFlagships(): PublicProject[] {
  return flagships(load());
}
export function getFeatured(): PublicProject[] {
  return featured(load());
}
export function getTimeline() {
  return timeline(load());
}
export function getRecentlyShipped(n: number): PublicProject[] {
  return recentlyShipped(load(), n);
}
/**
 * The newest public `updated` day or GitHub push (its UTC day), as
 * `YYYY-MM-DD`, or null when nothing is dated. Hidden projects never count.
 */
export function getLastSynced(): string | null {
  return build().lastSynced;
}
