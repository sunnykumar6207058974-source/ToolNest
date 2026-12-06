import Link from "next/link";

export function ToolNestMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className="relative flex h-7 w-7 items-center justify-center rounded-lg border border-[#B3AFA4]/70 bg-[#FAF9F6]"
        aria-hidden="true"
      >
        <span className="h-3.5 w-3 rounded-[2px] border-[1.5px] border-[#0A0908]" />
        <span className="absolute right-1 bottom-1 h-2 w-2 rounded-[1.5px] bg-[#A56041]" />
      </span>
      <span className="font-serif text-[21px] leading-none font-normal tracking-[-0.02em] text-[#0A0908]">
        ToolNest
      </span>
    </span>
  );
}

export function BrandLogoLink() {
  return (
    <Link
      href="/"
      className="inline-flex items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#A56041]"
      aria-label="ToolNest Home"
    >
      <ToolNestMark />
    </Link>
  );
}
