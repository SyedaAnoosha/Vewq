import { defineConfig, devices } from "@playwright/test";

// Runs against the app started by `docker compose up` (http://localhost:3000).
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  // One shared database: run one test at a time.
  workers: 1,
  // Docker Desktop port forwarding on Windows sometimes stalls a page.goto
  // for 30 s. One retry covers that. A real bug still fails twice.
  retries: process.env.CI ? 2 : 1,
  // Slow laptops running the whole Supabase stack in Docker need headroom.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: { baseURL: process.env.BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 5"], viewport: { width: 360, height: 740 } } },
  ],
});
