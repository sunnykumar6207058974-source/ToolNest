import { writeTransaction } from "../db/remote.js";
import crypto from "node:crypto";
import express from "express";
import { requireAuth } from "../middleware/auth.js";
import { HttpError } from "../utils/validation.js";
import { deliverInvite } from "./inviteDelivery.js";

const fail = (status, message) => {
  throw new HttpError(status, "PRO_ERROR", message);
};

const hashToken = (value) =>
  crypto.createHash("sha256").update(value).digest("hex");

const trimEnv = (value) => (typeof value === "string" ? value.trim() : "");

export function signatureValid(body, signature, secret) {
  if (
    !secret ||
    typeof signature !== "string" ||
    !/^[a-f0-9]{64}$/i.test(signature)
  ) {
    return false;
  }
  return crypto.timingSafeEqual(
    crypto.createHmac("sha256", secret).update(body).digest(),
    Buffer.from(signature, "hex")
  );
}

export function hasPro(billing) {
  return billing?.status === "active" && billing.current_end > Date.now() / 1000;
}

export function validateAsset(kind, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    fail(400, "Invalid asset.");
  }

  if (kind === "brand") {
    if (
      typeof data.logo !== "string" ||
      data.logo.length > 400000 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(data.logo)
    ) {
      fail(400, "Use a PNG logo smaller than 300 KB.");
    }
    const bytes = Buffer.from(data.logo.split(",")[1], "base64");
    const isPng =
      bytes.length >= 24 &&
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
    if (!isPng || bytes.readUInt32BE(16) > 2048 || bytes.readUInt32BE(20) > 2048) {
      fail(400, "Invalid logo or dimensions exceed 2048 px.");
    }
    return { logo: data.logo };
  }

  if (
    kind !== "recipe" ||
    data.version !== 1 ||
    !Array.isArray(data.sizes) ||
    !data.sizes.length ||
    data.sizes.length > 6
  ) {
    fail(400, "Invalid recipe.");
  }

  const ids = new Set();
  for (const size of data.sizes) {
    const validDims =
      size &&
      /^[a-z0-9-]{1,40}$/.test(size.id) &&
      !ids.has(size.id) &&
      typeof size.label === "string" &&
      size.label.length <= 60 &&
      [size.width, size.height].every(
        (n) => Number.isInteger(n) && n >= 16 && n <= 4096
      ) &&
      size.width * size.height <= 16000000;
    if (!validDims) {
      fail(400, "Invalid output size.");
    }
    ids.add(size.id);
  }

  const validSettings =
    ["contain", "cover"].includes(data.fit) &&
    ["image/jpeg", "image/png", "image/webp"].includes(data.format) &&
    Number.isFinite(data.quality) &&
    data.quality >= 0.3 &&
    data.quality <= 1 &&
    /^#[0-9a-f]{6}$/i.test(data.background) &&
    typeof data.prefix === "string" &&
    data.prefix.length <= 50 &&
    typeof data.watermark === "string" &&
    data.watermark.length <= 80;

  if (!validSettings) {
    fail(400, "Invalid recipe settings.");
  }

  return {
    version: 1,
    sizes: data.sizes.map(({ id, label, width, height }) => ({
      id,
      label,
      width,
      height,
    })),
    fit: data.fit,
    format: data.format,
    quality: data.quality,
    background: data.background,
    prefix: data.prefix,
    watermark: data.watermark,
  };
}

export function createProService(db, env = process.env, transport = fetch) {
  const razorpayKeyId = trimEnv(env.RAZORPAY_KEY_ID);
  const razorpayKeySecret = trimEnv(env.RAZORPAY_KEY_SECRET);
  const razorpayPlanId = trimEnv(env.RAZORPAY_PLAN_ID);
  const razorpayWebhookSecret = trimEnv(env.RAZORPAY_WEBHOOK_SECRET);
  const enabled = Boolean(
    razorpayKeyId && razorpayKeySecret && razorpayPlanId && razorpayWebhookSecret
  );
  const seats = Math.max(1, Math.min(50, Number(env.PRO_WORKSPACE_SEATS) || 5));
  const totalCycles = Number(env.RAZORPAY_TOTAL_COUNT) || 120;
  const periodDays = { daily: 1, weekly: 7, monthly: 30, yearly: 365 };
  let cachedPlan = null;

  async function api(path, body) {
    if (!enabled) {
      fail(503, "Subscriptions are awaiting payment configuration and pricing.");
    }
    const auth = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString(
      "base64"
    );
    const res = await transport(`https://api.razorpay.com/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      fail(502, "Payment provider could not complete this request. Please retry.");
    }
    return res.json();
  }

  async function getPlanPricing() {
    if (cachedPlan && cachedPlan.planId === razorpayPlanId) {
      return cachedPlan;
    }
    const plan = await api(`plans/${encodeURIComponent(razorpayPlanId)}`);
    const amount = plan.item?.amount;
    const currency = plan.item?.currency;
    if (
      !Number.isInteger(amount) ||
      amount <= 0 ||
      typeof currency !== "string" ||
      !/^[A-Z]{3}$/.test(currency)
    ) {
      fail(502, "Configured Razorpay plan pricing is invalid.");
    }
    const period = typeof plan.period === "string" ? plan.period : "monthly";
    const baseDays = periodDays[period] || 30;
    const interval = Math.max(1, Number(plan.interval) || 1);
    const name =
      typeof plan.item?.name === "string" && plan.item.name.trim()
        ? plan.item.name.trim()
        : "Pro Workspace";

    cachedPlan = {
      planId: razorpayPlanId,
      name,
      amount,
      currency,
      period,
      interval,
      durationSeconds: baseDays * interval * 86400,
      testMode: razorpayKeyId.startsWith("rzp_test_"),
      totalCycles,
    };
    return cachedPlan;
  }

  const billing = (id, connection = db) =>
    connection.prepare("SELECT * FROM pro_billing WHERE workspace_id=?").get(id);

  async function access(userId, workspaceId, ownerOnly = false, paidOnly = false) {
    const member = await db
      .prepare("SELECT * FROM pro_members WHERE user_id=? AND workspace_id=?")
      .get(userId, workspaceId);
    if (!member || (ownerOnly && member.role !== "owner")) {
      fail(403, "You do not have permission for this workspace.");
    }
    if (paidOnly && !hasPro(await billing(workspaceId))) {
      fail(402, "An active Pro subscription is required.");
    }
    return member;
  }

  // Serialize provider reconciliation per workspace so overlapping responses
  // cannot overwrite newer subscription state with an earlier fetch.
  const queues = new Map();

  async function sync(workspaceId) {
    const previous = queues.get(workspaceId) || Promise.resolve();
    const task = previous
      .catch(() => {})
      .then(async () => {
        const row = await billing(workspaceId);
        if (!row?.subscription_id) {
          return row;
        }
        const sub = await api(
          `subscriptions/${encodeURIComponent(row.subscription_id)}`
        );
        if (sub.id !== row.subscription_id || sub.plan_id !== razorpayPlanId) {
          fail(502, "Subscription does not match the configured plan.");
        }
        await db.prepare(
          "UPDATE pro_billing SET status=?,current_end=? WHERE workspace_id=? AND subscription_id=?"
        ).run(sub.status, Number(sub.current_end) || 0, workspaceId, sub.id);
        return billing(workspaceId);
      });

    queues.set(workspaceId, task);
    try {
      return await task;
    } finally {
      if (queues.get(workspaceId) === task) {
        queues.delete(workspaceId);
      }
    }
  }

  async function reconcileOrderPayment(orderRow, paymentId) {
    if (typeof paymentId !== "string" || !paymentId) {
      fail(400, "Payment verification failed.");
    }
    let payment = await api(`payments/${encodeURIComponent(paymentId)}`);
    if (
      payment.order_id !== orderRow.id ||
      payment.amount !== orderRow.amount ||
      payment.currency !== orderRow.currency
    ) {
      fail(400, "Payment does not match this checkout order.");
    }
    if (payment.status === "authorized") {
      payment = await api(`payments/${encodeURIComponent(paymentId)}/capture`, {
        amount: orderRow.amount,
        currency: orderRow.currency,
      });
    }
    if (payment.status !== "captured") {
      fail(400, "Payment has not been captured.");
    }

    const pricing = await getPlanPricing().catch(() => null);
    const durationSeconds = pricing?.durationSeconds || 30 * 86400;

    return writeTransaction(db, async (tx) => {
      const latest = await tx
        .prepare("SELECT * FROM pro_orders WHERE id=?")
        .get(orderRow.id);
      if (latest?.status === "paid") {
        return billing(orderRow.workspace_id, tx);
      }
      const used = await tx
        .prepare("SELECT id FROM pro_orders WHERE payment_id=?")
        .get(payment.id);
      if (used) {
        fail(409, "Payment has already been applied.");
      }

      await tx.prepare(
        "UPDATE pro_orders SET status='paid',payment_id=?,paid_at=? WHERE id=?"
      ).run(payment.id, new Date().toISOString(), orderRow.id);

      const currentBilling = await billing(orderRow.workspace_id, tx);
      const baseEnd =
        currentBilling && hasPro(currentBilling)
          ? currentBilling.current_end
          : Math.floor(Date.now() / 1000);

      await tx.prepare(
        "UPDATE pro_billing SET subscription_id=CASE WHEN status IN ('active','authenticated','pending','halted') THEN subscription_id ELSE NULL END,status='active',current_end=?,cancel_scheduled=0 WHERE workspace_id=?"
      ).run(baseEnd + durationSeconds, orderRow.workspace_id);

      return billing(orderRow.workspace_id, tx);
    });
  }

  async function webhook(req, res) {
    if (
      !Buffer.isBuffer(req.body) ||
      !signatureValid(
        req.body,
        req.get("x-razorpay-signature"),
        razorpayWebhookSecret
      )
    ) {
      return res
        .status(400)
        .json({ error: { message: "Invalid webhook signature." } });
    }

    const eventId = req.get("x-razorpay-event-id");
    if (!eventId || eventId.length > 200) {
      return res.status(400).json({ error: { message: "Missing event ID." } });
    }
    if (
      await db.prepare("SELECT id FROM pro_webhook_events WHERE id=?").get(eventId)
    ) {
      return res.json({ ok: true });
    }

    const event = JSON.parse(req.body.toString("utf8"));
    const subId = event.payload?.subscription?.entity?.id;
    const subRow = await db
      .prepare("SELECT workspace_id FROM pro_billing WHERE subscription_id=?")
      .get(subId || "");

    if (subRow) {
      await sync(subRow.workspace_id);
    } else {
      const payEntity = event.payload?.payment?.entity;
      const orderId =
        event.payload?.order?.entity?.id || payEntity?.order_id;
      const orderRow = orderId
        ? await db.prepare("SELECT * FROM pro_orders WHERE id=?").get(orderId)
        : null;

      if (orderRow && orderRow.status !== "paid") {
        let payId = payEntity?.id;
        if (!payId) {
          const list = await api(
            `orders/${encodeURIComponent(orderId)}/payments`
          );
          payId = (list.items || []).find(
            (item) => item.status === "captured" || item.status === "authorized"
          )?.id;
        }
        if (payId) {
          await reconcileOrderPayment(orderRow, payId);
        }
      }
    }

    await db.prepare("INSERT OR IGNORE INTO pro_webhook_events VALUES (?,?)").run(
      eventId,
      new Date().toISOString()
    );
    return res.json({ ok: true });
  }

  async function planInfo(_req, res) {
    if (!enabled) {
      return res.json({ enabled: false, seats, plan: null });
    }
    try {
      const plan = await getPlanPricing();
      return res.json({ enabled: true, seats, plan });
    } catch {
      return res.json({ enabled: true, seats, plan: null });
    }
  }

  const router = express.Router();
  router.use(requireAuth);

  router.get("/workspaces", async (req, res) => {
    const rows = await db
      .prepare(
        "SELECT w.*,m.role,b.subscription_id,b.status,b.current_end,b.cancel_scheduled FROM pro_workspaces w JOIN pro_members m ON m.workspace_id=w.id LEFT JOIN pro_billing b ON b.workspace_id=w.id WHERE m.user_id=?"
      )
      .all(req.user.id);

    res.json({
      enabled,
      seats,
      workspaces: rows.map(({ subscription_id, ...workspace }) => ({
        ...workspace,
        pro: hasPro(workspace),
        hasSubscription: Boolean(subscription_id),
      })),
    });
  });

  router.post("/workspaces", async (req, res) => {
    const existing = await db
      .prepare("SELECT id FROM pro_workspaces WHERE owner_id=?")
      .get(req.user.id);
    if (existing) {
      return res.json(existing);
    }

    const id = crypto.randomUUID();
    await writeTransaction(db, async (tx) => {
      await tx.prepare("INSERT INTO pro_workspaces VALUES (?,?,?)").run(
        id,
        req.user.id,
        `${req.user.name}'s workspace`
      );
      await tx.prepare("INSERT INTO pro_members VALUES (?,?,'owner')").run(
        id,
        req.user.id
      );
      await tx.prepare("INSERT INTO pro_billing(workspace_id) VALUES (?)").run(id);
    });
    return res.status(201).json({ id });
  });

  router.get("/:id/assets", async (req, res) => {
    await access(req.user.id, req.params.id, false, true);
    const assets = (await db
      .prepare("SELECT * FROM pro_assets WHERE workspace_id=? ORDER BY updated_at DESC")
      .all(req.params.id))
      .map((asset) => ({ ...asset, data: JSON.parse(asset.data) }));
    res.json({ assets });
  });

  router.post("/:id/assets", async (req, res) => {
    await access(req.user.id, req.params.id, true, true);
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const { kind, name } = body;
    if (typeof name !== "string" || !name.trim() || name.length > 60) {
      fail(400, "Enter a name up to 60 characters.");
    }
    const data = validateAsset(kind, body.data);
    const count = (await db
      .prepare("SELECT count(*) AS n FROM pro_assets WHERE workspace_id=?")
      .get(req.params.id)).n;
    if (count >= 100) {
      fail(400, "This workspace supports up to 100 assets.");
    }

    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO pro_assets VALUES (?,?,?,?,?,?)").run(
      id,
      req.params.id,
      kind,
      name.trim(),
      JSON.stringify(data),
      new Date().toISOString()
    );
    res.status(201).json({ id });
  });

  router.delete("/:id/assets/:asset", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    await db.prepare("DELETE FROM pro_assets WHERE id=? AND workspace_id=?").run(
      req.params.asset,
      req.params.id
    );
    res.json({ ok: true });
  });

  router.get("/:id/members", async (req, res) => {
    await access(req.user.id, req.params.id);
    const members = await db
      .prepare(
        "SELECT u.id,u.name,u.email,m.role FROM users u JOIN pro_members m ON m.user_id=u.id WHERE m.workspace_id=?"
      )
      .all(req.params.id);
    const invites = await db
      .prepare(
        "SELECT id,email,expires_at FROM pro_invites WHERE workspace_id=? AND accepted_at IS NULL AND expires_at>?"
      )
      .all(req.params.id, Date.now());
    res.json({ members, invites });
  });

  router.post("/:id/invites", async (req, res) => {
    await access(req.user.id, req.params.id, true, true);
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fail(400, "Enter a valid email.");
    }
    const pending = (await db
      .prepare(
        "SELECT count(*) AS n FROM pro_invites WHERE workspace_id=? AND expires_at>? AND accepted_at IS NULL"
      )
      .get(req.params.id, Date.now())).n;
    if (pending >= seats) {
      fail(400, "Revoke an existing invitation first.");
    }

    const token = crypto.randomBytes(32).toString("hex");
    await db.prepare("INSERT INTO pro_invites VALUES (?,?,?,?,?,NULL)").run(
      crypto.randomUUID(),
      req.params.id,
      email,
      hashToken(token),
      Date.now() + 7 * 86400000
    );
    res.status(201).json({
      token,
      ...(await deliverInvite(email, token, env, transport)),
    });
  });

  router.delete("/:id/invites/:invite", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    await db.prepare("DELETE FROM pro_invites WHERE id=? AND workspace_id=?").run(
      req.params.invite,
      req.params.id
    );
    res.json({ ok: true });
  });

  router.post("/accept", async (req, res) => {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    if (!/^[a-f0-9]{64}$/.test(token)) {
      fail(400, "Invalid invitation.");
    }

    const workspaceId = await writeTransaction(db, async (tx) => {
      const invite = await tx
        .prepare("SELECT * FROM pro_invites WHERE token_hash=?")
        .get(hashToken(token));
      if (!invite) {
        fail(
          403,
          "Invitation link is invalid or revoked. Ask the owner for a new link."
        );
      }
      if (invite.email !== req.user.email.trim().toLowerCase()) {
        fail(
          403,
          "Sign in with the email address the owner invited, then reopen this link."
        );
      }
      if (invite.accepted_at) {
        const joined = await tx
          .prepare(
            "SELECT 1 FROM pro_members WHERE workspace_id=? AND user_id=?"
          )
          .get(invite.workspace_id, req.user.id);
        if (!joined) {
          fail(
            403,
            "This invitation was already used. Ask the owner for a new link."
          );
        }
        return invite.workspace_id;
      }
      if (invite.expires_at <= Date.now()) {
        fail(
          403,
          "Invitation expired after seven days. Ask the owner for a new link."
        );
      }
      if (!hasPro(await billing(invite.workspace_id, tx))) {
        fail(402, "The workspace needs an active subscription.");
      }

      const member = await tx
        .prepare("SELECT 1 FROM pro_members WHERE workspace_id=? AND user_id=?")
        .get(invite.workspace_id, req.user.id);
      const count = (await tx
        .prepare("SELECT count(*) AS n FROM pro_members WHERE workspace_id=?")
        .get(invite.workspace_id)).n;
      if (!member && count >= seats) {
        fail(400, "This workspace is full.");
      }

      await tx.prepare("INSERT OR IGNORE INTO pro_members VALUES (?,?,'member')").run(
        invite.workspace_id,
        req.user.id
      );
      await tx.prepare("UPDATE pro_invites SET accepted_at=? WHERE id=?").run(
        Date.now(),
        invite.id
      );
      return invite.workspace_id;
    });
    res.json({ ok: true, workspaceId });
  });

  router.delete("/:id/members/:member", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    await db.prepare(
      "DELETE FROM pro_members WHERE workspace_id=? AND user_id=? AND role='member'"
    ).run(req.params.id, req.params.member);
    res.json({ ok: true });
  });

  // A one-time pass keeps its "active" status after its end date.
  // Only an unexpired pass or an outstanding subscription blocks checkout.
  function blocksCheckout(row) {
    return hasPro(row) || Boolean(row?.subscription_id &&
      ["active", "authenticated", "pending", "halted"].includes(row.status));
  }

  const checkoutLocks = new Set();

  async function withCheckoutLock(workspaceId, fn) {
    if (checkoutLocks.has(workspaceId)) {
      fail(409, "Checkout is already being prepared.");
    }
    checkoutLocks.add(workspaceId);
    try {
      return await fn();
    } finally {
      checkoutLocks.delete(workspaceId);
    }
  }

  router.post("/:id/checkout", async (req, res) => {
    const id = req.params.id;
    await access(req.user.id, id, true);

    const payload = await withCheckoutLock(id, async () => {
      const row = await sync(id);
      if (blocksCheckout(row)) {
        fail(
          409,
          "An existing Pro pass or subscription needs attention. Refresh billing first."
        );
      }

      await getPlanPricing();
      let sub;
      if (row?.subscription_id && row.status === "created") {
        sub = await api(
          `subscriptions/${encodeURIComponent(row.subscription_id)}`
        );
      } else {
        sub = await api("subscriptions", {
          plan_id: razorpayPlanId,
          total_count: totalCycles,
          quantity: 1,
          customer_notify: 0,
          notes: { workspace_id: id },
        });
        await db.prepare(
          "UPDATE pro_billing SET subscription_id=?,status=?,current_end=0,cancel_scheduled=0 WHERE workspace_id=?"
        ).run(sub.id, sub.status, id);
      }

      return { key: razorpayKeyId, subscriptionId: sub.id };
    });

    res.json(payload);
  });

  router.post("/:id/order-checkout", async (req, res) => {
    const id = req.params.id;
    await access(req.user.id, id, true);

    const payload = await withCheckoutLock(id, async () => {
      const row = await sync(id);
      if (blocksCheckout(row)) {
        fail(
          409,
          "An existing Pro plan or subscription needs attention. Refresh billing or cancel it first."
        );
      }

      const pricing = await getPlanPricing();
      const existing = await db
        .prepare(
          "SELECT * FROM pro_orders WHERE workspace_id=? AND status='created' AND amount=? AND currency=? ORDER BY created_at DESC LIMIT 1"
        )
        .get(id, pricing.amount, pricing.currency);

      if (existing) {
        const remote = await api(`orders/${encodeURIComponent(existing.id)}`);
        if (remote.status === "paid") {
          const list = await api(
            `orders/${encodeURIComponent(existing.id)}/payments`
          );
          const paid = (list.items || []).find(
            (item) => item.status === "captured" || item.status === "authorized"
          );
          if (paid) {
            await reconcileOrderPayment(existing, paid.id);
          }
          fail(
            409,
            "Your previous payment is already completed. Refresh billing status."
          );
        }
        return {
          key: razorpayKeyId,
          orderId: existing.id,
          amount: existing.amount,
          currency: existing.currency,
        };
      }

      const receipt = `tn_${id.replace(/-/g, "").slice(0, 26)}_${Date.now().toString(36)}`.slice(
        0,
        40
      );
      const order = await api("orders", {
        amount: pricing.amount,
        currency: pricing.currency,
        receipt,
        notes: { workspace_id: id, kind: "pro_pass" },
      });
      await db.prepare(
        "INSERT INTO pro_orders(id,workspace_id,amount,currency,status,created_at) VALUES (?,?,?,?,'created',?)"
      ).run(
        order.id,
        id,
        pricing.amount,
        pricing.currency,
        new Date().toISOString()
      );

      return {
        key: razorpayKeyId,
        orderId: order.id,
        amount: pricing.amount,
        currency: pricing.currency,
      };
    });

    res.json(payload);
  });

  router.post("/:id/verify", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    const row = await billing(req.params.id);
    const {
      razorpay_payment_id,
      razorpay_subscription_id,
      razorpay_signature,
    } = req.body || {};

    if (
      !row?.subscription_id ||
      razorpay_subscription_id !== row.subscription_id ||
      !signatureValid(
        `${razorpay_payment_id}|${row.subscription_id}`,
        razorpay_signature,
        razorpayKeySecret
      )
    ) {
      fail(400, "Payment verification failed.");
    }
    res.json({ billing: await sync(req.params.id) });
  });

  router.post("/:id/verify-order", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.body || {};
    if (
      typeof razorpay_order_id !== "string" ||
      typeof razorpay_payment_id !== "string" ||
      !razorpay_payment_id
    ) {
      fail(400, "Payment verification failed.");
    }
    const orderRow = await db
      .prepare("SELECT * FROM pro_orders WHERE id=? AND workspace_id=?")
      .get(razorpay_order_id, req.params.id);
    if (
      !orderRow ||
      !signatureValid(
        `${orderRow.id}|${razorpay_payment_id}`,
        razorpay_signature,
        razorpayKeySecret
      )
    ) {
      fail(400, "Payment verification failed.");
    }
    res.json({
      billing: await reconcileOrderPayment(orderRow, razorpay_payment_id),
    });
  });

  router.post("/:id/sync", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    res.json({ billing: await sync(req.params.id) });
  });

  router.post("/:id/cancel", async (req, res) => {
    await access(req.user.id, req.params.id, true);
    const row = await billing(req.params.id);
    if (!row?.subscription_id) {
      fail(400, "No subscription to cancel.");
    }
    if (!row.cancel_scheduled) {
      await api(
        `subscriptions/${encodeURIComponent(row.subscription_id)}/cancel`,
        {
          cancel_at_cycle_end: row.status === "active" ? 1 : 0,
        }
      );
      await db.prepare(
        "UPDATE pro_billing SET cancel_scheduled=1 WHERE workspace_id=?"
      ).run(req.params.id);
    }
    res.json({ billing: await sync(req.params.id) });
  });

  return { router, webhook, access, sync, planInfo, enabled };
}
