import { describe, expect, it } from "vitest";
import {
  SUMMARY_MAX,
  detectStack,
  githubReposIn,
  matchMemoryNote,
  parseGithubRemote,
  parseReadme,
  pyprojectNames,
  requirementsNames,
  stripProcessClaims,
  summaryFrom,
} from "./extract";

/** The snake-game README, as it is in that repo. */
const SNAKE = `# Classic Snake

The classic snake game, built from scratch with vanilla HTML5 Canvas, CSS and
JavaScript — no frameworks, no build step, no dependencies.

**Play it here:** _deploy link coming soon_

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Steer the snake |
| Space / Enter | Start · restart |

Eat the food, avoid the walls and your own tail.

## Features

- Smooth animation: fixed-tick game logic with per-frame interpolation, so the
  snake glides between grid cells at any screen refresh rate
- High score persisted in \`localStorage\`

## Run locally

Open \`index.html\` in a browser, or serve the folder:

\`\`\`bash
npx serve .
\`\`\`

## How it's put together

| File | Role |
| --- | --- |
| \`js/game.js\` | Game loop, snake/food state, collisions, scoring |

## License

[MIT](LICENSE)
`;

describe("parseReadme", () => {
  const r = parseReadme(SNAKE);

  it("takes the title from the first heading", () => {
    expect(r.title).toBe("Classic Snake");
    expect(parseReadme("# Skybound — Endless Runner\n\ntext").title).toBe(
      "Skybound"
    );
    expect(parseReadme("Beacon\n======\n\nA thing.").title).toBe("Beacon");
  });

  it("takes the first real paragraph, without the process claim", () => {
    expect(r.paragraph).toBe(
      "The classic snake game, built with vanilla HTML5 Canvas, CSS and JavaScript — no frameworks, no build step, no dependencies."
    );
    expect(r.strippedClaims).toBe(true);
  });

  it("skips badge rows, short labels, lists and quotes for the paragraph", () => {
    const md = `# X\n\n[![ci](https://x/badge.svg)](https://x)\n\n**Live:** soon\n\n- a list item that is long enough to count\n\n> a quote that is long enough to count too\n\nThis is the sentence a visitor would want to read.`;
    expect(parseReadme(md).paragraph).toBe(
      "This is the sentence a visitor would want to read."
    );
  });

  it("collects bullets and table rows from descriptive sections only", () => {
    const texts = r.facts.map((f) => f.text);
    expect(texts).toEqual([
      "Arrow keys / WASD: Steer the snake",
      "Space / Enter: Start · restart",
      "Smooth animation: fixed-tick game logic with per-frame interpolation, so the snake glides between grid cells at any screen refresh rate",
      "High score persisted in `localStorage`",
      "`js/game.js`: Game loop, snake/food state, collisions, scoring",
    ]);
    expect(r.facts[2].section).toBe("Features");
    // "Run locally" and "License" are setup sections: nothing from them
    expect(texts.join(" ")).not.toMatch(/serve|MIT/);
  });

  it("turns links into their text and drops code blocks", () => {
    const md = `# X\n\n## Features\n\n- Uses [Whisper](https://github.com/openai/whisper) offline\n\n\`\`\`\n- not a fact\n\`\`\``;
    expect(parseReadme(md).facts).toEqual([
      { section: "Features", text: "Uses Whisper offline" },
    ]);
  });

  it("copes with an empty README", () => {
    expect(parseReadme("")).toEqual({
      title: undefined,
      paragraph: undefined,
      facts: [],
      strippedClaims: false,
    });
  });
});

describe("stripProcessClaims", () => {
  it.each([
    ["Built from scratch in C++.", "Built in C++."],
    ["I typeset it by hand, carefully.", "I typeset it, carefully."],
    [
      "A hand-built engine and handwritten shaders.",
      "A built engine and written shaders.",
    ],
  ])("%s", (input, output) => {
    expect(stripProcessClaims(input)).toEqual({ text: output, removed: true });
  });

  it("leaves other text alone", () => {
    expect(stripProcessClaims("A handy tool.")).toEqual({
      text: "A handy tool.",
      removed: false,
    });
  });
});

describe("summaryFrom", () => {
  it("keeps a short paragraph as it is", () => {
    expect(summaryFrom("A short line.")).toEqual({
      summary: "A short line.",
      truncated: false,
    });
  });

  it("keeps whole sentences while they fit in 140 characters", () => {
    const first = "First sentence that says what it is.";
    const long = `${first} ${"Second sentence is long. ".repeat(6)}`;
    // 36 + 4 x 25 = 136 characters fit; a fifth sentence would not
    const fits = `${first}${" Second sentence is long.".repeat(4)}`;
    expect(summaryFrom(long)).toEqual({ summary: fits, truncated: false });
    expect(fits.length).toBe(136);
  });

  it("cuts one very long sentence on a word and says so", () => {
    const s = summaryFrom(`${"word ".repeat(60)}end.`);
    expect(s.truncated).toBe(true);
    expect(s.summary.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(s.summary.endsWith("…")).toBe(true);
  });

  it("drops process claims", () => {
    expect(summaryFrom("A game built from scratch.").summary).toBe(
      "A game built."
    );
  });
});

describe("detectStack", () => {
  it("proposes the README's own words for the snake game", () => {
    expect(
      detectStack({
        readme: SNAKE,
        extensions: { html: 1, css: 1, js: 3, md: 1 },
      })
    ).toEqual([
      { name: "HTML5 Canvas", source: "README" },
      { name: "CSS", source: "README" },
      { name: "JavaScript", source: "README" },
    ]);
  });

  it("ignores technology named only inside code blocks", () => {
    const md = "# X\n\nA tool for notes.\n\n```\npip install fastapi\n```";
    expect(detectStack({ readme: md })).toEqual([]);
  });

  it("maps package.json dependencies", () => {
    const pkg = JSON.stringify({
      dependencies: { next: "16", react: "19", three: "0.1", zod: "4" },
      devDependencies: { typescript: "5" },
    });
    expect(detectStack({ packageJson: pkg }).map((s) => s.name)).toEqual([
      "Next.js",
      "React",
      "three.js",
      "TypeScript",
    ]);
    expect(detectStack({ packageJson: "{ not json" })).toEqual([]);
  });

  it("reads Python dependencies from pyproject and requirements", () => {
    const pyproject = `[project]\nname = "x"\ndependencies = [\n  "fastapi>=0.1",\n  "google-genai",\n]\n`;
    expect(detectStack({ pyproject })).toEqual([
      { name: "Python", source: "pyproject.toml" },
      { name: "FastAPI", source: "pyproject.toml" },
      { name: "Gemini API", source: "pyproject.toml" },
    ]);
    expect(
      detectStack({ requirements: "faster_whisper==1.0\n# comment\nnumpy\n" })
    ).toEqual([
      { name: "Python", source: "requirements.txt" },
      { name: "faster-whisper", source: "requirements.txt" },
    ]);
  });

  it("does not call a TypeScript project's config files JavaScript", () => {
    expect(
      detectStack({ extensions: { ts: 40, tsx: 20, mjs: 2, css: 5 } }).map(
        (s) => s.name
      )
    ).toEqual(["TypeScript", "CSS"]);
  });

  it("lets a fuller name replace a smaller one", () => {
    expect(
      detectStack({
        readme: "# X\n\nPlain HTML pages and an HTML5 Canvas game.",
      }).map((s) => s.name)
    ).toEqual(["HTML5 Canvas"]);
  });

  it("puts the memory note last and stops at six", () => {
    const stack = detectStack({
      readme: "# X\n\nA Python tool that uses FastAPI and SQLite on Docker.",
      memoryNote: "Built with Whisper, CUDA and Ollama.",
    });
    expect(stack.map((s) => s.name)).toEqual([
      "Python",
      "FastAPI",
      "SQLite",
      "Docker",
      "Whisper",
      "CUDA",
    ]);
    expect(stack[5].source).toBe("memory note");
  });
});

describe("dependency names", () => {
  it("normalises requirement names", () => {
    expect(requirementsNames("Faster_Whisper[gpu]>=1\n-r other.txt\n")).toEqual(
      ["faster-whisper"]
    );
  });

  it("reads a Poetry table", () => {
    const toml = `[tool.poetry.dependencies]\npython = "^3.11"\ndiscord_py = "^2"\n\n[tool.other]\nx = 1\n`;
    expect(pyprojectNames(toml)).toEqual(["discord-py"]);
  });
});

describe("parseGithubRemote", () => {
  it.each([
    "https://github.com/gurkaranlol800-oss/classic-snake.git",
    "https://github.com/gurkaranlol800-oss/classic-snake",
    "git@github.com:gurkaranlol800-oss/classic-snake.git",
    "ssh://git@github.com/gurkaranlol800-oss/classic-snake.git",
  ])("%s", (url) => {
    expect(parseGithubRemote(url)).toEqual({
      owner: "gurkaranlol800-oss",
      name: "classic-snake",
    });
  });

  it("keeps dots inside a repo name", () => {
    expect(
      parseGithubRemote(
        "https://github.com/gurkaranlol700-B/This-is-going-to-be-a-billion-dollar-idea.-.git"
      )
    ).toEqual({
      owner: "gurkaranlol700-B",
      name: "This-is-going-to-be-a-billion-dollar-idea.-",
    });
  });

  it("returns nothing for other hosts", () => {
    expect(parseGithubRemote("https://gitlab.com/a/b.git")).toBeUndefined();
  });
});

describe("githubReposIn", () => {
  it("lists each repo once", () => {
    const text =
      "Published to https://github.com/gurkaranlol800-oss/skybound-endless-runner (MIT). " +
      "Release: https://github.com/gurkaranlol800-oss/skybound-endless-runner/releases.";
    expect(githubReposIn(text)).toEqual([
      { owner: "gurkaranlol800-oss", name: "skybound-endless-runner" },
    ]);
  });
});

describe("matchMemoryNote", () => {
  const notes = [
    {
      file: "MEMORY.md",
      text: "c:\\Users\\Intel\\Desktop\\claude\\game-engine\\",
    },
    {
      file: "skybound.md",
      text: "lives at `c:\\Users\\Intel\\Desktop\\claude\\game-engine\\` (git repo)",
    },
    {
      file: "other.md",
      text: "mentions game-engine/ once in passing",
    },
    { file: "voice.md", text: "repo gurkaranlol800-oss/voice-type, MIT" },
  ];

  it("picks the note that names the folder", () => {
    expect(
      matchMemoryNote(notes, {
        folder: "C:/Users/Intel/Desktop/claude/game-engine",
      })?.file
    ).toBe("skybound.md");
  });

  it("picks the note that names the repo", () => {
    expect(
      matchMemoryNote(notes, {
        folder: "D:/elsewhere/voice-typer",
        repo: { owner: "gurkaranlol800-oss", name: "voice-type" },
      })?.file
    ).toBe("voice.md");
  });

  it("never picks the index, and returns nothing without a match", () => {
    expect(
      matchMemoryNote([notes[0]], {
        folder: "c:\\Users\\Intel\\Desktop\\claude\\game-engine",
      })
    ).toBeUndefined();
    expect(
      matchMemoryNote(notes, { folder: "C:/x/snake-game" })
    ).toBeUndefined();
  });
});
