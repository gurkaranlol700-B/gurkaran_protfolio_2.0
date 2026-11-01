// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { describe, expect, it } from "vitest";
import { GithubGenerated, ProjectFrontmatter } from "./schema";
import { Site } from "./site-schema";
import { site } from "../../content/site";

const PROJECTS_DIR = path.join(process.cwd(), "content", "projects");

const valid = {
  slug: "demo",
  title: "Demo",
  summary: "A demo.",
  date: "2026-07",
  code: "web",
  kind: "personal",
  status: "shipped",
  visibility: "public",
  stack: ["TypeScript"],
  cover: { src: "/media/_placeholder/cover.svg", alt: "x", w: 1200, h: 630 },
};

describe("ProjectFrontmatter", () => {
  it("accepts all stub entries", () => {
    const files = readdirSync(PROJECTS_DIR).filter((f) => f.endsWith(".md"));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const f of files) {
      const { data } = matter(readFileSync(path.join(PROJECTS_DIR, f), "utf8"));
      const r = ProjectFrontmatter.safeParse(data);
      expect(r.success, `${f}: ${r.success ? "" : r.error.message}`).toBe(true);
    }
  });

  it("accepts a minimal valid entry", () => {
    expect(ProjectFrontmatter.safeParse(valid).success).toBe(true);
  });

  it("rejects unknown keys (top level and nested)", () => {
    expect(ProjectFrontmatter.safeParse({ ...valid, extra: 1 }).success).toBe(
      false
    );
    expect(
      ProjectFrontmatter.safeParse({
        ...valid,
        cover: { ...valid.cover, extra: 1 },
      }).success
    ).toBe(false);
  });

  it("rejects a summary over 140 chars but allows exactly 140", () => {
    expect(
      ProjectFrontmatter.safeParse({ ...valid, summary: "x".repeat(141) })
        .success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, summary: "x".repeat(140) })
        .success
    ).toBe(true);
  });

  it("rejects bad dates", () => {
    for (const date of [
      "2026-7",
      "2026-13",
      "2026-07-01",
      "26-07",
      "2026/07",
    ]) {
      expect(
        ProjectFrontmatter.safeParse({ ...valid, date }).success,
        date
      ).toBe(false);
    }
  });

  it("accepts an optional updated day (YYYY-MM-DD), quoted or as a YAML date", () => {
    expect(
      ProjectFrontmatter.safeParse({ ...valid, updated: "2026-10-31" }).data
        ?.updated
    ).toBe("2026-10-31");
    // unquoted `updated: 2026-10-31` reaches the schema as a Date (js-yaml)
    const { data } = matter("---\nupdated: 2026-10-31\n---\n");
    expect(data.updated).toBeInstanceOf(Date);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, updated: data.updated }).data
        ?.updated
    ).toBe("2026-10-31");
    expect(ProjectFrontmatter.safeParse(valid).data?.updated).toBeUndefined();
  });

  it("rejects an updated value that is not a real day", () => {
    for (const updated of [
      "2026-10",
      "2026-13-01",
      "2026-02-30",
      "31-10-2026",
      "2026-10-31T10:00:00Z",
      20261031,
    ]) {
      const r = ProjectFrontmatter.safeParse({ ...valid, updated });
      expect(r.success, String(updated)).toBe(false);
      expect(r.error?.issues[0].message, String(updated)).toBe(
        "must be YYYY-MM-DD"
      );
    }
  });

  it("rejects end before date, accepts end equal or after", () => {
    expect(
      ProjectFrontmatter.safeParse({ ...valid, end: "2026-06" }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, end: "2026-07" }).success
    ).toBe(true);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, end: "2027-01" }).success
    ).toBe(true);
  });

  it("rejects a fact without a source", () => {
    const fact = { label: "Size", value: "204 KB" };
    expect(
      ProjectFrontmatter.safeParse({ ...valid, facts: [fact] }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({
        ...valid,
        facts: [{ ...fact, source: "" }],
      }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({
        ...valid,
        facts: [{ ...fact, source: "README.md" }],
      }).success
    ).toBe(true);
  });

  it("rejects non-kebab slugs, empty stack, bad enums and repo format", () => {
    expect(
      ProjectFrontmatter.safeParse({ ...valid, slug: "Not Kebab" }).success
    ).toBe(false);
    expect(ProjectFrontmatter.safeParse({ ...valid, stack: [] }).success).toBe(
      false
    );
    expect(
      ProjectFrontmatter.safeParse({ ...valid, code: "audio" }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, repo: "no-slash" }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, repo: "o/n" }).success
    ).toBe(true);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, featured: 0 }).success
    ).toBe(false);
    expect(
      ProjectFrontmatter.safeParse({ ...valid, proofFor: ["nope"] }).success
    ).toBe(false);
  });
});

describe("GithubGenerated", () => {
  it("accepts the empty file and a full repo", () => {
    expect(GithubGenerated.safeParse({ repos: [] }).success).toBe(true);
    expect(
      GithubGenerated.safeParse({
        repos: [
          {
            owner: "o",
            name: "n",
            description: null,
            homepage: null,
            language: "C++",
            pushedAt: "2026-07-01T10:00:00Z",
            topics: [],
            readmeExcerpt: null,
            socialImage: null,
          },
        ],
      }).success
    ).toBe(true);
  });

  it("rejects a non-ISO pushedAt", () => {
    const repo = {
      owner: "o",
      name: "n",
      description: null,
      homepage: null,
      language: null,
      pushedAt: "yesterday",
      topics: [],
      readmeExcerpt: null,
      socialImage: null,
    };
    expect(GithubGenerated.safeParse({ repos: [repo] }).success).toBe(false);
  });
});

describe("Site", () => {
  it("accepts content/site.ts", () => {
    expect(Site.safeParse(site).success).toBe(true);
  });

  it("requires every service exactly once", () => {
    expect(
      Site.safeParse({ ...site, services: site.services.slice(1) }).success
    ).toBe(false);
    expect(
      Site.safeParse({
        ...site,
        services: [site.services[0], ...site.services.slice(0, 5)],
      }).success
    ).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(Site.safeParse({ ...site, phone: "x" }).success).toBe(false);
  });
});
