import { defineConfig } from "@playwright/test";

const origin = "http://127.0.0.1:5173";

export default defineConfig({
  testDir: "./tests/browser",
  testIgnore: "notifications.spec.ts",
  outputDir: "../../node_modules/.cache/probu-chat-ux",
  workers: 1,
  use: {
    baseURL: origin,
    browserName: "chromium",
    launchOptions: { executablePath: process.env.PROBU_CHROMIUM_PATH },
  },
  projects: [
    { name: "mouse", use: { viewport: { width: 1440, height: 900 } } },
    {
      name: "touch",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: "touch-dark",
      use: {
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        colorScheme: "dark",
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: origin,
    reuseExistingServer: true,
  },
});
