/**
 * Content checker: `npm run check:content`.
 * Validates every project file, content/site.ts and github.generated.json,
 * then runs the PII lint, and finally the name denylist over every file git
 * would commit (scripts/lib/pii-tracked.ts; also runnable on its own as
 * `npx tsx scripts/check-pii-tracked.ts`). Prints `file:line — reason` per
 * problem (a denylisted name only ever by its entry number) and exits 1 on
 * any error. It deliberately imports only pure modules (never
 * content.server.ts, which pulls in `server-only`).
 *
 * Env:
 *   CONTENT_ROOT  repo root to check (default: cwd)
 *   PII_DENYLIST  path to the name denylist (default: <root>/.pii-denylist)
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  findPublicLeaks,
  mergeProjects,
  toPublic,
  validateProjectFile,
} from "../src/lib/content-core";
import {
  GithubGenerated,
  type GithubRepo,
  type Project,
} from "../src/lib/schema";
import { Site } from "../src/lib/site-schema";
import {
  ALLOWED_EMAIL,
  parseDenylist,
  scanText,
  unescapeJsonWhitespace,
} from "./lib/pii";
import { PATH_HINT, formatTrackedFinding, scanRepo } from "./lib/pii-tracked";

const root = path.resolve(process.env.CONTENT_ROOT ?? process.cwd());
let errors = 0;

function report(file: string, line: number, reason: string): void {
  errors++;
  console.error(`${file}:${line} — ${reason}`);
}

function rel(abs: string): string {
  return path.relative(root, abs).split(path.sep).join("/");
}

// ---- denylist (contents are never printed) --------------------------------
const denylistPath =
  process.env.PII_DENYLIST ?? path.join(root, ".pii-denylist");
let denylist: string[] = [];
if (existsSync(denylistPath)) {
  denylist = parseDenylist(readFileSync(denylistPath, "utf8"));
} else {
  console.warn(
    "warning: .pii-denylist not found (set PII_DENYLIST or create it at the repo root); name check skipped"
  );
}

// ---- projects --------------------------------------------------------------
const projectsDir = path.join(root, "content", "projects");
const publicDir = path.join(root, "public");
const slugs = new Map<string, string>();
const repos = new Map<string, string>();
const manualProjects: Project[] = [];
let githubRepos: GithubRepo[] = [];

function checkMedia(file: string, p: Project): void {
  const srcs = [
    p.cover.src,
    ...(p.gallery ?? []).map((g) => g.src),
    ...(p.loop ? [p.loop.mp4, p.loop.webm, p.loop.poster] : []),
    ...(p.model ? [p.model.glb, p.model.poster] : []),
  ];
  for (const src of srcs) {
    if (!src.startsWith("/")) continue;
    if (!existsSync(path.join(publicDir, src))) {
      report(file, 1, `media file ${src} does not exist under public/`);
    }
  }
}

const mdFiles = existsSync(projectsDir)
  ? readdirSync(projectsDir)
      .filter((f) => f.endsWith(".md"))
      .sort()
  : [];
if (mdFiles.length === 0)
  report("content/projects", 1, "no project files found");

for (const filename of mdFiles) {
  const abs = path.join(projectsDir, filename);
  const file = rel(abs);
  const raw = readFileSync(abs, "utf8");

  const result = validateProjectFile(filename, raw);
  if (result.ok) {
    const p = result.project;
    const prior = slugs.get(p.slug);
    if (prior) report(file, 1, `duplicate slug "${p.slug}" (also in ${prior})`);
    slugs.set(p.slug, file);
    if (p.repo) {
      const key = p.repo.toLowerCase();
      const dup = repos.get(key);
      if (dup) report(file, 1, `duplicate repo key (also in ${dup})`);
      repos.set(key, file);
    }
    checkMedia(file, p);
    manualProjects.push(p);
  } else {
    for (const issue of result.issues) report(file, issue.line, issue.message);
  }

  // PII: whole file (frontmatter + body); no email is allowed here.
  for (const f of scanText(raw, { allowedEmails: [], denylist })) {
    report(file, f.line, f.reason);
  }
}

// ---- github.generated.json -------------------------------------------------
const ghAbs = path.join(root, "content", "github.generated.json");
const ghFile = rel(ghAbs);
if (!existsSync(ghAbs)) {
  report(ghFile, 1, "file is missing");
} else {
  const rawGh = readFileSync(ghAbs, "utf8");
  try {
    const parsed = GithubGenerated.safeParse(JSON.parse(rawGh));
    if (parsed.success) {
      githubRepos = parsed.data.repos;
    } else {
      for (const i of parsed.error.issues) {
        report(ghFile, 1, `${i.path.join(".") || "(root)"}: ${i.message}`);
      }
    }
  } catch (err) {
    report(ghFile, 1, `invalid JSON: ${(err as Error).message}`);
  }
  for (const f of scanText(unescapeJsonWhitespace(rawGh), {
    allowedEmails: [],
    denylist,
  })) {
    report(ghFile, f.line, f.reason);
  }
}

// ---- stripped-link leak check (same rule buildContent enforces) ------------
const merged = mergeProjects(manualProjects, githubRepos);
for (const leak of findPublicLeaks(merged, toPublic(merged))) {
  report(
    slugs.get(leak.slug) ?? `content/projects/${leak.slug}.md`,
    1,
    `field "${leak.field}" still contains a link or repo value that is stripped from this project`
  );
}

// ---- site.ts ---------------------------------------------------------------
async function checkSite(): Promise<void> {
  const abs = path.join(root, "content", "site.ts");
  const file = rel(abs);
  if (!existsSync(abs)) {
    report(file, 1, "file is missing");
    return;
  }
  try {
    const mod = (await import(pathToFileURL(abs).href)) as Record<
      string,
      unknown
    >;
    let value: unknown = mod.site ?? mod.default;
    // tsx can wrap a CJS default export one level deep.
    if (value && typeof value === "object" && "default" in value) {
      value = (value as { default: unknown }).default;
    }
    const parsed = Site.safeParse(value);
    if (!parsed.success) {
      for (const i of parsed.error.issues) {
        report(file, 1, `${i.path.join(".") || "(root)"}: ${i.message}`);
      }
    } else if (parsed.data.contact.email.toLowerCase() !== ALLOWED_EMAIL) {
      report(file, 1, "contact.email is not the allowlisted address");
    }
  } catch (err) {
    report(file, 1, `could not load site.ts: ${(err as Error).message}`);
  }
  // Hero copy lives here too, and the studio partner is not to be named.
  for (const f of scanText(readFileSync(abs, "utf8"), {
    allowedEmails: [ALLOWED_EMAIL],
    denylist,
  })) {
    report(file, f.line, f.reason);
  }
}

// ---- every file git would commit (names only) ------------------------------
let trackedFiles = 0;
function checkTracked(): void {
  if (denylist.length === 0) return; // warned above
  let result: ReturnType<typeof scanRepo>;
  try {
    result = scanRepo(root, denylist);
  } catch (err) {
    report(".", 1, `could not list files with git: ${(err as Error).message}`);
    return;
  }
  trackedFiles = result.files;
  for (const f of result.findings) {
    errors++;
    console.error(formatTrackedFinding(f));
  }
  if (result.findings.some((f) => f.path === null)) console.error(PATH_HINT);
}

checkSite().then(() => {
  checkTracked();
  if (errors > 0) {
    console.error(
      `\ncheck:content failed with ${errors} problem${errors === 1 ? "" : "s"}.`
    );
    process.exit(1);
  }
  console.log(
    `check:content ok — ${mdFiles.length} project file${mdFiles.length === 1 ? "" : "s"}, site.ts, github.generated.json` +
      (trackedFiles > 0 ? `, names in ${trackedFiles} committed files.` : ".")
  );
});
