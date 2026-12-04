import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "../browser", testMatch: "terrain.spec.js", outputDir: "../../.local/terrain-results", workers: 1,
  use: { baseURL: "http://localhost:5195", viewport: { width: 1000, height: 760 }, launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  webServer: { command: "npm run dev:frontend -- --port 5195 --strictPort", url: "http://localhost:5195", reuseExistingServer: true },
});
