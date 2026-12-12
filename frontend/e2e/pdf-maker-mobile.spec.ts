import { devices, expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";

test.use({ ...devices["Pixel 7"] });

test.describe("PDF Maker on mobile", () => {
  test("downloads all 21 large JPG scans when createImageBitmap is unavailable", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      Object.defineProperty(window, "createImageBitmap", { value: undefined });
    });
    await page.goto("/tools/pdf-maker");

    // Generate a 12-megapixel document photo without committing a large binary fixture.
    const jpegBase64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 3024;
      canvas.height = 4032;
      try {
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Could not create the JPG fixture canvas.");
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#151515";
        context.font = "70px sans-serif";
        for (let y = 120; y < 3900; y += 100) {
          context.fillText("ToolNest photo scan test " + y, 100, y);
        }
        return canvas.toDataURL("image/jpeg", 0.95).split(",")[1];
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    });
    const jpeg = Buffer.from(jpegBase64, "base64");
    expect(jpeg.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    await page.getByLabel("Add JPG, PNG or WebP images").setInputFiles(
      Array.from({ length: 21 }, (_, index) => ({
        name: `phone-scan-${index + 1}.jpg`,
        mimeType: "image/jpeg",
        buffer: jpeg,
      }))
    );
    await expect(page.locator("ol > li")).toHaveCount(21);
    await page.getByLabel("PDF filename").fill("mobile-21-scans.pdf");
    await page.getByRole("button", { name: "Create PDF", exact: true }).click();
    const downloadLink = page.getByRole("link", { name: "Download PDF", exact: true });
    await expect(downloadLink).toBeVisible({ timeout: 90_000 });
    await expect(page.getByRole("alert").filter({ hasText: /Could not|Choose a valid/i })).toHaveCount(0);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      downloadLink.click(),
    ]);
    expect(download.suggestedFilename()).toBe("mobile-21-scans.pdf");
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error("PDF download did not finish.");
    const pdf = await PDFDocument.load(await readFile(downloadPath));
    expect(pdf.getPageCount()).toBe(21);
    for (const pdfPage of pdf.getPages()) {
      expect(pdfPage.getWidth()).toBeCloseTo(595.28, 1);
      expect(pdfPage.getHeight()).toBeCloseTo(841.89, 1);
    }
  });
});
