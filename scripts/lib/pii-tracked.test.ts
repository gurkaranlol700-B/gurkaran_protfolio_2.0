// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatTrackedFinding,
  gitEnv,
  isScannable,
  listGitFiles,
  scanFiles,
  scanRepo,
} from "./pii-tracked";

const text = (s: string) => Buffer.from(s, "utf8");

describe("isScannable", () => {
  it("skips fonts, images, models, media and the lockfile", () => {
    for (const file of [
      "src/app/fonts/archivo-latin-var.woff2",
      "public/media/a/cover.PNG",
      "public/media/a/shot.jpg",
      "public/media/a/shot.webp",
      "public/media/a/shot.avif",
      "public/models/robot.glb",
      "public/media/a/loop.mp4",
      "public/media/a/loop.webm",
      "package-lock.json",
      "sub/package-lock.json",
    ]) {
      expect(isScannable(file, text("Zorblat")), file).toBe(false);
    }
  });

  it("skips anything binary (a NUL byte), whatever its name", () => {
    expect(isScannable("data.bin", Buffer.from([0x4d, 0x00, 0x5a]))).toBe(
      false
    );
  });

  it("scans text: code, markdown, json, svg, css, config", () => {
    for (const file of [
      "content/site.ts",
      "README.md",
      "content/github.generated.json",
      "public/media/_placeholder/cover.svg",
      "src/styles/tokens.css",
      ".gitignore",
      "public/_headers",
    ]) {
      expect(isScannable(file, text("hello")), file).toBe(true);
    }
  });
});

describe("scanFiles", () => {
  const denylist = ["Zorblat", "Mary Jane"];

  it("reports file, line and entry number for each hit", () => {
    const findings = scanFiles(
      [
        { path: "a.md", bytes: text("fine\nmet Zorblat\nand mary  jane") },
        { path: "b.ts", bytes: text("// nothing here") },
        { path: "font.woff2", bytes: text("Zorblat") },
      ],
      denylist
    );
    expect(findings).toEqual([
      { index: 1, path: "a.md", line: 2, entry: 1 },
      { index: 1, path: "a.md", line: 3, entry: 2 },
    ]);
  });

  it("is whole-word, like the content scan", () => {
    expect(
      scanFiles(
        [{ path: "a.md", bytes: text("Zorblatov, preZorblat") }],
        ["Zorblat"]
      )
    ).toEqual([]);
  });

  it("checks the path itself, and never repeats a name-bearing path", () => {
    const findings = scanFiles(
      [
        { path: "ok.md", bytes: text("") },
        { path: "notes/zorblat-plan.md", bytes: text("x\nZorblat again") },
      ],
      denylist
    );
    expect(findings).toEqual([
      { index: 2, path: null, line: 0, entry: 1 },
      { index: 2, path: null, line: 2, entry: 1 },
    ]);
  });

  it("returns nothing for an empty denylist", () => {
    expect(scanFiles([{ path: "a.md", bytes: text("Zorblat") }], [])).toEqual(
      []
    );
  });
});

describe("formatTrackedFinding", () => {
  it("names the file and line, and the entry by number only", () => {
    expect(
      formatTrackedFinding({ index: 3, path: "a.md", line: 2, entry: 1 })
    ).toBe("a.md:2 — denylisted name (entry #1 of .pii-denylist)");
  });

  it("points at a name-bearing path by its git ls-files position, never by name", () => {
    const line = formatTrackedFinding({
      index: 7,
      path: null,
      line: 0,
      entry: 2,
    });
    expect(line).toBe(
      "git file #7 (path) — denylisted name (entry #2 of .pii-denylist)"
    );
    expect(
      formatTrackedFinding({ index: 7, path: null, line: 4, entry: 2 })
    ).toBe("git file #7:4 — denylisted name (entry #2 of .pii-denylist)");
  });
});

describe("listGitFiles", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("lists tracked files and new unignored ones, not ignored ones", () => {
    dir = mkdtempSync(path.join(tmpdir(), "pii-tracked-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: dir, env: gitEnv(), stdio: "pipe" });
    git("init", "-q");
    mkdirSync(path.join(dir, "sub"));
    writeFileSync(path.join(dir, "tracked.md"), "a");
    writeFileSync(path.join(dir, "sub", "with space.md"), "b");
    writeFileSync(path.join(dir, ".gitignore"), "ignored.md\n");
    writeFileSync(path.join(dir, "ignored.md"), "c");
    git("add", "tracked.md", ".gitignore");
    expect(listGitFiles(dir).sort()).toEqual([
      ".gitignore",
      "sub/with space.md",
      "tracked.md",
    ]);
  });

  it("scanRepo checks what git would commit, text only, and counts the files", () => {
    dir = mkdtempSync(path.join(tmpdir(), "pii-tracked-"));
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: dir, env: gitEnv(), stdio: "pipe" });
    git("init", "-q");
    writeFileSync(path.join(dir, ".gitignore"), "secret.md\n");
    writeFileSync(path.join(dir, "notes.md"), "fine\nwith Zorblat\n");
    writeFileSync(path.join(dir, "secret.md"), "Zorblat"); // ignored
    writeFileSync(path.join(dir, "face.woff2"), "Zorblat"); // binary type
    writeFileSync(path.join(dir, "gone.md"), "Zorblat");
    git("add", ".");
    rmSync(path.join(dir, "gone.md")); // tracked but deleted: scanned as empty
    const { files, findings } = scanRepo(dir, ["Zorblat"]);
    expect(files).toBe(4);
    expect(findings).toEqual([
      { index: expect.any(Number), path: "notes.md", line: 2, entry: 1 },
    ]);
  });
});

describe("gitEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("drops the GIT_* variables a git hook exports, keeps the rest", () => {
    vi.stubEnv("GIT_INDEX_FILE", "/elsewhere/index");
    vi.stubEnv("GIT_DIR", "/elsewhere/.git");
    vi.stubEnv("PII_TRACKED_PROBE", "kept");
    const env = gitEnv();
    expect(env.GIT_INDEX_FILE).toBeUndefined();
    expect(env.GIT_DIR).toBeUndefined();
    expect(env.PII_TRACKED_PROBE).toBe("kept");
    expect(process.env.GIT_DIR).toBe("/elsewhere/.git"); // not mutated
  });
});
