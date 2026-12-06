// Only imported by the disposable E2E backend. No provider requests leave this process.
import { randomUUID } from "node:crypto";

export function installMockRazorpay() {
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: "rzp_test_e2e",
    RAZORPAY_KEY_SECRET: "e2e-key-secret",
    RAZORPAY_PLAN_ID: "plan_e2e_monthly",
    RAZORPAY_WEBHOOK_SECRET: "e2e-webhook-secret",
  });

  const orders = new Map();
  globalThis.fetch = async (url, options = {}) => {
    const { origin, pathname } = new URL(url);
    if (origin !== "https://api.razorpay.com") throw new Error("Unexpected E2E provider host");
    const method = options.method || "GET";
    if (method === "GET" && pathname === "/v1/plans/plan_e2e_monthly") {
      return Response.json({ period: "monthly", interval: 1, item: { amount: 10000, currency: "INR" } });
    }
    if (method === "POST" && pathname === "/v1/orders") {
      const { amount, currency } = JSON.parse(options.body);
      const order = { id: "order_" + randomUUID(), amount, currency, status: "created" };
      orders.set(order.id, order);
      return Response.json(order);
    }
    const [, , resource, id] = pathname.split("/");
    if (method === "GET" && resource === "orders" && orders.has(id)) {
      return Response.json(orders.get(id));
    }
    if (method === "GET" && resource === "payments" && id?.startsWith("pay_")) {
      const order = orders.get(id.slice(4));
      if (order) return Response.json({
        id, order_id: order.id, amount: order.amount, currency: order.currency,
        status: "captured", method: "upi",
      });
    }
    throw new Error("Unexpected E2E Razorpay request: " + method + " " + pathname);
  };
}
