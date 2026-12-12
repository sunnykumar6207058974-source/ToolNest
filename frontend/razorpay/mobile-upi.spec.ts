import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const price = { amount: 10_000, currency: "INR" };
const passSeconds = 30 * 86_400;

async function workspaces(page: Page) {
  const response = await page.request.get("/api/pro/workspaces");
  expect(response.status()).toBe(200);
  return (await response.json()).workspaces;
}

async function payByTestUpi(page: Page, workspaceId: string) {
  const path = "/api/pro/" + workspaceId;
  await expect(page.getByText(/Razorpay Test Mode/)).toBeVisible();
  const [checkout] = await Promise.all([
    page.waitForResponse(path + "/order-checkout"),
    page.getByRole("button", { name: /^Pay once .*UPI/ }).click(),
  ]);
  expect(checkout.status()).toBe(200);
  const order = await checkout.json();
  expect(order).toMatchObject({ ...price, orderId: expect.stringMatching(/^order_/) });
  expect(order.key.startsWith("rzp_test_"), "Refusing a non-test checkout").toBe(true);

  // A desktop checkout can be QR-only. Do not fall back to a different payment method.
  const frame = page.frameLocator('iframe[src^="https://api.razorpay.com/v1/checkout/"]');
  const next = frame.getByRole("button", { name: "Continue", exact: true });
  await frame.getByPlaceholder(/mobile number/i).fill("9000090000");
  await next.click();
  await frame.getByRole("button", { name: /Apps & UPI ID/i }).click();
  const upi = frame.getByRole("textbox", { name: /UPI ID/i })
    .or(frame.getByPlaceholder(/example@/i));
  await upi.fill("success@razorpay");
  await expect(upi).toHaveValue("success@razorpay");

  const start = Math.floor(Date.now() / 1000);
  const [verified] = await Promise.all([
    page.waitForResponse(path + "/verify-order", { timeout: 60_000 }),
    next.click(),
  ]);
  const end = Math.floor(Date.now() / 1000);
  expect(verified.status()).toBe(200);
  const callback = verified.request().postDataJSON();
  expect(callback.razorpay_order_id).toBe(order.orderId);
  expect(callback.razorpay_payment_id).toMatch(/^pay_/);
  const { billing } = await verified.json();
  expect(billing).toMatchObject({ workspace_id: workspaceId, status: "active", subscription_id: null });
  // The webhook may activate Pro a few seconds before the checkout callback arrives.
  expect(billing.current_end).toBeGreaterThanOrEqual(start + passSeconds);
  expect(billing.current_end).toBeLessThanOrEqual(end + passSeconds);
  return billing.current_end;
}

test("mobile success@razorpay unlocks a one-time 30-day Pro pass", async ({ page, baseURL }) => {
  const plan = await page.request.get("/api/pro/plan");
  expect(plan.status()).toBe(200);
  expect(await plan.json()).toMatchObject({
    enabled: true, plan: { ...price, testMode: true, durationSeconds: passSeconds },
  });

  // Never use a saved login or fall back to an existing account.
  const email = "qa-mobile-upi-" + randomUUID() + "@example.test";
  const csrf = await page.request.get("/api/auth/csrf");
  const registration = await page.request.post("/api/auth/register", {
    headers: { origin: baseURL!, "x-csrf-token": (await csrf.json()).csrfToken },
    data: { name: "Mobile UPI QA", email, password: "Aa1!" + randomUUID() },
  });
  expect(registration.status()).toBe(201);
  const { user, csrfToken } = await registration.json();
  try {
    expect(user.email).toBe(email);
    expect(await workspaces(page)).toEqual([]);
    await page.goto("/pro");
    const [created] = await Promise.all([
      page.waitForResponse(r => r.url() === baseURL + "/api/pro/workspaces" && r.request().method() === "POST"),
      page.getByRole("button", { name: "Create my workspace" }).click(),
    ]);
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    await expect(page.getByText(/^Free workspace ·/)).toBeVisible();
    const owner = { id, owner_id: user.id, role: "owner", hasSubscription: false };
    expect(await workspaces(page)).toMatchObject([
      { ...owner, pro: false, status: "none", current_end: 0 },
    ]);
    const assets = "/api/pro/" + id + "/assets";
    expect((await page.request.get(assets)).status()).toBe(402);

    const expiry = await payByTestUpi(page, id);
    await expect(page.getByText(/Payment verified\. Pro Workspace is now active/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/^Pro active · owner · Billing: active/)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Shared recipes & logo kits" })).toBeVisible();
    expect(await workspaces(page)).toMatchObject([
      { ...owner, pro: true, status: "active", current_end: expiry },
    ]);
    expect((await page.request.get(assets)).status()).toBe(200);
  } finally {
    const logout = await page.request.post("/api/auth/logout", {
      headers: { origin: baseURL!, "x-csrf-token": csrfToken },
    });
    expect(logout.status()).toBe(200);
  }
});
