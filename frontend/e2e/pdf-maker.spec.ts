import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { makePngBuffer } from "./fixtures";

test("PDF Maker exports photos in the selected order with matching page orientations", async ({ page }) => {
  await page.goto("/tools/pdf-maker");
  await expect(page.getByRole("button", { name: "Create PDF" })).toBeDisabled();
  await page.getByLabel("Add JPG, PNG or WebP images").setInputFiles([
    { name: "portrait.png", mimeType: "image/png", buffer: makePngBuffer({ width: 12, height: 24 }) },
    { name: "landscape.png", mimeType: "image/png", buffer: makePngBuffer({ width: 32, height: 16 }) },
  ]);
  await page.getByRole("button", { name: "Move page 2 up" }).click();
  await page.getByLabel("PDF filename").fill("scans");
  await page.getByRole("button", { name: "Create PDF" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.getByRole("link", { name: "Download PDF" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("scans.pdf");
  const pdf = await PDFDocument.load(await readFile((await download.path())!));
  expect(pdf.getPageCount()).toBe(2);
  const [first, second] = pdf.getPages();
  expect(first.getWidth()).toBeGreaterThan(first.getHeight());
  expect(second.getWidth()).toBeLessThan(second.getHeight());
  await page.getByRole("button", { name: "Remove page 1" }).click();
  await expect(page.getByRole("link", { name: "Download PDF" })).toHaveCount(0);
});


test("PDF Maker creates a multi-photo PDF when createImageBitmap is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "createImageBitmap", { value: undefined });
  });
  await page.goto("/tools/pdf-maker");
  await page.getByLabel("Add JPG, PNG or WebP images").setInputFiles(
    Array.from({ length: 21 }, (_, index) => ({
      name: `scan-${index + 1}.png`,
      mimeType: "image/png",
      buffer: makePngBuffer({ width: 180, height: 240 }),
    }))
  );
  await page.getByRole("button", { name: "Create PDF" }).click();
  await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download PDF" }).click(),
  ]);
  const pdf = await PDFDocument.load(await readFile((await download.path())!));
  expect(pdf.getPageCount()).toBe(21);
});
