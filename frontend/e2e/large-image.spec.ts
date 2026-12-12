import { devices, expect, test, type Download } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { makePngBuffer } from "./fixtures";

test.use({ ...devices["Pixel 7"] });

async function downloadedBytes(download: Download) {
  const path = await download.path();
  if (!path) throw new Error("Download did not finish.");
  return readFile(path);
}

for (const [width, height, minimumMB] of [[1800, 1200, 5], [2400, 1800, 10]]) {
  test(`mobile resizer reduces a photo over ${minimumMB} MB to 100 KB`, async ({ page }) => {
    test.setTimeout(120_000);
    // Real image content, not an artificially inflated file.size property.
    const original = makePngBuffer({ width, height, noisy: true });
    expect(original.byteLength).toBeGreaterThan(minimumMB * 1024 * 1024);
    await page.addInitScript(() => {
      Object.defineProperty(window, "createImageBitmap", { value: undefined });
    });
    await page.goto("/tools/image-resizer");
    await page.getByLabel("Browse image files to resize").setInputFiles({
      name: `large-${minimumMB}mb.png`, mimeType: "image/png", buffer: original,
    });
    await expect(page.getByText(`large-${minimumMB}mb.png`, { exact: true })).toBeVisible();
    await page.locator("#resize-width-input").fill("1600");
    await page.getByRole("radio", { name: /JPEG/ }).check();
    await page.getByLabel("Limit output file size").check();
    await page.getByLabel("Maximum output size").fill("0");
    await expect(page.getByRole("button", { name: "Resize Image", exact: true })).toBeDisabled();
    await page.getByLabel("Maximum output size").fill("100");
    await page.getByRole("button", { name: "Resize Image", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "File size limit met:" })).toBeVisible();
    const link = page.getByRole("link", { name: "Download Resized Image", exact: true }).first();
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    const bytes = await downloadedBytes(download);
    expect(bytes.byteLength).toBeGreaterThan(0);
    expect(bytes.byteLength).toBeLessThanOrEqual(100 * 1024);
    expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(download.suggestedFilename()).toMatch(/\.jpg$/);
    const dimensions = await page.evaluate(async base64 => {
      const img = new Image();
      img.src = "data:image/jpeg;base64," + base64;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    }, bytes.toString("base64"));
    expect(dimensions.width).toBeLessThanOrEqual(1600);
    expect(dimensions.width).toBeGreaterThan(0);
    expect(dimensions.width / dimensions.height).toBeCloseTo(width / height, 2);

    // Changing the unit invalidates the old download and applies the new byte limit.
    await page.getByRole("combobox", { name: "Size unit", exact: true }).selectOption("MB");
    await page.getByLabel("Maximum output size").fill("0.05");
    await expect(link).toHaveCount(0);
    await page.getByRole("button", { name: "Resize Image", exact: true }).click();
    await expect(link).toBeVisible();
    const [smaller] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect((await downloadedBytes(smaller)).byteLength).toBeLessThanOrEqual(Math.round(0.05 * 1024 * 1024));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("mobile PDF Maker combines large PNG and JPG with WebP, and recovers from an unreadable photo", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/tools/pdf-maker");
  const png = makePngBuffer({ width: 2400, height: 1800, noisy: true });
  expect(png.byteLength).toBeGreaterThan(10 * 1024 * 1024);
  const converted = await page.evaluate(async base64 => {
    const img = new Image();
    img.src = "data:image/png;base64," + base64;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    try {
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      const jpg = canvas.toDataURL("image/jpeg", 1).split(",")[1];
      canvas.width = 120;
      canvas.height = 160;
      canvas.getContext("2d")!.drawImage(img, 0, 0, 120, 160);
      return { jpg, webp: canvas.toDataURL("image/webp").split(",")[1] };
    } finally { canvas.width = 0; canvas.height = 0; }
  }, png.toString("base64"));
  const jpg = Buffer.from(converted.jpg, "base64");
  expect(jpg.byteLength).toBeGreaterThan(5 * 1024 * 1024);
  const picker = page.getByLabel("Add JPG, PNG or WebP images");
  await picker.setInputFiles([
    { name: "large.png", mimeType: "image/png", buffer: png },
    { name: "large.jpg", mimeType: "image/jpeg", buffer: jpg },
    { name: "portrait.webp", mimeType: "image/webp", buffer: Buffer.from(converted.webp, "base64") },
  ]);
  await page.getByRole("button", { name: "Create PDF", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "PDF ready: 3 pages." })).toBeVisible();
  const downloadLink = page.getByRole("link", { name: "Download PDF", exact: true });
  const [download] = await Promise.all([page.waitForEvent("download"), downloadLink.click()]);
  const pdf = await PDFDocument.load(await downloadedBytes(download));
  expect(pdf.getPageCount()).toBe(3);
  expect(pdf.getPage(0).getWidth()).toBeGreaterThan(pdf.getPage(0).getHeight());
  expect(pdf.getPage(1).getWidth()).toBeGreaterThan(pdf.getPage(1).getHeight());
  expect(pdf.getPage(2).getWidth()).toBeLessThan(pdf.getPage(2).getHeight());

  await picker.setInputFiles({ name: "damaged.jpg", mimeType: "image/jpeg", buffer: Buffer.from("broken image") });
  await expect(downloadLink).toHaveCount(0);
  await page.getByRole("button", { name: "Create PDF", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not read damaged.jpg" })).toBeVisible();
  await expect(downloadLink).toHaveCount(0);
  await page.getByRole("button", { name: "Remove page 4", exact: true }).click();
  await page.getByRole("button", { name: "Create PDF", exact: true }).click();
  await expect(downloadLink).toBeVisible();
});
