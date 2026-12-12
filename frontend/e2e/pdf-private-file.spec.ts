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

test("Saved PDF cards support preview, download and deletion after signing back in", async ({ page, browser, baseURL }) => {
  const email = `pdf-test-${randomUUID()}@example.com`;
  const password = randomUUID() + "Aa1!";
  const filename = "private-scans.pdf";

  await page.goto("/signup?next=%2Ftools%2Fpdf-maker");
  await page.getByLabel("Full name").fill("PDF Test");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("heading", { name: "PDF Maker", exact: true })).toBeVisible();
  await page.getByLabel("Add JPG, PNG or WebP images").setInputFiles([
    { name: "front.png", mimeType: "image/png", buffer: makePngBuffer({ width: 20, height: 30 }) },
    { name: "back.png", mimeType: "image/png", buffer: makePngBuffer({ width: 30, height: 20 }) },
  ]);
  let uploads = 0;
  page.on("request", request => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/files") uploads++;
  });
  await page.getByLabel("PDF filename").fill(filename);
  await page.getByRole("button", { name: "Create PDF" }).click();
  await expect(page.locator("canvas")).toBeVisible();
  const save = page.getByRole("button", { name: "Save to dashboard" });
  await expect(save).toBeVisible();
  expect(uploads).toBe(0);
  await save.click();
  await expect(page.getByText(filename + " saved privately to your dashboard.")).toBeVisible();
  const original = await downloadBytes(page, page.getByRole("link", { name: "Download PDF" }), filename);
  expect((await PDFDocument.load(original)).getPageCount()).toBe(2);

  expect(uploads).toBe(1);
  await page.getByRole("link", { name: "View dashboard" }).click();
  await expect(page.getByRole("heading", { name: "My private files" })).toBeVisible();
  await expect(page.getByRole("article", { name: filename })).toBeVisible();
  await page.getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Login", exact: true })).toBeVisible();

  const session = await browser.newContext({ baseURL });
  try {
    const returning = await session.newPage();
    const requests: string[] = [];
    let downloads = 0;
    returning.on("download", () => downloads++);
    returning.on("request", request => {
      if (new URL(request.url()).pathname.startsWith("/api/files/")) requests.push(request.url());
    });
    await returning.goto("/login?next=%2Fdashboard");
    await returning.getByLabel("Email address").fill(email);
    await returning.getByLabel("Password", { exact: true }).fill(password);
    await returning.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(returning.getByRole("heading", { name: "My private files" })).toBeVisible();
    const card = returning.getByRole("article", { name: filename });
    const title = card.getByRole("heading", { name: filename });
    const preview = card.getByRole("button", { name: "Preview" });
    const download = card.getByRole("link", { name: "Download " + filename });
    const remove = card.getByRole("button", { name: "Delete " + filename });
    await expect(title).toBeVisible();
    for (const width of [1280, 320]) {
      await returning.setViewportSize({ width, height: 800 });
      const box = (await card.boundingBox())!;
      const heading = (await title.boundingBox())!;
      for (const action of [preview, download, remove]) {
        const bounds = (await action.boundingBox())!;
        expect(bounds.y).toBeGreaterThanOrEqual(heading.y + heading.height);
        expect(bounds.x).toBeGreaterThanOrEqual(box.x);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(box.x + box.width);
        expect(await action.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
    }
    expect(requests).toHaveLength(0);
    await preview.click();
    const dialog = returning.getByRole("dialog", { name: "Private file preview" });
    await expect(dialog.getByLabel("PDF page 1", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Next page" }).click();
    await expect(dialog.getByLabel("PDF page 2", { exact: true })).toBeVisible();
    expect(downloads).toBe(0);
    const fromPreview = await downloadBytes(returning, dialog.getByRole("link", { name: "Download" }), filename);
    expect(fromPreview.equals(original)).toBe(true);
    await dialog.getByRole("button", { name: "Close preview" }).click();
    await expect(dialog).not.toBeVisible();
    const restored = await downloadBytes(returning, download, filename);
    expect(restored.equals(original)).toBe(true);
    returning.once("dialog", prompt => prompt.dismiss());
    await remove.click();
    await expect(card).toBeVisible();
    returning.once("dialog", prompt => prompt.accept());
    await remove.click();
    await expect(returning.getByText(/No saved files yet/)).toBeVisible();
    await returning.reload();
    await expect(returning.getByText(/No saved files yet/)).toBeVisible();
  } finally {
    await session.close();
  }
});

test("merged PDF downloads while the private upload is pending", async ({ page }) => {
  await page.goto("/signup?next=%2Ftools%2Fpdf-merger");
  await page.getByLabel("Full name").fill("Merge Test");
  await page.getByLabel("Email address").fill(`merge-${randomUUID()}@example.com`);
  await page.getByLabel("Password", { exact: true }).fill(randomUUID() + "Aa1!");
  await page.getByRole("button", { name: "Create Account" }).click();
  await page.waitForURL("**/tools/pdf-merger");

  const source = await PDFDocument.create();
  source.addPage();
  const buffer = Buffer.from(await source.save());
  await page.locator('input[type="file"]').setInputFiles(
    ["first.pdf", "second.pdf"].map(name => ({ name, mimeType: "application/pdf", buffer }))
  );

  let resumeUpload!: () => void;
  const pending = new Promise<void>(resolve => { resumeUpload = resolve; });
  await page.route("**/api/files?*", async route => {
    await pending;
    await route.continue();
  });
  await page.getByRole("button", { name: "Merge PDF", exact: true }).click();
  try {
    await expect(page.getByText("Saving toolnest-merged.pdf privately…")).toBeVisible();
    const bytes = await downloadBytes(page, page.getByRole("link", { name: "Download Merged PDF" }), "toolnest-merged.pdf");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  } finally {
    resumeUpload();
  }
  await expect(page.getByText("toolnest-merged.pdf saved privately to your dashboard.")).toBeVisible();
});
