// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER_COVER,
  buildContent,
  byCode,
  featured,
  findPublicLeaks,
  flagships,
  githubToProject,
  mergeProjects,
  monthLabel,
  parseProjectFile,
  recentlyShipped,
  repoKeyFromGithubUrl,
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

  it("hidden entry with only links.repo (no repo key) still suppresses the auto card", () => {
    const manual = project({
      slug: "secret",
      visibility: "hidden",
      links: { repo: "https://github.com/Me/Cool-Repo" },
    });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged.map((p) => p.slug)).toEqual(["secret"]);
    expect(toPublic(merged)).toEqual([]);
  });

  it("no-link entry with only links.repo (no repo key) still suppresses the auto card", () => {
    const manual = project({
      slug: "quiet",
      visibility: "no-link",
      links: { repo: "https://github.com/me/cool-repo.git" },
    });
    const merged = mergeProjects([manual], [ghRepo()]);
    expect(merged.map((p) => p.slug)).toEqual(["quiet"]);
    expect(JSON.stringify(toPublic(merged))).not.toContain("github.com");
  });

  it("repoKeyFromGithubUrl parses github URLs only", () => {
    expect(repoKeyFromGithubUrl("https://github.com/o/n")).toBe("o/n");
    expect(repoKeyFromGithubUrl("https://www.github.com/o/n/tree/main")).toBe(
      "o/n"
    );
    expect(repoKeyFromGithubUrl("https://github.com/o")).toBeUndefined();
    expect(repoKeyFromGithubUrl("https://gitlab.com/o/n")).toBeUndefined();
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

  it("reports lastSynced from public projects and visible repos only", () => {
    const files = [
      { filename: "demo.md", raw: md(`${FM}\nupdated: "2026-09-01"`) },
      {
        filename: "hid.md",
        raw: md(
          FM.replace("slug: demo", "slug: hid")
            .replace("visibility: public", "visibility: hidden")
            .replace(
              "stack: [TS]",
              "stack: [TS]\nrepo: me/secret\nupdated: 2026-12-24"
            )
        ),
      },
    ];
    const out = buildContent({
      projectFiles: files,
      githubJson: {
        repos: [
          ghRepo({ name: "cool-repo", pushedAt: "2026-10-05T10:00:00Z" }),
          // claimed by the hidden project: its activity must not show
          ghRepo({ name: "secret", pushedAt: "2026-12-30T10:00:00Z" }),
        ],
      },
    });
    expect(out.lastSynced).toBe("2026-10-05");
  });

  it("reports lastSynced as null when nothing is dated", () => {
    const out = buildContent({
      projectFiles: [{ filename: "demo.md", raw: md(FM) }],
      githubJson: { repos: [] },
    });
    expect(out.lastSynced).toBeNull();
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

describe("stripped-link leaks (fail closed)", () => {
  const NOLINK_FM = `slug: q
title: Quiet
summary: A quiet project.
date: "2026-07"
code: web
kind: personal
status: shipped
visibility: no-link
repo: me/quiet-repo
links:
  live: https://q.example
  repo: https://github.com/me/quiet-repo
stack: [TS]
cover: { src: /a.svg, alt: a, w: 1, h: 1 }`;

  const build = (fm: string, body: string) =>
    buildContent({
      projectFiles: [{ filename: "q.md", raw: md(fm, body) }],
      githubJson: { repos: [] },
    });

  it("accepts a clean no-link project", () => {
    const out = build(NOLINK_FM, "Just prose, no addresses.");
    expect(out.public).toHaveLength(1);
    expect("links" in out.public[0]).toBe(false);
  });

  const cases: [string, string, string?][] = [
    ["a bare URL in the body", "Visit https://q.example now"],
    ["a bare URL with a path", "Visit https://q.example/x now"],
    ["a markdown autolink", "Visit <https://q.example> now"],
    ["a scheme-less mention", "Visit q.example now"],
    ["a www-prefixed mention", "Visit www.q.example now"],
    ["a different scheme", "Visit http://q.example/page"],
    ["an <img src>", '<img src="https://q.example/img.png" alt="x">'],
    ["the repo key", "Source is me/quiet-repo."],
    ["a github link to the stripped repo", "See github.com/me/quiet-repo"],
    ["an HTML comment", "<!-- https://q.example -->"],
  ];
  for (const [name, body] of cases) {
    it(`throws on ${name}, naming the field but not the URL`, () => {
      let message = "";
      try {
        build(NOLINK_FM, body);
      } catch (e) {
        message = (e as Error).message;
      }
      expect(message).toMatch(/Stripped link leak/);
      expect(message).toMatch(/q: field "bodyHtml"/);
      expect(message).not.toMatch(/q\.example/);
      expect(message).not.toMatch(/quiet-repo/);
    });
  }

  it("unlinks an <a> whose attribute contains > (nothing left to leak)", () => {
    const out = build(
      NOLINK_FM,
      '<a title="b>c" href="https://q.example/attr">t</a>'
    );
    expect(out.public[0].bodyHtml).not.toMatch(/q.example|href/);
    expect(out.public[0].bodyHtml).toContain("t");
  });

  it("throws when facts[].source repeats a stripped URL", () => {
    const fm = `${NOLINK_FM}\nfacts:\n  - { label: Size, value: 1 KB, source: "https://q.example/readme" }`;
    expect(() => build(fm, "ok")).toThrow(/q: field "facts"/);
  });

  it("throws when the summary repeats the host", () => {
    const fm = NOLINK_FM.replace("A quiet project.", "Lives at q.example.");
    expect(() => build(fm, "ok")).toThrow(/q: field "summary"/);
  });

  it("does not police public projects or hosts shared by many repos", () => {
    const pub = NOLINK_FM.replace("no-link", "public");
    expect(() => build(pub, "Visit https://q.example")).not.toThrow();
    // links.repo is on github.com: mentioning github.com alone is fine
    expect(() =>
      build(NOLINK_FM, "Hosted on github.com somewhere.")
    ).not.toThrow();
  });

  it("findPublicLeaks reports slug and field only", () => {
    const p = project({
      slug: "q",
      visibility: "no-link",
      links: { live: "https://q.example/x/" },
    });
    const all = [{ ...p, summary: "see q.example/x" }];
    expect(findPublicLeaks(all, toPublic(all))).toEqual([
      { slug: "q", field: "summary" },
    ]);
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
