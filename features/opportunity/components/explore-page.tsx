"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronDown,
  Filter,
  LayoutGrid,
  List,
  Search,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { AsyncError } from "@/components/ui/async-state";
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
import { CATEGORY_PLURAL, MODE_LABELS, cleanInline, formatEnum } from "../lib/format";
import type { OpportunityCard as CardType, OpportunityCategory } from "../lib/types";
import { CategoryIcon } from "./category-icon";
import { OpportunityCardGrid, OpportunityGridSkeleton } from "./opportunity-card";
import {
  FieldLabel,
  ModulePageHeader,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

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

type FilterDraft = {
  country: string;
  mode: string;
  funding: string;
  education: string;
  deadlineWithinDays: string;
  verification: string;
  minCompensation: string;
  maxCompensation: string;
  currency: string;
  freeApplication: boolean;
  visaSponsorship: boolean;
};

type RawParams = Record<string, string>;

const QUICK_FILTERS = [
  { id: "remote", label: "Remote", patch: { mode: "REMOTE" } },
  { id: "hybrid", label: "Hybrid", patch: { mode: "HYBRID" } },
  { id: "onsite", label: "Onsite", patch: { mode: "ONSITE" } },
  { id: "free", label: "No application fee", patch: { freeApplication: "1" } },
  { id: "closing", label: "Closing soon", patch: { deadlineWithinDays: "30" } },
  { id: "visa", label: "Visa sponsorship", patch: { visaSponsorship: "1" } },
] as const;

function draftFromRaw(raw: RawParams): FilterDraft {
  return {
    country: raw.country ?? "",
    mode: raw.mode ?? "",
    funding: raw.funding ?? "",
    education: raw.education ?? "",
    deadlineWithinDays: raw.deadlineWithinDays ?? "",
    verification: raw.verification ?? "",
    minCompensation: raw.minCompensation ?? "",
    maxCompensation: raw.maxCompensation ?? "",
    currency: raw.currency ?? "",
    freeApplication: raw.freeApplication === "1",
    visaSponsorship: raw.visaSponsorship === "1",
  };
}

function countActiveFilters(raw: RawParams, ignoreCategory: boolean): number {
  let count = 0;
  const quickExcluded = new Set(["q", "semantic", "category", "sort", "page"]);
  for (const [key, value] of Object.entries(raw)) {
    if (!value || quickExcluded.has(key)) continue;
    if (ignoreCategory && key === "category") continue;
    count += 1;
  }
  return count;
}

function activeFilterChips(raw: RawParams): Array<{ key: string; label: string }> {
  const chips: Array<{ key: string; label: string }> = [];
  if (raw.mode) chips.push({ key: "mode", label: MODE_LABELS[raw.mode] ?? raw.mode });
  if (raw.funding) chips.push({ key: "funding", label: formatEnum(raw.funding) });
  if (raw.country) chips.push({ key: "country", label: raw.country });
  if (raw.education) chips.push({ key: "education", label: formatEnum(raw.education) });
  if (raw.deadlineWithinDays) {
    chips.push({ key: "deadlineWithinDays", label: `Closing in ${raw.deadlineWithinDays} days` });
  }
  if (raw.verification) chips.push({ key: "verification", label: formatEnum(raw.verification) });
  if (raw.minCompensation) {
    chips.push({
      key: "minCompensation",
      label: `Min ${raw.currency ? `${raw.currency} ` : ""}${Number(raw.minCompensation).toLocaleString("en-GB")}`,
    });
  }
  if (raw.maxCompensation) {
    chips.push({
      key: "maxCompensation",
      label: `Max ${raw.currency ? `${raw.currency} ` : ""}${Number(raw.maxCompensation).toLocaleString("en-GB")}`,
    });
  }
  if (raw.currency && !raw.minCompensation && !raw.maxCompensation) {
    chips.push({ key: "currency", label: raw.currency });
  }
  if (raw.freeApplication === "1")
    chips.push({ key: "freeApplication", label: "No application fee" });
  if (raw.visaSponsorship === "1")
    chips.push({ key: "visaSponsorship", label: "Visa sponsorship" });
  return chips;
}

export function ExplorePage({ fixedCategory }: { fixedCategory?: OpportunityCategory }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const signedIn = useSignedIn() === "yes";
  const queryClient = useQueryClient();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [layout, setLayout] = useState<"grid" | "list">("grid");

  const raw = useMemo<RawParams>(() => {
    const record: RawParams = {};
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
  const activeFilterCount = countActiveFilters(raw, Boolean(fixedCategory));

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

  const clearFilters = () => {
    const next = new URLSearchParams();
    if (q) next.set("q", q);
    if (semantic && q) next.set("semantic", "1");
    if (fixedCategory) {
      // Fixed-category pages already imply the category.
    } else if (raw.category) {
      next.set("category", raw.category);
    }
    router.replace(`${pathname}${next.toString() ? `?${next.toString()}` : ""}`, { scroll: false });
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
    placeholderData: keepPreviousData,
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
    placeholderData: keepPreviousData,
  });

  const savedSearchesQuery = useQuery({
    queryKey: ["opportunity", "saved-searches"],
    queryFn: fetchSavedSearches,
    enabled: signedIn,
  });

  const isSemantic = semantic && Boolean(q);
  const activeQuery = isSemantic ? semanticQuery : keywordQuery;
  const items: CardType[] = isSemantic
    ? (semanticQuery.data?.items ?? [])
    : (keywordQuery.data?.items ?? []);
  const total = isSemantic ? (semanticQuery.data?.total ?? 0) : (keywordQuery.data?.total ?? 0);
  const totalPages = keywordQuery.data?.totalPages ?? 1;
  const loading = activeQuery.isLoading;
  const fetching = activeQuery.isFetching;
  const chips = activeFilterChips(raw);
  const hasAnyCriteria = Boolean(q || chips.length > 0 || activeFilterCount > 0);
  const appliedDraft = draftFromRaw(raw);

  return (
    <div>
      <ModulePageHeader
        eyebrow={routeInfo ? "Opportunity category" : "Explore"}
        title={routeInfo?.label ?? "Explore opportunities"}
        description={
          routeInfo?.tagline ??
          "Search across jobs, education funding, grants, hackathons and freelance work — filter by location, eligibility, funding, deadline and verification."
        }
      />

      <div className="mb-5 flex flex-col gap-3">
        <ExploreSearchBar
          key={`${q}|${semantic ? "1" : "0"}`}
          initialQuery={q}
          initialSemantic={semantic || !q}
          onSubmit={(value, useSemantic) => {
            updateParams({
              q: value || undefined,
              semantic: value ? (useSemantic ? "1" : undefined) : undefined,
            });
          }}
        />

        <div className="flex [scrollbar-width:none] items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
          {fixedCategory ? (
            <>
              <Link
                href="/opportunities/explore"
                prefetch={false}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-gold-200/15 bg-gold-700/20 px-3 py-1.5 text-[12px] font-medium text-gold-100/75 transition-colors hover:border-gold-200/40 hover:bg-gold-700/35 hover:text-gold-100"
              >
                All categories
              </Link>
              {CATEGORY_ROUTES.map((entry) => {
                const active = entry.category === fixedCategory;
                return (
                  <Link
                    key={entry.category}
                    href={entry.route}
                    prefetch={false}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                        : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                    )}
                  >
                    <CategoryIcon category={entry.category} size={12} />
                    {CATEGORY_PLURAL[entry.category]}
                  </Link>
                );
              })}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => updateParams({ category: undefined })}
                className={cn(
                  "inline-flex shrink-0 cursor-pointer items-center rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors",
                  !category
                    ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                    : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                )}
              >
                All categories
              </button>
              {CATEGORY_ROUTES.map((entry) => {
                const active = entry.category === category;
                return (
                  <button
                    key={entry.category}
                    type="button"
                    onClick={() => updateParams({ category: active ? undefined : entry.category })}
                    className={cn(
                      "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                        : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                    )}
                  >
                    <CategoryIcon category={entry.category} size={12} />
                    {CATEGORY_PLURAL[entry.category]}
                  </button>
                );
              })}
            </>
          )}
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-white/50">
            <span>
              <strong className="font-semibold text-gold-200">{total.toLocaleString("en-GB")}</strong>{" "}
              {total === 1 ? "opportunity" : "opportunities"}
            </span>
            {isSemantic ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/30 px-2.5 py-1 text-[11px] text-gold-100">
                <Sparkles size={11} /> Semantic ranking
              </span>
            ) : null}
            {fetching && !loading ? (
              <span className="text-[11px] text-gold-200/50">Updating…</span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium transition-colors",
                filtersOpen || activeFilterCount > 0
                  ? "border-gold-200/45 bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]"
                  : "border-gold-200/18 bg-gold-700/20 text-gold-100/80 hover:border-gold-200/40 hover:bg-gold-700/35 hover:text-gold-100"
              )}
              aria-expanded={filtersOpen}
            >
              <SlidersHorizontal size={13} />
              Filters
              {activeFilterCount > 0 ? (
                <span className="grid size-[18px] place-items-center rounded-full bg-gold-200 text-[10.5px] font-semibold text-[#211a04]">
                  {activeFilterCount}
                </span>
              ) : null}
              <ChevronDown
                size={13}
                className={cn("transition-transform duration-200", filtersOpen && "rotate-180")}
              />
            </button>

            <select
              aria-label="Sort opportunities"
              value={raw.sort ?? ""}
              onChange={(event) => updateParams({ sort: event.target.value || undefined })}
              className="h-9 rounded-full border border-gold-200/18 bg-gold-700/20 px-3 text-[12px] font-medium text-gold-100/85 transition-colors outline-none hover:border-gold-200/40 focus:border-gold-200/55"
            >
              <option value="" className="bg-[#141103]">
                Newest
              </option>
              <option value="deadline" className="bg-[#141103]">
                Closing soonest
              </option>
              <option value="compensation" className="bg-[#141103]">
                Highest compensation
              </option>
              <option value="trending" className="bg-[#141103]">
                Trending
              </option>
            </select>

            <div className="flex rounded-full border border-gold-200/18 bg-gold-700/20 p-1">
              <button
                type="button"
                onClick={() => setLayout("grid")}
                aria-label="Grid layout"
                aria-pressed={layout === "grid"}
                className={cn(
                  "grid size-7 cursor-pointer place-items-center rounded-full transition-colors",
                  layout === "grid" ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/45 hover:text-gold-200"
                )}
              >
                <LayoutGrid size={13} />
              </button>
              <button
                type="button"
                onClick={() => setLayout("list")}
                aria-label="List layout"
                aria-pressed={layout === "list"}
                className={cn(
                  "grid size-7 cursor-pointer place-items-center rounded-full transition-colors",
                  layout === "list" ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/45 hover:text-gold-200"
                )}
              >
                <List size={14} />
              </button>
            </div>

            {signedIn ? (
              <SaveSearchButton
                onSave={(name) => {
                  const filters = { ...apiParams } as Record<string, unknown>;
                  filters.category = category;
                  return createSavedSearch({ name, query: q, filters });
                }}
                onSaved={() => {
                  void queryClient.invalidateQueries({
                    queryKey: ["opportunity", "saved-searches"],
                  });
                }}
              />
            ) : null}
          </div>
        </div>

        <div className="flex [scrollbar-width:none] items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
          {QUICK_FILTERS.map((quick) => {
            const [paramKey, paramValue] = Object.entries(quick.patch)[0] ?? ["", ""];
            const active = raw[paramKey] === paramValue;
            return (
              <button
                key={quick.id}
                type="button"
                onClick={() => updateParams({ [paramKey]: active ? undefined : paramValue })}
                className={cn(
                  "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-medium whitespace-nowrap transition-colors",
                  active
                    ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                    : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                )}
              >
                {active ? <Check size={11} /> : null}
                {quick.label}
              </button>
            );
          })}
        </div>

        {chips.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => updateParams({ [chip.key]: undefined })}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-gold-200/22 bg-gold-700/30 px-2.5 py-1 text-[11.5px] text-gold-100 transition-colors hover:border-gold-200/45 hover:bg-gold-700/45"
              >
                {cleanInline(chip.label)}
                <X size={11} className="text-gold-200/60" />
              </button>
            ))}
            <button
              type="button"
              onClick={clearFilters}
              className="cursor-pointer px-1 text-[11.5px] text-gold-200/60 underline underline-offset-2 transition-colors hover:text-gold-200"
            >
              Clear all
            </button>
          </div>
        ) : null}

        {isSemantic ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-gold-200/18 bg-gold-700/20 px-3.5 py-2.5 text-[12px] text-gold-100/80">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Sparkles size={13} className="shrink-0 text-gold-300" />
              <span className="truncate">Ranked by meaning for “{cleanInline(q)}”</span>
            </span>
            <button
              type="button"
              onClick={() => updateParams({ semantic: undefined })}
              className="shrink-0 cursor-pointer text-[11.5px] font-medium text-gold-200 underline underline-offset-2 hover:text-gold-100"
            >
              Switch to keyword
            </button>
          </div>
        ) : null}
      </div>

      {filtersOpen ? (
        <ExploreFiltersPanel
          key={JSON.stringify(appliedDraft)}
          initial={appliedDraft}
          onApply={(draft) => {
            updateParams({
              country: draft.country.trim() || undefined,
              mode: draft.mode || undefined,
              funding: draft.funding || undefined,
              education: draft.education || undefined,
              deadlineWithinDays: draft.deadlineWithinDays || undefined,
              verification: draft.verification || undefined,
              minCompensation: draft.minCompensation || undefined,
              maxCompensation: draft.maxCompensation || undefined,
              currency: draft.currency.trim().toUpperCase() || undefined,
              freeApplication: draft.freeApplication ? "1" : undefined,
              visaSponsorship: draft.visaSponsorship ? "1" : undefined,
            });
            setFiltersOpen(false);
          }}
          onClear={() => {
            clearFilters();
            setFiltersOpen(false);
          }}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}

      {signedIn && (savedSearchesQuery.data?.length ?? 0) > 0 ? (
        <SavedSearchesRow
          searches={savedSearchesQuery.data ?? []}
          onApply={(search) => {
            const next = new URLSearchParams();
            if (search.query) next.set("q", search.query);
            const filters = search.filters ?? {};
            for (const key of FILTER_KEYS) {
              if (key === "q" || key === "page" || key === "category") continue;
              const value = filters[key];
              if (value === undefined || value === null || value === "") continue;
              if (typeof value === "boolean") {
                if (value)
                  next.set(
                    key,
                    key === "freeApplication" || key === "visaSponsorship" ? "1" : "true"
                  );
              } else {
                next.set(key, String(value));
              }
            }
            const savedCategory = fixedCategory ?? (filters.category as string | undefined);
            if (!fixedCategory && savedCategory) next.set("category", savedCategory);
            router.replace(`${pathname}${next.toString() ? `?${next.toString()}` : ""}`, {
              scroll: false,
            });
          }}
          onDelete={(id) =>
            deleteSavedSearch(id).then(() => {
              toast.success("Saved search removed");
              void queryClient.invalidateQueries({ queryKey: ["opportunity", "saved-searches"] });
            })
          }
        />
      ) : null}

      {loading ? (
        <OpportunityGridSkeleton count={6} layout={layout} />
      ) : activeQuery.isError ? (
        <div className="rounded-[22px] border border-gold-200/12 bg-gradient-to-b from-white/[0.04] to-gold-700/[0.12] p-4">
          <AsyncError
            error={activeQuery.error}
            subject="opportunities"
            onRetry={() => void activeQuery.refetch()}
          />
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-gold-200/22 bg-gold-950/30 px-5 py-16 text-center">
          <span className="grid size-12 place-items-center rounded-2xl border border-gold-200/18 bg-gold-700/35 text-gold-300">
            <SearchX size={22} />
          </span>
          <h2 className="mt-4 font-serif text-[18px] font-bold text-white">
            {q ? `No matches for “${cleanInline(q)}”` : "No opportunities match these filters"}
          </h2>
          <p className="mt-1.5 max-w-md text-[12.5px] leading-relaxed text-white/45">
            {isSemantic
              ? "Try switching to keyword search, removing a filter, or using a broader query."
              : "Try removing a filter or exploring another category."}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {isSemantic ? (
              <button
                type="button"
                onClick={() => updateParams({ semantic: undefined })}
                className={primaryButtonClass}
              >
                Try keyword search
              </button>
            ) : null}
            {hasAnyCriteria ? (
              <button type="button" onClick={clearFilters} className={secondaryButtonClass}>
                Clear filters
              </button>
            ) : null}
            <Link href="/opportunities/explore" prefetch={false} className={secondaryButtonClass}>
              Explore all categories
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div
            className={cn(
              "transition-opacity duration-200",
              fetching ? "opacity-70" : "opacity-100"
            )}
          >
            <OpportunityCardGrid items={items} layout={layout} />
          </div>
          {!isSemantic && totalPages > 1 ? (
            <div className="mt-7 flex items-center justify-center gap-3">
              <button
                type="button"
                className={smallButtonClass}
                disabled={page <= 1}
                onClick={() => updateParams({ page: String(page - 1) })}
              >
                <ArrowLeft size={12} /> Previous
              </button>
              <span className="min-w-[110px] text-center text-[12.5px] text-white/45">
                Page <span className="font-medium text-white">{page}</span> of {totalPages}
              </span>
              <button
                type="button"
                className={smallButtonClass}
                disabled={page >= totalPages}
                onClick={() => updateParams({ page: String(page + 1) })}
              >
                Next <ArrowRight size={12} />
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function ExploreSearchBar({
  initialQuery,
  initialSemantic,
  onSubmit,
}: {
  initialQuery: string;
  initialSemantic: boolean;
  onSubmit: (query: string, semantic: boolean) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [semantic, setSemantic] = useState(initialSemantic);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(query.trim(), semantic);
      }}
      className="rounded-[20px] border border-gold-200/22 bg-[linear-gradient(180deg,rgba(88,75,18,0.22),rgba(20,17,3,0.55))] p-2.5 shadow-[inset_0_1px_0_rgba(251,234,167,0.12)] sm:p-3"
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div className="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] border border-gold-200/18 bg-black/40 px-3.5 transition-colors focus-within:border-gold-200/55">
          <Search size={16} className="shrink-0 text-white/35" />
          <label htmlFor="opportunity-explore-search" className="sr-only">
            Search opportunities
          </label>
          <input
            id="opportunity-explore-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search roles, organisations, skills…"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-gold-100/35 [&::-webkit-search-cancel-button]:appearance-none"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery("")}
              className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-gold-200/55 transition-colors hover:bg-gold-700/40 hover:text-gold-100"
            >
              <X size={12} />
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex h-11 shrink-0 items-center rounded-full border border-gold-200/14 bg-black/35 p-1">
            <button
              type="button"
              onClick={() => setSemantic(false)}
              className={cn(
                "h-9 cursor-pointer rounded-full px-3 text-[12px] font-medium transition-colors",
                !semantic ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/50 hover:text-gold-200"
              )}
            >
              Keyword
            </button>
            <button
              type="button"
              onClick={() => setSemantic(true)}
              className={cn(
                "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
                semantic ? "bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]" : "text-white/50 hover:text-gold-200"
              )}
            >
              <Sparkles size={12} /> Smart
            </button>
          </div>
          <button
            type="submit"
            className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 px-5 text-[13px] font-semibold text-[#211a04] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_10px_28px_-12px_rgba(255,212,37,0.55)] transition-all hover:brightness-105 active:scale-[0.98] sm:flex-none"
          >
            Search
          </button>
        </div>
      </div>
    </form>
  );
}

function ExploreFiltersPanel({
  initial,
  onApply,
  onClear,
  onClose,
}: {
  initial: FilterDraft;
  onApply: (draft: FilterDraft) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FilterDraft>(initial);

  return (
    <section className="mb-5 rounded-[22px] border border-gold-200/16 bg-[linear-gradient(180deg,rgba(88,75,18,0.2),rgba(255,255,255,0.02)_55%,rgba(20,17,3,0.35))] p-4 shadow-[inset_0_1px_0_rgba(251,234,167,0.1)] sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[11px] border border-gold-200/18 bg-gold-700/40 text-gold-200">
            <Filter size={14} />
          </span>
          <div>
            <h2 className="font-serif text-[16px] font-bold text-white">Filter opportunities</h2>
            <p className="text-[11.5px] text-white/35">
              Narrow by location, eligibility, funding and deadline.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close filters"
          className="grid size-8 cursor-pointer place-items-center rounded-full border border-gold-200/15 text-gold-100/60 transition-colors hover:border-gold-200/40 hover:bg-gold-700/30 hover:text-gold-100"
        >
          <X size={13} />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <FieldLabel htmlFor="filter-country">Country or region</FieldLabel>
          <input
            id="filter-country"
            className={inputClass}
            placeholder="e.g. Germany, Nigeria"
            value={draft.country}
            onChange={(event) => setDraft({ ...draft, country: event.target.value })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="filter-mode">Participation</FieldLabel>
          <select
            id="filter-mode"
            className={inputClass}
            value={draft.mode}
            onChange={(event) => setDraft({ ...draft, mode: event.target.value })}
          >
            <option value="">Any</option>
            <option value="REMOTE">Remote</option>
            <option value="ONSITE">Onsite</option>
            <option value="HYBRID">Hybrid</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-funding">Funding type</FieldLabel>
          <select
            id="filter-funding"
            className={inputClass}
            value={draft.funding}
            onChange={(event) => setDraft({ ...draft, funding: event.target.value })}
          >
            <option value="">Any</option>
            <option value="FULLY_FUNDED">Fully funded</option>
            <option value="PARTIALLY_FUNDED">Partially funded</option>
            <option value="SELF_FUNDED">Self funded</option>
            <option value="FREE">Free</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-education">Education requirement</FieldLabel>
          <select
            id="filter-education"
            className={inputClass}
            value={draft.education}
            onChange={(event) => setDraft({ ...draft, education: event.target.value })}
          >
            <option value="">Any</option>
            <option value="HIGH_SCHOOL">High school</option>
            <option value="BACHELORS">Bachelor&apos;s</option>
            <option value="MASTERS">Master&apos;s</option>
            <option value="PHD">PhD</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-deadline">Deadline</FieldLabel>
          <select
            id="filter-deadline"
            className={inputClass}
            value={draft.deadlineWithinDays}
            onChange={(event) => setDraft({ ...draft, deadlineWithinDays: event.target.value })}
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
            value={draft.verification}
            onChange={(event) => setDraft({ ...draft, verification: event.target.value })}
          >
            <option value="">Any</option>
            <option value="OFFICIAL_SOURCE_CONFIRMED">Official source</option>
            <option value="ORGANIZATION_VERIFIED">Verified organisation</option>
            <option value="UNVERIFIED">Unverified</option>
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="filter-min-comp">Minimum compensation</FieldLabel>
          <input
            id="filter-min-comp"
            type="number"
            min={0}
            inputMode="numeric"
            className={inputClass}
            placeholder="e.g. 50000"
            value={draft.minCompensation}
            onChange={(event) => setDraft({ ...draft, minCompensation: event.target.value })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="filter-max-comp">Maximum compensation</FieldLabel>
          <input
            id="filter-max-comp"
            type="number"
            min={0}
            inputMode="numeric"
            className={inputClass}
            placeholder="e.g. 150000"
            value={draft.maxCompensation}
            onChange={(event) => setDraft({ ...draft, maxCompensation: event.target.value })}
          />
        </div>
        <div>
          <FieldLabel htmlFor="filter-currency">Currency</FieldLabel>
          <input
            id="filter-currency"
            className={inputClass}
            placeholder="USD"
            maxLength={6}
            value={draft.currency}
            onChange={(event) => setDraft({ ...draft, currency: event.target.value.toUpperCase() })}
          />
        </div>
        <div className="flex flex-col justify-end gap-2.5 sm:col-span-2 lg:col-span-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-white/65">
            <input
              type="checkbox"
              className="size-4 accent-[#ffd425]"
              checked={draft.freeApplication}
              onChange={(event) => setDraft({ ...draft, freeApplication: event.target.checked })}
            />
            No application fee
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-white/65">
            <input
              type="checkbox"
              className="size-4 accent-[#ffd425]"
              checked={draft.visaSponsorship}
              onChange={(event) => setDraft({ ...draft, visaSponsorship: event.target.checked })}
            />
            Visa sponsorship available
          </label>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-gold-200/10 pt-4">
        <button type="button" onClick={onClear} className={secondaryButtonClass}>
          Clear all
        </button>
        <button type="button" onClick={() => onApply(draft)} className={primaryButtonClass}>
          <Check size={14} /> Show results
        </button>
      </div>
    </section>
  );
}

function SaveSearchButton({
  onSave,
  onSaved,
}: {
  onSave: (name: string) => Promise<unknown>;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} className={smallButtonClass}>
        <Bookmark size={12} /> Save search
      </button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 flex w-[260px] flex-col gap-2.5 rounded-[18px] border border-gold-200/25 bg-[#141103] p-3.5 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(251,234,167,0.12)]">
          <label
            className="text-[11px] tracking-wide text-gold-200/65 uppercase"
            htmlFor="save-search-name"
          >
            Search name
          </label>
          <input
            id="save-search-name"
            className={inputClass}
            placeholder="e.g. Remote Python jobs"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex justify-end gap-2">
            <button type="button" className={smallButtonClass} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={saving}
              onClick={() => {
                const trimmed = name.trim() || "Opportunity search";
                setSaving(true);
                void onSave(trimmed)
                  .then(() => {
                    toast.success("Search saved");
                    setOpen(false);
                    setName("");
                    onSaved();
                  })
                  .catch(() => toast.error("Couldn't save this search"))
                  .finally(() => setSaving(false));
              }}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SavedSearchesRow({
  searches,
  onApply,
  onDelete,
}: {
  searches: Array<{ id: string; name: string; query: string; filters: Record<string, unknown> }>;
  onApply: (search: {
    id: string;
    name: string;
    query: string;
    filters: Record<string, unknown>;
  }) => void;
  onDelete: (id: string) => Promise<unknown>;
}) {
  return (
    <div className="mb-4 flex [scrollbar-width:none] items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 [&::-webkit-scrollbar]:hidden">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-gold-200/55">
        <Bookmark size={12} /> Saved searches
      </span>
      {searches.map((search) => (
        <span
          key={search.id}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gold-200/15 bg-gold-700/20 py-1 pr-1 pl-3 text-[11.5px] text-gold-100/80"
        >
          <button
            type="button"
            onClick={() => onApply(search)}
            className="max-w-[180px] cursor-pointer truncate transition-colors hover:text-gold-200"
          >
            {search.name}
          </button>
          <button
            type="button"
            aria-label={`Delete ${search.name}`}
            onClick={() => void onDelete(search.id)}
            className="grid size-5 cursor-pointer place-items-center rounded-full text-gold-200/50 transition-colors hover:bg-gold-700/40 hover:text-gold-100"
          >
            <X size={10} />
          </button>
        </span>
      ))}
    </div>
  );
}
