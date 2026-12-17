"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

const SAMPLES = [
  "Fully funded master's scholarships in Europe for Nigerian graduates",
  "Remote senior backend jobs hiring across Africa paying $50k+",
  "Web3 hackathons with cash prizes and no team required",
];

export function GlobalOpportunitySearch({
  category,
  initialQuery = "",
}: {
  category?: string;
  initialQuery?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [semantic, setSemantic] = useState(true);

  const submit = (value = query, useSemantic = semantic) => {
    const trimmed = value.trim();
    const params = new URLSearchParams();
    if (trimmed) params.set("q", trimmed);
    if (trimmed && useSemantic) params.set("semantic", "1");
    if (category) params.set("category", category);
    router.push(`/opportunities/explore${params.toString() ? `?${params.toString()}` : ""}`);
  };

  return (
    <div className="rounded-[22px] border border-gold-200/25 bg-black/40 p-2.5 shadow-[inset_0_1px_0_rgba(251,234,167,0.14),0_20px_60px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-2.5 lg:flex-row lg:items-center"
      >
        <div className="flex h-[50px] min-w-0 flex-1 items-center gap-3 rounded-[16px] border border-gold-200/18 bg-gold-950/45 px-4 transition-colors focus-within:border-gold-200/55 focus-within:bg-black/45">
          <Search size={18} className="shrink-0 text-gold-200/65" />
          <label htmlFor="opportunity-global-search" className="sr-only">
            Search opportunities
          </label>
          <input
            id="opportunity-global-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search jobs, scholarships, grants…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-gold-100/35 [&::-webkit-search-cancel-button]:appearance-none"
          />
          <div className="hidden shrink-0 items-center rounded-full border border-gold-200/12 bg-black/35 p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                !semantic ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/50 hover:text-gold-200"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                semantic ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/50 hover:text-gold-200"
              )}
            >
              <Sparkles size={11} /> Smart
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex shrink-0 items-center rounded-full border border-gold-200/12 bg-black/35 p-0.5 sm:hidden">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-2 text-[11.5px] font-medium transition-colors",
                !semantic ? "bg-gold-700 text-gold-100" : "text-white/50"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-2 text-[11.5px] font-medium transition-colors",
                semantic ? "bg-gold-700 text-gold-100" : "text-white/50"
              )}
            >
              <Sparkles size={11} /> Smart
            </button>
          </div>
          <button
            type="submit"
            className="inline-flex h-[50px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[16px] bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 px-5 text-[13px] font-semibold text-[#211a04] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_10px_28px_-12px_rgba(255,212,37,0.55)] transition-all duration-200 hover:brightness-105 active:scale-[0.99] sm:flex-none"
          >
            Search <ArrowRight size={15} />
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
        <span className="shrink-0 text-[11px] text-gold-200/50">Try</span>
        {SAMPLES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuery(sample);
              submit(sample, true);
            }}
            className="shrink-0 cursor-pointer rounded-full border border-gold-200/12 bg-gold-950/35 px-3 py-1.5 text-[11px] whitespace-nowrap text-gold-100/65 transition-colors hover:border-gold-200/35 hover:bg-gold-700/30 hover:text-gold-100"
          >
            {sample}
          </button>
        ))}
      </div>
    </div>
  );
}
