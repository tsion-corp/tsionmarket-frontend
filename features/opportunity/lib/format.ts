import type { OpportunityCategory, OpportunityCard } from "./types";

export const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  EMPLOYMENT: "Employment",
  HACKATHON: "Hackathon",
  SCHOLARSHIP: "Scholarship",
  FELLOWSHIP: "Fellowship",
  GRANT: "Grant",
  INTERNSHIP: "Internship",
  ACCELERATOR: "Accelerator",
  COMPETITION: "Competition",
  BOUNTY: "Bounty",
  BOOTCAMP: "Bootcamp",
  CONFERENCE: "Conference",
  FREELANCING: "Freelancing",
};

export const CATEGORY_PLURAL: Record<OpportunityCategory, string> = {
  EMPLOYMENT: "Jobs",
  HACKATHON: "Hackathons",
  SCHOLARSHIP: "Scholarships",
  FELLOWSHIP: "Fellowships",
  GRANT: "Grants",
  INTERNSHIP: "Internships",
  ACCELERATOR: "Accelerators",
  COMPETITION: "Competitions",
  BOUNTY: "Bounties",
  BOOTCAMP: "Bootcamps",
  CONFERENCE: "Conferences",
  FREELANCING: "Freelancing",
};

export const MODE_LABELS: Record<string, string> = {
  REMOTE: "Remote",
  ONSITE: "Onsite",
  HYBRID: "Hybrid",
  UNSPECIFIED: "Location flexible",
};

export const VERIFICATION_LABELS: Record<string, string> = {
  OFFICIAL_SOURCE_CONFIRMED: "Official source",
  ORGANIZATION_VERIFIED: "Verified organisation",
  COMMUNITY_SUBMITTED: "Community submitted",
  UNVERIFIED: "Unverified",
  SUSPICIOUS: "Suspicious",
  REMOVED: "Removed",
};

export const STATUS_LABELS: Record<string, string> = {
  SAVED: "Saved",
  DRAFT: "Draft",
  AWAITING_APPROVAL: "Awaiting approval",
  SUBMITTING: "Submitting",
  SUBMITTED: "Submitted",
  SUBMISSION_UNCONFIRMED: "Awaiting confirmation",
  UNDER_REVIEW: "Under review",
  SHORTLISTED: "Shortlisted",
  INTERVIEW: "Interview",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
  FAILED: "Failed",
};

export const ELIGIBILITY_LABELS: Record<string, string> = {
  ELIGIBLE: "Eligible",
  LIKELY_ELIGIBLE: "Likely eligible",
  INELIGIBLE: "Not eligible",
  UNKNOWN: "Complete profile to check",
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function relativeDeadline(value: string | null | undefined): string {
  if (!value) return "No deadline";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No deadline";
  const diff = date.getTime() - Date.now();
  if (diff < 0) return "Closed";
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "Closes today";
  if (days === 1) return "1 day left";
  if (days < 30) return `${days} days left`;
  const weeks = Math.floor(days / 7);
  if (weeks < 10) return `${weeks} weeks left`;
  const months = Math.floor(days / 30);
  return `${months} months left`;
}

export function closingTone(
  value: string | null | undefined,
  expired?: boolean
): "live" | "pending" | "loss" | "done" {
  if (expired) return "loss";
  if (!value) return "done";
  const diff = new Date(value).getTime() - Date.now();
  if (Number.isNaN(diff) || diff < 0) return "loss";
  if (diff < 7 * 24 * 60 * 60 * 1000) return "pending";
  return "live";
}

export function formatCompensationDisplay(
  card: Pick<OpportunityCard, "compensation" | "fundingType">
): string {
  if (card.compensation.display && card.compensation.display !== "Not specified") {
    return card.compensation.display;
  }
  if (card.fundingType === "FULLY_FUNDED") return "Fully funded";
  if (card.fundingType === "PARTIALLY_FUNDED") return "Partially funded";
  if (card.fundingType === "FREE") return "Free";
  return "Not specified";
}

export function formatLocation(card: Pick<OpportunityCard, "location">): string {
  const parts = [card.location.city, card.location.country].filter(Boolean);
  if (parts.length > 0) return parts.join(", ");
  return MODE_LABELS[card.location.mode] ?? "Location flexible";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatEnum(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
