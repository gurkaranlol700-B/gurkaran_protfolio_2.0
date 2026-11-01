// @vitest-environment node
// End-to-end runs of `check:content` against a throwaway repo, for the parts
// that only exist in the script: the denylist on content/site.ts and the scan
// of every committed file.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { gitEnv } from "./lib/pii-tracked";

const SCRIPT = path.join(process.cwd(), "scripts", "check-content.ts");
const TSX = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");

const PROJECT = `---
slug: demo
title: Demo
summary: A demo.
date: "2026-07"
code: web
kind: personal
status: shipped
visibility: public
stack: [TS]
cover: { src: "https://example.com/c.png", alt: a, w: 1, h: 1 }
---

Body.
`;

/** A valid site.ts with an optional extra line. */
const site = (extra = "") => `${extra}
export const site = {
  name: "Gurkaran",
  bio: { class: "Class 12", school: "School", town: "Town", region: "Region", country: "India" },
  studio: { name: "Studio", partner: null },
  contact: {
    email: "gurkaranlol900@gmail.com",
    github: [{ handle: "me", url: "https://github.com/me" }],
  },
  services: ["websites", "ai-automation", "games", "3d", "design", "webapps"].map(
    (id) => ({ id, title: id, description: id })
  ),
};
export default site;
`;

let root: string;

function write(rel: string, text: string) {
  const abs = path.join(root, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, text);
}

function check() {
  const r = spawnSync(process.execPath, [TSX, SCRIPT], {
    env: {
      ...gitEnv(),
      CONTENT_ROOT: root,
      PII_DENYLIST: path.join(root, ".pii-denylist"),
    },
    encoding: "utf8",
  });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "check-content-"));
  execFileSync("git", ["init", "-q"], { cwd: root, env: gitEnv() });
  write(".gitignore", ".pii-denylist\n");
  write(".pii-denylist", "# test names\nZorblat\n");
  write("content/projects/demo.md", PROJECT);
  write("content/github.generated.json", '{ "repos": [] }\n');
  write("content/site.ts", site());
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("check:content", () => {
  it("passes a clean repo and reports the committed-file scan", () => {
    const { code, out } = check();
    expect(out).toMatch(/check:content ok .*names in \d+ committed files\./);
    expect(code).toBe(0);
  });

  it("applies the denylist to content/site.ts, by entry number only", () => {
    write("content/site.ts", site("// partner: Zorblat"));
    const { code, out } = check();
    expect(code).toBe(1);
    expect(out).toContain(
      "content/site.ts:1 — denylisted name (entry #1 of .pii-denylist)"
    );
    expect(out).not.toMatch(/zorblat/i);
  });

  it("scans every file git would commit, not only content/", () => {
    write("docs/notes.md", "fine\nthanks to zorblat\n");
    write("ignored/notes.md", "Zorblat");
    write(".gitignore", ".pii-denylist\nignored/\n");
    const { code, out } = check();
    expect(code).toBe(1);
    expect(out).toContain(
      "docs/notes.md:2 — denylisted name (entry #1 of .pii-denylist)"
    );
    expect(out).not.toContain("ignored/notes.md");
    expect(out).not.toMatch(/zorblat/i);
  });
});
