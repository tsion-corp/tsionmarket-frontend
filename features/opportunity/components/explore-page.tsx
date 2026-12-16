"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Filter, LayoutGrid, List, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { CATEGORY_ROUTES, categoryRoute } from "../lib/categories";
import {
  createSavedSearch,
  deleteSavedSearch,
  fetchOpportunities,
  fetchSavedSearches,
  semanticSearch,
} from "../lib/api";
import type { OpportunityCard as CardType, OpportunityCategory } from "../lib/types";
import { CATEGORY_LABELS, CATEGORY_PLURAL } from "../lib/format";
import { OpportunityCardGrid } from "./opportunity-card";
import {
  FieldLabel,
  ModulePageHeader,
  Panel,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

const CATEGORY_OPTIONS = CATEGORY_ROUTES.map((entry) => entry.category);

const FILTER_KEYS = [
  "q",
  "semantic",
  "category",
  "mode",
  "funding",
  "country",
  "education",
  "deadlineWithinDays",
  "minCompensation",
  "maxCompensation",
  "currency",
  "freeApplication",
  "visaSponsorship",
  "verification",
  "sort",
  "page",
] as const;

export function ExplorePage({ fixedCategory }: { fixedCategory?: OpportunityCategory }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const signedIn = useSignedIn() === "yes";
  const queryClient = useQueryClient();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [saveName, setSaveName] = useState("");
  const [showSaveForm, setShowSaveForm] = useState(false);

  const raw = useMemo(() => {
    const record: Record<string, string> = {};
    for (const key of FILTER_KEYS) {
      const value = searchParams.get(key);
      if (value) record[key] = value;
    }
    return record;
  }, [searchParams]);

  const q = raw.q ?? "";
  const semantic = raw.semantic === "1";
  const category = fixedCategory ?? (raw.category as OpportunityCategory | undefined);
  const page = Number(raw.page ?? "1") || 1;
  const routeInfo = fixedCategory ? categoryRoute(fixedCategory) : undefined;

  const updateParams = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!("page" in patch)) next.delete("page");
    const query = next.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
  };

  const apiParams = useMemo(() => {
    const params: Record<string, string | number | boolean> = {
      page,
      pageSize: 18,
      sort: raw.sort ?? (semantic && q ? "relevance" : "newest"),
    };
    if (q) params.q = q;
    if (category) params.category = category;
    if (raw.mode) params.mode = raw.mode;
    if (raw.funding) params.funding = raw.funding;
    if (raw.country) params.country = raw.country;
    if (raw.education) params.education = raw.education;
    if (raw.deadlineWithinDays) params.deadlineWithinDays = Number(raw.deadlineWithinDays);
    if (raw.minCompensation) params.minCompensation = Number(raw.minCompensation);
    if (raw.maxCompensation) params.maxCompensation = Number(raw.maxCompensation);
    if (raw.currency) params.currency = raw.currency;
    if (raw.freeApplication === "1") params.freeApplication = true;
    if (raw.visaSponsorship === "1") params.visaSponsorship = true;
    if (raw.verification) params.verification = raw.verification;
    if (raw.sort) params.sort = raw.sort;
    return params;
  }, [category, page, q, raw, semantic]);

  const keywordQuery = useQuery({
    queryKey: ["opportunity", "explore", apiParams, signedIn],
    queryFn: () => fetchOpportunities(apiParams, signedIn),
    enabled: !(semantic && q),
  });

  const semanticQuery = useQuery({
    queryKey: ["opportunity", "semantic", apiParams, signedIn],
    queryFn: () =>
      semanticSearch(
        {
          query: q,
          category,
          limit: 24,
          filters: {
            mode: raw.mode,
            funding: raw.funding,
            country: raw.country,
            education: raw.education,
            deadlineWithinDays: raw.deadlineWithinDays,
            minCompensation: raw.minCompensation,
            maxCompensation: raw.maxCompensation,
            currency: raw.currency,
            freeApplication: raw.freeApplication === "1" ? "true" : undefined,
            visaSponsorship: raw.visaSponsorship === "1" ? "true" : undefined,
            verification: raw.verification,
            sort: raw.sort,
          },
        },
        signedIn
      ),
    enabled: Boolean(semantic && q),
  });

  const activeQuery = semantic && q ? semanticQuery : keywordQuery;
  const savedSearchesQuery = useQuery({
    queryKey: ["opportunity", "saved-searches"],
    queryFn: fetchSavedSearches,
    enabled: signedIn,
  });
  const saveSearch = useMutation({
    mutationFn: () =>
      createSavedSearch({
        name: saveName.trim() || q.slice(0, 80) || "Opportunity search",
        query: q,
        filters: apiParams,
      }),
    onSuccess: () => {
      toast.success("Search saved");
      setShowSaveForm(false);
      setSaveName("");
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "saved-searches"] });
    },
    onError: () => toast.error("Couldn't save this search"),
  });
  const removeSavedSearch = useMutation({
    mutationFn: deleteSavedSearch,
    onSuccess: () => {
      toast.success("Saved search removed");
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "saved-searches"] });
    },
  });

  const items: CardType[] =
    semantic && q ? (semanticQuery.data?.items ?? []) : (keywordQuery.data?.items ?? []);
  const total = semantic && q ? (semanticQuery.data?.total ?? 0) : (keywordQuery.data?.total ?? 0);
  const totalPages = keywordQuery.data?.totalPages ?? 1;
  const loading = activeQuery.isLoading;
  const hasFilters = Boolean(
    raw.country ||
    raw.mode ||
    raw.funding ||
    raw.education ||
    raw.deadlineWithinDays ||
    raw.minCompensation ||
    raw.maxCompensation ||
    raw.currency ||
    raw.freeApplication ||
    raw.visaSponsorship ||
    raw.verification ||
    (!fixedCategory && raw.category)
  );

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (semantic && q) next.set("semantic", "1");
    router.replace(`${pathname}${next.toString() ? `?${next.toString()}` : ""}`, { scroll: false });
  };

  const filterPanel = (
    <div className="flex flex-col gap-4">
      {!fixedCategory ? (
        <div>
          <FieldLabel htmlFor="filter-category">Category</FieldLabel>
          <select
            id="filter-category"
            className={inputClass}
            value={raw.category ?? ""}
            onChange={(event) => updateParams({ category: event.target.value || undefined })}
          >
            <option value="">All categories</option>
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {CATEGORY_PLURAL[option]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <FieldLabel htmlFor="filter-country">Country</FieldLabel>
        <input
          id="filter-country"
          className={inputClass}
          placeholder="e.g. Germany, Nigeria, Remote"
          value={raw.country ?? ""}
          onChange={(event) => updateParams({ country: event.target.value || undefined })}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="filter-mode">Participation</FieldLabel>
          <select
            id="filter-mode"
            className={inputClass}
            value={raw.mode ?? ""}
            onChange={(event) => updateParams({ mode: event.target.value || undefined })}
          >
            <option value="">Any</option>
            <option value="REMOTE">Remote</option>
            <option value="ONSITE">Onsite</option>
            <option value="HYBRID">Hybrid</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-funding">Funding</FieldLabel>
          <select
            id="filter-funding"
            className={inputClass}
            value={raw.funding ?? ""}
            onChange={(event) => updateParams({ funding: event.target.value || undefined })}
          >
            <option value="">Any</option>
            <option value="FULLY_FUNDED">Fully funded</option>
            <option value="PARTIALLY_FUNDED">Partially funded</option>
            <option value="SELF_FUNDED">Self funded</option>
            <option value="FREE">Free</option>
          </select>
        </div>
      </div>
      <div>
        <FieldLabel htmlFor="filter-education">Education requirement</FieldLabel>
        <select
          id="filter-education"
          className={inputClass}
          value={raw.education ?? ""}
          onChange={(event) => updateParams({ education: event.target.value || undefined })}
        >
          <option value="">Any</option>
          <option value="HIGH_SCHOOL">High school</option>
          <option value="BACHELORS">Bachelor&apos;s</option>
          <option value="MASTERS">Master&apos;s</option>
          <option value="PHD">PhD</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="filter-deadline">Deadline</FieldLabel>
          <select
            id="filter-deadline"
            className={inputClass}
            value={raw.deadlineWithinDays ?? ""}
            onChange={(event) =>
              updateParams({ deadlineWithinDays: event.target.value || undefined })
            }
          >
            <option value="">Any time</option>
            <option value="7">Next 7 days</option>
            <option value="30">Next 30 days</option>
            <option value="90">Next 90 days</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-verification">Verification</FieldLabel>
          <select
            id="filter-verification"
            className={inputClass}
            value={raw.verification ?? ""}
            onChange={(event) => updateParams({ verification: event.target.value || undefined })}
          >
            <option value="">Any</option>
            <option value="OFFICIAL_SOURCE_CONFIRMED">Official source</option>
            <option value="ORGANIZATION_VERIFIED">Verified organisation</option>
            <option value="UNVERIFIED">Unverified</option>
          </select>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="filter-min-comp">Min compensation</FieldLabel>
          <input
            id="filter-min-comp"
            type="number"
            min={0}
            className={inputClass}
            placeholder="e.g. 50000"
            value={raw.minCompensation ?? ""}
            onChange={(event) => updateParams({ minCompensation: event.target.value || undefined })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="filter-max-comp">Max compensation</FieldLabel>
          <input
            id="filter-max-comp"
            type="number"
            min={0}
            className={inputClass}
            placeholder="e.g. 150000"
            value={raw.maxCompensation ?? ""}
            onChange={(event) => updateParams({ maxCompensation: event.target.value || undefined })}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <FieldLabel htmlFor="filter-currency">Currency</FieldLabel>
          <input
            id="filter-currency"
            className={inputClass}
            placeholder="USD"
            value={raw.currency ?? ""}
            onChange={(event) =>
              updateParams({ currency: event.target.value.toUpperCase() || undefined })
            }
          />
        </div>
        <div>
          <FieldLabel htmlFor="filter-sort">Sort by</FieldLabel>
          <select
            id="filter-sort"
            className={inputClass}
            value={raw.sort ?? ""}
            onChange={(event) => updateParams({ sort: event.target.value || undefined })}
          >
            <option value="">Newest</option>
            <option value="deadline">Closing soonest</option>
            <option value="compensation">Highest compensation</option>
            <option value="trending">Trending</option>
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-white/65">
          <input
            type="checkbox"
            className="accent-white"
            checked={raw.freeApplication === "1"}
            onChange={(event) =>
              updateParams({ freeApplication: event.target.checked ? "1" : undefined })
            }
          />
          Free application
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-white/65">
          <input
            type="checkbox"
            className="accent-white"
            checked={raw.visaSponsorship === "1"}
            onChange={(event) =>
              updateParams({ visaSponsorship: event.target.checked ? "1" : undefined })
            }
          />
          Visa sponsorship available
        </label>
      </div>
      <button
        type="button"
        onClick={clearFilters}
        className={secondaryButtonClass}
        disabled={!hasFilters}
      >
        Clear filters
      </button>

      {signedIn && savedSearchesQuery.data && savedSearchesQuery.data.length > 0 ? (
        <div className="border-t border-white/8 pt-4">
          <p className="mb-2 text-[11.5px] font-medium tracking-wide text-white/50 uppercase">
            Saved searches
          </p>
          <ul className="flex flex-col gap-1.5">
            {savedSearchesQuery.data.map((search) => (
              <li key={search.id} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams();
                    if (search.query) next.set("q", search.query);
                    for (const [key, value] of Object.entries(search.filters ?? {})) {
                      if (value === undefined || value === null || value === "") continue;
                      next.set(key, String(value));
                    }
                    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
                  }}
                  className="min-w-0 flex-1 cursor-pointer truncate text-left text-[12.5px] text-white/60 hover:text-white"
                >
                  {search.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${search.name}`}
                  onClick={() => removeSavedSearch.mutate(search.id)}
                  className="cursor-pointer text-[11px] text-white/35 hover:text-white"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );

  return (
    <div>
      <ModulePageHeader
        eyebrow={routeInfo ? "Opportunity category" : "Explore"}
        title={routeInfo?.label ?? "Explore opportunities"}
        description={
          routeInfo?.tagline ??
          "Search and filter jobs, hackathons, scholarships, fellowships, grants, internships, accelerators, competitions, bounties, bootcamps, conferences and freelance work."
        }
      />

      {fixedCategory ? (
        <div className="mb-5 flex flex-wrap gap-2">
          <StatusChip tone="done" label={`${total} live opportunities`} />
          {CATEGORY_ROUTES.filter((entry) => entry.category !== fixedCategory)
            .slice(0, 6)
            .map((entry) => (
              <a
                key={entry.category}
                href={entry.route}
                className="rounded-full border border-white/10 bg-white/4 px-3 py-1 text-[11.5px] text-white/55 transition-colors hover:border-white/25 hover:text-white"
              >
                {CATEGORY_LABELS[entry.category]}
              </a>
            ))}
        </div>
      ) : null}

      <div className="mb-5 flex flex-col gap-3">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get("q");
            const next = new URLSearchParams(searchParams.toString());
            if (typeof value === "string" && value.trim()) next.set("q", value.trim());
            else next.delete("q");
            if (value && semantic) next.set("semantic", "1");
            else if (value) next.set("semantic", "0");
            next.delete("page");
            router.replace(`${pathname}?${next.toString()}`, { scroll: false });
          }}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3">
            <Search size={15} className="shrink-0 text-white/40" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Search titles, organisations, skills or ask in natural language…"
              className="h-[42px] min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-white/35"
            />
            <button
              type="button"
              onClick={() => {
                const nextSemantic = !semantic;
                updateParams({
                  semantic: nextSemantic && q ? "1" : undefined,
                });
              }}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                semantic
                  ? "border-accent/40 bg-accent/15 text-white"
                  : "border-white/10 text-white/50 hover:text-white"
              )}
              title="Toggle natural-language semantic ranking"
            >
              <Sparkles size={12} /> Semantic
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" className={primaryButtonClass}>
              Search
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              className={cn(secondaryButtonClass, "lg:hidden")}
            >
              <SlidersHorizontal size={14} /> Filters
            </button>
          </div>
        </form>
        {semantic && q ? (
          <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-white/8 bg-white/[0.03] px-3 py-2 text-[12px] text-white/55">
            <Sparkles size={13} /> Semantic ranking is on for “{q}”.
            <button
              type="button"
              onClick={() => updateParams({ semantic: undefined })}
              className="cursor-pointer text-white/75 underline underline-offset-2 hover:text-white"
            >
              Switch to keyword search
            </button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className={cn("lg:block", filtersOpen ? "block" : "hidden")}>
          <Panel title="Filters" className="lg:sticky lg:top-[96px]">
            {filterPanel}
          </Panel>
        </aside>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-white/55">
              <Filter size={13} />
              <span>
                <strong className="font-semibold text-white">{total}</strong>{" "}
                {total === 1 ? "opportunity" : "opportunities"}
                {semantic && q ? " ranked by semantic relevance" : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {signedIn ? (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowSaveForm((open) => !open)}
                    className={smallButtonClass}
                  >
                    Save search
                  </button>
                  {showSaveForm ? (
                    <div className="ws-card absolute right-0 z-20 mt-2 flex w-[260px] flex-col gap-2 p-3">
                      <input
                        className={inputClass}
                        placeholder="Name this search"
                        value={saveName}
                        onChange={(event) => setSaveName(event.target.value)}
                      />
                      <button
                        type="button"
                        className={primaryButtonClass}
                        disabled={saveSearch.isPending}
                        onClick={() => saveSearch.mutate()}
                      >
                        {saveSearch.isPending ? "Saving…" : "Save"}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="flex rounded-full border border-white/10 bg-white/4 p-1">
                <button
                  type="button"
                  onClick={() => setLayout("grid")}
                  aria-label="Grid layout"
                  aria-pressed={layout === "grid"}
                  className={cn(
                    "grid size-8 cursor-pointer place-items-center rounded-full transition-colors",
                    layout === "grid" ? "bg-white/12 text-white" : "text-white/45 hover:text-white"
                  )}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setLayout("list")}
                  aria-label="List layout"
                  aria-pressed={layout === "list"}
                  className={cn(
                    "grid size-8 cursor-pointer place-items-center rounded-full transition-colors",
                    layout === "list" ? "bg-white/12 text-white" : "text-white/45 hover:text-white"
                  )}
                >
                  <List size={15} />
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <AsyncLoading label="Loading opportunities" rows={6} />
          ) : activeQuery.isError ? (
            <AsyncError
              error={activeQuery.error}
              subject="opportunities"
              onRetry={() => void activeQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <AsyncEmpty>
              <div className="flex flex-col items-center gap-3">
                <p>
                  {q
                    ? `No opportunities match “${q}” with these filters.`
                    : "No opportunities match these filters yet."}
                </p>
                {hasFilters ? (
                  <button type="button" onClick={clearFilters} className={smallButtonClass}>
                    Clear filters
                  </button>
                ) : null}
              </div>
            </AsyncEmpty>
          ) : (
            <>
              <OpportunityCardGrid items={items} layout={layout} />
              {!(semantic && q) && totalPages > 1 ? (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: String(page - 1) })}
                  >
                    Previous
                  </button>
                  <span className="text-[12.5px] text-white/50">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={page >= totalPages}
                    onClick={() => updateParams({ page: String(page + 1) })}
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
