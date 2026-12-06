import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import type { ToolItem } from "@/lib/tools";

interface ToolCardProps {
  tool: ToolItem;
  className?: string;
  featured?: boolean;
}

export function ToolCard({ tool, className = "", featured = false }: ToolCardProps) {
  const isPdf = tool.category === "PDF";

  return (
    <Link
      href={tool.href}
      className={`group flex flex-col justify-between rounded-xl border border-[#B3AFA4]/50 bg-[#FAF9F6] shadow-[0_2px_12px_-6px_rgba(10,9,8,0.08)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#A56041] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A56041] ${
        featured ? "p-6 sm:p-8" : "p-6"
      } ${className}`}
    >
      <div>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#F4F4EF] transition-transform duration-150 group-hover:scale-[1.03]"
              style={{ backgroundColor: tool.badgeColor }}
            >
              <ToolIcon icon={tool.icon} className="h-[17px] w-[17px]" />
            </span>
            <span
              className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide uppercase ${
                isPdf
                  ? "bg-[#9C1F12]/10 text-[#9C1F12]"
                  : "bg-[#5F778A]/12 text-[#5F778A]"
              }`}
            >
              {tool.category}
            </span>
          </div>

          <span className="font-mono text-xs font-medium text-[#B3AFA4] group-hover:text-[#614035]">
            {tool.index}
          </span>
        </div>

        <h3
          className={`mt-5 font-serif font-normal tracking-[-0.02em] text-[#0A0908] ${
            featured ? "text-2xl sm:text-[26px]" : "text-xl sm:text-[22px]"
          }`}
        >
          {tool.name}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
          {tool.description}
        </p>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-[#B3AFA4]/35 pt-4">
        <span className="font-mono text-[11px] tracking-wide text-[#5F778A]">
          {tool.formats.join(" · ")}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0A0908] group-hover:text-[#A56041]">
          Open tool
          <ArrowUpRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  );
}
