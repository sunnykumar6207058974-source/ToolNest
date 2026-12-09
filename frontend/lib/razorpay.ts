export interface RazorpayInstance {
  open: () => void;
  on?: (
    event: string,
    handler: (payload: { error?: { description?: string } }) => void
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export async function ensureRazorpayScript(): Promise<void> {
  if (window.Razorpay) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Cannot load checkout.")),
        { once: true }
      );
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Cannot load checkout."));
    document.head.append(script);
  });
}

export function launchRazorpayCheckout(
  options: Record<string, unknown>,
  onFailed?: (message: string) => void
): void {
  if (!window.Razorpay) {
    throw new Error("Razorpay checkout is unavailable.");
  }
  const instance = new window.Razorpay(options);
  instance.on?.("payment.failed", (payload) => {
    onFailed?.(
      payload?.error?.description || "Payment failed. Please try again."
    );
  });
  instance.open();
}
