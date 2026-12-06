import Link from "next/link";
import { FaqAccordion } from "@/components/FaqAccordion";
import { FAQS } from "@/lib/tools";

export function FaqSection() {
  return (
    <section
      id="faq"
      className="border-b border-[#B3AFA4]/40 bg-[#F2ECE0] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
              Questions
            </p>
            <h2 className="mt-3 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-4xl">
              Frequently asked questions
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#57524B] sm:text-base">
              Straightforward answers about how ToolNest works and what is included.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/tools"
                className="rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                Browse All Tools
              </Link>
              <Link
                href="/pricing"
                className="rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                Compare Plans
              </Link>
            </div>
          </div>

          <div className="lg:col-span-8">
            <FaqAccordion items={FAQS} />
          </div>
        </div>
      </div>
    </section>
  );
}
