import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "../browser",
  testMatch: "record-legend.spec.js",
  outputDir: "../../.local/record-legend-results",
  workers: 1,
  use: {
    baseURL: "http://localhost:5194",
    viewport: { width: 1100, height: 900 },
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    command: "npm run dev:frontend -- --port 5194 --strictPort",
    url: "http://localhost:5194",
    reuseExistingServer: true,
    env: { ...process.env, ATLAS_E2E: "true" },
  },
});
