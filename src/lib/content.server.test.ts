// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server Components build; neutralise it
// so the real loader can be exercised against the real content/ folder.
vi.mock("server-only", () => ({}));

import { CODES } from "./codes";
import {
  getByCode,
  getFeatured,
  getFlagships,
  getLastSynced,
  getProject,
  getPublicProjects,
  getRecentlyShipped,
  getTimeline,
} from "./content.server";

// These tests check properties of whatever is in content/, not a fixed slug
// list, so adding or rewriting an entry doesn't break them.
describe("content.server (real content/)", () => {
  it("never exposes a hidden project", () => {
    expect(getProject("wukong-ngplus-research")).toBeUndefined();
    expect(getPublicProjects().map((p) => p.slug)).not.toContain(
      "wukong-ngplus-research"
    );
    expect(JSON.stringify(getPublicProjects())).not.toMatch(
      /NG\+ save research/i
    );
    expect(
      getTimeline()
        .flatMap((g) => g.projects)
        .map((p) => p.slug)
    ).not.toContain("wukong-ngplus-research");
    for (const p of getPublicProjects()) {
      expect(["public", "no-link"]).toContain(p.visibility);
    }
  });

  it("strips links from every no-link project and the repo key from everyone", () => {
    const noLink = getPublicProjects().filter(
      (p) => p.visibility === "no-link"
    );
    expect(noLink.length).toBeGreaterThan(0);
    for (const p of noLink) {
      expect("links" in p).toBe(false);
      expect(p.bodyHtml).not.toMatch(/<a\b/i);
    }
    expect(getProject("journey-of-words")?.visibility).toBe("no-link");
    expect(JSON.stringify(getPublicProjects())).not.toContain(
      "journey-of-words.vercel.app"
    );
    for (const p of getPublicProjects()) expect("repo" in p).toBe(false);
  });

  it("keeps links on public projects", () => {
    expect(getProject("skybound")?.links?.repo).toBe(
      "https://github.com/gurkaranlol800-oss/skybound-endless-runner"
    );
  });

  it("serves the selectors from the same public set", () => {
    const all = getPublicProjects();
    const bySlug = new Map(all.map((p) => [p.slug, p]));

    const flagships = getFlagships();
    expect(new Set(flagships.map((p) => p.code)).size).toBe(flagships.length);
    for (const p of flagships) {
      expect(p.flagship).toBe(true);
      expect(bySlug.get(p.slug)).toBe(p);
    }

    const ranks = getFeatured().map((p) => p.featured as number);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    for (const p of getFeatured()) expect(bySlug.get(p.slug)).toBe(p);

    for (const code of CODES) {
      for (const p of getByCode(code)) {
        expect(p.code === code || p.tags?.includes(code) === true).toBe(true);
      }
    }

    for (const p of getRecentlyShipped(all.length)) {
      expect(["live", "shipped"]).toContain(p.status);
    }

    const groups = getTimeline();
    const months = groups.map((g) => g.month);
    expect(months).toEqual([...months].sort());
    expect(groups.flatMap((g) => g.projects.map((p) => p.slug)).sort()).toEqual(
      all.map((p) => p.slug).sort()
    );
  });

  it("last-synced is at least the newest public `updated` day", () => {
    const newest = getPublicProjects()
      .flatMap((p) => (p.updated ? [p.updated] : []))
      .sort()
      .at(-1);
    const synced = getLastSynced();
    if (newest === undefined) return;
    expect(synced).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((synced as string) >= newest).toBe(true);
  });

  it("memoises", () => {
    expect(getPublicProjects()).toBe(getPublicProjects());
  });
});
