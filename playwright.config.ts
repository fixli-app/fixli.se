import { defineConfig } from "@playwright/test";

const browserName = (process.env.PW_BROWSER ?? "chromium") as "chromium" | "webkit" | "firefox";

// Körs mot demoläget, som har en egen databas i minnet. PW_BROWSER=webkit provar Safaris motor, PW_BROWSER=firefox Firefox.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: "http://localhost:3001",
    browserName,
    ...(browserName === "chromium" && { channel: process.env.PW_CHANNEL ?? "msedge", launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] } }),
    locale: "sv-SE",
    // Som någon som redan har sett rutorna om cookies och appen. De provas för sig i notices.spec.ts.
    storageState: { cookies: [], origins: [{ origin: "http://localhost:3001", localStorage: [{ name: "fixli-cookies", value: "sedd" }, { name: "fixli-app", value: "99999999999999" }] }] },
    viewport: { width: 1280, height: 860 },
    // Inspelningen gör Safaris motor mycket långsam i Windows.
    trace: browserName === "webkit" ? "off" : "retain-on-failure",
  },
  webServer: { command: "npm run demo", url: "http://localhost:3001", reuseExistingServer: true, timeout: 120_000 },
});