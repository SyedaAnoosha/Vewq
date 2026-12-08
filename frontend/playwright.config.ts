import { defineConfig, devices } from "@playwright/test";

// Runs against the app started by `docker compose up` (http://localhost:3000).
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // One shared database: run one test at a time.
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 5"], viewport: { width: 360, height: 740 } } },
  ],
});
