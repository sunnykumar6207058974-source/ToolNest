import { Suspense } from "react";
import type { Metadata } from "next";
import { ToolsCatalogClient } from "@/components/ToolsCatalogClient";

export const metadata: Metadata = {
  title: "All Tools",
  description:
    "Browse ToolNest utilities for PDF merging, PDF compression, image compression, image resizing, and word counting.",
  alternates: {
    canonical: "/tools",
  },
  openGraph: {
    title: "All Tools — ToolNest",
    description:
      "Browse private browser-first tools for PDFs, images, and writing analysis.",
    url: "/tools",
  },
};

export default function AllToolsPage() {
  return (
    <main>
      <section className="border-b border-[#B3AFA4]/45 bg-[#F2ECE0] py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
          <span className="inline-flex items-center rounded-full border border-[#B3AFA4]/60 bg-[#FAF9F6] px-3 py-1 font-mono text-[11px] font-medium tracking-[0.06em] text-[#5F778A] uppercase">
            Tool Directory
          </span>
          <h1 className="mt-5 font-serif text-4xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-6xl">
            All everyday tools
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#57524B]">
            Every ToolNest utility shares the same warm paper surface, crisp editorial
            typography, and browser-first workflow.
          </p>
        </div>
      </section>

      <section className="bg-[#F4F4EF] py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Suspense fallback={null}>
            <ToolsCatalogClient />
          </Suspense>
        </div>
      </section>
    </main>
  );
}
