import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "@playwright/test";

const macChromePath =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const useLocalChrome =
  !process.env.CI && fs.existsSync(macChromePath);

const backendPort = process.env.E2E_BACKEND_PORT || "4105";
const frontendPort = process.env.E2E_FRONTEND_PORT || "3105";
const baseURL = `http://127.0.0.1:${frontendPort}`;

export default defineConfig({
  testDir: path.join(__dirname, "e2e"),
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    acceptDownloads: true,
    launchOptions: useLocalChrome ? { executablePath: macChromePath } : undefined,
  },
  webServer: [
    {
      command: "node e2e/start-backend-e2e.mjs",
      url: `http://127.0.0.1:${backendPort}/api/health`,
      reuseExistingServer: false,
      timeout: 20_000,
      env: {
        E2E_BACKEND_PORT: backendPort,
      },
    },
    {
      command: `npx next start -p ${frontendPort} -H 127.0.0.1`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        BACKEND_INTERNAL_URL: `http://127.0.0.1:${backendPort}`,
        NEXT_PUBLIC_SITE_URL: baseURL,
      },
    },
  ],
});
