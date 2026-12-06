"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { FaqItem } from "@/lib/tools";

interface FaqAccordionProps {
  items: FaqItem[];
}

export function FaqAccordion({ items }: FaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-[#B3AFA4]/45 border-y border-[#B3AFA4]/45">
      {items.map((item, index) => {
        const isOpen = openIndex === index;
        return (
          <div key={item.question} className="py-1">
            <button
              type="button"
              onClick={() => setOpenIndex(isOpen ? null : index)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:text-[#614035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A56041]"
            >
              <span className="text-base font-medium tracking-[-0.01em] text-[#0A0908] sm:text-[17px]">
                {item.question}
              </span>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                  isOpen
                    ? "border-[#A56041] bg-[#A56041]/12 text-[#A56041]"
                    : "border-[#B3AFA4]/60 bg-[#F4F4EF] text-[#57524B]"
                }`}
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </span>
            </button>

            {isOpen ? (
              <div className="pr-10 pb-5 text-sm leading-relaxed text-[#57524B] sm:text-[15px]">
                {item.answer}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
