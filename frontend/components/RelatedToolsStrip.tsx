import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ToolIcon } from "@/components/ToolIcon";
import { TOOLS } from "@/lib/tools";

interface RelatedToolsStripProps {
  currentToolId: string;
}

export function RelatedToolsStrip({ currentToolId }: RelatedToolsStripProps) {
  const relatedTools = TOOLS.filter((item) => item.id !== currentToolId);

  return (
    <div
      aria-label="Other ToolNest utilities"
      className="mt-16 border-t border-[#B3AFA4]/45 pt-10"
    >
      <div className="flex items-center justify-between">
        <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
          More ToolNest Utilities
        </p>
        <Link
          href="/tools"
          className="text-xs font-medium text-[#614035] underline decoration-[#A56041] underline-offset-4 hover:text-[#0A0908]"
        >
          View all tools
        </Link>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {relatedTools.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className="group flex items-center justify-between rounded-xl border border-[#B3AFA4]/55 bg-[#FAF9F6] px-4 py-3.5 transition-colors hover:border-[#A56041]"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#F4F4EF]"
                style={{ backgroundColor: item.badgeColor }}
              >
                <ToolIcon icon={item.icon} className="h-4 w-4" />
              </span>
              <div>
                <p className="font-mono text-[10px] text-[#5F778A]">{item.index}</p>
                <p className="text-sm font-medium text-[#0A0908]">{item.name}</p>
              </div>
            </div>
            <ArrowUpRight
              className="h-4 w-4 text-[#57524B] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#A56041]"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </div>
  );
}
