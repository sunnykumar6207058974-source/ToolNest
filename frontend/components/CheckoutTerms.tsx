import Link from "next/link";
import { formatBillingInterval, formatCurrencyAmount, type ProPlanDetails } from "@/lib/api";

export function CheckoutTerms({ plan }: { plan: ProPlanDetails }) {
  const days = plan.durationSeconds / 86400;
  const amount = formatCurrencyAmount(plan.amount, plan.currency);
  const interval = formatBillingInterval(plan.period, plan.interval);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink-secondary">
      {plan.testMode && (
        <p className="rounded-lg border border-terracotta/50 bg-background p-3 font-medium text-brown">
          Razorpay Test Mode. Payments are simulated. No money will be charged.
        </p>
      )}
      <p>
        Pay {amount} once for {days} {days === 1 ? "day" : "days"} without renewal, or subscribe
        for {amount} every {interval}{plan.totalCycles ? " for up to " + plan.totalCycles + " payments" : ""}.
        Cancel renewal in your Pro workspace.
      </p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm underline underline-offset-4">
        <Link href="/terms">Terms</Link>
        <Link href="/refund-policy">Refunds and cancellation</Link>
        <Link href="/shipping-policy">Digital delivery</Link>
        <Link href="/contact">Contact us</Link>
      </p>
    </div>
  );
}
