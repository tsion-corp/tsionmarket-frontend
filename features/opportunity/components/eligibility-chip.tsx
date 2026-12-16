"use client";

import { StatusChip, type StatusTone } from "@/components/ui/status-chip";
import { ELIGIBILITY_LABELS, VERIFICATION_LABELS } from "../lib/format";
import type { EligibilityStatusValue } from "../lib/types";

const ELIGIBILITY_TONE: Record<string, StatusTone> = {
  ELIGIBLE: "win",
  LIKELY_ELIGIBLE: "pending",
  INELIGIBLE: "loss",
  UNKNOWN: "neutral",
};

export function EligibilityChip({
  status,
  className,
}: {
  status: EligibilityStatusValue | string | undefined;
  className?: string;
}) {
  if (!status) return null;
  const tone = ELIGIBILITY_TONE[status] ?? "neutral";
  return (
    <StatusChip tone={tone} label={ELIGIBILITY_LABELS[status] ?? status} className={className} />
  );
}

export function VerificationChip({ status, className }: { status: string; className?: string }) {
  const tone: StatusTone =
    status === "OFFICIAL_SOURCE_CONFIRMED" || status === "ORGANIZATION_VERIFIED"
      ? "done"
      : status === "SUSPICIOUS"
        ? "loss"
        : "neutral";
  return (
    <StatusChip
      tone={tone}
      label={VERIFICATION_LABELS[status] ?? status.toLowerCase().replace(/_/g, " ")}
      className={className}
    />
  );
}
