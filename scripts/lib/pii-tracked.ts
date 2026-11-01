/**
 * The denylist scan over every file git would commit (tracked files plus new
 * ones that are not ignored), not just content/. Text only: fonts, images,
 * models, media, the lockfile and anything with a NUL byte are skipped.
 *
 * Like pii.ts it never prints a name: a finding is a file, a line and the
 * entry's number. A path that itself contains a name is not printed either;
 * it is reported by its position in `git ls-files` instead.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { denylistRegex } from "./pii";

const SKIP_EXTENSIONS = new Set([
  ".woff2",
  ".woff",
  ".ttf",
  ".otf",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".glb",
  ".mp4",
  ".webm",
  ".mov",
  ".pdf",
  ".zip",
]);
const SKIP_FILES = new Set(["package-lock.json"]);
/** How much of a file to sniff for a NUL byte (as git does). */
const SNIFF_BYTES = 8000;

export type TrackedFile = { path: string; bytes: Buffer };

export type TrackedFinding = {
  /** 1-based position in the file list (`git ls-files` order). */
  index: number;
  /** null when the path itself contains a denylisted name. */
  path: string | null;
  /** 1-based line; 0 for a hit in the path. */
  line: number;
  /** 1-based entry number in .pii-denylist. */
  entry: number;
};

export function isScannable(file: string, bytes: Buffer): boolean {
  const base = path.posix.basename(file);
  if (SKIP_FILES.has(base)) return false;
  if (SKIP_EXTENSIONS.has(path.posix.extname(base).toLowerCase())) return false;
  return !bytes.subarray(0, SNIFF_BYTES).includes(0);
}

export function scanFiles(
  files: readonly TrackedFile[],
  denylist: readonly string[]
): TrackedFinding[] {
  const deny = denylist.map((name, i) => ({
    re: denylistRegex(name),
    entry: i + 1,
  }));
  if (deny.length === 0) return [];
  const findings: TrackedFinding[] = [];

  files.forEach((file, i) => {
    const index = i + 1;
    const pathHits = deny.filter(({ re }) => re.test(file.path));
    const shown = pathHits.length > 0 ? null : file.path;
    for (const { entry } of pathHits)
      findings.push({ index, path: null, line: 0, entry });

    if (!isScannable(file.path, file.bytes)) return;
    file.bytes
      .toString("utf8")
      .split(/\r?\n/)
      .forEach((text, l) => {
        for (const { re, entry } of deny) {
          if (re.test(text))
            findings.push({ index, path: shown, line: l + 1, entry });
        }
      });
  });

  return findings;
}

export function formatTrackedFinding(f: TrackedFinding): string {
  const where =
    f.path === null
      ? `git file #${f.index}${f.line === 0 ? " (path)" : `:${f.line}`}`
      : `${f.path}:${f.line}`;
  return `${where} — denylisted name (entry #${f.entry} of .pii-denylist)`;
}

/**
 * The environment for a git command that must act on the repo at its cwd:
 * without the GIT_* variables a git hook exports (GIT_INDEX_FILE, GIT_DIR,
 * ...), which would otherwise point it at whichever repo is committing.
 */
export function gitEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^GIT_/i.test(key)) delete env[key];
  return env;
}

/**
 * Every file git would commit in `root`: tracked ones plus new ones that are
 * not ignored, as repo-relative forward-slash paths, in `git ls-files` order.
 */
export function listGitFiles(root: string): string[] {
  const out = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    {
      cwd: root,
      env: gitEnv(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  return out.split("\0").filter((f) => f !== "");
}

/**
 * Scan every file git would commit under `root`. A tracked file deleted from
 * the working tree is scanned as empty, so positions still match
 * `git ls-files --cached --others --exclude-standard`.
 */
export function scanRepo(
  root: string,
  denylist: readonly string[]
): { files: number; findings: TrackedFinding[] } {
  const files = listGitFiles(root).map((p) => {
    const abs = path.join(root, p);
    const bytes =
      existsSync(abs) && statSync(abs).isFile()
        ? readFileSync(abs)
        : Buffer.alloc(0);
    return { path: p, bytes };
  });
  return { files: files.length, findings: scanFiles(files, denylist) };
}

/** How to see the path behind a "git file #N" finding, in your own terminal. */
export const PATH_HINT =
  "(to see git file #N: git ls-files --cached --others --exclude-standard | sed -n Np)";
