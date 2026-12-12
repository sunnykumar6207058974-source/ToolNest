"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckoutTerms } from "./CheckoutTerms";
import { Check, Clock, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  apiFetch,
  formatBillingInterval,
  formatCurrencyAmount,
  type ProPlanResponse,
} from "@/lib/api";
import { ensureRazorpayScript, launchRazorpayCheckout } from "@/lib/razorpay";

interface WorkspaceSummary {
  id: string;
  role: string;
  pro: boolean;
  status: string;
  current_end: number;
}

export function PricingProCard() {
  const auth = useAuth();
  return <AccountPricing key={auth.user?.id ?? "guest"} auth={auth} />;
}

function AccountPricing({ auth }: { auth: ReturnType<typeof useAuth> }) {
  const [planState, setPlanState] = useState<ProPlanResponse | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiFetch<ProPlanResponse>("/api/pro/plan")
      .then((data) => {
        if (active) setPlanState(data);
      })
      .catch(() => {
        if (active) setPlanState({ enabled: false, seats: 5, plan: null });
      })
      .finally(() => {
        if (active) setLoadingPlan(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!auth.authenticated) return;
    let active = true;
    apiFetch<{ workspaces: WorkspaceSummary[] }>("/api/pro/workspaces")
      .then((data) => {
        if (active) setWorkspaces(data.workspaces);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [auth.authenticated]);

  const ownedWorkspace = workspaces.find((ws) => ws.role === "owner");
  const activeProWorkspace = workspaces.find((ws) => ws.pro);
  const enabled = Boolean(planState?.enabled && planState.plan);
  const plan = planState?.plan ?? null;
  const seats = planState?.seats ?? 5;

  const formattedPrice = plan
    ? formatCurrencyAmount(plan.amount, plan.currency)
    : null;
  const formattedInterval = plan
    ? formatBillingInterval(plan.period, plan.interval)
    : "month";

  async function refreshWorkspaces() {
    const data = await apiFetch<{ workspaces: WorkspaceSummary[] }>(
      "/api/pro/workspaces"
    );
    setWorkspaces(data.workspaces);
    return data.workspaces;
  }

  async function ensureOwnedWorkspaceId(): Promise<string> {
    if (ownedWorkspace?.id) {
      return ownedWorkspace.id;
    }
    const created = await apiFetch<{ id: string }>("/api/pro/workspaces", {
      method: "POST",
    });
    await refreshWorkspaces();
    return created.id;
  }

  async function startPayment(mode: "order" | "subscription") {
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await ensureRazorpayScript();
      const workspaceId = await ensureOwnedWorkspaceId();

      if (mode === "order") {
        const order = await apiFetch<{
          key: string;
          orderId: string;
          amount: number;
          currency: string;
        }>(`/api/pro/${workspaceId}/order-checkout`, { method: "POST" });

        launchRazorpayCheckout(
          {
            key: order.key,
            order_id: order.orderId,
            amount: order.amount,
            currency: order.currency,
            name: "ToolNest Pro",
            description: plan
              ? `${plan.name} pass (${formatCurrencyAmount(order.amount, order.currency)})`
              : "Pro Workspace pass",
            prefill: auth.user
              ? { name: auth.user.name, email: auth.user.email }
              : undefined,
            method: { upi: true, netbanking: true, card: true, wallet: true },
            theme: { color: "#614035" },
            modal: {
              ondismiss: () =>
                setStatus("Checkout closed before completing payment."),
            },
            handler: (response: unknown) => {
              setBusy(true);
              setError("");
              void apiFetch(`/api/pro/${workspaceId}/verify-order`, {
                method: "POST",
                body: response,
              })
                .then(() => refreshWorkspaces())
                .then(() => {
                  setStatus("Payment verified. Pro Workspace is now active.");
                })
                .catch((err) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Payment verification failed."
                  );
                })
                .finally(() => setBusy(false));
            },
          },
          (msg) => setError(msg)
        );
      } else {
        const sub = await apiFetch<{ key: string; subscriptionId: string }>(
          `/api/pro/${workspaceId}/checkout`,
          { method: "POST" }
        );

        launchRazorpayCheckout(
          {
            key: sub.key,
            subscription_id: sub.subscriptionId,
            name: "ToolNest Pro",
            description: plan
              ? `${plan.name} · ${formattedPrice} / ${formattedInterval}`
              : "Pro Workspace subscription",
            prefill: auth.user
              ? { name: auth.user.name, email: auth.user.email }
              : undefined,
            theme: { color: "#614035" },
            modal: {
              ondismiss: () =>
                setStatus("Checkout closed before completing payment."),
            },
            handler: (response: unknown) => {
              setBusy(true);
              setError("");
              void apiFetch(`/api/pro/${workspaceId}/verify`, {
                method: "POST",
                body: response,
              })
                .then(() => refreshWorkspaces())
                .then(() => {
                  setStatus(
                    "Payment verified. Pro activates once Razorpay confirms the cycle."
                  );
                })
                .catch((err) => {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Payment verification failed."
                  );
                })
                .finally(() => setBusy(false));
            },
          },
          (msg) => setError(msg)
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not initialize checkout."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col rounded-2xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-7 sm:p-9">
      <p className="text-sm font-medium text-[#5F778A]">PRO WORKSPACE</p>
      <h2 className="mt-3 font-serif text-3xl">Pro Workspace</h2>

      {loadingPlan ? (
        <p className="mt-5 flex items-center gap-2 text-sm text-[#57524B]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Loading plan pricing…
        </p>
      ) : enabled && formattedPrice ? (
        <p className="mt-5">
          <span className="font-serif text-5xl text-[#0A0908]">
            {formattedPrice}
          </span>
          <span className="ml-2 text-sm text-[#57524B]">
            / {formattedInterval} · up to {seats} team members
          </span>
        </p>
      ) : (
        <p className="mt-5 font-serif text-4xl text-[#614035]">
          Your recipes. Your brand. Your team.
        </p>
      )}

      <p className="mt-4 text-base leading-relaxed text-[#57524B]">
        For sellers, creators, and small teams preparing the same kinds of files
        every week. Less setup, consistent output, and simpler handoffs.
      </p>

      <ul className="my-7 space-y-4">
        {[
          "Image pack recipes synced across devices",
          "Reusable PNG logo brand kits",
          `Shared team workspace (up to ${seats} members)`,
          enabled
            ? "Pay via UPI, Card, Netbanking, or Wallet (Razorpay)"
            : "Paid upgrades are currently unavailable",
        ].map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm leading-relaxed">
            {enabled ? (
              <Check
                className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
                aria-hidden="true"
              />
            ) : (
              <Clock
                className="mt-0.5 h-4 w-4 shrink-0 text-[#5F778A]"
                aria-hidden="true"
              />
            )}
            {feature}
          </li>
        ))}
      </ul>

      {enabled && plan && !activeProWorkspace && <div className="mb-4"><CheckoutTerms plan={plan} /></div>}

      {status && (
        <p role="status" className="mb-4 text-sm font-medium text-[#614035]">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 text-sm text-[#9C1F12]">
          {error}
        </p>
      )}

      <div className="mt-auto space-y-3">
        {!enabled ? (
          <>
            <p className="text-sm leading-relaxed text-[#57524B]">
              You can use the free tools while checkout is unavailable.
            </p>
            <Link
              href="/pro"
              className="block rounded-full border border-[#614035] px-5 py-3 text-center text-sm font-medium text-[#614035] transition-colors hover:bg-[#F2ECE0]"
            >
              Open Pro workspace
            </Link>
          </>
        ) : activeProWorkspace ? (
          <>
            <p className="text-sm font-medium text-[#614035]">
              Your Pro Workspace is active.
            </p>
            <Link
              href="/pro"
              className="block rounded-full bg-[#614035] px-5 py-3 text-center text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#0A0908]"
            >
              Manage Pro Workspace &amp; Team
            </Link>
          </>
        ) : auth.authenticated ? (
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => startPayment("order")}
              className="rounded-full bg-[#614035] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#0A0908] disabled:opacity-50"
            >
              {busy
                ? "Opening checkout…"
                : formattedPrice
                  ? `Pay once (${formattedPrice} · UPI / Card)`
                  : "Pay once (UPI / Card)"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => startPayment("subscription")}
              className="rounded-full border border-[#614035] px-5 py-3 text-sm font-medium text-[#614035] transition-colors hover:bg-[#F2ECE0] disabled:opacity-50"
            >
              {formattedPrice
                ? `Subscribe (${formattedPrice}/${formattedInterval})`
                : "Subscribe with Razorpay"}
            </button>
            <Link
              href="/pro"
              className="rounded-full border border-[#B3AFA4] px-5 py-3 text-sm font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
            >
              Open Pro workspace
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/signup?next=%2Fpro"
              className="rounded-full bg-[#614035] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#0A0908]"
            >
              {formattedPrice
                ? `Upgrade to Pro (${formattedPrice}/${formattedInterval})`
                : "Get Pro Workspace"}
            </Link>
            <Link
              href="/login?next=%2Fpro"
              className="rounded-full border border-[#B3AFA4] px-5 py-3 text-sm font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
            >
              Sign in to subscribe
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
