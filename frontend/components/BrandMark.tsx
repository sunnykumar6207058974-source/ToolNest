import Image from "next/image";
import Link from "next/link";

function BrandMark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <Image
        src="/brand-logo-minimal.jpg"
        alt=""
        width={32}
        height={32}
        priority
        className="h-8 w-8 rounded-lg border border-[#B3AFA4]/70 object-cover"
      />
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
      <BrandMark />
    </Link>
  );
}
