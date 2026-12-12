import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Run explicitly. The ordinary e2e suite uses a disposable backend and mock gateway.
export default defineConfig({
  testDir: "./razorpay",
  workers: 1,
  retries: 0,
  timeout: 150_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  use: {
    ...devices["iPhone 16"],
    browserName: "chromium",
    channel: existsSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
      ? "chrome" : undefined,
    baseURL: "https://toolnest-omega-mauve.vercel.app",
    storageState: { cookies: [], origins: [] },
    // Checkout callbacks and cookies must stay out of test artifacts.
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
