import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";
import { ImageCompressorWorkbench } from "@/components/ImageCompressorWorkbench";
import { RelatedToolsStrip } from "@/components/RelatedToolsStrip";

export const metadata: Metadata = {
  title: "Compress Images",
  description:
    "Reduce image file sizes while maintaining excellent visual quality. Processed locally in your browser.",
  alternates: {
    canonical: "/tools/image-compressor",
  },
  openGraph: {
    title: "Compress Images — ToolNest",
    description:
      "Compress JPG, PNG, and WebP images by quality or exact custom KB/MB size limit locally.",
    url: "/tools/image-compressor",
  },
};

export default function ImageCompressorPage() {
  return (
    <main>
      {/* Warm Cream Editorial Hero */}
      <section className="border-b border-[#B3AFA4]/45 bg-[#F2ECE0] py-12 sm:py-16">
        <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link
              href="/tools"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-1 text-xs font-medium text-[#57524B] transition-colors hover:border-[#614035] hover:text-[#0A0908]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              All Tools
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#F4F4EF] px-3 py-1 font-mono text-[11px] text-[#5F778A]">
              <Lock className="h-3 w-3 text-[#614035]" aria-hidden="true" />
              Signed-in results save to your private dashboard.
            </span>
          </div>

          <h1 className="mt-6 font-serif text-4xl leading-[1.06] font-normal tracking-[-0.025em] text-[#0A0908] sm:text-6xl">
            Compress Images
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-[#57524B]">
            Reduce image file sizes while maintaining excellent visual quality.
          </p>
        </div>
      </section>

      {/* Main Off-White Image Compression Workspace */}
      <section className="bg-[#F4F4EF] py-10 sm:py-14">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <ImageCompressorWorkbench />
          <RelatedToolsStrip currentToolId="image-compressor" />
        </div>
      </section>
    </main>
  );
}
