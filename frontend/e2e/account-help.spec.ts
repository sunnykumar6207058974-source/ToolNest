import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("recovery offers help without disclosing registration and rejects an invalid link", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill(randomUUID() + "@example.test");
  await page.getByRole("button", { name: "Request reset link" }).click();
  await expect(page.getByRole("status")).toContainText("Email delivery is limited");
  await page.goto("/reset-password#token=" + "x".repeat(43));
  await page.getByLabel("New password", { exact: true }).fill("An-example-password");
  await page.getByLabel("Confirm new password").fill("An-example-password");
  await page.getByRole("button", { name: "Reset password" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("invalid, expired or already used");
  await page.goto("/verify-email");
  await expect(page.getByText(/Sign in with the address/)).toBeVisible();
});

test("public help pages have canonical URLs, match the sitemap and fit a narrow phone", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const sitemap = await (await request.get("/sitemap.xml")).text();
  for (const path of ["terms","privacy","cookies","support","about","contact","refund-policy","shipping-policy"]) {
    const response = await page.goto("/" + path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("main h1")).toBeVisible();
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical!).pathname).toBe("/" + path);
    expect(sitemap).toContain("<loc>" + canonical + "</loc>");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  for (const route of ["verify-email", "forgot-password", "reset-password", "dashboard"]) {
    expect(sitemap).not.toContain("/" + route + "</loc>");
  }
});
