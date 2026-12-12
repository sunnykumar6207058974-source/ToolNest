import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { PricingProCard } from "@/components/PricingProCard";
import { ProInterestForm } from "@/components/ProInterestForm";

export const metadata: Metadata = {
  title: "Pricing — Free Tools & Pro Workspace",
  description:
    "Use ToolNest’s core tools and Free Workspace for free. Upgrade to Pro Workspace for cloud-synced recipes, logo brand kits, and shared team workflows.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "ToolNest pricing",
    description:
      "Free everyday tools. Repeatable team workflows in Pro Workspace.",
    url: "/pricing",
  },
};

const COMPARISON = [
  ["Six core PDF, image & text tools", "Free now", "Included"],
  ["Compressor & resizer account presets", "Free now", "Included"],
  ["Workspace activity summaries", "Free now", "Included"],
  ["Image packs, text watermarks & ZIP reports", "Free beta", "Included"],
  ["Image pack recipes across devices", "On this device only", "Included with Pro"],
  ["Reusable logo brand kits", "Text watermark in beta", "Included with Pro"],
  ["Shared team recipe libraries", "Not available", "Included with Pro"],
];

const FREE_FEATURES = [
  "All core tools, without signing up",
  "Batch ZIP downloads in image tools",
  "Free account presets and activity history",
  "Image Pack Studio: free beta, no payment required",
  "File processing stays on your device",
];

const PRICING_FAQS = [
  [
    "Will the core tools become paid?",
    "The core utilities stay free. Your current compressor and resizer presets and workspace history are also part of Free Workspace.",
  ],
  [
    "How does Pro Workspace billing work?",
    "When checkout is available, the workspace owner can buy a one-time pass or subscribe through Razorpay. Passes expire without renewing. Owners can cancel a subscription in their Pro workspace.",
  ],
  [
    "Where do my files go?",
    "Guests process files on their device. When signed in, you choose whether to save PDFs from PDF Maker. Other file tools automatically save results to My private files. Your team only sees the recipes and logos you share.",
  ],
];

export default function PricingPage() {
  return (
    <main>
      <section className="border-b border-[#B3AFA4]/45 bg-[#F2ECE0] py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <p className="text-sm font-medium uppercase tracking-widest text-[#614035]">
            Simple today. Room to grow.
          </p>
          <h1 className="mt-5 font-serif text-4xl tracking-tight sm:text-6xl">
            Free for the everyday.
            <br />
            Built for the repeat work.
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-[#57524B]">
            Get a file ready in seconds, or turn a whole batch into an organized
            handoff. Start free or unlock Pro Workspace for shared recipes,
            logos, and team access.
          </p>
        </div>
      </section>

      <section className="bg-[#F4F4EF] py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="grid gap-6 md:grid-cols-2">
            <section className="flex flex-col rounded-2xl border border-[#A56041] bg-[#FAF9F6] p-7 sm:p-9">
              <p className="text-sm font-medium text-[#614035]">AVAILABLE NOW</p>
              <h2 className="mt-3 font-serif text-3xl">Free Workspace</h2>
              <p className="mt-5">
                <span className="font-serif text-5xl">₹0</span>
                <span className="ml-2 text-sm text-[#57524B]">
                  for the core tools
                </span>
              </p>
              <p className="mt-4 text-base leading-relaxed text-[#57524B]">
                For individual tasks, occasional batches, and a calmer working
                day.
              </p>
              <ul className="my-7 space-y-4">
                {FREE_FEATURES.map((feature) => (
                  <li
                    key={feature}
                    className="flex items-start gap-3 text-sm leading-relaxed"
                  >
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
                      aria-hidden="true"
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap gap-3">
                <Link
                  href="/tools"
                  className="rounded-full bg-[#0A0908] px-5 py-3 text-sm font-medium text-[#FAF9F6]"
                >
                  Open all tools
                </Link>
                <Link
                  href="/signup"
                  className="rounded-full border border-[#B3AFA4] px-5 py-3 text-sm font-medium"
                >
                  Create free account
                </Link>
              </div>
            </section>

            <PricingProCard />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-14 sm:px-8">
        <h2 className="font-serif text-3xl sm:text-4xl">
          What you can use today
        </h2>
        <p className="mt-3 text-base text-[#57524B]">
          Core tools, account presets, and history remain free. Pro features
          require an active workspace subscription or pass.
        </p>
        <div className="mt-7 overflow-x-auto rounded-2xl border border-[#B3AFA4]/60">
          <table className="w-full min-w-[540px] text-left text-sm">
            <caption className="sr-only">
              Free Workspace and Pro Workspace features
            </caption>
            <thead className="bg-[#614035] text-[#FAF9F6]">
              <tr>
                <th scope="col" className="p-4 font-medium">
                  Capability
                </th>
                <th scope="col" className="p-4 font-medium">
                  Free Workspace
                </th>
                <th scope="col" className="p-4 font-medium">
                  Pro Workspace
                </th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map(([feature, free, pro]) => (
                <tr
                  key={feature}
                  className="border-t border-[#B3AFA4]/40 odd:bg-[#FAF9F6]"
                >
                  <th scope="row" className="p-4 font-medium">
                    {feature}
                  </th>
                  <td className="p-4 text-[#57524B]">{free}</td>
                  <td className="p-4 text-[#57524B]">{pro}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        id="early-access"
        className="scroll-mt-24 border-y border-[#B3AFA4]/45 bg-[#F4F4EF] py-14"
      >
        <div className="mx-auto grid max-w-6xl gap-10 px-5 sm:px-8 lg:grid-cols-2">
          <div>
            <p className="text-sm font-medium uppercase tracking-widest text-[#614035]">
              Build with us
            </p>
            <h2 className="mt-4 font-serif text-4xl">
              What would make this part of your working day?
            </h2>
            <p className="mt-5 text-base leading-relaxed text-[#57524B]">
              Tell us the work you do and the feature that matters most. Your
              response helps us prioritize upcoming Pro workflows and team
              capabilities.
            </p>
            <Link
              href="/tools/image-pack"
              className="mt-6 inline-block text-base font-medium text-[#614035] underline underline-offset-4"
            >
              Try the batch workflow first
            </Link>
          </div>
          <ProInterestForm />
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 py-14 sm:px-8 md:grid-cols-3">
        {PRICING_FAQS.map(([title, answer]) => (
          <div key={title}>
            <h2 className="font-serif text-2xl">{title}</h2>
            <p className="mt-3 text-base leading-relaxed text-[#57524B]">
              {answer}
            </p>
          </div>
        ))}
      </section>
    </main>
  );
}
