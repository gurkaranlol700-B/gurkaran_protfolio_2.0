import ts from "typescript";
import { describe, expect, it } from "vitest";
import { toPublic, validateProjectFile } from "../../../src/lib/content-core";
import type { Visibility } from "./args";
import {
  TODO,
  buildEntryFile,
  buildSkeleton,
  copyLint,
  countTodos,
  coverFor,
  factIsUnsafe,
  hasMediaSlug,
  privacyProblems,
  registerMediaProject,
  repoMentions,
  reviewAgainstExisting,
  type CopyContext,
  type EntryInput,
  type ExistingEntry,
} from "./entry";

const REPO = { owner: "gurkaranlol800-oss", name: "classic-snake" };

function input(
  visibility: Visibility,
  over: Partial<EntryInput> = {}
): EntryInput {
  return {
    slug: "snake-remix",
    title: "Classic Snake",
    summary: "The classic snake game in plain HTML5 Canvas.",
    date: "2026-07",
    updated: "2026-11-21",
    code: "game",
    kind: "personal",
    status: "shipped",
    visibility,
    stack: ["HTML5 Canvas", "CSS", "JavaScript"],
    repo: `${REPO.owner}/${REPO.name}`,
    live: "https://example.com/snake",
    cover: coverFor("snake-remix", "Classic Snake", visibility).cover,
    body: "## What it is\n\nI built a snake game.",
    ...over,
  };
}

function parse(raw: string) {
  const r = validateProjectFile("snake-remix.md", raw);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r.project;
}

describe("buildEntryFile", () => {
  it("writes a valid public entry with its repo key and links", () => {
    const p = parse(
      buildEntryFile(input("public", { featured: 4, flagship: true }))
    );
    expect(p).toMatchObject({
      slug: "snake-remix",
      visibility: "public",
      repo: "gurkaranlol800-oss/classic-snake",
      links: {
        repo: "https://github.com/gurkaranlol800-oss/classic-snake",
        live: "https://example.com/snake",
      },
      cover: { src: "/media/snake-remix/cover.webp", w: 1600, h: 1000 },
      featured: 4,
      flagship: true,
    });
  });

  it.each(["no-link", "hidden"] as const)(
    "keeps the internal repo key but omits every link for %s entries, even when given them",
    (visibility) => {
      const raw = buildEntryFile(input(visibility));
      const p = parse(raw);
      expect(p.repo).toBe("gurkaranlol800-oss/classic-snake");
      expect(p.links).toBeUndefined();
      expect(raw).not.toMatch(/github\.com|example\.com|^links:/m);
      // the key never reaches the site, and the copy checks still pass
      expect(toPublic([p]).every((x) => !("repo" in x))).toBe(true);
      expect(privacyProblems(raw, visibility, [], REPO)).toEqual([]);
    }
  );

  it("still flags a no-link body that names the repo, with the key present", () => {
    const raw = buildEntryFile(
      input("no-link", {
        body: "The code is in gurkaranlol800-oss/classic-snake.",
      })
    );
    expect(raw).toMatch(/^repo: /m);
    expect(privacyProblems(raw, "no-link", [], REPO)).toEqual([
      expect.stringMatching(/names the project's repo/),
    ]);
  });

  it("gives hidden entries the placeholder cover, and the site never sees them", () => {
    const p = parse(buildEntryFile(input("hidden")));
    expect(p.cover.src).toBe("/media/_placeholder/cover.svg");
    expect(toPublic([p])).toEqual([]);
  });

  it("survives quotes and colons in the copy", () => {
    const p = parse(
      buildEntryFile(
        input("public", { title: 'Snake: the "remix"', summary: "A: b # c" })
      )
    );
    expect(p.title).toBe('Snake: the "remix"');
    expect(p.summary).toBe("A: b # c");
  });
});

describe("coverFor", () => {
  it("draws a typographic cover by default, with the factual alt", () => {
    expect(coverFor("x", "Classic Snake", "public")).toEqual({
      cover: {
        src: "/media/x/cover.webp",
        alt: "Typographic cover with the project name, Classic Snake, set in large type",
        w: 1600,
        h: 1000,
      },
      media: "type",
    });
  });

  it("uses a screenshot when there is one", () => {
    expect(coverFor("x", "T", "no-link", "The board mid-game")).toMatchObject({
      cover: { alt: "The board mid-game" },
      media: "photo",
    });
  });
});

describe("buildSkeleton", () => {
  const facts = [
    { section: "Features", text: "Swipe controls" },
    { section: "Features", text: "High score saved" },
  ];

  it("has the four sections, the README facts and TODO lines for the rest", () => {
    const body = buildSkeleton({
      paragraph: "The classic snake game.",
      facts,
      source: "snake-game/README.md",
      kind: "personal",
      visibility: "public",
    });
    expect(body.match(/^## .+$/gm)).toEqual([
      "## What it is",
      "## What I built",
      "## The hard part",
      "## Result",
    ]);
    expect(body).toContain("The classic snake game.");
    expect(body).toContain("- Swipe controls\n- High score saved");
    expect(body).toContain("snake-game/README.md");
    expect(countTodos(body)).toBe(4);
  });

  it('says "I" for client work too', () => {
    const body = buildSkeleton({
      facts: [],
      source: "r",
      kind: "client",
      visibility: "public",
    });
    expect(body).toContain("## What I built");
    expect(body).not.toContain("we built");
    expect(countTodos(body)).toBe(4);
  });

  it("keeps hidden entries to one plain line", () => {
    const body = buildSkeleton({
      paragraph: "Secret details.",
      facts,
      source: "r",
      kind: "personal",
      visibility: "hidden",
    });
    expect(body).not.toMatch(/Secret|Swipe|##/);
    expect(countTodos(body)).toBe(0);
  });
});

describe("reviewAgainstExisting", () => {
  const existing: ExistingEntry[] = [
    {
      file: "classic-snake.md",
      project: {
        slug: "classic-snake",
        title: "Classic Snake",
        code: "game",
        repo: "gurkaranlol800-oss/classic-snake",
        featured: 3,
        flagship: true,
      },
    },
    { file: "broken.md" }, // does not parse
  ];

  it("refuses a slug that already has a file", () => {
    const r = reviewAgainstExisting(existing, {
      slug: "classic-snake",
      code: "game",
    });
    expect(r.refusals).toHaveLength(1);
    expect(r.refusals[0]).toMatch(/"classic-snake" is taken/);
  });

  it("refuses a slug whose file does not even parse", () => {
    expect(
      reviewAgainstExisting(existing, { slug: "broken", code: "web" }).refusals
    ).toHaveLength(1);
  });

  it("refuses a repo that another entry already shows (any case)", () => {
    const r = reviewAgainstExisting(existing, {
      slug: "snake-two",
      code: "game",
      repo: "GurkaranLol800-OSS/Classic-Snake",
    });
    expect(r.refusals).toEqual([
      expect.stringMatching(/already on the site as "classic-snake"/),
    ]);
  });

  it("warns, without refusing, about a taken rank or flagship", () => {
    const r = reviewAgainstExisting(existing, {
      slug: "new-game",
      code: "game",
      featured: 3,
      flagship: true,
    });
    expect(r.refusals).toEqual([]);
    expect(r.warnings).toHaveLength(2);
    expect(
      reviewAgainstExisting(existing, {
        slug: "new",
        code: "web",
        flagship: true,
      }).warnings
    ).toEqual([]);
  });
});

describe("privacy", () => {
  const raw = (visibility: Visibility, body: string) =>
    buildEntryFile(input(visibility, { body }));

  it("lets a public entry link out", () => {
    expect(
      privacyProblems(
        raw("public", "See https://example.com/snake."),
        "public",
        [],
        REPO
      )
    ).toEqual([]);
  });

  it("stops a no-link entry that names a URL or its repo", () => {
    const problems = privacyProblems(
      raw(
        "no-link",
        "Code at github.com/gurkaranlol800-oss/classic-snake.\n\nOr www.example.com."
      ),
      "no-link",
      [],
      REPO
    );
    expect(problems.some((p) => /names no URLs/.test(p))).toBe(true);
    expect(problems.some((p) => /names the project's repo/.test(p))).toBe(true);
  });

  it("does not mistake the slug or cover path for the repo name", () => {
    const file = buildEntryFile(
      input("no-link", {
        slug: "classic-snake",
        cover: coverFor("classic-snake", "Classic Snake", "no-link").cover,
      })
    );
    expect(privacyProblems(file, "no-link", [], REPO)).toEqual([]);
  });

  it("reports emails and denylisted names by line only", () => {
    const problems = privacyProblems(
      raw("public", "Thanks to Zorblat.\n\nMail me at someone@example.org."),
      "public",
      ["Zorblat"]
    );
    expect(problems).toHaveLength(2);
    expect(problems.join(" ")).not.toMatch(/Zorblat|someone@/);
    expect(problems.join(" ")).toMatch(/entry #1 of \.pii-denylist/);
  });

  it("finds repo mentions and unsafe README facts", () => {
    expect(repoMentions("one\nthe classic-snake repo", REPO)).toEqual([2]);
    expect(repoMentions("a game", { owner: "o", name: "game" })).toEqual([]);
    expect(factIsUnsafe("Play at https://x.dev", "no-link")).toBe(true);
    expect(factIsUnsafe("Play at https://x.dev", "public")).toBe(false);
    expect(factIsUnsafe("Swipe controls", "hidden")).toBe(false);
  });
});

describe("copyLint", () => {
  const game = {
    code: "game" as const,
    title: "Classic Snake",
    stack: ["CSS"],
  };
  const levels = (text: string, ctx: CopyContext = game) =>
    copyLint(text, ctx).map((w) => w.level);

  it.each([
    ["I built it from scratch."],
    ["The textures were drawn by hand."],
    ["A hand-built engine."],
    ["I rebuilt the level from memory."],
    ["I wrote it with Claude Code."],
    ["ChatGPT wrote the shaders."],
    ["An AI-assisted rewrite of the menu."],
    ["Made with the help of AI."],
    ["A weekend of vibe coding."],
    ["Co-Authored-By: someone"],
  ])("stops on %j", (text) => {
    expect(levels(text)).toContain("stop");
  });

  it.each([
    ["Fast — and small.", /em dash/],
    ["Boost Channel INC. made it", /INC/],
    ["Rings from ₹4,000.", /price/],
    ["Gurkaran built the engine.", /third person/],
  ])("only warns on %j", (text, reason) => {
    const ws = copyLint(text, game);
    expect(ws.map((w) => w.level)).toEqual(["warn"]);
    expect(ws[0].reason).toMatch(reason);
  });

  it("lets an AI project talk about the AI it uses", () => {
    const ai = {
      code: "ai" as const,
      title: "Custom skills",
      stack: ["Markdown"],
    };
    expect(levels("I tested the skills with Claude Code.", ai)).toEqual([
      "warn",
    ]);
    // a process claim is still a stop, whatever the code
    expect(levels("Written from scratch.", ai)).toEqual(["stop"]);
  });

  it("treats an AI tool that is part of the product as the product", () => {
    const bot = {
      code: "auto" as const,
      title: "Study bot",
      stack: ["Python", "Claude API"],
    };
    expect(levels("It answers questions using Claude.", bot)).toEqual(["warn"]);
    const blender = {
      code: "auto" as const,
      title: "Blender MCP",
      stack: ["Python"],
    };
    // naming the AI the product serves is fine; only who-wrote-it phrasing stops
    expect(
      levels("An MCP server that lets Claude drive Blender.", blender)
    ).toEqual(["warn"]);
    expect(levels("I used no AI-generated pictures.", blender)).toEqual([
      "warn",
    ]);
  });

  it("does not stop on a process phrase that is the product's own name", () => {
    const zine = {
      code: "design" as const,
      title: "Hand-drawn zine",
      stack: ["Ink"],
    };
    expect(levels("Every page is hand-drawn.", zine)).toEqual(["warn"]);
  });

  it("stops on every AI-help or process phrase without a context", () => {
    expect(copyLint("I built it with Claude.").map((w) => w.level)).toEqual([
      "stop",
    ]);
  });

  it("passes plain first-person copy and skips TODO lines", () => {
    expect(copyLint("I built a snake game that runs on phones.", game)).toEqual(
      []
    );
    expect(copyLint(`${TODO}: built from scratch?`, game)).toEqual([]);
  });

  it("gives line numbers", () => {
    expect(copyLint("ok\n\nfrom scratch", game)[0].line).toBe(3);
  });
});

describe("registerMediaProject", () => {
  /** A small stand-in for scripts/lib/media/project-meta.ts. */
  const meta = `import type { Code } from "./codes";

export const MEDIA_PROJECTS: readonly MediaProject[] = [
  { slug: "alpha", code: "web", kind: "photo", title: "Alpha" },
  {
    slug: "beta",
    code: "game",
    kind: "type",
    title: "Beta",
    scene: "night",
  },
];

export const MEDIA_SLUGS: readonly string[] = MEDIA_PROJECTS.map((p) => p.slug);
`;

  it("adds the slug at the end of MEDIA_PROJECTS and stays valid TypeScript", () => {
    const out = registerMediaProject(meta, {
      slug: "snake-remix",
      code: "game",
      kind: "type",
      title: 'Snake "Remix"',
      stack: "HTML5 Canvas / CSS",
      scene: "paper",
    });
    expect(hasMediaSlug(meta, "snake-remix")).toBe(false);
    expect(hasMediaSlug(out, "snake-remix")).toBe(true);
    expect(out).toContain(
      `    scene: "night",
  },
  {
    slug: "snake-remix",
    code: "game",
    kind: "type",
    title: "Snake \\"Remix\\"",
    stack: "HTML5 Canvas / CSS",
    scene: "paper",
  },
];`
    );
    expect(out.indexOf("MEDIA_SLUGS")).toBeGreaterThan(
      out.indexOf("snake-remix")
    );
    const { diagnostics } = ts.transpileModule(out, {
      reportDiagnostics: true,
    });
    expect(diagnostics ?? []).toEqual([]);
  });

  it("leaves out stack and scene for a photo cover", () => {
    const out = registerMediaProject(meta, {
      slug: "gamma",
      code: "3d",
      kind: "photo",
      title: "Gamma",
    });
    const block = out.slice(out.indexOf('slug: "gamma"'), out.indexOf("\n];"));
    expect(block).not.toMatch(/stack|scene/);
  });

  it("refuses a slug that is already registered", () => {
    expect(hasMediaSlug(meta, "beta")).toBe(true);
    expect(() =>
      registerMediaProject(meta, {
        slug: "beta",
        code: "game",
        kind: "type",
        title: "x",
      })
    ).toThrow(/already in MEDIA_PROJECTS/);
  });

  it("says so when the list is missing", () => {
    expect(() =>
      registerMediaProject("export const X = 1;\n", {
        slug: "a",
        code: "web",
        kind: "photo",
        title: "A",
      })
    ).toThrow(/MEDIA_PROJECTS not found/);
  });
});
