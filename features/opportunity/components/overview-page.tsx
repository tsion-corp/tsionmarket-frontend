"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  FileText,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { AsyncError, AsyncLoading } from "@/components/ui/async-state";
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
import { STATUS_LABELS, formatDate, formatDateTime } from "../lib/format";
import type { OpportunityCard as CardType } from "../lib/types";
import { OpportunityCardGrid } from "./opportunity-card";
import { GlobalOpportunitySearch } from "./opportunity-search";
import { ModulePageHeader, Panel, ProgressBar, secondaryButtonClass } from "./opportunities-shell";

function OpportunitySection({
  title,
  subtitle,
  href,
  query,
  empty,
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
}) {
  const sectionItems = Array.isArray(query.data) ? query.data : (query.data?.items ?? []);
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-[20px] font-bold text-white">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-[12.5px] text-white/45">{subtitle}</p> : null}
        </div>
        {href ? (
          <Link
            href={href}
            className="inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-white/55 transition-colors hover:text-white"
          >
            See all <ArrowRight size={13} />
          </Link>
        ) : null}
      </div>
      {query.isLoading ? (
        <AsyncLoading rows={3} label={`Loading ${title.toLowerCase()}`} />
      ) : query.isError ? (
        <AsyncError
          error={query.error}
          subject={title.toLowerCase()}
          onRetry={() => void query.refetch()}
        />
      ) : sectionItems.length === 0 ? (
        <div className="ws-card px-5 py-8 text-center text-[13px] text-white/45">{empty}</div>
      ) : (
        <OpportunityCardGrid items={sectionItems} />
      )}
    </section>
  );
}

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

  return (
    <div>
      <ModulePageHeader
        eyebrow="TsionArk Opportunities"
        title={
          signedIn && displayName ? `Welcome, ${displayName}` : "Discover your next opportunity"
        }
        description="One place for jobs, hackathons, scholarships, fellowships, grants, internships, accelerators, competitions, bounties, bootcamps, conferences and freelance work from around the world."
      />

      <div className="mb-8">
        <GlobalOpportunitySearch />
      </div>

      <section className="mb-9">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-[20px] font-bold text-white">Browse by category</h2>
          <Link
            href="/opportunities/explore"
            className="inline-flex items-center gap-1 text-[12.5px] text-white/55 hover:text-white"
          >
            Explore all <ArrowRight size={13} />
          </Link>
        </div>
        {categories.isLoading ? (
          <AsyncLoading rows={2} label="Loading categories" />
        ) : categories.isError ? (
          <AsyncError
            error={categories.error}
            subject="categories"
            onRetry={() => void categories.refetch()}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {(categories.data ?? []).map((category) => {
              const route = categoryRoute(category.slug);
              const href = route ? route.route : `/opportunities/explore?category=${category.slug}`;
              return (
                <Link
                  key={category.slug}
                  href={href}
                  className="ws-card group flex items-center justify-between gap-3 p-4 transition-colors hover:border-white/25"
                >
                  <div className="min-w-0">
                    <p className="truncate font-serif text-[15px] font-bold text-white">
                      {route?.label ?? category.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-white/45">
                      {category.description}
                    </p>
                  </div>
                  <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 px-2 text-[12px] font-semibold text-white/75">
                    {category.count}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {signedIn ? (
        <section className="mb-9 grid gap-4 lg:grid-cols-3">
          <Panel title="Your profile">
            {profile.isLoading ? (
              <AsyncLoading rows={2} label="Loading profile" />
            ) : profile.isError ? (
              <AsyncError
                error={profile.error}
                subject="your profile"
                onRetry={() => void profile.refetch()}
              />
            ) : profile.data ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-end justify-between gap-3">
                  <span className="text-[13px] text-white/60">Profile completion</span>
                  <span className="font-serif text-[22px] font-bold text-white">
                    {profile.data.completion.percent}%
                  </span>
                </div>
                <ProgressBar value={profile.data.completion.percent} />
                {profile.data.completion.missing.length > 0 ? (
                  <p className="text-[12px] leading-relaxed text-white/45">
                    Missing: {profile.data.completion.missing.slice(0, 4).join(", ")}
                    {profile.data.completion.missing.length > 4 ? "…" : ""}
                  </p>
                ) : (
                  <p className="text-up inline-flex items-center gap-1.5 text-[12px]">
                    <CheckCircle2 size={13} /> Your universal profile is complete.
                  </p>
                )}
                <Link href="/opportunities/profile" className={secondaryButtonClass}>
                  Complete profile
                </Link>
              </div>
            ) : null}
          </Panel>

          <Panel title="Saved & applications">
            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/opportunities/saved"
                className="ws-inset flex flex-col gap-1 p-3 transition-colors hover:border-white/20"
              >
                <Bookmark size={16} className="text-white/45" />
                <span className="font-serif text-[22px] font-bold text-white">
                  {saved.data?.total ?? 0}
                </span>
                <span className="text-[11.5px] text-white/45">Saved opportunities</span>
              </Link>
              <Link
                href="/opportunities/applications"
                className="ws-inset flex flex-col gap-1 p-3 transition-colors hover:border-white/20"
              >
                <FileText size={16} className="text-white/45" />
                <span className="font-serif text-[22px] font-bold text-white">
                  {applications.data?.total ?? 0}
                </span>
                <span className="text-[11.5px] text-white/45">Applications</span>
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
                <span className="text-[12px] text-white/40">
                  No applications yet — open an opportunity to start one.
                </span>
              ) : null}
            </div>
            {savedItems.length > 0 ? (
              <div className="mt-4 border-t border-white/8 pt-3">
                <p className="mb-2 text-[11.5px] tracking-wide text-white/40 uppercase">
                  Recently saved
                </p>
                <ul className="flex flex-col gap-1.5">
                  {savedItems.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/opportunities/details/${item.id}`}
                        className="line-clamp-1 text-[12.5px] text-white/65 hover:text-white"
                      >
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Panel>

          <Panel
            title="Upcoming deadlines"
            action={
              <Link
                href="/opportunities/calendar"
                className="text-[12px] text-white/50 hover:text-white"
              >
                Calendar
              </Link>
            }
          >
            {calendar.isLoading ? (
              <AsyncLoading rows={2} label="Loading deadlines" />
            ) : calendar.isError ? (
              <AsyncError
                error={calendar.error}
                subject="your deadlines"
                onRetry={() => void calendar.refetch()}
              />
            ) : upcoming.length === 0 ? (
              <div className="flex flex-col gap-3 text-[12.5px] text-white/45">
                <p>No upcoming deadlines from your saved opportunities or applications.</p>
                <Link href="/opportunities/explore" className={secondaryButtonClass}>
                  Find opportunities
                </Link>
              </div>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {upcoming.map((event) => (
                  <li key={event.id} className="flex items-start gap-2.5">
                    <CalendarClock size={15} className="mt-0.5 shrink-0 text-white/40" />
                    <div className="min-w-0">
                      <Link
                        href={event.link}
                        className="line-clamp-1 text-[12.5px] font-medium text-white/80 hover:text-white"
                      >
                        {event.title}
                      </Link>
                      <p className="text-[11px] text-white/40">{formatDate(event.date)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </section>
      ) : (
        <section className="ws-card mb-9 flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-serif text-[18px] font-bold text-white">
              Get matched to opportunities
            </h2>
            <p className="mt-1 text-[13px] text-white/50">
              Sign in with your TsionArk account to build one universal profile, check eligibility,
              save opportunities and track applications.
            </p>
          </div>
          <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
            Sign in to personalise
          </button>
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
        subtitle="Most saved and viewed opportunities this week."
        href="/opportunities/explore?sort=trending"
        query={trending}
        empty="Trending opportunities will appear here as the community saves them."
      />

      <section className="mt-10">
        <div className="mb-3 flex items-center gap-2">
          <TrendingUp size={16} className="text-white/45" />
          <h2 className="font-serif text-[18px] font-bold text-white">Browse all categories</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_ROUTES.map((entry) => (
            <Link
              key={entry.category}
              href={entry.route}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/4 px-3 py-1.5 text-[12px] text-white/60 transition-colors hover:border-white/25 hover:text-white"
            >
              {entry.label}
            </Link>
          ))}
        </div>
      </section>

      <p className="mt-8 flex items-center gap-1.5 text-[11.5px] text-white/35">
        <Sparkles size={12} /> Active application counts and recommendations update from your
        profile and real listing data. Last refreshed {formatDateTime(new Date().toISOString())}.
      </p>
    </div>
  );
}
