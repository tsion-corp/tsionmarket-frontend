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
    <div className="rounded-[22px] border border-white/10 bg-black/35 p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_60px_-30px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-2.5 lg:flex-row lg:items-center"
      >
        <div className="flex h-[50px] min-w-0 flex-1 items-center gap-3 rounded-[16px] border border-white/8 bg-white/[0.045] px-4 transition-colors focus-within:border-white/25">
          <Search size={18} className="shrink-0 text-white/35" />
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
            className="min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/30 [&::-webkit-search-cancel-button]:appearance-none"
          />
          <div className="hidden shrink-0 items-center rounded-full border border-white/8 bg-black/35 p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                !semantic ? "bg-white/12 text-white" : "text-white/45 hover:text-white"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-colors",
                semantic ? "bg-white/12 text-white" : "text-white/45 hover:text-white"
              )}
            >
              <Sparkles size={11} /> Smart
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex shrink-0 items-center rounded-full border border-white/8 bg-black/35 p-0.5 sm:hidden">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-2 text-[11.5px] font-medium transition-colors",
                !semantic ? "bg-white/12 text-white" : "text-white/45"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-2 text-[11.5px] font-medium transition-colors",
                semantic ? "bg-white/12 text-white" : "text-white/45"
              )}
            >
              <Sparkles size={11} /> Smart
            </button>
          </div>
          <button
            type="submit"
            className="text-ink inline-flex h-[50px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[16px] bg-white px-5 text-[13px] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] transition-all duration-200 hover:bg-white/90 active:scale-[0.99] sm:flex-none"
          >
            Search <ArrowRight size={15} />
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto px-1 pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
        <span className="shrink-0 text-[11px] text-white/30">Try</span>
        {SAMPLES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuery(sample);
              submit(sample, true);
            }}
            className="shrink-0 cursor-pointer rounded-full border border-white/8 bg-white/[0.03] px-3 py-1.5 text-[11px] whitespace-nowrap text-white/45 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white/80"
          >
            {sample}
          </button>
        ))}
      </div>
    </div>
  );
}
