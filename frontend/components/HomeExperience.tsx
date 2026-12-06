"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Search, X } from "lucide-react";
import { ToolCard } from "@/components/ToolCard";
import { ToolIcon } from "@/components/ToolIcon";
import {
  CATEGORY_GROUPS,
  TOOLS,
  filterTools,
  type ToolCategory,
  type ToolIconKey,
} from "@/lib/tools";

interface StripChip {
  label: string;
  href: string;
  icon: ToolIconKey;
  color: string;
}

const STRIP_ROW_ONE: StripChip[] = [
  { label: "Compress PDF", href: "/tools/pdf-compressor", icon: "pdf-compress", color: "#9C1F12" },
  { label: "Merge PDF", href: "/tools/pdf-merger", icon: "pdf-merge", color: "#A56041" },
  { label: "Compress Image", href: "/tools/image-compressor", icon: "image-compress", color: "#614035" },
  { label: "Resize Image", href: "/tools/image-resizer", icon: "image-resize", color: "#5F778A" },
  { label: "Word Counter", href: "/tools/word-counter", icon: "word-count", color: "#7A5842" },
  { label: "PDF Utilities", href: "/tools?category=PDF", icon: "pdf-merge", color: "#9C1F12" },
  { label: "Image Tools", href: "/tools?category=Image", icon: "image-compress", color: "#5F778A" },
];

const STRIP_ROW_TWO: StripChip[] = [
  { label: "Combine Pages", href: "/tools/pdf-merger", icon: "pdf-merge", color: "#614035" },
  { label: "Shrink PDF Size", href: "/tools/pdf-compressor", icon: "pdf-compress", color: "#A56041" },
  { label: "Scale Dimensions", href: "/tools/image-resizer", icon: "image-resize", color: "#7A5842" },
  { label: "Optimize Photos", href: "/tools/image-compressor", icon: "image-compress", color: "#9C1F12" },
  { label: "Count Characters", href: "/tools/word-counter", icon: "word-count", color: "#5F778A" },
  { label: "Text Analysis", href: "/tools?category=Text", icon: "word-count", color: "#614035" },
  { label: "All Tools", href: "/tools", icon: "pdf-compress", color: "#A56041" },
];

const FILTER_TABS: Array<{ label: string; value: ToolCategory | "All" }> = [
  { label: "All Tools", value: "All" },
  { label: "PDF", value: "PDF" },
  { label: "Image", value: "Image" },
  { label: "Text", value: "Text" },
];

export function HomeExperience() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<ToolCategory | "All">("All");
  const [searchFocused, setSearchFocused] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const toolsSectionRef = useRef<HTMLElement>(null);

  const filteredTools = useMemo(
    () => filterTools(query, activeCategory),
    [query, activeCategory]
  );

  const quickSearchResults = useMemo(
    () => filterTools(query, "All"),
    [query]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isTypingTarget =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (event.key === "/" && !isTypingTarget) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "Escape") {
        setSearchFocused(false);
        searchInputRef.current?.blur();
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setSearchFocused(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const scrollToTools = () => {
    toolsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleCategorySelect = (category: ToolCategory | "All", scroll = false) => {
    setActiveCategory(category);
    if (scroll) {
      scrollToTools();
    }
  };

  const handleSearchSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setSearchFocused(false);
    if (quickSearchResults.length === 1) {
      router.push(quickSearchResults[0].href);
      return;
    }
    setActiveCategory("All");
    scrollToTools();
  };

  const showQuickTray = searchFocused && query.trim().length > 0;
  const isUnfilteredAll = activeCategory === "All" && query.trim() === "";

  return (
    <>
      {/* Nopa-Inspired Centered Editorial Hero + Two-Row Staggered Tool Strip */}
      <section className="overflow-hidden border-b border-[#B3AFA4]/40 bg-[#F2ECE0]">
        <div className="mx-auto max-w-4xl px-5 pt-20 pb-14 text-center sm:px-8 sm:pt-24 sm:pb-16">
          <h1 className="font-serif text-[2.65rem] leading-[1.06] font-normal tracking-[-0.025em] text-[#0A0908] sm:text-6xl lg:text-[4.25rem]">
            Get your files ready.
            Get on with your day.
          </h1>

          <p className="mx-auto mt-5 max-w-[35rem] text-[15px] leading-[1.65] text-[#57524B] sm:text-[17px]">
            Prepare documents, optimize images, and export whole collections in
            the sizes you need. Free everyday tools and repeatable workflows,
            with your files kept on your device.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/tools/pdf-merger"
              className="inline-flex items-center gap-2 rounded-full bg-[#0A0908] px-6 py-3 text-sm font-medium text-[#F4F4EF] transition-colors duration-150 hover:bg-[#614035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A56041]"
            >
              Start with a file

            </Link>
            <Link href="/tools/image-pack" className="inline-flex items-center rounded-full border border-[#614035] px-6 py-3 text-sm font-medium text-[#614035] hover:bg-[#FAF9F6]">Try batch image packs</Link>
          </div>
        </div>

        {/* Staggered Two-Row Tool Tile Showcase */}
        <div className="relative mx-auto max-w-[1400px] pb-14 sm:pb-16">
          {/* Soft paper edge masks on wider viewports */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-24 bg-gradient-to-r from-[#F6F3EC] to-transparent md:block"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 hidden w-24 bg-gradient-to-l from-[#F6F3EC] to-transparent md:block"
          />

          <div className="space-y-3.5 px-4 sm:px-6">
            {/* Row 1 */}
            <div className="flex flex-wrap items-center justify-center gap-3 md:flex-nowrap">
              {STRIP_ROW_ONE.map((chip) => (
                <Link
                  key={`row1-${chip.label}`}
                  href={chip.href}
                  className="group inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-[#B3AFA4]/40 bg-[#FAF9F6] px-3.5 py-2.5 shadow-[0_2px_10px_-4px_rgba(10,9,8,0.08)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#A56041]"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#F4F4EF]"
                    style={{ backgroundColor: chip.color }}
                  >
                    <ToolIcon icon={chip.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[13px] font-medium whitespace-nowrap text-[#0A0908]">
                    {chip.label}
                  </span>
                </Link>
              ))}
            </div>

            {/* Row 2 (Staggered offset) */}
            <div className="flex flex-wrap items-center justify-center gap-3 md:translate-x-10 md:flex-nowrap">
              {STRIP_ROW_TWO.map((chip) => (
                <Link
                  key={`row2-${chip.label}`}
                  href={chip.href}
                  className="group inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-[#B3AFA4]/40 bg-[#FAF9F6] px-3.5 py-2.5 shadow-[0_2px_10px_-4px_rgba(10,9,8,0.08)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#A56041]"
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#F4F4EF]"
                    style={{ backgroundColor: chip.color }}
                  >
                    <ToolIcon icon={chip.icon} className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[13px] font-medium whitespace-nowrap text-[#0A0908]">
                    {chip.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Core Tool Cards + Functional Search Section */}
      <section
        id="tools"
        ref={toolsSectionRef}
        className="scroll-mt-20 border-b border-[#B3AFA4]/40 bg-[#F4F4EF] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
              ToolNest Core Suite
            </p>
            <h2 className="mt-3 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-5xl">
              Everything you need. Nothing you don&apos;t.
            </h2>
            <p className="mt-3.5 text-base leading-relaxed text-[#57524B]">
              Find any utility immediately by name, format, or workflow.
            </p>
          </div>

          {/* Search & Category Filter Bar */}
          <div className="mt-10 flex flex-col items-center justify-between gap-4 md:flex-row">
            <div ref={searchBoxRef} className="relative w-full md:max-w-md">
              <form
                onSubmit={handleSearchSubmit}
                className="flex items-center gap-2 rounded-xl border border-[#B3AFA4]/65 bg-[#FAF9F6] p-1.5 shadow-[0_2px_10px_-6px_rgba(10,9,8,0.08)] transition-colors focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/15"
              >
                <label htmlFor="hero-tool-search" className="sr-only">
                  Search ToolNest tools
                </label>
                <Search
                  className="ml-2.5 h-4 w-4 shrink-0 text-[#57524B]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  id="hero-tool-search"
                  type="text"
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder="Search tools, formats, or tasks..."
                  className="h-9 w-full bg-transparent text-sm text-[#0A0908] placeholder:text-[#57524B]/65 focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#57524B] hover:bg-[#F2ECE0] hover:text-[#0A0908]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <kbd className="mr-1.5 hidden h-6 shrink-0 items-center rounded border border-[#B3AFA4]/60 bg-[#F2ECE0] px-1.5 font-mono text-[11px] text-[#57524B] sm:inline-flex">
                    /
                  </kbd>
                )}
              </form>

              {showQuickTray ? (
                <div
                  role="region"
                  aria-label="Matching tools"
                  className="absolute right-0 left-0 z-30 mt-2 overflow-hidden rounded-xl border border-[#B3AFA4]/75 bg-[#FAF9F6] shadow-[0_20px_44px_-22px_rgba(10,9,8,0.24)]"
                >
                  {quickSearchResults.length > 0 ? (
                    <ul className="divide-y divide-[#B3AFA4]/35">
                      {quickSearchResults.map((tool) => (
                        <li key={tool.id}>
                          <Link
                            href={tool.href}
                            onClick={() => setSearchFocused(false)}
                            className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-[#F2ECE0]"
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className="flex h-8 w-8 items-center justify-center rounded-md text-[#F4F4EF]"
                                style={{ backgroundColor: tool.badgeColor }}
                              >
                                <ToolIcon icon={tool.icon} className="h-4 w-4" />
                              </span>
                              <div>
                                <p className="text-sm font-medium text-[#0A0908]">
                                  {tool.name}
                                </p>
                                <p className="text-xs text-[#57524B]">
                                  {tool.categoryLabel} · {tool.formats.join(", ")}
                                </p>
                              </div>
                            </div>
                            <ArrowUpRight
                              className="h-4 w-4 shrink-0 text-[#A56041]"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex items-center justify-between px-4 py-3 text-sm text-[#57524B]">
                      <span>No tool found for &ldquo;{query}&rdquo;.</span>
                      <button
                        type="button"
                        onClick={() => setQuery("")}
                        className="rounded border border-[#B3AFA4]/60 bg-[#F2ECE0] px-2.5 py-1 text-xs font-medium text-[#0A0908]"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <div
              role="tablist"
              aria-label="Filter tools by category"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1"
            >
              {FILTER_TABS.map((tab) => {
                const selected = activeCategory === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setActiveCategory(tab.value)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      selected
                        ? "bg-[#FAF9F6] text-[#0A0908] shadow-xs"
                        : "text-[#57524B] hover:text-[#0A0908]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {query.trim() !== "" || activeCategory !== "All" ? (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#B3AFA4]/50 bg-[#FAF9F6] px-4 py-2.5 text-xs text-[#57524B]">
              <span>
                Showing{" "}
                <strong className="font-semibold text-[#0A0908]">
                  {filteredTools.length}
                </strong>{" "}
                {filteredTools.length === 1 ? "tool" : "tools"}
                {activeCategory !== "All" ? ` in ${activeCategory}` : ""}
                {query.trim() ? ` matching "${query.trim()}"` : ""}
              </span>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveCategory("All");
                }}
                className="rounded border border-[#B3AFA4]/60 bg-[#F2ECE0] px-2.5 py-1 font-medium text-[#0A0908] transition-colors hover:border-[#A56041]"
              >
                Reset filter
              </button>
            </div>
          ) : null}

          {filteredTools.length > 0 ? (
            <div
              className={`mt-8 grid gap-5 ${
                isUnfilteredAll
                  ? "md:grid-cols-2 lg:grid-cols-6"
                  : "md:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {filteredTools.map((tool, index) => {
                const isTopRowFeatured = isUnfilteredAll && index < 2;
                const colSpanClass = isUnfilteredAll
                  ? isTopRowFeatured
                    ? "lg:col-span-3"
                    : "lg:col-span-2"
                  : "";

                return (
                  <ToolCard
                    key={tool.id}
                    tool={tool}
                    featured={isTopRowFeatured}
                    className={colSpanClass}
                  />
                );
              })}
            </div>
          ) : (
            <div className="mt-8 rounded-xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-10 text-center">
              <p className="text-base font-medium text-[#0A0908]">
                No tools match &ldquo;{query.trim()}&rdquo;
              </p>
              <p className="mt-1.5 text-sm text-[#57524B]">
                Try searching for PDF, merge, image, resize, compress, or word counter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveCategory("All");
                }}
                className="mt-5 inline-flex items-center rounded-full bg-[#0A0908] px-5 py-2 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
              >
                Show all {TOOLS.length} tools
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Browse by Category */}
      <section
        id="categories"
        className="border-b border-[#B3AFA4]/40 bg-[#F2ECE0] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-medium tracking-[0.09em] text-[#5F778A] uppercase">
              Browse by Category
            </p>
            <h2 className="mt-3 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908] sm:text-5xl">
              Organized around how you work
            </h2>
            <p className="mt-3.5 text-base leading-relaxed text-[#57524B]">
              Jump straight into document preparation, image sizing, or writing checks.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {CATEGORY_GROUPS.map((group) => {
              const isSelected = activeCategory === group.id;
              const categoryTools = TOOLS.filter((t) => t.category === group.id);

              return (
                <div
                  key={group.id}
                  className={`flex flex-col justify-between rounded-xl border p-6 transition-colors duration-150 ${
                    isSelected
                      ? "border-[#A56041] bg-[#FAF9F6]"
                      : "border-[#B3AFA4]/55 bg-[#F4F4EF]"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-medium tracking-[0.08em] text-[#5F778A] uppercase">
                        {group.eyebrow}
                      </span>
                      <span className="rounded border border-[#B3AFA4]/55 bg-[#F2ECE0] px-2 py-0.5 font-mono text-[11px] text-[#614035]">
                        {categoryTools.length}{" "}
                        {categoryTools.length === 1 ? "tool" : "tools"}
                      </span>
                    </div>

                    <h3 className="mt-4 font-serif text-2xl font-normal tracking-[-0.02em] text-[#0A0908]">
                      {group.name}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
                      {group.description}
                    </p>

                    <ul className="mt-5 space-y-2 border-t border-[#B3AFA4]/35 pt-4">
                      {categoryTools.map((tool) => (
                        <li key={tool.id}>
                          <Link
                            href={tool.href}
                            className="group flex items-center justify-between rounded-md py-1 text-sm font-medium text-[#0A0908] transition-colors hover:text-[#A56041]"
                          >
                            <span className="flex items-center gap-2.5">
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded text-[#F4F4EF]"
                                style={{ backgroundColor: tool.badgeColor }}
                              >
                                <ToolIcon icon={tool.icon} className="h-3.5 w-3.5" />
                              </span>
                              {tool.name}
                            </span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 text-[#57524B] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#A56041]"
                              aria-hidden="true"
                            />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCategorySelect(group.id, true)}
                    className="mt-6 inline-flex w-full items-center justify-center rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#A56041]"
                  >
                    Filter {group.name}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
