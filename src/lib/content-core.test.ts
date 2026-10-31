// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER_COVER,
  buildContent,
  byCode,
  featured,
  findLinkLeaks,
  flagships,
  githubToProject,
  mergeProjects,
  monthLabel,
  parseProjectFile,
  recentlyShipped,
  sortProjects,
  timeline,
  toPublic,
  truncateWords,
  validateProjectFile,
} from "./content-core";
import type { GithubRepo, Project } from "./schema";

const cover = {
  src: "/media/_placeholder/cover.svg",
  alt: "x",
  w: 1200,
  h: 630,
};

function project(over: Partial<Project> & { slug: string }): Project {
  return {
    title: over.slug,
    summary: "s",
    date: "2026-07",
    code: "web",
    kind: "personal",
    status: "shipped",
    visibility: "public",
    stack: ["TS"],
    cover,
    bodyHtml: "<p>body</p>",
    source: "manual",
    ...over,
  };
}

function ghRepo(over: Partial<GithubRepo> = {}): GithubRepo {
  return {
    owner: "me",
    name: "cool-repo",
    description: "desc",
    homepage: null,
    language: "Rust",
    pushedAt: "2026-05-20T10:00:00Z",
    topics: [],
    readmeExcerpt: "# Cool\n\nA **cool** [thing](https://x.dev) for `testing`.",
    socialImage: null,
    ...over,
  };
}

const md = (fm: string, body = "Hello **world**.") =>
  `---\n${fm}\n---\n\n${body}\n`;
const FM = `slug: demo
title: Demo
summary: A demo.
date: "2026-07"
code: web
kind: personal
status: shipped
visibility: public
stack: [TS]
cover: { src: /a.svg, alt: a, w: 1, h: 1 }`;

describe("parseProjectFile", () => {
  it("parses frontmatter and renders the body", () => {
    const p = parseProjectFile("demo.md", md(FM));
    expect(p.slug).toBe("demo");
    expect(p.source).toBe("manual");
    expect(p.bodyHtml).toBe("<p>Hello <strong>world</strong>.</p>");
  });

  it("requires slug to equal the filename stem", () => {
    expect(() => parseProjectFile("other.md", md(FM))).toThrow(
      /other\.md[\s\S]*slug "demo"[\s\S]*"other"/
    );
  });

  it("names the file and the offending field on schema errors", () => {
    const bad = md(FM.replace('date: "2026-07"', 'date: "July"'));
    expect(() => parseProjectFile("demo.md", bad)).toThrow(
      /demo\.md[\s\S]*date/
    );
  });

  it("reports unknown keys with a line number", () => {
    const r = validateProjectFile("demo.md", md(`${FM}\nsurprise: 1`));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues[0].message).toMatch(/surprise/);
      expect(r.issues[0].line).toBe(12); // counting the opening ---
    }
  });
});

describe("githubToProject", () => {
  it("builds a public auto card", () => {
    const p = githubToProject(ghRepo());
    expect(p).toMatchObject({
      slug: "cool-repo",
      title: "cool-repo",
      date: "2026-05",
      code: "web",
      visibility: "public",
      source: "github",
      repo: "me/cool-repo",
      stack: ["Rust"],
      bodyHtml: "",
    });
    expect(p.links).toEqual({ repo: "https://github.com/me/cool-repo" });
    expect(p.cover).toEqual({
      src: PLACEHOLDER_COVER,
      alt: "Cover pending",
      w: 1200,
      h: 630,
    });
    expect(p.summary).toBe("Cool A cool thing for testing.");
  });

  it("uses the social image, homepage and code-<x> topic when present", () => {
    const p = githubToProject(
      ghRepo({
        socialImage: "https://img.example/og.png",
        homepage: "https://cool.example",
        topics: ["rust", "code-ai"],
      })
    );
    expect(p.cover.src).toBe("https://img.example/og.png");
    expect(p.links?.live).toBe("https://cool.example");
    expect(p.status).toBe("live");
    expect(p.code).toBe("ai");
  });

  it("falls back to web for unknown code topics and to a dash for no language", () => {
    const p = githubToProject(
      ghRepo({ topics: ["code-nope"], language: null })
    );
    expect(p.code).toBe("web");
    expect(p.stack).toEqual(["—"]);
  });

  it("truncates the summary to 140 chars on a word boundary", () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(" ");
    const p = githubToProject(ghRepo({ readmeExcerpt: long }));
    expect(p.summary.length).toBeLessThanOrEqual(140);
    expect(p.summary.endsWith("…")).toBe(true);
    const body = p.summary.slice(0, -1);
    expect(long.startsWith(body)).toBe(true);
    expect(long[body.length]).toBe(" "); // the cut landed on a word boundary
  });

  it("falls back to description, then name, when the excerpt is empty", () => {
    expect(githubToProject(ghRepo({ readmeExcerpt: null })).summary).toBe(
      "desc"
    );
    expect(
      githubToProject(ghRepo({ readmeExcerpt: null, description: null }))
        .summary
    ).toBe("cool-repo");
  });

  it("ignores a non-http homepage", () => {
    const p = githubToProject(ghRepo({ homepage: "javascript:alert(1)" }));
    expect(p.links?.live).toBeUndefined();
  });
});

describe("truncateWords", () => {
  it("leaves short text alone", () => {
    expect(truncateWords("short text", 140)).toBe("short text");
  });
});

describe("mergeProjects", () => {
  it("lets a manual entry beat the github card for the same repo", () => {
    const manual = project({
      slug: "mine",
      repo: "me/cool-repo",
      title: "Mine",
    });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged).toHaveLength(1);
    expect(merged[0].source).toBe("manual");
  });

  it("matches repo keys case-insensitively", () => {
    const manual = project({ slug: "mine", repo: "Me/Cool-Repo" });
    expect(mergeProjects([manual], [ghRepo()])).toHaveLength(1);
  });

  it("suppresses the auto card when the manual entry is hidden", () => {
    const manual = project({
      slug: "secret",
      repo: "me/cool-repo",
      visibility: "hidden",
    });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged.map((p) => p.slug)).toEqual(["secret"]);
    expect(toPublic(merged)).toEqual([]);
  });

  it("suppresses the auto card when the manual entry is no-link", () => {
    const manual = project({
      slug: "quiet",
      repo: "me/cool-repo",
      visibility: "no-link",
      links: { repo: "https://github.com/me/cool-repo" },
    });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged).toHaveLength(1);
    const pub = toPublic(merged);
    expect(pub).toHaveLength(1);
    expect(JSON.stringify(pub)).not.toContain("github.com/me/cool-repo");
  });

  it("turns an unmatched github repo into an auto card", () => {
    const manual = project({ slug: "mine", repo: "me/other" });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged.map((p) => p.slug).sort()).toEqual(["cool-repo", "mine"]);
    expect(merged.find((p) => p.slug === "cool-repo")?.source).toBe("github");
  });

  it("de-duplicates an auto-card slug that collides with a manual slug", () => {
    const manual = project({ slug: "cool-repo", repo: "me/other" });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged.map((p) => p.slug).sort()).toEqual([
      "cool-repo",
      "cool-repo-gh",
    ]);
  });
});

describe("toPublic", () => {
  const list = [
    project({
      slug: "pub",
      title: "Pub",
      repo: "me/pub",
      links: { repo: "https://github.com/me/pub", live: "https://pub.example" },
    }),
    project({
      slug: "quiet",
      title: "Quiet",
      visibility: "no-link",
      repo: "me/quiet",
      links: { live: "https://quiet.example" },
      bodyHtml: '<p>See <a href="https://quiet.example">the site</a>.</p>',
    }),
    project({
      slug: "secret",
      title: "Secret",
      visibility: "hidden",
      repo: "me/secret",
    }),
  ];

  it("drops hidden projects", () => {
    expect(toPublic(list).map((p) => p.slug)).toEqual(["pub", "quiet"]);
  });

  it("keeps links only on public projects", () => {
    const pub = toPublic(list);
    expect(pub.find((p) => p.slug === "pub")?.links).toEqual({
      repo: "https://github.com/me/pub",
      live: "https://pub.example",
    });
    const quiet = pub.find((p) => p.slug === "quiet");
    expect(quiet).toBeDefined();
    expect("links" in (quiet as object)).toBe(false);
  });

  it("removes the internal repo key from every project", () => {
    for (const p of toPublic(list)) expect("repo" in p).toBe(false);
  });

  it("unlinks anchors in the body of no-link projects", () => {
    const quiet = toPublic(list).find((p) => p.slug === "quiet");
    expect(quiet?.bodyHtml).toBe("<p>See the site.</p>");
  });

  it("leaks nothing sensitive anywhere in the serialised output", () => {
    const json = JSON.stringify(toPublic(list)).toLowerCase();
    for (const needle of [
      "secret",
      "me/quiet",
      "me/secret",
      "quiet.example",
      '"repo":"me',
    ]) {
      expect(json).not.toContain(needle);
    }
  });

  it("does not mutate its input", () => {
    const before = JSON.stringify(list);
    toPublic(list);
    expect(JSON.stringify(list)).toBe(before);
  });
});

describe("buildContent", () => {
  it("parses, merges and publishes end to end", () => {
    const files = [
      { filename: "demo.md", raw: md(FM) },
      {
        filename: "hid.md",
        raw: md(
          FM.replace("slug: demo", "slug: hid")
            .replace("visibility: public", "visibility: hidden")
            .replace("stack: [TS]", "stack: [TS]\nrepo: me/cool-repo")
        ),
      },
    ];
    const out = buildContent({
      projectFiles: files,
      githubJson: { repos: [ghRepo()] },
    });
    expect(out.all.map((p) => p.slug).sort()).toEqual(["demo", "hid"]);
    expect(out.public.map((p) => p.slug)).toEqual(["demo"]);
  });

  it("rejects duplicate slugs and a malformed github file", () => {
    const f = { filename: "demo.md", raw: md(FM) };
    expect(() =>
      buildContent({ projectFiles: [f, f], githubJson: { repos: [] } })
    ).toThrow(/Duplicate project slug/);
    expect(() =>
      buildContent({ projectFiles: [f], githubJson: { nope: 1 } })
    ).toThrow(/github\.generated\.json/);
  });
});

describe("findLinkLeaks", () => {
  it("flags a no-link project that repeats its stripped link in prose", () => {
    const p = project({
      slug: "q",
      visibility: "no-link",
      links: { live: "https://q.example" },
    });
    expect(findLinkLeaks(p, "Visit https://q.example now")).toHaveLength(1);
    expect(findLinkLeaks(p, "No link here")).toEqual([]);
  });

  it("ignores public projects", () => {
    const p = project({ slug: "q", links: { live: "https://q.example" } });
    expect(findLinkLeaks(p, "https://q.example")).toEqual([]);
  });
});

describe("selectors", () => {
  const a = project({
    slug: "a",
    title: "Alpha",
    date: "2026-05",
    code: "ai",
    flagship: true,
  });
  const b = project({
    slug: "b",
    title: "Beta",
    date: "2026-07",
    code: "game",
    featured: 2,
  });
  const c = project({
    slug: "c",
    title: "Gamma",
    date: "2026-07",
    code: "web",
    tags: ["3d"],
    featured: 1,
    flagship: true,
  });
  const d = project({
    slug: "d",
    title: "Delta",
    date: "2026-03",
    end: "2026-10",
    code: "game",
    flagship: true,
  });
  const e = project({
    slug: "e",
    title: "Epsilon",
    date: "2026-09",
    code: "ai",
    flagship: true,
  });
  const f = project({
    slug: "f",
    title: "Zeta",
    date: "2026-11",
    code: "3d",
    status: "in-progress",
  });
  const all = [a, b, c, d, e, f];

  it("sorts by date desc then title asc", () => {
    expect(sortProjects(all).map((p) => p.slug)).toEqual([
      "f",
      "e",
      "b",
      "c",
      "a",
      "d",
    ]);
    expect(sortProjects([c, b]).map((p) => p.slug)).toEqual(["b", "c"]); // Beta < Gamma
  });

  it("byCode matches the primary code and tags", () => {
    expect(byCode(all, "ai").map((p) => p.slug)).toEqual(["e", "a"]);
    expect(byCode(all, "3d").map((p) => p.slug)).toEqual(["f", "c"]);
  });

  it("flagships returns one per code in CODES order", () => {
    // ai has two flagships (a, e): the newest (e) wins. game -> d, web -> c.
    expect(flagships(all).map((p) => p.slug)).toEqual(["e", "d", "c"]);
  });

  it("featured sorts by rank ascending and drops unranked", () => {
    expect(featured(all).map((p) => p.slug)).toEqual(["c", "b"]);
  });

  it("timeline groups by start month, ascending, with labels", () => {
    const t = timeline(all);
    expect(t.map((g) => g.month)).toEqual([
      "2026-03",
      "2026-05",
      "2026-07",
      "2026-09",
      "2026-11",
    ]);
    expect(t.map((g) => g.label)).toEqual([
      "MAR 2026",
      "MAY 2026",
      "JUL 2026",
      "SEP 2026",
      "NOV 2026",
    ]);
    // d spans Mar -> Oct but appears only in its start month
    expect(
      t.flatMap((g) => g.projects).filter((p) => p.slug === "d")
    ).toHaveLength(1);
    expect(t[0].projects.map((p) => p.slug)).toEqual(["d"]);
    // ties inside a month: title asc
    expect(t[2].projects.map((p) => p.slug)).toEqual(["b", "c"]);
  });

  it("monthLabel formats three-letter uppercase months", () => {
    expect(monthLabel("2026-01")).toBe("JAN 2026");
    expect(monthLabel("2026-12")).toBe("DEC 2026");
  });

  it("recentlyShipped orders by end ?? date desc and skips unshipped work", () => {
    // d ends 2026-10, e 2026-09, b/c 2026-07, a 2026-05; f is in-progress.
    expect(recentlyShipped(all, 10).map((p) => p.slug)).toEqual([
      "d",
      "e",
      "b",
      "c",
      "a",
    ]);
    expect(recentlyShipped(all, 2).map((p) => p.slug)).toEqual(["d", "e"]);
    expect(recentlyShipped(all, 0)).toEqual([]);
  });
});
