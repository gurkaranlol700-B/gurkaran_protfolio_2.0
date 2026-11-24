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
  cpSync(outDir, stageDir, { recursive: true });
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
