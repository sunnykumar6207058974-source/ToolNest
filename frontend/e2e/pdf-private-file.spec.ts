import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { makePngBuffer } from "./fixtures";

async function downloadBytes(page: Page, link: Locator, filename: string) {
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toBe(filename);
  const path = await download.path();
  if (!path) throw new Error("PDF download did not finish");
  return readFile(path);
}

test("PDF Maker saves the same downloadable PDF across logout and login", async ({ page, browser, baseURL }) => {
  const email = `pdf-test-${randomUUID()}@example.com`;
  const password = randomUUID() + "Aa1!";
  const filename = "private-scans.pdf";

  await page.goto("/signup?next=%2Ftools%2Fpdf-maker");
  await page.getByLabel("Full name").fill("PDF Test");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("heading", { name: "PDF Maker", exact: true })).toBeVisible();
  await page.getByLabel("Add JPG or PNG images").setInputFiles({
    name: "test-scan.png", mimeType: "image/png", buffer: makePngBuffer({ width: 20, height: 30 }),
  });
  await page.getByLabel("PDF filename").fill(filename);
  await page.getByRole("button", { name: "Create PDF" }).click();
  await expect(page.getByText(filename + " saved privately to your dashboard.")).toBeVisible();
  const original = await downloadBytes(page, page.getByRole("link", { name: "Download PDF" }), filename);
  expect((await PDFDocument.load(original)).getPageCount(), "One uploaded scan should produce one PDF page").toBe(1);

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "My private files" })).toBeVisible();
  await expect(page.getByRole("link", { name: filename, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Login", exact: true })).toBeVisible();

  const session = await browser.newContext({ baseURL });
  try {
    const returning = await session.newPage();
    await returning.goto("/login?next=%2Fdashboard");
    await returning.getByLabel("Email address").fill(email);
    await returning.getByLabel("Password", { exact: true }).fill(password);
    await returning.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(returning.getByRole("heading", { name: "My private files" })).toBeVisible();
    const restored = await downloadBytes(returning, returning.getByRole("link", { name: filename, exact: true }), filename);
    expect(restored.equals(original)).toBe(true);
  } finally {
    await session.close();
  }
});
