/**
 * The denylist scan over every file git would commit (not just content/):
 *
 *   PII_DENYLIST=<path to .pii-denylist> npx tsx scripts/check-pii-tracked.ts
 *
 * Also run as part of `npm run check:content`. Prints "ok", or one line per
 * hit with the file, line and entry NUMBER. Never a name.
 *
 * Env:
 *   CONTENT_ROOT  repo root to check (default: cwd)
 *   PII_DENYLIST  path to the name denylist (default: <root>/.pii-denylist)
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseDenylist } from "./lib/pii";
import { PATH_HINT, formatTrackedFinding, scanRepo } from "./lib/pii-tracked";

const root = path.resolve(process.env.CONTENT_ROOT ?? process.cwd());
const denylistPath =
  process.env.PII_DENYLIST ?? path.join(root, ".pii-denylist");

if (!existsSync(denylistPath)) {
  console.error(
    "pii-tracked: .pii-denylist not found (set PII_DENYLIST or create it at the repo root); nothing was checked."
  );
  process.exit(1);
}

const denylist = parseDenylist(readFileSync(denylistPath, "utf8"));
const { files, findings } = scanRepo(root, denylist);
for (const f of findings) console.error(formatTrackedFinding(f));
if (findings.some((f) => f.path === null)) console.error(PATH_HINT);

if (findings.length > 0) {
  console.error(
    `\npii-tracked failed: ${findings.length} hit${findings.length === 1 ? "" : "s"} in ${files} files.`
  );
  process.exit(1);
}
console.log(
  `pii-tracked ok — ${files} files, ${denylist.length} denylist entries.`
);
