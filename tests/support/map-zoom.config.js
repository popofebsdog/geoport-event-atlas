import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "../browser",
  testMatch: ["map-zoom.spec.js", "map-zoom-navigation.spec.js"],
  outputDir: "../../.local/map-zoom-results",
  workers: 1,
  use: {
    baseURL: "http://localhost:5198",
    viewport: { width: 1100, height: 850 },
  },
  webServer: {
    command: "npm run dev:frontend -- --port 5198 --strictPort",
    url: "http://localhost:5198",
    reuseExistingServer: true,
    env: { ...process.env, ATLAS_E2E: "true" },
  },
});
