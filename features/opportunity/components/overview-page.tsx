"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import { AsyncError } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { useDisplayName } from "@/hooks/use-display-name";
import { openSignIn } from "@/hooks/use-sign-in";
import {
  fetchApplications,
  fetchCalendar,
  fetchCategories,
  fetchClosingSoon,
  fetchProfile,
  fetchRecentlyPublished,
  fetchRecommended,
  fetchSavedOpportunities,
  fetchTrending,
} from "../lib/api";
import { CATEGORY_ROUTES, categoryRoute } from "../lib/categories";
import { STATUS_LABELS, cleanInline, formatDate } from "../lib/format";
import type { OpportunityCard as CardType } from "../lib/types";
import { CategoryIcon } from "./category-icon";
import { OpportunityCardGrid, OpportunityGridSkeleton, TrustNote } from "./opportunity-card";
import { GlobalOpportunitySearch } from "./opportunity-search";
import { Panel, ProgressBar, secondaryButtonClass } from "./opportunities-shell";

function OpportunitySection({
  title,
  subtitle,
  href,
  query,
  empty,
  layout = "grid",
}: {
  title: string;
  subtitle?: string;
  href?: string;
  query: {
    data?: CardType[] | { items: CardType[] };
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  empty: string;
  layout?: "grid" | "list";
}) {
  const sectionItems = Array.isArray(query.data) ? query.data : (query.data?.items ?? []);
  return (
    <section className="mb-10">
      <div className="mb-4 flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-[20px] leading-tight font-bold tracking-[-0.015em] text-white sm:text-[22px]">
            {title}
          </h2>
          {subtitle ? <p className="mt-1 text-[12.5px] text-white/40">{subtitle}</p> : null}
        </div>
        {href ? (
          <Link
            href={href}
            prefetch={false}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[12px] font-medium text-white/55 transition-colors hover:border-white/25 hover:text-white"
          >
            See all <ArrowRight size={12} />
          </Link>
        ) : null}
      </div>
      {query.isLoading ? (
        <OpportunityGridSkeleton count={3} layout={layout} />
      ) : query.isError ? (
        <div className="rounded-[20px] border border-white/8 bg-white/[0.025] p-4">
          <AsyncError
            error={query.error}
            subject={title.toLowerCase()}
            onRetry={() => void query.refetch()}
          />
        </div>
      ) : sectionItems.length === 0 ? (
        <div className="rounded-[20px] border border-dashed border-white/10 bg-white/[0.02] px-5 py-10 text-center text-[13px] text-white/40">
          {empty}
        </div>
      ) : (
        <OpportunityCardGrid items={sectionItems} layout={layout} />
      )}
    </section>
  );
}

const HOW_IT_WORKS = [
  {
    icon: UserRound,
    title: "One universal profile",
    body: "Add your education, skills, experience, documents and preferences once — reuse them everywhere.",
  },
  {
    icon: ShieldCheck,
    title: "Eligibility-first matching",
    body: "Mandatory requirements like nationality, degree level or experience are checked before ranking.",
  },
  {
    icon: FileText,
    title: "Prepare, apply and track",
    body: "Tailor your CV, draft answers, save opportunities and follow every deadline in one dashboard.",
  },
];

export function OpportunitiesOverviewPage() {
  const signedIn = useSignedIn() === "yes";
  const displayName = useDisplayName();

  const categories = useQuery({
    queryKey: ["opportunity", "categories"],
    queryFn: fetchCategories,
  });
  const recommended = useQuery({
    queryKey: ["opportunity", "recommended", "overview", signedIn],
    queryFn: () => fetchRecommended({ limit: 6 }),
    enabled: signedIn,
  });
  const recent = useQuery({
    queryKey: ["opportunity", "recent"],
    queryFn: () => fetchRecentlyPublished(6),
  });
  const closing = useQuery({
    queryKey: ["opportunity", "closing", signedIn],
    queryFn: () => fetchClosingSoon(6, signedIn, 45),
  });
  const trending = useQuery({
    queryKey: ["opportunity", "trending", signedIn],
    queryFn: () => fetchTrending(6, signedIn),
  });
  const saved = useQuery({
    queryKey: ["opportunity", "saved", "overview"],
    queryFn: () => fetchSavedOpportunities(1, 50),
    enabled: signedIn,
  });
  const applications = useQuery({
    queryKey: ["opportunity", "applications", "overview"],
    queryFn: () => fetchApplications({ page: 1, pageSize: 100 }),
    enabled: signedIn,
  });
  const profile = useQuery({
    queryKey: ["opportunity", "profile"],
    queryFn: fetchProfile,
    enabled: signedIn,
  });
  const calendar = useQuery({
    queryKey: ["opportunity", "calendar", "overview"],
    queryFn: () => fetchCalendar(),
    enabled: signedIn,
  });

  const upcoming = (calendar.data?.events ?? []).slice(0, 5);
  const savedItems = saved.data?.items ?? [];
  const categoryItems = categories.data ?? [];
  const liveCount = categories.data
    ? categories.data.reduce((sum, category) => sum + category.count, 0)
    : null;
  const populated = categoryItems
    .filter((category) => category.count > 0)
    .sort((a, b) => b.count - a.count);
  const orderedCategories = [
    ...populated,
    ...categoryItems.filter((category) => category.count === 0),
  ];

  return (
    <div>
      <section className="relative mb-8 overflow-hidden rounded-[28px] border border-white/10 bg-[#09090b] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] sm:p-8 lg:p-10">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-52 -right-24 h-[520px] w-[620px] rounded-full bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.14),rgba(255,255,255,0.03)_42%,transparent_70%)] blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-56 -left-24 h-[420px] w-[520px] rounded-full bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.06),transparent_68%)] blur-2xl"
        />
        <div className="relative">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[10.5px] font-semibold tracking-[0.16em] text-white/55 uppercase">
              <span className="size-1.5 rounded-full bg-white/70" />
              TsionArk Opportunities
            </span>
            {liveCount !== null ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.025] px-3 py-1 text-[11px] text-white/45">
                <Sparkles size={11} /> {liveCount.toLocaleString("en-GB")} live opportunities
              </span>
            ) : null}
          </div>

          <h1 className="ws-display max-w-3xl font-serif text-[34px] leading-[1.02] tracking-[-0.035em] text-white sm:text-[46px] lg:text-[56px]">
            {signedIn && displayName ? (
              <>
                Welcome back, <span className="text-white/55">{displayName}</span>
              </>
            ) : (
              "Discover your next opportunity"
            )}
          </h1>
          <p className="mt-4 max-w-2xl text-[13.5px] leading-relaxed text-white/50 sm:text-[14.5px]">
            Jobs, hackathons, scholarships, fellowships, grants, internships, accelerators,
            competitions, bounties, bootcamps, conferences and freelance work — gathered from
            official sources worldwide.
          </p>

          <div className="mt-6 max-w-4xl">
            <GlobalOpportunitySearch />
          </div>
        </div>
      </section>

      <section className="mb-10">
        <div className="mb-4 flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
          <div>
            <h2 className="font-serif text-[20px] leading-tight font-bold tracking-[-0.015em] text-white sm:text-[22px]">
              Browse by category
            </h2>
            <p className="mt-1 text-[12.5px] text-white/40">
              Twelve opportunity types, one searchable index.
            </p>
          </div>
          <Link
            href="/opportunities/explore"
            prefetch={false}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[12px] font-medium text-white/55 transition-colors hover:border-white/25 hover:text-white"
          >
            Explore all <ArrowRight size={12} />
          </Link>
        </div>

        {categories.isLoading ? (
          <div
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4"
            role="status"
            aria-label="Loading categories"
          >
            {Array.from({ length: 8 }, (_, index) => (
              <div
                key={index}
                className="h-[78px] animate-pulse rounded-[18px] border border-white/8 bg-white/[0.025] sm:h-[96px]"
              />
            ))}
          </div>
        ) : categories.isError ? (
          <div className="rounded-[20px] border border-white/8 bg-white/[0.025] p-4">
            <AsyncError
              error={categories.error}
              subject="categories"
              onRetry={() => void categories.refetch()}
            />
          </div>
        ) : categoryItems.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-white/10 px-5 py-10 text-center text-[13px] text-white/40">
            Categories will appear once the opportunity service publishes them.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {orderedCategories.map((category) => {
              const route = categoryRoute(category.slug);
              const href = route ? route.route : `/opportunities/explore?category=${category.slug}`;
              const empty = category.count === 0;
              return (
                <Link
                  key={category.slug}
                  href={href}
                  prefetch={false}
                  className={`group flex min-w-0 items-center gap-3 rounded-[18px] border p-3 transition-all duration-200 sm:p-3.5 ${
                    empty
                      ? "border-white/6 bg-white/[0.018] hover:border-white/14 hover:bg-white/[0.035]"
                      : "border-white/8 bg-white/[0.035] hover:border-white/20 hover:bg-white/[0.06]"
                  }`}
                >
                  <span
                    className={`grid size-9 shrink-0 place-items-center rounded-[12px] border transition-colors sm:size-10 ${
                      empty
                        ? "border-white/6 bg-white/[0.03] text-white/30"
                        : "border-white/10 bg-white/[0.06] text-white/75 group-hover:bg-white/10 group-hover:text-white"
                    }`}
                  >
                    <CategoryIcon category={category.slug} size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate font-serif text-[13.5px] font-bold tracking-[-0.01em] sm:text-[14.5px] ${
                        empty ? "text-white/45" : "text-white"
                      }`}
                    >
                      {route?.label ?? category.name}
                    </span>
                    <span
                      className={`mt-0.5 block truncate text-[11px] ${
                        empty ? "text-white/25" : "text-white/40"
                      }`}
                    >
                      {empty
                        ? "No live listings yet"
                        : `${category.count.toLocaleString("en-GB")} live`}
                    </span>
                  </span>
                  <ArrowRight
                    size={14}
                    className="-mr-1 hidden shrink-0 text-white/25 transition-all group-hover:translate-x-0.5 group-hover:text-white/60 sm:block"
                  />
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {signedIn ? (
        <section className="mb-10 grid gap-3.5 lg:grid-cols-3">
          <Panel title="Your profile" icon={<UserRound size={15} />}>
            {profile.isLoading ? (
              <div
                className="flex animate-pulse flex-col gap-3"
                role="status"
                aria-label="Loading profile"
              >
                <div className="h-3 w-28 rounded-full bg-white/8" />
                <div className="h-2 w-full rounded-full bg-white/8" />
                <div className="h-9 w-full rounded-full bg-white/6" />
              </div>
            ) : profile.isError ? (
              <AsyncError
                error={profile.error}
                subject="your profile"
                onRetry={() => void profile.refetch()}
              />
            ) : profile.data ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between gap-3">
                  <span className="text-[12.5px] text-white/50">Profile completion</span>
                  <span className="font-serif text-[26px] leading-none font-bold text-white">
                    {profile.data.completion.percent}%
                  </span>
                </div>
                <ProgressBar value={profile.data.completion.percent} />
                {profile.data.completion.missing.length > 0 ? (
                  <p className="text-[11.5px] leading-relaxed text-white/40">
                    Missing: {profile.data.completion.missing.slice(0, 4).join(", ")}
                    {profile.data.completion.missing.length > 4 ? "…" : ""}
                  </p>
                ) : (
                  <p className="text-up inline-flex items-center gap-1.5 text-[12px]">
                    <CheckCircle2 size={13} /> Your universal profile is complete.
                  </p>
                )}
                <Link
                  href="/opportunities/profile"
                  prefetch={false}
                  className={`${secondaryButtonClass} mt-1`}
                >
                  Complete profile
                </Link>
              </div>
            ) : null}
          </Panel>

          <Panel title="Saved & applications" icon={<Bookmark size={15} />}>
            <div className="grid grid-cols-2 gap-2.5">
              <Link
                href="/opportunities/saved"
                prefetch={false}
                className="flex flex-col gap-1.5 rounded-[16px] border border-white/8 bg-black/25 p-3.5 transition-colors hover:border-white/20"
              >
                <Bookmark size={15} className="text-white/40" />
                <span className="font-serif text-[24px] leading-none font-bold text-white">
                  {saved.data?.total ?? 0}
                </span>
                <span className="text-[11px] text-white/40">Saved opportunities</span>
              </Link>
              <Link
                href="/opportunities/applications"
                prefetch={false}
                className="flex flex-col gap-1.5 rounded-[16px] border border-white/8 bg-black/25 p-3.5 transition-colors hover:border-white/20"
              >
                <FileText size={15} className="text-white/40" />
                <span className="font-serif text-[24px] leading-none font-bold text-white">
                  {applications.data?.total ?? 0}
                </span>
                <span className="text-[11px] text-white/40">Applications</span>
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {Object.entries(applications.data?.statusCounts ?? {})
                .filter(([, count]) => count > 0)
                .map(([status, count]) => (
                  <StatusChip
                    key={status}
                    tone={
                      status === "ACCEPTED" ? "win" : status === "REJECTED" ? "loss" : "neutral"
                    }
                    label={`${STATUS_LABELS[status] ?? status}: ${count}`}
                  />
                ))}
              {Object.keys(applications.data?.statusCounts ?? {}).length === 0 ? (
                <span className="text-[12px] text-white/35">
                  No applications yet — open an opportunity to start one.
                </span>
              ) : null}
            </div>
            {savedItems.length > 0 ? (
              <div className="mt-3.5 border-t border-white/6 pt-3">
                <p className="mb-2 text-[10.5px] tracking-[0.1em] text-white/35 uppercase">
                  Recently saved
                </p>
                <ul className="flex flex-col gap-1.5">
                  {savedItems.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/opportunities/details/${item.id}`}
                        prefetch={false}
                        className="line-clamp-1 text-[12.5px] text-white/65 transition-colors hover:text-white"
                      >
                        {cleanInline(item.title)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Panel>

          <Panel
            title="Upcoming deadlines"
            icon={<CalendarClock size={15} />}
            action={
              <Link
                href="/opportunities/calendar"
                prefetch={false}
                className="text-[12px] text-white/45 transition-colors hover:text-white"
              >
                Calendar
              </Link>
            }
          >
            {calendar.isLoading ? (
              <div
                className="flex animate-pulse flex-col gap-3"
                role="status"
                aria-label="Loading deadlines"
              >
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="h-9 rounded-xl bg-white/6" />
                ))}
              </div>
            ) : calendar.isError ? (
              <AsyncError
                error={calendar.error}
                subject="your deadlines"
                onRetry={() => void calendar.refetch()}
              />
            ) : upcoming.length === 0 ? (
              <div className="flex flex-col gap-3 text-[12.5px] text-white/45">
                <p>No upcoming deadlines from your saved opportunities or applications.</p>
                <Link
                  href="/opportunities/explore"
                  prefetch={false}
                  className={secondaryButtonClass}
                >
                  Find opportunities
                </Link>
              </div>
            ) : (
              <ul className="flex flex-col gap-3">
                {upcoming.map((event) => (
                  <li key={event.id} className="flex items-start gap-2.5">
                    <span className="mt-1 size-1.5 shrink-0 rounded-full bg-white/50" />
                    <div className="min-w-0">
                      <Link
                        href={event.link}
                        prefetch={false}
                        className="line-clamp-1 text-[12.5px] font-medium text-white/80 transition-colors hover:text-white"
                      >
                        {cleanInline(event.title)}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-white/35">{formatDate(event.date)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>
      ) : (
        <section className="relative mb-10 overflow-hidden rounded-[24px] border border-white/8 bg-white/[0.03] p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-[10.5px] font-semibold tracking-[0.16em] text-white/35 uppercase">
                Built for your next move
              </p>
              <h2 className="mt-2 font-serif text-[22px] leading-tight font-bold tracking-[-0.02em] text-white sm:text-[26px]">
                One profile. Every opportunity.
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-white/45">
                Sign in with your existing TsionArk account to unlock eligibility checks, matching
                and application tools.
              </p>
            </div>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in to personalise
            </button>
          </div>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
            {HOW_IT_WORKS.map((feature) => (
              <div
                key={feature.title}
                className="rounded-[18px] border border-white/8 bg-black/25 p-4"
              >
                <feature.icon size={17} className="text-white/60" />
                <p className="mt-3 text-[13px] font-semibold text-white">{feature.title}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-white/40">{feature.body}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {signedIn ? (
        <OpportunitySection
          title="Recommended for you"
          subtitle="Eligibility-checked and ranked by your skills, goals and preferences."
          href="/opportunities/recommended"
          query={recommended}
          empty="Complete your profile to unlock personalised recommendations."
        />
      ) : null}

      <OpportunitySection
        title="Closing soon"
        subtitle="Applications closing in the next 45 days."
        href="/opportunities/explore?deadlineWithinDays=30&sort=deadline"
        query={closing}
        empty="No deadlines in the next 45 days."
      />

      <OpportunitySection
        title="Recently published"
        subtitle="Fresh opportunities from official sources and organisations."
        href="/opportunities/explore?sort=newest"
        query={recent}
        empty="No opportunities published yet."
      />

      <OpportunitySection
        title="Trending"
        subtitle="Most saved and viewed opportunities right now."
        href="/opportunities/explore?sort=trending"
        query={trending}
        empty="Trending opportunities will appear here as the community saves them."
      />

      <div className="mt-2 flex flex-col gap-2 border-t border-white/6 pt-6 sm:flex-row sm:items-center sm:justify-between">
        <TrustNote />
        <div className="flex flex-wrap gap-2">
          {CATEGORY_ROUTES.slice(0, 6).map((entry) => (
            <Link
              key={entry.category}
              href={entry.route}
              prefetch={false}
              className="text-[11.5px] text-white/35 transition-colors hover:text-white/75"
            >
              {entry.label}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
