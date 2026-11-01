import { defineConfig, devices } from "@playwright/test";

// Serves the static export in out/ (run `npm run build` first) with the same
// HTTP headers as production: scripts/write-serve-json.ts turns
// public/_headers into serve.json before `serve` starts.
//
// One variable drives both the server and the tests, so a worktree can never
// test another checkout's build by accident:
//   PW_PORT=3208 npm run e2e     (default 3200)
// An already-running server on that port is reused outside CI, but only if it
// is serving this checkout's out/ (e2e/global-setup.ts compares the home page
// byte for byte and stops the run otherwise). It must also send the headers:
// `npm run serve` does not, and the header spec fails loudly against it.

if (process.env.PW_BASE_URL) {
  throw new Error(
    "PW_BASE_URL is no longer read: set PW_PORT instead (it drives both the served port and baseURL)."
  );
}

const port = Number(process.env.PW_PORT ?? 3200);
if (!Number.isInteger(port) || port <= 0) {
  throw new Error(
    `PW_PORT must be a port number, got "${process.env.PW_PORT}"`
  );
}
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  webServer: {
    // -c is resolved relative to the served folder (out/), hence ../
    command: `npx tsx scripts/write-serve-json.ts && npx serve out -l ${port} -c ../serve.json --no-clipboard`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
