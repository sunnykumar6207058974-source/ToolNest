import { expect, test } from "@playwright/test";
import { makePngBuffer } from "./fixtures";
import { capturedEvent, deliver, openCheckout } from "./pro-checkout";

test.beforeEach(async ({ page }) => {
  await deliver(page, capturedEvent(await openCheckout(page)));
  await page.reload();
  await expect(page.getByText(/^Pro active ·/)).toBeVisible();
});

test("choosing a logo shows its filename and preview; uploading confirms and persists it", async ({ page }) => {
  const upload = page.getByRole("button", { name: "Upload logo kit" });
  const preview = page.getByRole("img", { name: "Selected logo preview" });
  const fileName = "studio-mark.png";
  await page.getByLabel("Logo file").setInputFiles({
    name: fileName, mimeType: "image/png", buffer: makePngBuffer({ width: 43, height: 29 }),
  });
  await expect(page.getByRole("status").filter({ hasText: fileName })).toBeVisible();
  await expect(preview).toBeVisible();
  await expect(preview).toHaveJSProperty("naturalWidth", 43);
  await expect(preview).toHaveJSProperty("naturalHeight", 29);
  const name = page.getByLabel("Asset name");
  await expect(name).toHaveValue("studio-mark");
  await expect(upload).toBeDisabled();
  await page.getByRole("checkbox", { name: /share it with all workspace members/ }).check();
  await expect(upload).toBeEnabled();
  await name.fill("Studio mark");
  await upload.click();
  await expect(page.getByRole("status").filter({ hasText: /Studio mark uploaded/i })).toBeVisible();
  await expect(preview).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Studio mark · brand", { exact: true })).toBeVisible();
});

test("workspace button highlights on hover and shows an outline during keyboard navigation", async ({ page }) => {
  const button = page.getByRole("button", { name: "Refresh billing" });
  await page.mouse.move(0, 0);
  const background = await button.evaluate(el => getComputedStyle(el).backgroundColor);
  await button.hover();
  await expect(button).not.toHaveCSS("background-color", background);
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS("background-color", background);

  // Start from the workspace selector. Disabled purchase controls are skipped by Tab.
  await page.getByRole("button", { name: "UPI Test's workspace", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  expect(await button.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth))).toBeGreaterThanOrEqual(2);
  await expect(button).not.toHaveCSS("outline-color", "rgba(0, 0, 0, 0)");
});

test("large logos are automatically resized for a shared workspace upload", async ({ page }) => {
  // Random pixels keep both the source and the first PNG conversion above the old limits.
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1536;
    const context = canvas.getContext("2d")!;
    const pixels = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 65536) {
      crypto.getRandomValues(pixels.data.subarray(i, i + 65536));
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const buffer = Buffer.from(encoded, "base64");
  expect(buffer.length).toBeGreaterThan(5 * 1024 * 1024);
  await page.getByLabel("Asset name").fill("Large logo");
  await page.getByLabel("Logo file").setInputFiles({ name: "large.png", mimeType: "image/png", buffer });
  const preview = page.getByRole("img", { name: "Selected logo preview" });
  await expect(preview).toBeVisible();
  const width = await preview.evaluate((img: HTMLImageElement) => img.naturalWidth);
  expect(width).toBeGreaterThan(0);
  expect(width).toBeLessThan(1024);
  await expect(page.getByLabel("Asset name")).toHaveValue("Large logo");
  await page.getByRole("checkbox", { name: /share it with all workspace members/ }).check();
  await page.getByRole("button", { name: "Upload logo kit" }).click();
  await expect(page.getByText("Large logo uploaded to the shared workspace.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Large logo · brand")).toBeVisible();
});
