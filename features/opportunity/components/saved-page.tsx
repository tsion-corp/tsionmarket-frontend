"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { fetchSavedOpportunities } from "../lib/api";
import { OpportunityCardGrid } from "./opportunity-card";
import {
  ModulePageHeader,
  Panel,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

export function SavedPage() {
  const signedIn = useSignedIn() === "yes";
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["opportunity", "saved", "list", page],
    queryFn: () => fetchSavedOpportunities(page, 18),
    enabled: signedIn,
  });

  return (
    <div>
      <ModulePageHeader
        eyebrow="Bookmarks"
        title="Saved opportunities"
        description="Everything you bookmarked, with live deadline reminders on your calendar."
      />
      {!signedIn ? (
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to view and manage your saved opportunities.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      ) : query.isLoading ? (
        <AsyncLoading rows={5} label="Loading saved opportunities" />
      ) : query.isError ? (
        <AsyncError
          error={query.error}
          subject="saved opportunities"
          onRetry={() => void query.refetch()}
        />
      ) : !query.data || query.data.items.length === 0 ? (
        <AsyncEmpty>
          <div className="flex flex-col items-center gap-3">
            <p>No saved opportunities yet.</p>
            <Link prefetch={false} href="/opportunities/explore" className={primaryButtonClass}>
              Explore opportunities
            </Link>
          </div>
        </AsyncEmpty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-white/50">
            <span>
              <strong className="font-semibold text-gold-200">{query.data.total}</strong> saved
            </span>
            <Link prefetch={false} href="/opportunities/calendar" className={smallButtonClass}>
              View deadlines
            </Link>
          </div>
          <OpportunityCardGrid items={query.data.items} layout="list" />
          {query.data.totalPages > 1 ? (
            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                className={smallButtonClass}
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </button>
              <span className="text-[12.5px] text-white/50">
                Page {page} of {query.data.totalPages}
              </span>
              <button
                type="button"
                className={smallButtonClass}
                disabled={page >= query.data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
