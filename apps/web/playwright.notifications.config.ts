import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "notifications.spec.ts",
  outputDir: "../../node_modules/.cache/probu-notifications",
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: "http://localhost:43125",
    browserName: "chromium",
    launchOptions: { executablePath: process.env.PROBU_CHROMIUM_PATH },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: "dark",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        colorScheme: "dark",
        reducedMotion: "reduce",
      },
    },
  ],
});
