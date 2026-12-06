import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DashboardClient } from "@/components/DashboardClient";

export const metadata: Metadata = {
  title: "Dashboard",
  description:
    "Your ToolNest workspace overview for quick tool launching, saved presets, and privacy-safe activity summaries.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return (
    <main>
      <section className="border-b border-[#B3AFA4]/45 bg-[#F2ECE0] py-12 sm:py-16">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <span className="inline-flex items-center rounded-full border border-[#B3AFA4]/60 bg-[#FAF9F6] px-3 py-1 font-mono text-[11px] font-medium tracking-[0.06em] text-[#5F778A] uppercase">
            Workspace
          </span>
          <h1 className="mt-5 font-serif text-4xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-5xl">
            Your everyday desk
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-[#57524B]">
            Launch any utility, manage saved compression and resize presets, or
            inspect your recent metadata summaries.
          </p>

          <div className="mt-7 flex justify-center">
            <Link
              href="/tools/pdf-merger"
              className="inline-flex items-center gap-2 rounded-full bg-[#0A0908] px-5 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
            >
              Start with a file
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-[#F4F4EF] py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <DashboardClient />
        </div>
      </section>
    </main>
  );
}
