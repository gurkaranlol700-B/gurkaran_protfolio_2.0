import { defineConfig, devices } from "@playwright/test";

// Serves the static export in out/ (run `npm run build` first).
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  workers: 1,
  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
  ],
  use: {
    baseURL: process.env.PW_BASE_URL ?? "http://localhost:3200",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run serve",
    url: "http://localhost:3200",
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
