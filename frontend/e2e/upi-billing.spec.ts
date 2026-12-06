import { expect, test, type Page } from "@playwright/test";
import { openCheckout, capturedEvent, deliver } from "./pro-checkout";

async function workspace(page: Page) {
  const response = await page.request.get("/api/pro/workspaces");
  expect(response.status()).toBe(200);
  const { workspaces } = await response.json();
  expect(workspaces).toHaveLength(1);
  return workspaces[0];
}

test("closing an unpaid UPI checkout keeps the workspace Free", async ({ page }) => {
  const orderId = await openCheckout(page);
  await page.getByRole("button", { name: "Close checkout" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/^Free workspace ·/)).toBeVisible();
  const current = await workspace(page);
  expect(current).toMatchObject({ pro: false, current_end: 0, status: "none" });
  expect((await page.request.get("/api/pro/" + current.id + "/assets")).status()).toBe(402);
  const retry = page.waitForResponse(r => r.url().endsWith("/order-checkout"));
  await page.getByRole("button", { name: /Pay once/ }).click();
  expect((await (await retry).json()).orderId).toBe(orderId);
});

test("signed captured UPI payment unlocks a 30-day Pro pass", async ({ page }) => {
  const event = capturedEvent(await openCheckout(page));
  const start = Math.floor(Date.now() / 1000);
  await deliver(page, event);
  const end = Math.floor(Date.now() / 1000);
  await page.reload();
  await expect(page.getByText(/^Pro active ·/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Shared recipes & logo kits" })).toBeVisible();
  const current = await workspace(page);
  expect(current).toMatchObject({ pro: true, status: "active" });
  const duration = 30 * 86400;
  expect(current.current_end).toBeGreaterThanOrEqual(start + duration);
  expect(current.current_end).toBeLessThanOrEqual(end + duration);
  expect((await page.request.get("/api/pro/" + current.id + "/assets")).status()).toBe(200);
});

test("duplicate captured UPI webhook preserves the exact expiry", async ({ page }) => {
  const event = capturedEvent(await openCheckout(page));
  await deliver(page, event);
  const first = await workspace(page);
  expect(first.pro).toBe(true);
  expect(first.current_end).toBeGreaterThan(0);
  // Deliver in a later second so resetting expiry from the time of replay is observable.
  const firstSecond = Math.floor(Date.now() / 1000);
  await expect.poll(() => Math.floor(Date.now() / 1000)).toBeGreaterThan(firstSecond);
  await deliver(page, event);
  expect(await workspace(page)).toMatchObject({ pro: true, current_end: first.current_end });
});
