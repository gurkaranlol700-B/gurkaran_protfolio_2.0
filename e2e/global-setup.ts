import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { FullConfig } from "@playwright/test";

/**
 * Runs once, after the web server is up and before any test. An existing
 * server on PW_PORT is reused outside CI, so make sure it is serving THIS
 * checkout's `out/`: another worktree's server on the same port would
 * otherwise be tested without a word. The served home page must be
 * byte-for-byte our `out/index.html` (it embeds the build id).
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("playwright.config.ts sets no baseURL");

  const root = config.configFile
    ? path.dirname(config.configFile)
    : process.cwd();
  const local = path.join(root, "out", "index.html");
  if (!existsSync(local)) {
    throw new Error("out/index.html is missing: run `npm run build` first.");
  }

  const served = await (await fetch(`${baseURL}/`)).text();
  if (served !== readFileSync(local, "utf8")) {
    throw new Error(
      `${baseURL} is not serving this checkout's out/ (its home page differs). ` +
        "Another server is probably on that port: stop it, or pick another port with PW_PORT=<port>."
    );
  }
}
