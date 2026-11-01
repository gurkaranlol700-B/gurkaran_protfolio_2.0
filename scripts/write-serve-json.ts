/**
 * Writes `serve.json` (git-ignored) from `public/_headers`, so the local
 * static server sends exactly the headers Netlify sends in production.
 * Playwright runs this before it starts `serve` (see playwright.config.ts).
 *
 *   npx tsx scripts/write-serve-json.ts
 *   npx serve out -l 3200 -c ../serve.json   # -c is relative to out/
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseNetlifyHeaders, toServeConfig } from "./lib/netlify-headers";

const root = path.resolve(process.env.CONTENT_ROOT ?? process.cwd());
const config = toServeConfig(
  parseNetlifyHeaders(
    readFileSync(path.join(root, "public", "_headers"), "utf8")
  )
);
const out = path.join(root, "serve.json");
writeFileSync(out, `${JSON.stringify(config, null, 2)}\n`);
console.log(
  `serve.json: ${config.headers.reduce((n, r) => n + r.headers.length, 0)} headers from public/_headers`
);
