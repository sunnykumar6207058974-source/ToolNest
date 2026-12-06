import { createHmac, randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export async function openCheckout(page: Page) {
  const csrf = await (await page.request.get("/api/auth/csrf")).json();
  const registration = await page.request.post("/api/auth/register", {
    headers: { "x-csrf-token": csrf.csrfToken },
    data: { name: "UPI Test", email: randomUUID() + "@example.test", password: "Billing-test-123!" },
  });
  expect(registration.status()).toBe(201);
  await page.goto("/pro");
  await page.getByRole("button", { name: "Create my workspace" }).click();
  await expect(page.getByText(/^Free workspace ·/)).toBeVisible();

  // Replace only the hosted checkout script. ToolNest creates the order through its real API.
  await page.route("https://checkout.razorpay.com/v1/checkout.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.Razorpay = class {
      constructor(options) { this.options = options; }
      open() {
        if (!this.options.method.upi || !this.options.order_id) throw Error("Missing UPI checkout order");
        const dialog = document.createElement("dialog");
        dialog.innerHTML = '<p>Test UPI QR</p><button>Close checkout</button>';
        dialog.querySelector("button").onclick = () => {
          dialog.close();
          this.options.modal?.ondismiss?.();
        };
        document.body.append(dialog);
        dialog.showModal();
      }
    }`,
  }));
  const response = page.waitForResponse(r => r.url().endsWith("/order-checkout"));
  await page.getByRole("button", { name: /Pay once/ }).click();
  const order = await response;
  expect(order.status()).toBe(200);
  const { orderId, amount, currency } = await order.json();
  expect(amount).toBe(10000);
  expect(currency).toBe("INR");
  await expect(page.getByText("Test UPI QR")).toBeVisible();
  return orderId as string;
}

export function capturedEvent(orderId: string) {
  const data = JSON.stringify({ event: "payment.captured", payload: {
    payment: { entity: { id: "pay_" + orderId, order_id: orderId, method: "upi",
      amount: 10000, currency: "INR", status: "captured" } },
  } });
  return { data, headers: {
    "content-type": "application/json",
    "x-razorpay-event-id": randomUUID(),
    "x-razorpay-signature": createHmac("sha256", "e2e-webhook-secret").update(data).digest("hex"),
  } };
}

export async function deliver(page: Page, event: ReturnType<typeof capturedEvent>) {
  const result = await page.request.post("/api/billing/razorpay/webhook", event);
  expect(result.status()).toBe(200);
  expect(await result.json()).toEqual({ ok: true });
}
