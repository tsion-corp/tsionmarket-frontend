"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  MapPin,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthSession } from "@/hooks/use-auth-session";
import { openSignIn } from "@/hooks/use-sign-in";
import { saveOpportunity, unsaveOpportunity } from "../lib/api";
import {
  CATEGORY_LABELS,
  MODE_LABELS,
  VERIFICATION_LABELS,
  closingTone,
  cleanInline,
  cleanText,
  formatCompensationDisplay,
  formatDate,
  formatLocation,
  initials,
  relativeDeadline,
} from "../lib/format";
import type { OpportunityCard as OpportunityCardType } from "../lib/types";
import { CategoryIcon } from "./category-icon";
import { EligibilityChip } from "./eligibility-chip";

interface OpportunityCardProps {
  item: OpportunityCardType;
  layout?: "grid" | "list";
  onChanged?: () => void;
}

function metaLine(item: OpportunityCardType): string {
  const location = cleanInline(formatLocation(item));
  const mode = MODE_LABELS[item.location.mode] ?? item.location.mode;
  if (!location) return mode || "Location flexible";
  if (
    !mode ||
    mode === "Location flexible" ||
    location.toLowerCase().includes(mode.toLowerCase())
  ) {
    return location;
  }
  return `${location} · ${mode}`;
}

function compensationLine(item: OpportunityCardType): { text: string; muted: boolean } {
  const display = cleanInline(formatCompensationDisplay(item));
  if (display && display !== "Not specified") return { text: display, muted: false };
  if (item.fundingType === "FULLY_FUNDED") return { text: "Fully funded", muted: false };
  if (item.fundingType === "PARTIALLY_FUNDED") return { text: "Partially funded", muted: false };
  return { text: "Compensation not listed", muted: true };
}

function isVerifiedStatus(status: string): boolean {
  return status === "OFFICIAL_SOURCE_CONFIRMED" || status === "ORGANIZATION_VERIFIED";
}

export function OpportunityCard({ item, layout = "grid", onChanged }: OpportunityCardProps) {
  const { ready, authenticated } = useAuthSession();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(Boolean(item.saved));
  const categoryLabel = CATEGORY_LABELS[item.category] ?? item.category;
  const title = cleanInline(item.title);
  const summary = cleanText(item.summary);
  const orgName = cleanInline(item.organizationName);
  const tags = (item.tags ?? []).map(cleanInline).filter(Boolean);
  const compensation = compensationLine(item);
  const deadlineTone = closingTone(item.deadline, item.expired);
  const isList = layout === "list";
  const verified = isVerifiedStatus(item.verificationStatus);

  const toggleSave = useMutation({
    mutationFn: async () => (saved ? unsaveOpportunity(item.id) : saveOpportunity(item.id)),
    onSuccess: (result) => {
      setSaved(result.saved);
      toast.success(result.saved ? "Saved to your opportunities" : "Removed from saved");
      void queryClient.invalidateQueries({ queryKey: ["opportunity"] });
      onChanged?.();
    },
    onError: () => toast.error("Couldn't update saved state. Please try again."),
  });

  const requireAuthThenSave = () => {
    if (!ready || !authenticated) {
      toast.info("Sign in to save opportunities", {
        action: { label: "Sign in", onClick: openSignIn },
      });
      return;
    }
    toggleSave.mutate();
  };

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden rounded-[20px] border border-gold-200/14 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02)_45%,rgba(88,75,18,0.18))] p-4 shadow-[inset_0_1px_0_rgba(251,234,167,0.1)] transition-all duration-200 hover:border-gold-200/40 hover:shadow-[inset_0_1px_0_rgba(251,234,167,0.16),0_18px_45px_-28px_rgba(88,75,18,0.85)] sm:p-5",
        isList && "sm:flex-row sm:items-center sm:gap-5"
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3.5">
        <div className="flex items-start gap-3">
          <CompanyMark name={orgName} logoUrl={item.organizationLogoUrl} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-[12px] font-medium text-gold-100/75">{orgName}</span>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-white/45">
                <ShieldCheck size={11} className={verified ? "text-up/80" : "text-white/30"} />
                {VERIFICATION_LABELS[item.verificationStatus] ?? item.verificationStatus}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/35 px-2.5 py-1 text-[10.5px] font-medium text-gold-100">
                <CategoryIcon category={item.category} size={12} className="text-gold-300" />
                {categoryLabel}
              </span>
              {typeof item.matchScore === "number" ? (
                <span className="hidden items-center gap-1 rounded-full border border-gold-200/18 bg-gold-700/30 px-2.5 py-1 text-[10.5px] font-medium text-gold-100 sm:inline-flex">
                  <Sparkles size={11} className="text-gold-300" />
                  {Math.round(item.matchScore)}% match
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={requireAuthThenSave}
            disabled={toggleSave.isPending}
            aria-label={saved ? "Remove from saved" : "Save opportunity"}
            aria-pressed={saved}
            className={cn(
              "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border transition-all duration-200 active:scale-95",
              saved
                ? "border-gold-200/45 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-8px_rgba(255,212,37,0.6)]"
                : "border-gold-200/18 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/40 hover:bg-gold-700/40 hover:text-gold-100"
            )}
          >
            {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
          </button>
        </div>

        <div className="min-w-0">
          <h3 className="font-serif text-[17px] leading-[1.25] font-bold tracking-[-0.015em] text-white sm:text-[18px]">
            <Link
              href={`/opportunities/details/${item.id}`}
              prefetch={false}
              className="line-clamp-2 break-words transition-colors hover:text-gold-200"
            >
              {title}
            </Link>
          </h3>
          <p className="mt-2 line-clamp-2 text-[12.5px] leading-relaxed break-words text-white/50">
            {summary || "Open the listing to view the full description and requirements."}
          </p>
        </div>

        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="max-w-[160px] truncate rounded-full border border-gold-200/12 bg-gold-950/35 px-2 py-0.5 text-[10.5px] text-gold-100/60"
              >
                {tag}
              </span>
            ))}
            {tags.length > 3 ? (
              <span className="px-1 py-0.5 text-[10.5px] text-white/25">+{tags.length - 3}</span>
            ) : null}
          </div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-white/50">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin size={13} className="shrink-0 text-gold-200/60" />
            <span className="truncate">{metaLine(item)}</span>
          </span>
          <span
            className={cn(
              "inline-flex min-w-0 items-center gap-1.5",
              compensation.muted ? "text-white/35" : "font-medium text-white/80"
            )}
          >
            <Wallet size={13} className="shrink-0 text-gold-200/60" />
            <span className="truncate">{compensation.text}</span>
          </span>
        </div>
      </div>

      <div
        className={cn(
          "mt-4 flex flex-col gap-3 border-t border-gold-200/12 pt-3.5",
          isList &&
            "sm:mt-0 sm:w-[212px] sm:shrink-0 sm:border-t-0 sm:border-l sm:border-gold-200/14 sm:pt-0 sm:pl-5"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StatusChip tone={deadlineTone} label={relativeDeadline(item.deadline)} />
            <EligibilityChip status={item.eligibilityStatus} />
          </div>
          {typeof item.matchScore === "number" ? (
            <span className="text-[11px] font-medium text-gold-200/75 sm:hidden">
              {Math.round(item.matchScore)}% match
            </span>
          ) : null}
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-white/35">
          <Clock size={12} />
          {item.deadline
            ? `Deadline ${formatDate(item.deadline)}`
            : `Published ${formatDate(item.publishedAt)}`}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Link
            href={`/opportunities/details/${item.id}`}
            prefetch={false}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 px-3.5 text-[12px] font-semibold whitespace-nowrap text-[#211a04] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_22px_-10px_rgba(255,212,37,0.5)] transition-all duration-200 hover:brightness-105 active:scale-[0.98]"
          >
            View details <ArrowUpRight size={13} />
          </Link>
          <a
            href={item.officialUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/20 px-3 text-[12px] font-medium whitespace-nowrap text-gold-100/85 transition-colors hover:border-gold-200/40 hover:bg-gold-700/40 hover:text-gold-100"
          >
            Apply <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </article>
  );
}

export function OpportunityCardGrid({
  items,
  layout = "grid",
}: {
  items: OpportunityCardType[];
  layout?: "grid" | "list";
}) {
  return (
    <div
      className={cn(
        layout === "list" ? "flex flex-col gap-3" : "grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
      )}
    >
      {items.map((item) => (
        <OpportunityCard key={item.id} item={item} layout={layout} />
      ))}
    </div>
  );
}

export function OpportunityCardSkeleton({ layout = "grid" }: { layout?: "grid" | "list" }) {
  return (
    <div
      className={cn(
        "flex animate-pulse flex-col gap-4 rounded-[20px] border border-gold-200/10 bg-gold-700/[0.08] p-4 sm:p-5",
        layout === "grid" && "min-h-[238px]"
      )}
      aria-hidden
    >
      <div className="flex items-center gap-3">
        <div className="size-11 rounded-[14px] bg-gold-700/25" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="h-2.5 w-24 rounded-full bg-gold-700/25" />
          <div className="h-2 w-16 rounded-full bg-gold-700/16" />
        </div>
        <div className="size-9 rounded-full bg-gold-700/20" />
      </div>
      <div className="flex flex-col gap-2">
        <div className="h-4 w-4/5 rounded-md bg-gold-700/25" />
        <div className="h-2.5 w-full rounded-full bg-gold-700/18" />
        <div className="h-2.5 w-2/3 rounded-full bg-gold-700/18" />
      </div>
      <div className="mt-auto flex gap-2">
        <div className="h-7 w-24 rounded-full bg-gold-700/18" />
        <div className="h-7 w-20 rounded-full bg-gold-700/18" />
      </div>
    </div>
  );
}

export function OpportunityGridSkeleton({
  count = 6,
  layout = "grid",
}: {
  count?: number;
  layout?: "grid" | "list";
}) {
  return (
    <div
      className={cn(
        layout === "list" ? "flex flex-col gap-3" : "grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
      )}
      role="status"
      aria-label="Loading opportunities"
    >
      {Array.from({ length: count }, (_, index) => (
        <OpportunityCardSkeleton key={index} layout={layout} />
      ))}
    </div>
  );
}

export function CompanyMark({
  name,
  logoUrl,
  size = 44,
}: {
  name: string;
  logoUrl?: string | null;
  size?: number;
}) {
  return (
    <div
      className="grid shrink-0 place-items-center overflow-hidden rounded-[14px] border border-gold-200/25 bg-gradient-to-br from-gold-600 via-gold-700 to-gold-950 font-serif font-bold text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.22)]"
      style={{ width: size, height: size, fontSize: size * 0.32 }}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-full object-contain p-1.5" loading="lazy" />
      ) : (
        initials(name || "Opportunity")
      )}
    </div>
  );
}

export function TrustNote({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[11px] text-white/35", className)}>
      <ShieldCheck size={12} className="text-gold-300/80" /> Listings show their source and verification status.
    </span>
  );
}
