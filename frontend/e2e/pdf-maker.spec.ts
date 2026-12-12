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

test("rotate a photo, inspect the PDF pages and invalidate the old download on edit", async ({ page }) => {
  await page.goto("/tools/pdf-maker");
  await page.getByLabel("Add JPG, PNG or WebP images").setInputFiles(
    ["first.png", "second.png"].map(name => ({
      name, mimeType: "image/png", buffer: makePngBuffer({ width: 160, height: 80 }),
    }))
  );
  const rotate = page.getByRole("button", { name: "Rotate page 1 clockwise" });
  await rotate.click();
  await page.getByRole("button", { name: "Create PDF" }).click();
  const preview = page.getByRole("region", { name: "PDF preview" });
  const canvas = preview.locator("canvas");
  await expect(canvas).toBeVisible();
  await expect(page.getByRole("button", { name: "Save to dashboard" })).toHaveCount(0);
  await expect.poll(() => canvas.evaluate(c => c instanceof HTMLCanvasElement && c.height > c.width)).toBe(true);
  await preview.getByRole("button", { name: "Next page" }).click();
  await expect(preview.getByText("Page 2 of 2")).toBeVisible();
  await expect(canvas).toBeVisible();
  expect(await canvas.evaluate(c => c instanceof HTMLCanvasElement && c.width > c.height)).toBe(true);
  await preview.getByRole("button", { name: "Previous page" }).click();
  await expect(canvas).toBeVisible();
  await preview.getByRole("button", { name: "Zoom in" }).click();
  await expect(preview.getByRole("button", { name: "Fit page" })).toBeVisible();
  const link = page.getByRole("link", { name: "Download PDF" });
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  const pdf = await PDFDocument.load(await readFile((await download.path())!));
  expect(pdf.getPage(0).getHeight()).toBeGreaterThan(pdf.getPage(0).getWidth());
  expect(pdf.getPage(1).getWidth()).toBeGreaterThan(pdf.getPage(1).getHeight());
  await rotate.click();
  await expect(link).toHaveCount(0);
  await expect(preview).toHaveCount(0);
});
