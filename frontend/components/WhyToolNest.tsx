import { WHY_PILLARS } from "@/lib/tools";

export function WhyToolNest() {
  return (
    <section
      id="why-toolnest"
      className="border-b border-[#B3AFA4]/40 bg-[#F4F4EF] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-24">
              <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
                Why ToolNest
              </p>
              <h2 className="mt-3 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-5xl">
                Quiet software for everyday documents
              </h2>
              <p className="mt-4 max-w-md text-base leading-relaxed text-[#57524B]">
                Most online utility websites bury simple actions beneath visual clutter.
                ToolNest is designed to feel like one coherent desk rather than a maze of
                unrelated pages.
              </p>

              <div className="mt-8 rounded-xl border border-[#B3AFA4]/55 bg-[#FAF9F6] p-5">
                <p className="font-mono text-[11px] font-medium tracking-[0.08em] text-[#614035] uppercase">
                  Privacy First
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[#0A0908]">
                  Files are processed in your browser. Guest files stay on your device.
                  When signed in, you can find saved results in My private files.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="divide-y divide-[#B3AFA4]/40 border-y border-[#B3AFA4]/40">
              {WHY_PILLARS.map((pillar) => (
                <article
                  key={pillar.index}
                  className="grid gap-3 py-7 sm:grid-cols-12 sm:gap-6 sm:py-8"
                >
                  <div className="sm:col-span-2">
                    <span className="inline-flex rounded border border-[#B3AFA4]/55 bg-[#FAF9F6] px-2.5 py-1 font-mono text-xs font-medium text-[#614035]">
                      {pillar.index}
                    </span>
                  </div>
                  <div className="sm:col-span-10">
                    <h3 className="font-serif text-xl font-normal tracking-[-0.015em] text-[#0A0908]">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#57524B] sm:text-[15px]">
                      {pillar.description}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
