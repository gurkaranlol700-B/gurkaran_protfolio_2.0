/**
 * Adds one project to the portfolio: the logic behind the /portfolio-add skill.
 *
 *   npx tsx scripts/add-project.ts --from <project folder> --code <code> [options]
 *   npx tsx scripts/add-project.ts --recheck <slug>
 *   npx tsx scripts/add-project.ts --help        (every option)
 *
 * Run it from the portfolio folder (or set PORTFOLIO_ROOT). In order it:
 *   1. refuses if the portfolio has uncommitted changes, then `git pull --ff-only`
 *      (skipped when the branch has no upstream yet);
 *   2. reads the project's README, package.json / pyproject.toml /
 *      requirements.txt, file types, git remote and its memory note, and
 *      proposes a title, summary, stack and repo key;
 *   3. writes content/projects/<slug>.md: frontmatter plus a four-section body,
 *      either the --body file or a skeleton of README facts and TODO lines;
 *   4. registers the slug with the media pipeline, puts the cover in
 *      media-src/<slug>/ (the --cover image, or a typographic one it draws),
 *      then runs scripts/media.ts for that slug;
 *   5. runs check:content (with the real name denylist) and the build;
 *   6. prints the diff and the exact paths to stage.
 * If step 4 or 5 fails, everything it wrote is undone. It never commits or
 * pushes. --dry-run does steps 1-3 on paper and writes nothing.
 *
 * Exit codes: 0 ready, 1 failed, 2 refused (nothing touched), 3 written but
 * TODO lines are left (fill them, then --recheck <slug>).
 *
 * Env:
 *   PII_DENYLIST          name denylist (default <portfolio>/.pii-denylist); never printed
 *   PORTFOLIO_ROOT        the portfolio checkout (default: cwd)
 *   PORTFOLIO_MEMORY_DIR  where the memory notes live
 */
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
  type Dirent,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateProjectFile } from "../src/lib/content-core";
import {
  parseArgs,
  USAGE,
  UsageError,
  type Options,
} from "./lib/add-project/args";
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
  reviewAgainstExisting,
  type CopyContext,
  type ExistingEntry,
  type MediaEntry,
} from "./lib/add-project/entry";
import {
  detectStack,
  githubReposIn,
  matchMemoryNote,
  parseGithubRemote,
  parseReadme,
  summaryFrom,
  type NoteFile,
  type ReadmeInfo,
  type RemoteRepo,
} from "./lib/add-project/extract";
import { COVER_EXTS, Undo, placeCover } from "./lib/add-project/undo";
import { ACCOUNTS } from "./lib/github/sync";
import { parseDenylist, scanText } from "./lib/pii";

const META_FILE = "scripts/lib/media/project-meta.ts";
const COVERS_JSON = "public/media/covers.json";
const STEPS = 6;

// ------------------------------------------------------------------ output

const say = (s = "") => console.log(s);
const step = (n: number, title: string) => say(`\n[${n}/${STEPS}] ${title}`);
const info = (s: string) => say(`  ${s}`);
const warn = (s: string) => say(`  ! ${s}`);
function refuse(s: string): number {
  console.error(`\nREFUSED: ${s}`);
  return 2;
}

// ---------------------------------------------------------------- helpers

function git(cwd: string, args: string[]): SpawnSyncReturns<string> {
  return spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function gitLines(cwd: string, args: string[]): string[] {
  const r = git(cwd, args);
  if (r.status !== 0) return [];
  return r.stdout.split(/\r?\n/).filter((l) => l.trim() !== "");
}

function samePath(a: string, b: string): boolean {
  const n = (p: string) =>
    path
      .resolve(p)
      .replace(/[\\/]+$/, "")
      .toLowerCase();
  return n(a) === n(b);
}

function readIf(file: string): string | undefined {
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

function kebab(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function titleCase(folder: string): string {
  return folder
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

function today(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A tsx script in the portfolio, run with this same Node. */
function runTsx(
  root: string,
  script: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env
): SpawnSyncReturns<string> {
  const cli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
  return spawnSync(process.execPath, [cli, script, ...args], {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function runBuild(root: string): SpawnSyncReturns<string> {
  const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
  return spawnSync(process.execPath, [next, "build"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Prints a child's output: all of it on failure, the tail on success. */
function report(r: SpawnSyncReturns<string>, tail: number): boolean {
  const text = `${r.stdout ?? ""}${r.stderr ?? ""}`.trimEnd();
  const lines = text ? text.split(/\r?\n/) : [];
  const ok = r.status === 0;
  const shown = ok ? lines.slice(-tail) : lines.slice(-80);
  for (const l of shown) info(`| ${l}`);
  if (r.error) info(`| ${r.error.message}`);
  return ok;
}

function portfolioRoot(): string {
  const root = path.resolve(process.env.PORTFOLIO_ROOT ?? process.cwd());
  let name = "";
  try {
    name =
      (
        JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
          name?: string;
        }
      ).name ?? "";
  } catch {
    // handled below
  }
  if (
    name !== "gurkaran-portfolio" ||
    !existsSync(path.join(root, "content", "projects"))
  ) {
    console.error(
      `error: ${root} is not the portfolio folder. Run this from the portfolio (or set PORTFOLIO_ROOT).`
    );
    process.exit(2);
  }
  return root;
}

type Denylist = { path: string; names: string[]; found: boolean };

function loadDenylist(root: string): Denylist {
  const file = path.resolve(
    process.env.PII_DENYLIST ?? path.join(root, ".pii-denylist")
  );
  if (!existsSync(file)) return { path: file, names: [], found: false };
  // the names are only ever used for matching, never printed
  return {
    path: file,
    names: parseDenylist(readFileSync(file, "utf8")),
    found: true,
  };
}

function memoryDir(): string {
  return path.resolve(
    process.env.PORTFOLIO_MEMORY_DIR ??
      path.join(
        os.homedir(),
        ".claude",
        "projects",
        "c--Users-Intel-Desktop-claude",
        "memory"
      )
  );
}

function readNotes(): NoteFile[] {
  const dir = memoryDir();
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith(".md"))
    .map((f) => ({
      file: path.join(dir, f),
      text: readFileSync(path.join(dir, f), "utf8"),
    }));
}

const SKIP_DIRS = new Set(
  [
    "node_modules",
    ".git",
    "dist",
    "build",
    "out",
    ".next",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    "target",
    "bin",
    "obj",
    "binaries",
    "intermediate",
    "saved",
    "deriveddatacache",
    ".vs",
    ".idea",
    "vendor",
    "third_party",
    "external",
    ".claude",
    "coverage",
    ".superpowers",
    "qa",
    "test-results",
  ].map((d) => d.toLowerCase())
);

/** Files by extension, skipping dependency and build folders. */
function extensionCensus(dir: string): Record<string, number> {
  const counts: Record<string, number> = {};
  let seen = 0;
  const walk = (d: string, depth: number) => {
    if (depth > 8 || seen > 5000) return;
    let entries: Dirent[];
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.isDirectory()) {
        if (!SKIP_DIRS.has(e.name.toLowerCase()))
          walk(path.join(d, e.name), depth + 1);
      } else if (e.isFile()) {
        seen++;
        const ext = path.extname(e.name).slice(1).toLowerCase();
        if (ext) counts[ext] = (counts[ext] ?? 0) + 1;
      }
    }
  };
  walk(dir, 0);
  return counts;
}

function findReadme(dir: string): string | undefined {
  const files = readdirSync(dir).filter((f) =>
    /^readme(\.(md|markdown|txt))?$/i.test(f)
  );
  files.sort((a, b) => Number(!/\.md$/i.test(a)) - Number(!/\.md$/i.test(b)));
  return files[0] ? path.join(dir, files[0]) : undefined;
}

// ---------------------------------------------------------- project facts

type ProjectFacts = {
  folder: string;
  folderName: string;
  readmeFile?: string;
  readme: ReadmeInfo;
  readmeText?: string;
  stack: ReturnType<typeof detectStack>;
  /** The folder is the top of its own git repository. */
  ownRepo: boolean;
  gitTop?: string;
  remote?: RemoteRepo;
  remoteFrom?: "git remote" | "memory note";
  remoteUrl?: string;
  firstMonth?: string;
  note?: NoteFile;
  privateDropped: number;
};

function readProject(folder: string, deny: Denylist): ProjectFacts {
  const folderName = path.basename(folder);
  const readmeFile = findReadme(folder);
  const readmeText = readmeFile ? readFileSync(readmeFile, "utf8") : undefined;
  const parsed = readmeText
    ? parseReadme(readmeText)
    : { facts: [], strippedClaims: false };

  // README text that trips the privacy lint is never used or printed
  let privateDropped = 0;
  const clean = (t: string | undefined) => {
    if (!t) return undefined;
    if (scanText(t, { allowedEmails: [], denylist: deny.names }).length > 0) {
      privateDropped++;
      return undefined;
    }
    return t;
  };
  const readme: ReadmeInfo = {
    title: clean(parsed.title),
    paragraph: clean(parsed.paragraph),
    facts: parsed.facts.filter((f) => clean(f.text) !== undefined),
    strippedClaims: parsed.strippedClaims,
  };

  const top = git(folder, ["rev-parse", "--show-toplevel"]);
  const gitTop = top.status === 0 ? top.stdout.trim() : undefined;
  const ownRepo = !!gitTop && samePath(gitTop, folder);
  let remote: RemoteRepo | undefined;
  let remoteFrom: ProjectFacts["remoteFrom"];
  let remoteUrl: string | undefined;
  let firstMonth: string | undefined;
  if (ownRepo) {
    const r = git(folder, ["remote", "get-url", "origin"]);
    if (r.status === 0) {
      remoteUrl = r.stdout.trim();
      remote = parseGithubRemote(remoteUrl);
      if (remote) remoteFrom = "git remote";
    }
    const first = gitLines(folder, ["log", "--reverse", "--format=%cs"])[0];
    if (first && /^\d{4}-\d{2}/.test(first)) firstMonth = first.slice(0, 7);
  }

  const note = matchMemoryNote(readNotes(), { folder, repo: remote });
  if (!remote && note) {
    const named = githubReposIn(note.text).filter((r) =>
      (ACCOUNTS as readonly string[]).some(
        (a) => a.toLowerCase() === r.owner.toLowerCase()
      )
    );
    if (named.length === 1) {
      remote = named[0];
      remoteFrom = "memory note";
    }
  }

  const stack = detectStack({
    readme: readmeText,
    packageJson: readIf(path.join(folder, "package.json")),
    pyproject: readIf(path.join(folder, "pyproject.toml")),
    requirements: readIf(path.join(folder, "requirements.txt")),
    extensions: extensionCensus(folder),
    memoryNote: note?.text,
  });

  return {
    folder,
    folderName,
    readmeFile,
    readme,
    readmeText,
    stack,
    ownRepo,
    gitTop,
    remote,
    remoteFrom,
    remoteUrl,
    firstMonth,
    note,
    privateDropped,
  };
}

function readExisting(root: string): ExistingEntry[] {
  const dir = path.join(root, "content", "projects");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const r = validateProjectFile(f, readFileSync(path.join(dir, f), "utf8"));
      return { file: f, project: r.ok ? r.project : undefined };
    });
}

// ------------------------------------------------------------- the checks

/** What keeps an entry from READY: TODO lines and honesty stops. */
type Blockers = { todos: number; stops: string[] };

/** Copy lint over the summary and the body, split into stops and warnings. */
function lintCopy(
  summary: string,
  body: string,
  ctx: CopyContext
): { stops: string[]; warnings: string[] } {
  const stops: string[] = [];
  const warnings: string[] = [];
  const add = (where: string, ws: ReturnType<typeof copyLint>) => {
    for (const w of ws) {
      const where1 = where === "summary" ? "summary" : `body line ${w.line}`;
      (w.level === "stop" ? stops : warnings).push(
        `copy (${where1}): ${w.reason}`
      );
    }
  };
  add("summary", copyLint(summary, ctx));
  add("body", copyLint(body, ctx));
  return { stops, warnings };
}

function printBlockers(b: Blockers): void {
  for (const s of b.stops) say(`  STOP ${s}`);
  if (b.todos > 0)
    info(`${b.todos} ${TODO} line(s) to fill before this is ready`);
}

/** Steps 5 and 6, shared by a fresh add and --recheck. */
function checkAndReport(
  root: string,
  slug: string,
  deny: Denylist,
  blockers: Blockers,
  first: number
): number {
  step(first, "Run check:content (real denylist) and the build");
  info(`npm run check:content   (PII_DENYLIST=${deny.path})`);
  const check = runTsx(root, "scripts/check-content.ts", [], {
    ...process.env,
    PII_DENYLIST: deny.path,
  });
  if (!report(check, 2)) return 1;
  info("npm run build   (about a minute)");
  const build = runBuild(root);
  if (!report(build, 4)) return 1;

  step(first + 1, "What changed, and what to stage");
  const mdRel = `content/projects/${slug}.md`;
  const candidates = [mdRel, `public/media/${slug}`, COVERS_JSON, META_FILE];
  const changed = gitLines(root, [
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--",
    ...candidates,
  ]);
  for (const l of changed) info(l);
  const diff = git(root, ["diff", "--", META_FILE, COVERS_JSON]).stdout.trim();
  if (diff) {
    say("");
    for (const l of diff.split(/\r?\n/)) info(l);
  }
  const mediaDir = path.join(root, "public", "media", slug);
  if (existsSync(mediaDir)) {
    say("");
    for (const f of readdirSync(mediaDir).sort()) {
      info(
        `public/media/${slug}/${f}  ${Math.round(statSync(path.join(mediaDir, f)).size / 1024)} KB`
      );
    }
  }

  const under = (line: string, p: string) => {
    const f = line.slice(3).replace(/"/g, "");
    return f === p || f.startsWith(`${p}/`);
  };
  const paths = candidates.filter((p) => changed.some((l) => under(l, p)));
  const everything = gitLines(root, [
    "status",
    "--porcelain",
    "--untracked-files=all",
  ]);
  const stray = everything.filter((l) => !paths.some((p) => under(l, p)));
  if (stray.length > 0) {
    warn("other files changed too; do not stage these:");
    for (const l of stray) info(`  ${l}`);
  }

  if (paths.length === 0) {
    say("\nNothing to stage: the entry and its media match the last commit.");
  } else {
    const isNew = changed.some((l) => l.startsWith("??") && under(l, mdRel));
    say("\nStage exactly these paths (and nothing else):");
    say(`  git -C "${root}" add -- ${paths.join(" ")}`);
    say(
      `Suggested commit message: feat(content): ${isNew ? "add" : "update"} ${slug} project`
    );
  }
  if (blockers.todos > 0 || blockers.stops.length > 0) {
    say(`\nNOT READY: ${mdRel} needs more work before it can be committed:`);
    if (blockers.todos > 0) {
      say(
        `  - ${blockers.todos} ${TODO} line(s): fill each one with facts from the project's files`
      );
    }
    for (const s of blockers.stops) say(`  - rewrite ${s}`);
    say(`Then run:\n  npx tsx scripts/add-project.ts --recheck ${slug}`);
    return 3;
  }
  say(
    "\nREADY: the entry passes every check. Nothing has been committed or pushed."
  );
  return 0;
}

// --------------------------------------------------------------------- add

function add(root: string, opts: Options): number {
  const dry = opts.dryRun;
  const deny = loadDenylist(root);
  if (dry) say("DRY RUN: nothing will be written.");

  step(1, "Update the portfolio checkout");
  const branch = git(root, ["rev-parse", "--abbrev-ref", "HEAD"]).stdout.trim();
  info(`portfolio: ${root}  (branch ${branch})`);
  const dirty = gitLines(root, ["status", "--porcelain"]);
  if (dirty.length > 0) {
    if (!dry) {
      return refuse(
        `the portfolio has uncommitted changes, so nothing was touched:\n  ${dirty.join("\n  ")}\n` +
          "Commit them or set them aside (git stash) first, then run again."
      );
    }
    warn("the portfolio has uncommitted changes; a real run would stop here.");
  } else info("working tree is clean");
  const upstream = git(root, [
    "rev-parse",
    "--abbrev-ref",
    "--symbolic-full-name",
    "@{u}",
  ]);
  if (upstream.status !== 0) {
    info(
      "this branch has no upstream on GitHub yet, so there is nothing to pull"
    );
  } else if (dry) {
    info(`would run: git pull --ff-only   (from ${upstream.stdout.trim()})`);
  } else {
    info(`git pull --ff-only   (from ${upstream.stdout.trim()})`);
    const pull = git(root, ["pull", "--ff-only"]);
    if (!report(pull, 2)) {
      console.error(
        "\nFAILED: git pull --ff-only did not succeed. Nothing was written."
      );
      return 1;
    }
  }

  step(2, "Read the project's own files");
  const from = path.resolve(opts.from!);
  if (!existsSync(from) || !statSync(from).isDirectory()) {
    return refuse(`--from ${from} is not a folder`);
  }
  if (samePath(from, root))
    return refuse("--from points at the portfolio itself");
  if (!deny.found) {
    if (!dry) {
      return refuse(
        `the name denylist was not found at ${deny.path}. Set PII_DENYLIST to it, so private names are checked.`
      );
    }
    warn(
      `name denylist not found at ${deny.path}: names are NOT being checked`
    );
  }
  const p = readProject(from, deny);
  const readmeRel = p.readmeFile
    ? `${p.folderName}/${path.basename(p.readmeFile)}`
    : undefined;
  info(`folder:      ${from}`);
  info(`README:      ${readmeRel ?? "none found"}`);
  if (!p.ownRepo) {
    info(
      p.gitTop
        ? `git:         not its own repo (it sits inside ${p.gitTop}), so no remote or date is taken from git`
        : "git:         not a git repo"
    );
  } else if (p.remote) {
    info(
      `GitHub repo: ${p.remote.owner}/${p.remote.name}  (from the ${p.remoteFrom})`
    );
  } else {
    info(`git remote:  ${p.remoteUrl ? "not on GitHub" : "none"}`);
  }
  if (p.remote && p.remoteFrom === "memory note") {
    info(
      `GitHub repo: ${p.remote.owner}/${p.remote.name}  (from the memory note: check it)`
    );
  }
  if (
    p.remote &&
    !(ACCOUNTS as readonly string[]).some(
      (a) => a.toLowerCase() === p.remote!.owner.toLowerCase()
    )
  ) {
    warn(
      `${p.remote.owner} is not one of the portfolio's GitHub accounts (${ACCOUNTS.join(", ")})`
    );
  }
  info(`first commit: ${p.firstMonth ?? "unknown"}`);
  info(`memory note: ${p.note ? p.note.file : "none found"}`);
  info(`README title: ${p.readme.title ?? "none"}`);
  info(`README paragraph: ${p.readme.paragraph ?? "none"}`);
  info(`README facts: ${p.readme.facts.length}`);
  if (p.readme.strippedClaims)
    info('removed "from scratch" / "by hand" wording from the README text');
  if (p.privateDropped > 0) {
    warn(
      `${p.privateDropped} README piece(s) looked private (name, email, IP...) and were left out`
    );
  }
  info(
    `stack: ${p.stack.length ? p.stack.map((s) => `${s.name} (${s.source})`).join(", ") : "nothing detected"}`
  );

  if (!opts.code) {
    say(
      "\nTo see the full proposal, run again with --code <code> (and the other answers)."
    );
    return 0;
  }

  step(3, "Draft the entry");
  const slug = opts.slug ?? kebab(p.remote?.name ?? p.folderName);
  if (!slug)
    return refuse("could not make a slug from the folder name; pass --slug");
  const isPublic = opts.visibility === "public";
  const repoKey = p.remote ? `${p.remote.owner}/${p.remote.name}` : undefined;
  const existing = readExisting(root);
  const review = reviewAgainstExisting(existing, {
    slug,
    code: opts.code,
    repo: repoKey,
    featured: opts.featured,
    flagship: opts.flagship,
  });
  if (existsSync(path.join(root, "public", "media", slug))) {
    review.refusals.push(
      `public/media/${slug}/ already exists; pick another --slug`
    );
  }
  if (review.refusals.length > 0) {
    return refuse(review.refusals.join("\n  "));
  }

  let coverSrc: string | undefined;
  if (opts.cover) {
    coverSrc = path.resolve(opts.cover);
    const ext = path.extname(coverSrc).slice(1).toLowerCase();
    if (!existsSync(coverSrc))
      return refuse(`--cover ${coverSrc} does not exist`);
    if (!(COVER_EXTS as readonly string[]).includes(ext))
      return refuse(`--cover must be ${COVER_EXTS.join("/")} (got .${ext})`);
  } else if (opts.visibility !== "hidden") {
    // a cover someone already put in media-src/<slug>/ must not be drawn over
    const placed = COVER_EXTS.map((e) =>
      path.join(root, "media-src", slug, `cover.${e}`)
    ).find((f) => existsSync(f));
    if (placed) {
      return refuse(
        `media-src/${slug}/${path.basename(placed)} already exists. Pass it with --cover (and --alt), or move it away for a typographic cover.`
      );
    }
  }

  const warnings = [...review.warnings];
  const title = opts.title ?? p.readme.title ?? titleCase(p.folderName);
  let summary = opts.summary;
  if (!summary && opts.visibility === "hidden") summary = "Private project.";
  if (!summary && p.readme.paragraph) {
    const s = summaryFrom(p.readme.paragraph);
    summary = s.summary;
    if (s.truncated)
      warnings.push(
        "the README's first sentence was too long, so the summary was cut; rewrite it"
      );
  }
  if (!summary) summary = `${TODO}: one line, at most 140 characters`;
  let date = opts.date ?? p.firstMonth;
  if (!date) {
    date = today().slice(0, 7);
    warnings.push(
      `no git history, so the date is this month (${date}); pass --date if it started earlier`
    );
  }
  const kind = opts.kind ?? "personal";
  const status = opts.status ?? (opts.live ? "live" : "shipped");
  const stack =
    opts.stack ??
    (p.stack.length ? p.stack.map((s) => s.name) : [`${TODO}: stack`]);
  const { cover, media } = coverFor(
    slug,
    title,
    opts.visibility,
    coverSrc
      ? (opts.alt ?? `${TODO}: describe what the cover image shows`)
      : undefined
  );

  let body: string;
  if (opts.body) {
    const bodyFile = path.resolve(opts.body);
    if (!existsSync(bodyFile))
      return refuse(`--body ${bodyFile} does not exist`);
    body = readFileSync(bodyFile, "utf8").replace(/^﻿/, "");
    if (/^---\s*$/m.test(body.split(/\r?\n/)[0] ?? "")) {
      return refuse(
        "--body should be the Markdown body only, without frontmatter"
      );
    }
  } else {
    body = buildSkeleton({
      paragraph: p.readme.paragraph,
      facts: p.readme.facts.filter(
        (f) => !factIsUnsafe(f.text, opts.visibility)
      ),
      source: readmeRel ?? `${p.folderName}/README.md`,
      kind,
      visibility: opts.visibility,
    });
  }

  const file = buildEntryFile({
    slug,
    title,
    summary,
    date,
    updated: today(),
    code: opts.code,
    kind,
    status,
    visibility: opts.visibility,
    stack,
    repo: repoKey,
    live: isPublic ? opts.live : undefined,
    cover,
    featured: opts.featured,
    flagship: opts.flagship || undefined,
    body,
  });
  const mdRel = `content/projects/${slug}.md`;
  const valid = validateProjectFile(`${slug}.md`, file);
  const problems = valid.ok
    ? []
    : valid.issues.map((i) => `line ${i.line}: ${i.message}`);
  const privacy = privacyProblems(file, opts.visibility, deny.names, p.remote);
  if (privacy.length > 0) {
    // the draft itself is not printed: it holds whatever tripped the check
    console.error(
      `\nFAILED: the draft is not safe to publish, so nothing was written:\n  ${privacy.join("\n  ")}`
    );
    return 1;
  }
  say(`\n----- ${mdRel} (proposed) -----`);
  say(file.trimEnd());
  say("----- end -----\n");
  if (isPublic && !p.remote)
    info("no GitHub repo found, so the entry has no repo link");
  if (!isPublic && p.remote) {
    info(
      `${opts.visibility}: every link is left out; the repo is kept only as the internal key the site never shows`
    );
  }

  let mediaEntry: MediaEntry | undefined;
  if (media !== "none") {
    const meta = readFileSync(path.join(root, META_FILE), "utf8");
    mediaEntry = {
      slug,
      code: opts.code,
      kind: media,
      title,
      ...(media === "type"
        ? {
            stack: stack
              .filter((s) => !s.includes(TODO))
              .slice(0, 4)
              .join(" / "),
            scene: "paper" as const,
          }
        : {}),
    };
    if (hasMediaSlug(meta, slug)) {
      warnings.push(
        `${slug} is already in MEDIA_PROJECTS; that entry is used as it is`
      );
      mediaEntry = undefined;
    }
    info(
      media === "photo"
        ? `cover: ${coverSrc} -> media-src/${slug}/cover${path.extname(coverSrc!).toLowerCase()} -> public/media/${slug}/`
        : `cover: a typographic card ("${title}" over "${mediaEntry?.stack ?? ""}"), drawn from the site's fonts`
    );
    if (mediaEntry)
      info(`media pipeline: adds "${slug}" to MEDIA_PROJECTS in ${META_FILE}`);
  } else {
    info("cover: none (hidden projects get no public media)");
  }

  const lint = lintCopy(summary, body, { code: opts.code, title, stack });
  warnings.push(...lint.warnings);
  const blockers: Blockers = { todos: countTodos(file), stops: lint.stops };
  for (const w of [...new Set(warnings)]) warn(w);
  printBlockers(blockers);

  if (problems.length > 0) {
    console.error(
      `\nFAILED: the draft is not a valid entry, so nothing was written:\n  ${problems.join("\n  ")}`
    );
    return 1;
  }

  if (dry) {
    say("\nDRY RUN finished: nothing was written. A real run would also:");
    say(`  - write ${mdRel}`);
    if (media !== "none") {
      if (mediaEntry)
        say(`  - add "${slug}" to MEDIA_PROJECTS in ${META_FILE}`);
      say(
        media === "photo"
          ? `  - copy the cover to media-src/${slug}/ and run scripts/media.ts ${slug}`
          : `  - draw media-src/${slug}/cover.png (scripts/cover-template/render-covers.ts ${slug}) and run scripts/media.ts ${slug}`
      );
    }
    say("  - run check:content with the real denylist, then the build");
    say("  - print the diff and the paths to stage (it never commits)");
    if (blockers.todos > 0 || blockers.stops.length > 0) {
      say(
        `  - end NOT READY (exit 3): ${blockers.todos} TODO and ${blockers.stops.length} STOP line(s) above need fixing first`
      );
    }
    return 0;
  }

  // ---- write: from here on, a failure undoes everything
  step(4, "Write the entry and make the cover");
  const journal = new Undo();
  const undo = () => {
    journal.rollback();
    console.error(
      "Everything this run wrote has been undone; the portfolio is as it was."
    );
  };
  const mdAbs = path.join(root, mdRel);
  journal.created(mdAbs);
  writeFileSync(mdAbs, file);
  info(`wrote ${mdRel}`);

  if (media !== "none") {
    const metaAbs = path.join(root, META_FILE);
    journal.snapshot(path.join(root, COVERS_JSON));
    if (mediaEntry) {
      journal.snapshot(metaAbs);
      const before = readFileSync(metaAbs, "utf8");
      writeFileSync(metaAbs, registerMediaProject(before, mediaEntry));
      info(`added "${slug}" to MEDIA_PROJECTS`);
    }
    const srcDir = path.join(root, "media-src", slug);
    if (existsSync(path.join(srcDir, "crop.json")))
      info(`using media-src/${slug}/crop.json`);
    if (media === "photo") {
      // a cover already there is kept as cover.<ext>.bak, never deleted
      const { dest, backups } = placeCover(srcDir, coverSrc!, journal);
      for (const b of backups) {
        info(`kept the earlier cover as media-src/${slug}/${path.basename(b)}`);
      }
      info(`copied the cover to media-src/${slug}/${path.basename(dest)}`);
    } else {
      journal.created(srcDir);
      journal.snapshot(path.join(srcDir, "cover.png"));
      info(`drawing the typographic cover (render-covers.ts ${slug})`);
      if (
        !report(
          runTsx(root, "scripts/cover-template/render-covers.ts", [slug]),
          1
        )
      ) {
        console.error("\nFAILED: the typographic cover could not be drawn.");
        undo();
        return 1;
      }
    }
    journal.created(path.join(root, "public", "media", slug));
    info(`scripts/media.ts ${slug}`);
    if (!report(runTsx(root, "scripts/media.ts", [slug]), 2)) {
      console.error("\nFAILED: the media pipeline did not finish.");
      undo();
      return 1;
    }
  }

  const code = checkAndReport(root, slug, deny, blockers, 5);
  if (code === 1) {
    console.error("\nFAILED: check:content or the build did not pass.");
    undo();
    return 1;
  }
  return code;
}

// ----------------------------------------------------------------- recheck

function recheck(root: string, slug: string): number {
  say(`RECHECK ${slug}`);
  const deny = loadDenylist(root);
  if (!deny.found) {
    return refuse(
      `the name denylist was not found at ${deny.path}. Set PII_DENYLIST to it.`
    );
  }
  const mdRel = `content/projects/${slug}.md`;
  const abs = path.join(root, mdRel);
  if (!existsSync(abs)) return refuse(`${mdRel} does not exist`);
  const raw = readFileSync(abs, "utf8");
  const valid = validateProjectFile(`${slug}.md`, raw);
  if (!valid.ok) {
    console.error(
      `\nFAILED: ${mdRel} is not valid:\n  ${valid.issues.map((i) => `line ${i.line}: ${i.message}`).join("\n  ")}`
    );
    return 1;
  }
  const p = valid.project;
  const [owner, name] = (p.repo ?? "").split("/");
  const problems = privacyProblems(
    raw,
    p.visibility,
    deny.names,
    owner && name ? { owner, name } : undefined
  );
  if (problems.length > 0) {
    console.error(
      `\nFAILED: ${mdRel} is not safe to publish:\n  ${problems.join("\n  ")}`
    );
    return 1;
  }
  const bodyStart = raw.indexOf("\n---", 3);
  const lint = lintCopy(p.summary, raw.slice(bodyStart + 4), {
    code: p.code,
    title: p.title,
    stack: p.stack,
  });
  for (const w of [...new Set(lint.warnings)]) warn(w);
  const blockers: Blockers = { todos: countTodos(raw), stops: lint.stops };
  printBlockers(blockers);
  return checkAndReport(root, slug, deny, blockers, 5);
}

// -------------------------------------------------------------------- main

function main(): void {
  let opts: Options;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof UsageError) {
      console.error(`error: ${err.message}\n\n${USAGE}`);
      process.exit(2);
    }
    throw err;
  }
  if (opts.help) {
    say(USAGE);
    return;
  }
  const root = portfolioRoot();
  process.exit(
    opts.mode === "recheck" ? recheck(root, opts.slug!) : add(root, opts)
  );
}

main();
