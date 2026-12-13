/**
 * Integration test settings for Assignment 3 (step A3-11). Run with `npm run test:integration`.
 *
 * These tests run Distill's real services and partner routes against a real Postgres database, with
 * OndeVai, Gemini and photo storage replaced by fakes (CLAUDE.md: tests never call the real Gemini),
 * so each OndeVai answer, including OndeVai being down, can be tested on purpose. They need
 * TEST_DATABASE_URL: an empty scratch database with Distill's migrations applied, never the live
 * one. Without it the tests are skipped.
 */

import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // "server-only" stops browser code importing server files; in these tests there is no browser.
      "server-only": fileURLToPath(new URL("./tests/integration/serverOnly.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    // One database and one fake network: the files run one after another.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
