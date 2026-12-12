import Link from "next/link";
import { helpPages } from "@/lib/support";
import { BrandLogoLink } from "@/components/BrandMark";
import { TOOLS } from "@/lib/tools";

export function Footer() {
  return (
    <footer className="border-t border-[#B3AFA4]/40 bg-[#F2ECE0]">
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <BrandLogoLink />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#57524B]">
              Warm, browser-first document and file tools built for everyday work.
              Simple, private, and free of visual noise.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[#B3AFA4]/55 bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#614035]">
              <span className="h-1.5 w-1.5 rounded-[1px] bg-[#A56041]" />
              Browser-first image and document tools
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-[0.09em] text-[#0A0908] uppercase">
                Tools
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#57524B]">
                {TOOLS.map((tool) => (
                  <li key={tool.id}>
                    <Link
                      href={tool.href}
                      className="transition-colors hover:text-[#0A0908]"
                    >
                      {tool.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-[0.09em] text-[#0A0908] uppercase">
                Platform
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#57524B]">
                <li>
                  <Link href="/" className="transition-colors hover:text-[#0A0908]">
                    Home
                  </Link>
                </li>
                <li>
                  <Link href="/workflows" className="transition-colors hover:text-[#0A0908]">Workflows</Link>
                </li>
                <li>
                  <Link href="/privacy" className="transition-colors hover:text-[#0A0908]">Your data & privacy</Link>
                </li>
                <li>
                  <Link href="/tools" className="transition-colors hover:text-[#0A0908]">
                    All Tools
                  </Link>
                </li>
                <li>
                  <Link href="/pricing" className="transition-colors hover:text-[#0A0908]">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link href="/dashboard" className="transition-colors hover:text-[#0A0908]">
                    Dashboard
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold tracking-[0.09em] text-[#0A0908] uppercase">
                Account
              </h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#57524B]">
                <li>
                  <Link href="/login" className="transition-colors hover:text-[#0A0908]">
                    Login
                  </Link>
                </li>
                <li>
                  <Link href="/signup" className="transition-colors hover:text-[#0A0908]">
                    Get Started
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <nav aria-label="Policies and support" className="mt-10 flex flex-wrap gap-x-6 gap-y-1 border-t border-[#B3AFA4]/40 pt-5 text-sm text-[#57524B]">
          {Object.entries(helpPages).map(([path, page]) => <Link href={"/" + path} key={path}
            className="inline-flex min-h-11 items-center hover:text-[#614035] hover:underline">{page.label}</Link>)}
        </nav>
        <div className="mt-6 flex flex-col items-start justify-between gap-4 border-t border-[#B3AFA4]/40 pt-6 text-xs text-[#57524B] sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} ToolNest. All rights reserved.</p>
          <p className="font-mono text-[11px] text-[#614035]">
            Online tools for everyday work.
          </p>
        </div>
      </div>
    </footer>
  );
}
