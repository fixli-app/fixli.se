import { defineConfig } from "@playwright/test";

// Körs mot demoläget, som har en egen databas i minnet.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: "http://localhost:3001",
    channel: process.env.PW_CHANNEL ?? "msedge",
    locale: "sv-SE",
    viewport: { width: 1280, height: 860 },
    trace: "retain-on-failure",
    launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] },
  },
  webServer: { command: "npm run demo", url: "http://localhost:3001", reuseExistingServer: true, timeout: 120_000 },
});