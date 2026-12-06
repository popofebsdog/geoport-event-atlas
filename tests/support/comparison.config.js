import { defineConfig } from "@playwright/test";
const api = "http://localhost:8796",
  origin = "http://localhost:5196";
process.env.ATLAS_TEST_API_URL = api;
process.env.ATLAS_TEST_ORIGIN = origin;
export default defineConfig({
  testDir: "../browser",
  testMatch: ["feedback-story.spec.js", "image-comparison.spec.js"],
  outputDir: "../../.local/comparison-results",
  workers: 1,
  use: { baseURL: origin, viewport: { width: 1280, height: 900 } },
  webServer: [
    {
      command: "npm run api:node",
      url: api + "/api/health",
      reuseExistingServer: true,
      env: {
        ...process.env,
        PORT: "8796",
        PUBLIC_URL: api,
        ALLOWED_ORIGINS: origin,
        LOCAL_DEV: "true",
        ADMIN_TOKEN: "local-development-only-not-for-production",
        DB_PATH: ".local/comparison-e2e.sqlite",
      },
    },
    {
      command:
        "npm run dev:frontend -- --config tests/support/comparison-vite.config.js --port 5196 --strictPort",
      url: origin,
      reuseExistingServer: true,
      env: { ...process.env, VITE_API_URL: api },
    },
  ],
});
