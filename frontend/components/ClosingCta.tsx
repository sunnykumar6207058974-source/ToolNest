import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function ClosingCta() {
  return (
    <section className="bg-[#F4F4EF] py-16 sm:py-24">
      <div className="mx-auto max-w-3xl px-5 text-center sm:px-8">
        <span className="inline-block rounded border border-[#B3AFA4]/55 bg-[#FAF9F6] px-3 py-1 font-mono text-[11px] font-medium tracking-[0.08em] text-[#5F778A] uppercase">
          Ready to Begin
        </span>
        <h2 className="mt-5 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-5xl">
          Start with a file, right in your browser
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-[#57524B] sm:text-base">
          Merge PDFs cleanly with real page-one previews, or explore the full suite
          of everyday tools.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/tools/pdf-merger"
            className="inline-flex items-center gap-2 rounded-full bg-[#0A0908] px-6 py-3 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
          >
            Start with a file
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
          <Link
            href="/tools"
            className="inline-flex items-center rounded-full border border-[#B3AFA4]/75 bg-[#FAF9F6] px-6 py-3 text-sm font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
          >
            Browse All Tools
          </Link>
        </div>
      </div>
    </section>
  );
}
