"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/utils";

const SAMPLES = [
  "Fully funded master's scholarships in Europe for Nigerian graduates",
  "Remote senior backend jobs that hire across Africa and pay over $50,000",
  "Web3 hackathons with cash prizes and no existing team required",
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
    <div className="ws-card p-4 sm:p-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <SearchField
          value={query}
          onChange={setQuery}
          label="Search opportunities"
          placeholder="Search jobs, scholarships, grants, hackathons…"
          className="flex-1"
        />
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-white/10 bg-black/30 p-1">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors",
                !semantic ? "bg-white/12 text-white" : "text-white/50 hover:text-white"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors",
                semantic ? "bg-white/12 text-white" : "text-white/50 hover:text-white"
              )}
            >
              <Sparkles size={12} /> Natural language
            </button>
          </div>
          <button
            type="submit"
            className="text-ink inline-flex h-[42px] cursor-pointer items-center justify-center rounded-full bg-white px-5 text-[13px] font-semibold transition-opacity hover:opacity-90"
          >
            Search
          </button>
        </div>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] text-white/35">Try:</span>
        {SAMPLES.map((sample) => (
          <button
            key={sample}
            type="button"
            onClick={() => {
              setQuery(sample);
              submit(sample, true);
            }}
            className="cursor-pointer rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1 text-left text-[11px] text-white/50 transition-colors hover:border-white/20 hover:text-white/80"
          >
            {sample}
          </button>
        ))}
      </div>
    </div>
  );
}
