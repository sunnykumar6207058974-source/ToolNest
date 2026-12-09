import fs from "node:fs";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../.env", import.meta.url));
if (!fs.existsSync(envFile)) {
  console.error("Create backend/.env first.");
  process.exit(1);
}

process.loadEnvFile(envFile);
const env = process.env;
const required = [
  "RAZORPAY_KEY_ID",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_PLAN_ID",
  "RAZORPAY_WEBHOOK_SECRET",
];
const missing = required.filter((name) => !env[name]?.trim());
if (missing.length) {
  console.error(`Missing values: ${missing.join(", ")}`);
  process.exit(1);
}
if (!env.RAZORPAY_KEY_ID.startsWith("rzp_test_")) {
  console.error("Stopped: this check requires a Razorpay TEST key.");
  process.exit(1);
}
if (!/^plan_[A-Za-z0-9]+$/.test(env.RAZORPAY_PLAN_ID.trim())) {
  console.error("Plan ID must start with plan_.");
  process.exit(1);
}

try {
  const auth = Buffer.from(
    `${env.RAZORPAY_KEY_ID.trim()}:${env.RAZORPAY_KEY_SECRET.trim()}`
  ).toString("base64");
  const response = await fetch(
    `https://api.razorpay.com/v1/plans/${encodeURIComponent(env.RAZORPAY_PLAN_ID.trim())}`,
    {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!response.ok) {
    console.error(
      `Plan lookup failed (HTTP ${response.status}). Check test keys and that the plan was created in test mode.`
    );
    process.exit(1);
  }
  const plan = await response.json();
  console.log(
    JSON.stringify(
      {
        testMode: true,
        planName: plan.item?.name,
        currency: plan.item?.currency,
        amountInSmallestCurrencyUnit: plan.item?.amount,
        period: plan.period,
        interval: plan.interval,
        cycles: env.RAZORPAY_TOTAL_COUNT || 120,
      },
      null,
      2
    )
  );
  console.log(
    "Test API access and plan lookup succeeded. No subscription or payment was created. Webhook delivery still needs a checkout test."
  );
} catch {
  console.error("Could not reach Razorpay. Check your network and retry.");
  process.exitCode = 1;
}
