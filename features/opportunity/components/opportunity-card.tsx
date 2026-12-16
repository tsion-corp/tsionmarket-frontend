"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, ExternalLink, MapPin, ShieldCheck } from "lucide-react";
import { StatusChip } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAuthSession } from "@/hooks/use-auth-session";
import { openSignIn } from "@/hooks/use-sign-in";
import { saveOpportunity, unsaveOpportunity } from "../lib/api";
import {
  CATEGORY_LABELS,
  MODE_LABELS,
  closingTone,
  formatCompensationDisplay,
  formatDate,
  formatLocation,
  initials,
  relativeDeadline,
} from "../lib/format";
import { categoryRoute } from "../lib/categories";
import type { OpportunityCard as OpportunityCardType } from "../lib/types";
import { EligibilityChip } from "./eligibility-chip";

interface OpportunityCardProps {
  item: OpportunityCardType;
  layout?: "grid" | "list";
  onChanged?: () => void;
}

export function OpportunityCard({ item, layout = "grid", onChanged }: OpportunityCardProps) {
  const { ready, authenticated } = useAuthSession();
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(Boolean(item.saved));
  const category = categoryRoute(item.category);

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

  const deadlineTone = closingTone(item.deadline, item.expired);
  const isList = layout === "list";

  return (
    <article
      className={cn(
        "ws-card group relative flex flex-col gap-4 p-5 transition-colors hover:border-white/20",
        isList && "sm:flex-row sm:items-start sm:gap-5"
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-[14px] border border-white/10 bg-white/6 font-serif text-[15px] font-bold text-white/85">
            {item.organizationLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.organizationLogoUrl}
                alt=""
                className="size-full object-contain p-1.5"
                loading="lazy"
              />
            ) : (
              initials(item.organizationName)
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-white/50">
              <span className="truncate font-medium text-white/70">{item.organizationName}</span>
              {category ? (
                <>
                  <span aria-hidden>·</span>
                  <Link
                    href={`${category.route}`}
                    className="rounded-full border border-white/10 bg-white/4 px-2 py-0.5 text-[11px] text-white/65 transition-colors hover:border-white/25 hover:text-white"
                  >
                    {CATEGORY_LABELS[item.category] ?? item.category}
                  </Link>
                </>
              ) : null}
            </div>
            <h3 className="mt-1 font-serif text-[18px] leading-snug font-bold tracking-[-0.01em] text-white">
              <Link
                href={`/opportunities/details/${item.id}`}
                className="hover:text-accent transition-colors"
              >
                {item.title}
              </Link>
            </h3>
          </div>
          <button
            type="button"
            onClick={requireAuthThenSave}
            disabled={toggleSave.isPending}
            aria-label={saved ? "Remove from saved" : "Save opportunity"}
            aria-pressed={saved}
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full border transition-colors",
              saved
                ? "border-accent/40 bg-accent/15 text-white"
                : "border-white/10 bg-white/4 text-white/55 hover:border-white/25 hover:text-white"
            )}
          >
            {saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
          </button>
        </div>

        <p className="line-clamp-3 text-[13px] leading-relaxed text-white/55">{item.summary}</p>

        <div className="flex flex-wrap gap-1.5">
          {(item.tags ?? []).slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-white/8 bg-white/4 px-2 py-0.5 text-[11px] text-white/50"
            >
              {tag}
            </span>
          ))}
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-white/55">
          <span className="inline-flex items-center gap-1.5">
            <MapPin size={13} className="text-white/40" />
            {formatLocation(item)}
            {item.location.mode && item.location.mode !== "UNSPECIFIED" ? (
              <span className="text-white/35">
                · {MODE_LABELS[item.location.mode] ?? item.location.mode}
              </span>
            ) : null}
          </span>
          <span className="font-medium text-white/80">{formatCompensationDisplay(item)}</span>
        </div>
      </div>

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 sm:border-t-0 sm:pt-0",
          isList
            ? "sm:w-[190px] sm:flex-col sm:items-stretch sm:border-l sm:border-white/8 sm:pl-5"
            : ""
        )}
      >
        <div className="flex flex-col items-start gap-1.5">
          {item.deadline ? (
            <StatusChip tone={deadlineTone} label={relativeDeadline(item.deadline)} />
          ) : (
            <StatusChip tone="done" label="No deadline" />
          )}
          <span className="text-[11px] text-white/40">
            {item.deadline
              ? `Deadline ${formatDate(item.deadline)}`
              : `Published ${formatDate(item.publishedAt)}`}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {typeof item.matchScore === "number" ? (
            <StatusChip tone="done" label={`${Math.round(item.matchScore)}% match`} />
          ) : null}
          <EligibilityChip status={item.eligibilityStatus} />
        </div>
        <div className="mt-1 flex w-full flex-wrap items-center gap-2 sm:mt-auto">
          <Link
            href={`/opportunities/details/${item.id}`}
            className="inline-flex h-8 flex-1 items-center justify-center rounded-full border border-white/12 bg-white/5 px-3 text-[12px] font-medium text-white/80 transition-colors hover:border-white/25 hover:text-white"
          >
            View details
          </Link>
          <a
            href={item.officialUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="text-ink inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-white px-3 text-[12px] font-semibold transition-opacity hover:opacity-90"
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
        layout === "list" ? "flex flex-col gap-3" : "grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      )}
    >
      {items.map((item) => (
        <OpportunityCard key={item.id} item={item} layout={layout} />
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
      className="grid shrink-0 place-items-center overflow-hidden rounded-[14px] border border-white/10 bg-white/6 font-serif font-bold text-white/85"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-full object-contain p-1.5" loading="lazy" />
      ) : (
        initials(name)
      )}
    </div>
  );
}

export function TrustNote() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-white/40">
      <ShieldCheck size={13} /> Listings show their source and verification status.
    </span>
  );
}
