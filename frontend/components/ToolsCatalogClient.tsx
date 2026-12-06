"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, X } from "lucide-react";
import { ToolCard } from "@/components/ToolCard";
import { filterTools, type ToolCategory } from "@/lib/tools";

const CATEGORIES: Array<{ label: string; value: ToolCategory | "All" }> = [
  { label: "All Tools", value: "All" },
  { label: "PDF", value: "PDF" },
  { label: "Image", value: "Image" },
  { label: "Text", value: "Text" },
];

function isValidCategory(value: string | null): value is ToolCategory {
  return value === "PDF" || value === "Image" || value === "Text";
}

export function ToolsCatalogClient() {
  const searchParams = useSearchParams();
  const urlCategory = searchParams.get("category");
  const initialCategory: ToolCategory | "All" = isValidCategory(urlCategory)
    ? urlCategory
    : "All";

  const [query, setQuery] = useState("");
  const [override, setOverride] = useState<{
    baseUrlCategory: string | null;
    value: ToolCategory | "All";
  } | null>(null);

  const category =
    override && override.baseUrlCategory === urlCategory
      ? override.value
      : initialCategory;

  const setCategory = (value: ToolCategory | "All") => {
    setOverride({ baseUrlCategory: urlCategory, value });
  };

  const results = filterTools(query, category);

  return (
    <div>
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex w-full max-w-md items-center gap-2 rounded-xl border border-[#B3AFA4]/70 bg-[#FAF9F6] px-3.5 py-2 focus-within:border-[#A56041] focus-within:ring-2 focus-within:ring-[#A56041]/15">
          <Search className="h-4 w-4 shrink-0 text-[#57524B]" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter tools by name or format..."
            aria-label="Filter tools"
            className="w-full bg-transparent text-sm text-[#0A0908] placeholder:text-[#57524B]/65 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="rounded p-1 text-[#57524B] hover:bg-[#F2ECE0] hover:text-[#0A0908]"
              aria-label="Clear filter"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label="Category filter"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#B3AFA4]/55 bg-[#F2ECE0] p-1"
        >
          {CATEGORIES.map((item) => {
            const active = category === item.value;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(item.value)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-[#FAF9F6] text-[#0A0908] shadow-xs"
                    : "text-[#57524B] hover:text-[#0A0908]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {results.length > 0 ? (
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {results.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      ) : (
        <div className="mt-10 rounded-xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-10 text-center">
          <p className="text-base font-medium text-[#0A0908]">
            No tools match &ldquo;{query}&rdquo;
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory("All");
            }}
            className="mt-4 rounded-full bg-[#0A0908] px-5 py-2 text-xs font-medium text-[#F4F4EF] hover:bg-[#614035]"
          >
            Reset filters
          </button>
        </div>
      )}
    </div>
  );
}
