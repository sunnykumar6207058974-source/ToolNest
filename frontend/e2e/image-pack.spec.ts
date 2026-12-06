import fs from "node:fs";
import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { makePngBuffer } from "./fixtures";

for (const fallback of [false, true]) {
  test(`Image packs produce real PNG outputs and reports (${fallback ? "Canvas fallback" : "default encoder"})`, async ({ page }) => {
    if (fallback) await page.addInitScript(() => { Object.defineProperty(window, "OffscreenCanvas", { value: undefined }); });
    await page.goto("/tools/image-pack");
    await page.getByLabel("Choose images for your pack").setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: makePngBuffer({ width: 900, height: 600, transparentBorder: true }) });
    await page.getByRole("radio", { name: "PNG", exact: true }).check();
    await page.getByLabel("Filename prefix (optional)").fill("launch");
    await page.getByLabel("Text watermark (optional)").fill("Studio");
    await page.getByRole("button", { name: "Generate image pack" }).click();
    await expect(page.getByRole("heading", { name: "Your pack is ready" })).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download image pack ZIP" }).click();
    const downloaded = await downloadPromise;
    const zip = await JSZip.loadAsync(fs.readFileSync((await downloaded.path())!));
    for (const [name, side] of [["product/launch-01-sample-1200x1200.png", 1200], ["thumbnail/launch-01-sample-600x600.png", 600]] as const) {
      const png = await zip.file(name)!.async("nodebuffer");
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect(png.readUInt32BE(16)).toBe(side);
      expect(png.readUInt32BE(20)).toBe(side);
    }
    expect(await zip.file("export-report.csv")!.async("string")).toContain('"sample.png"');
    await page.getByLabel("Recipe name").fill("Launch recipe");
    await page.getByRole("button", { name: "Save recipe", exact: true }).click();
    await page.reload();
    await page.getByRole("button", { name: "Launch recipe", exact: true }).click();
    await expect(page.getByLabel("Filename prefix (optional)")).toHaveValue("launch");
    await expect(page.getByLabel("Text watermark (optional)")).toHaveValue("Studio");
    await expect(page.getByRole("radio", { name: "PNG", exact: true })).toBeChecked();
    await expect(page.getByRole("button", { name: "Generate image pack" })).toBeDisabled();
  });
}

test("Pro interest form saves a real submission and new routes fit mobile", async ({ page }) => {
  await page.goto("/pricing#early-access");
  await page.getByLabel("Email address", { exact: true }).fill(`pack-${Date.now()}@example.test`);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Register interest in Pro" }).click();
  await expect(page.getByRole("heading", { name: "Your interest is registered." })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/workflows", "/tools/image-pack", "/pricing", "/privacy"]) {
    await page.goto(route);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
