"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { fetchRecommended } from "../lib/api";
import { CATEGORY_ROUTES } from "../lib/categories";
import { CATEGORY_PLURAL } from "../lib/format";
import { OpportunityCardGrid } from "./opportunity-card";
import {
  ModulePageHeader,
  Panel,
  ProgressBar,
  inputClass,
  secondaryButtonClass,
} from "./opportunities-shell";

export function RecommendedPage() {
  const signedIn = useSignedIn() === "yes";
  const [category, setCategory] = useState("");
  const query = useQuery({
    queryKey: ["opportunity", "recommended", category],
    queryFn: () => fetchRecommended({ limit: 30, category: category || undefined }),
    enabled: signedIn,
  });

  return (
    <div>
      <ModulePageHeader
        eyebrow="AI recommendations"
        title="Recommended for you"
        description="Mandatory eligibility requirements are assessed first. Ineligible opportunities are excluded from this feed, then remaining listings are ranked by skills, experience, education, location, compensation and interests."
        actions={
          <select
            aria-label="Filter recommendations by category"
            className={`${inputClass} w-[180px]`}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">All categories</option>
            {CATEGORY_ROUTES.map((entry) => (
              <option key={entry.category} value={entry.category}>
                {CATEGORY_PLURAL[entry.category]}
              </option>
            ))}
          </select>
        }
      />

      {!signedIn ? (
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to get personalised recommendations based on your universal opportunity
              profile.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      ) : query.isLoading ? (
        <AsyncLoading rows={6} label="Building recommendations" />
      ) : query.isError ? (
        <AsyncError
          error={query.error}
          subject="recommendations"
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? null : (
        <div className="flex flex-col gap-5">
          <div className="ws-card flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0 flex-1">
              <div className="mb-2 flex items-center justify-between gap-3">
                <p className="text-[13px] font-medium text-white">Profile completion</p>
                <span className="font-serif text-[20px] font-bold text-gold-200">
                  {query.data.profileCompletion.percent}%
                </span>
              </div>
              <ProgressBar value={query.data.profileCompletion.percent} />
              <p className="mt-2 text-[12px] text-white/45">
                {query.data.profileCompletion.missing.length > 0
                  ? `Add: ${query.data.profileCompletion.missing.slice(0, 5).join(", ")}`
                  : "Your profile is complete — recommendations will be as accurate as possible."}
                {" · "}
                {query.data.totalEvaluated} active opportunities evaluated.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link prefetch={false} href="/opportunities/profile" className={secondaryButtonClass}>
                Update profile
              </Link>
              <Link prefetch={false} href="/opportunities/explore" className={secondaryButtonClass}>
                Explore all
              </Link>
            </div>
          </div>

          {query.data.items.length === 0 ? (
            <AsyncEmpty>
              <div className="flex flex-col items-center gap-3">
                <Sparkles size={20} className="text-gold-300/70" />
                <p>
                  No eligible recommendations in this category yet. Complete your profile or explore
                  all opportunities.
                </p>
                <Link
                  prefetch={false}
                  href="/opportunities/explore"
                  className={secondaryButtonClass}
                >
                  Explore opportunities
                </Link>
              </div>
            </AsyncEmpty>
          ) : (
            <OpportunityCardGrid items={query.data.items} />
          )}
        </div>
      )}
    </div>
  );
}
