import Link from "next/link";
import { ArrowUpRight, Mail } from "lucide-react";
import { helpPages, supportEmail, type HelpPage } from "@/lib/support";

export function helpMetadata(slug: HelpPage) {
  const { title, intro } = helpPages[slug];
  return { title, description: intro, alternates: { canonical: "/" + slug },
    openGraph: { title, description: intro, url: "/" + slug } };
}

export function HelpArticle({ slug }: { slug: HelpPage }) {
  const page = helpPages[slug];
  return <main className="mx-auto max-w-5xl px-5 py-12 sm:py-20">
    <p className="text-xs font-medium tracking-widest text-[#614035] uppercase">ToolNest / {page.label}</p>
    <h1 className="mt-5 max-w-3xl font-serif text-4xl sm:text-5xl">{page.title}</h1>
    <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#57524B]">{page.intro}</p>
    <div className="mt-10 grid items-start gap-10 md:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 divide-y divide-[#B3AFA4]/50 border-y border-[#B3AFA4]/50">
        {page.sections.map(([title, text]) => <section key={title} className="py-6">
          <h2 className="font-serif text-2xl">{title}</h2>
          <p className="mt-2 leading-7 text-[#57524B]">{text}</p>
        </section>)}
      </div>
      <aside className="min-w-0 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-5">
        <Mail size={22} aria-hidden className="text-[#614035]" />
        <h2 className="mt-4 font-serif text-2xl">Email support</h2>
        <a href={"mailto:" + supportEmail} className="mt-2 block text-sm text-[#614035] underline underline-offset-4 [overflow-wrap:anywhere]">{supportEmail}</a>
        <nav aria-label="Help and policies" className="mt-5 border-t border-[#B3AFA4]/50 pt-3">
          {Object.entries({ support: "Support", "forgot-password": "Reset password", pricing: "Pricing", terms: "Terms", privacy: "Privacy", "refund-policy": "Refunds and cancellation", "shipping-policy": "Delivery" })
            .filter(([href]) => href !== slug).map(([href, label]) =>
              <Link key={href} href={"/" + href} className="flex min-h-11 items-center justify-between gap-3 text-sm hover:text-[#614035] hover:underline">{label}<ArrowUpRight size={16} aria-hidden /></Link>)}
        </nav>
      </aside>
    </div>
  </main>;
}
