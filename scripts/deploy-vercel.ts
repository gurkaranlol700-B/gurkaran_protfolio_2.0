/**
 * Stages the static build for Vercel and (optionally) deploys it.
 *
 * Only the built site (out/) is uploaded — never the source, the content
 * files or the git-ignored .pii-denylist. The production headers come from
 * public/_headers (the same file the e2e server mirrors), translated into a
 * vercel.json next to the files.
 *
 *   npm run build
 *   npx tsx scripts/deploy-vercel.ts            # stage only (.vercel-deploy/)
 *   npx tsx scripts/deploy-vercel.ts --deploy   # stage + `vercel deploy --prod`
 *
 * The QA pages (/specimen, /qa-models) stay in the local build, because the
 * e2e specs use them, but are left out of the upload: see QA_ROUTES.
 *
 * .vercel-deploy/ is git-ignored; its .vercel/ link folder is kept between
 * runs so every deploy lands on the same Vercel project.
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseNetlifyHeaders, type HeaderRule } from "./lib/netlify-headers";

const root = process.cwd();
const outDir = path.join(root, "out");
const stageDir = path.join(root, ".vercel-deploy");

/** Test pages that exist in out/ for the e2e suite and must never go live. */
export const QA_ROUTES: readonly string[] = ["specimen", "qa-models"];

/**
 * True when a path inside out/ belongs to a QA route: its directory, its
 * index.html / .txt RSC payloads and `__next.*` segment files, or a flat
 * `<route>.html` / `<route>.txt`. `relative` is relative to out/, any slashes.
 */
export function isQaPath(relative: string): boolean {
  const first = relative.split(/[\\/]/).find((part) => part !== "") ?? "";
  return QA_ROUTES.some(
    (route) => first === route || first.startsWith(`${route}.`)
  );
}

/** Drops the sitemap entries (<url> blocks) whose <loc> is a QA route. */
export function stripQaFromSitemap(xml: string): string {
  return xml.replace(/[ \t]*<url>[\s\S]*?<\/url>[ \t]*\r?\n?/g, (block) => {
    const loc = /<loc>\s*([^<]*?)\s*<\/loc>/.exec(block)?.[1] ?? "";
    const route = loc.replace(/^[a-z]+:\/\/[^/]*/i, "");
    return isQaPath(route) ? "" : block;
  });
}

/**
 * Copies the built site into `target`, then removes the QA routes from the
 * copy (not a cpSync filter: on Windows Node hands a filter `\?\` long
 * paths, which do not compare cleanly against `source`). The source stays
 * whole. Sitemaps lose their QA entries.
 */
export function copySite(source: string, target: string): void {
  cpSync(source, target, { recursive: true });
  for (const name of readdirSync(target)) {
    const file = path.join(target, name);
    if (isQaPath(name)) {
      rmSync(file, { recursive: true, force: true });
    } else if (/^sitemap.*\.xml$/.test(name)) {
      writeFileSync(file, stripQaFromSitemap(readFileSync(file, "utf8")));
    }
  }
}

export function toVercelSource(netlifyPath: string): string {
  if (netlifyPath === "/*") return "/(.*)";
  return netlifyPath.replace(/\*/g, "(.*)");
}

export function toVercelConfig(rules: readonly HeaderRule[]) {
  return {
    trailingSlash: true,
    headers: rules.map((rule) => ({
      source: toVercelSource(rule.path),
      headers: rule.headers.map(({ key, value }) => ({ key, value })),
    })),
  };
}

function main() {
  if (!existsSync(path.join(outDir, "index.html"))) {
    console.error("out/index.html missing — run `npm run build` first.");
    process.exit(1);
  }
  mkdirSync(stageDir, { recursive: true });
  for (const entry of readdirSync(stageDir)) {
    if (entry === ".vercel") continue;
    rmSync(path.join(stageDir, entry), { recursive: true, force: true });
  }
  copySite(outDir, stageDir);
  const config = toVercelConfig(
    parseNetlifyHeaders(
      readFileSync(path.join(root, "public", "_headers"), "utf8")
    )
  );
  writeFileSync(
    path.join(stageDir, "vercel.json"),
    `${JSON.stringify(config, null, 2)}\n`
  );
  const count = config.headers.reduce((n, r) => n + r.headers.length, 0);
  console.log(`staged out/ → .vercel-deploy/ with ${count} headers`);

  if (!process.argv.includes("--deploy")) return;
  const result = spawnSync("vercel", ["deploy", stageDir, "--prod", "--yes"], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  process.exit(result.status ?? 1);
}

if (process.argv[1] && /deploy-vercel\.ts$/.test(process.argv[1])) main();
