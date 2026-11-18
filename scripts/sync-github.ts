/**
 * GitHub sync: `npx tsx scripts/sync-github.ts [--print]`.
 *
 * Looks at the public repos of two GitHub accounts, keeps the ones tagged
 * with the `portfolio` topic, and writes `content/github.generated.json`
 * (only when something really changed). The site turns each entry into an
 * automatic project card. All the logic lives in `scripts/lib/github/`.
 *
 * Env:
 *   GITHUB_TOKEN  optional. Without it: unauthenticated REST (60 calls/hour,
 *                 no social images). With it: also fetches custom social images.
 *   PII_DENYLIST  path to the name denylist (default: <root>/.pii-denylist)
 *   SYNC_ROOT     repo root to write into (default: cwd)
 *
 * Exits non-zero, writing nothing, if a README excerpt trips the PII lint.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { format, resolveConfig } from "prettier";
import { GithubGenerated, type GithubRepo } from "../src/lib/schema";
import {
  downloadBytes,
  fetchCustomOgImageUrl,
  fetchReadmeBase64,
  listOwnedRepos,
} from "./lib/github/api";
import {
  ACCOUNTS,
  IMAGE_DIR,
  buildRepo,
  filterPortfolioRepos,
  imageFileName,
  sameDocument,
  scanDocument,
  serialize,
  sha256,
  toDocument,
} from "./lib/github/sync";
import { parseDenylist } from "./lib/pii";

const root = path.resolve(process.env.SYNC_ROOT ?? process.cwd());
const token = process.env.GITHUB_TOKEN?.trim() || undefined;
const outPath = path.join(root, "content", "github.generated.json");

function loadPrevious(): GithubRepo[] {
  if (!existsSync(outPath)) return [];
  const parsed = GithubGenerated.safeParse(
    JSON.parse(readFileSync(outPath, "utf8"))
  );
  return parsed.success ? parsed.data.repos : [];
}

/** Social image for one repo. Needs a token; otherwise keeps what is on disk. */
async function socialImageFor(
  owner: string,
  name: string,
  previous: GithubRepo | undefined
): Promise<string | null> {
  const keptFromBefore =
    previous?.socialImage &&
    existsSync(path.join(root, "public", previous.socialImage))
      ? previous.socialImage
      : null;
  if (!token) return keptFromBefore; // cannot ask GitHub, so change nothing

  const url = await fetchCustomOgImageUrl(owner, name, token);
  if (!url) return null; // not custom: the site shows its placeholder cover

  const file = imageFileName(owner, name);
  const abs = path.join(root, "public", IMAGE_DIR, file);
  const bytes = await downloadBytes(url);
  const unchanged =
    existsSync(abs) && sha256(readFileSync(abs)) === sha256(bytes);
  if (!unchanged) {
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, bytes);
    console.log(`  updated image ${IMAGE_DIR}/${file}`);
  }
  return `/${IMAGE_DIR}/${file}`;
}

async function main(): Promise<void> {
  const denylistPath =
    process.env.PII_DENYLIST ?? path.join(root, ".pii-denylist");
  let denylist: string[] = [];
  if (existsSync(denylistPath)) {
    denylist = parseDenylist(readFileSync(denylistPath, "utf8"));
  } else {
    console.warn(
      "warning: name denylist not found (set PII_DENYLIST); only the pattern checks (IPs, emails, ...) will run"
    );
  }

  const previous = new Map(
    loadPrevious().map((r) => [`${r.owner}/${r.name}`.toLowerCase(), r])
  );

  const repos: GithubRepo[] = [];
  for (const account of ACCOUNTS) {
    const kept = filterPortfolioRepos(await listOwnedRepos(account, token));
    console.log(`${account}: ${kept.length} repo(s) with the portfolio topic`);
    for (const raw of kept) {
      const owner = raw.owner.login;
      const readmeBase64 = await fetchReadmeBase64(owner, raw.name, token);
      const socialImage = await socialImageFor(
        owner,
        raw.name,
        previous.get(`${owner}/${raw.name}`.toLowerCase())
      );
      repos.push(buildRepo({ raw, readmeBase64, socialImage }));
    }
  }

  const doc = toDocument(repos);

  const findings = scanDocument(doc, denylist);
  if (findings.length > 0) {
    for (const f of findings) {
      console.error(`github.generated.json:${f.line} - ${f.reason}`);
    }
    console.error(
      "\nsync refused: a README or description contains private-looking data. Nothing was written.\n" +
        "Fix the text in that GitHub repo (or remove its portfolio topic) and run again."
    );
    process.exit(1);
  }

  const existing = existsSync(outPath)
    ? (JSON.parse(readFileSync(outPath, "utf8")) as unknown)
    : null;
  if (existing !== null && sameDocument(existing, doc)) {
    console.log("content/github.generated.json is already up to date.");
  } else {
    const config = (await resolveConfig(outPath)) ?? {};
    const text = await format(serialize(doc), { ...config, parser: "json" });
    writeFileSync(outPath, text);
    console.log(
      `wrote content/github.generated.json (${doc.repos.length} repos)`
    );
  }
  if (process.argv.includes("--print")) {
    console.log(JSON.stringify(doc, null, 2));
  }
}

main().catch((err: unknown) => {
  console.error(`sync failed: ${(err as Error).message}`);
  process.exit(1);
});
