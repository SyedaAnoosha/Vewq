import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 20_000,
    hookTimeout: 30_000,
    // DB tests share one database: run files one after another.
    fileParallelism: false,
  },
});
