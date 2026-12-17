"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  Flag,
  GraduationCap,
  HelpCircle,
  MapPin,
  MessageSquare,
  PenLine,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  Wallet,
  XCircle,
} from "lucide-react";
import { AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  createApplication,
  fetchApplicationRequirements,
  fetchApplications,
  fetchEligibility,
  fetchOpportunity,
  fetchSimilar,
  generateCoverLetter,
  interviewPreparation,
  optimizeCv,
  reportOpportunity,
  saveOpportunity,
  skillGapAnalysis,
  unsaveOpportunity,
} from "../lib/api";
import { categoryRoute } from "../lib/categories";
import {
  CATEGORY_LABELS,
  MODE_LABELS,
  STATUS_LABELS,
  VERIFICATION_LABELS,
  cleanInline,
  cleanText,
  closingTone,
  formatCompensationDisplay,
  formatDate,
  formatDateTime,
  formatEnum,
  hostnameFromUrl,
  relativeDeadline,
  splitParagraphs,
} from "../lib/format";
import { CategoryIcon } from "./category-icon";
import {
  CompanyMark,
  OpportunityCardGrid,
  OpportunityGridSkeleton,
  TrustNote,
} from "./opportunity-card";
import { EligibilityChip, VerificationChip } from "./eligibility-chip";
import {
  Panel,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
  textareaClass,
} from "./opportunities-shell";

const REPORT_REASONS = [
  "Suspected fraud or scam",
  "Expired or no longer available",
  "Misleading compensation or funding",
  "Incorrect or duplicate information",
  "Other",
];

const HIDDEN_DETAIL_KEYS = new Set([
  "slugSeed",
  "applicationForm",
  "publishedByOrganization",
  "attributionUrl",
  "sourceLegal",
  "feedTitle",
]);

const AI_TOOLS = [
  { id: "cv", label: "Tailor my CV", icon: FileCheck2, hint: "Highlight relevant experience" },
  { id: "letter", label: "Cover letter", icon: PenLine, hint: "Draft from your profile" },
  { id: "gap", label: "Skill gap", icon: Target, hint: "See what is missing" },
  {
    id: "interview",
    label: "Interview prep",
    icon: MessageSquare,
    hint: "Likely questions & focus",
  },
] as const;

function formatDetailValue(value: unknown): string | null {
  if (value === null || value === undefined || value === false) return null;
  if (typeof value === "string") return cleanInline(value) || null;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Yes" : null;
  if (Array.isArray(value)) {
    const values = value.map((item) => formatDetailValue(item)).filter(Boolean);
    return values.length > 0 ? values.join(", ") : null;
  }
  if (typeof value === "object") {
    const text = JSON.stringify(value);
    return text.length > 160 ? null : text;
  }
  return null;
}

function MetaTile({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-[16px] border border-gold-200/15 bg-gold-950/45 p-3 shadow-[inset_0_1px_0_rgba(251,234,167,0.06)] sm:p-3.5">
      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-medium tracking-[0.1em] text-gold-200/60 uppercase">
        {icon}
        {label}
      </p>
      <p className="text-[13px] leading-snug font-medium break-words text-gold-100/90">{value}</p>
      {sub ? <p className="mt-1 text-[11px] break-words text-white/45">{sub}</p> : null}
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[14px] border border-gold-200/12 bg-black/28 p-3">
      <p className="mb-1 text-[10px] font-medium tracking-[0.1em] text-gold-200/55 uppercase">
        {label}
      </p>
      <p className="text-[12.5px] leading-relaxed break-words text-white/80">{value}</p>
    </div>
  );
}

export function OpportunityDetailPage({ id }: { id: string }) {
  const router = useRouter();
  const signedIn = useSignedIn() === "yes";
  const queryClient = useQueryClient();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0] ?? "Other");
  const [reportDetails, setReportDetails] = useState("");
  const [saved, setSaved] = useState<boolean | null>(null);
  const [aiTool, setAiTool] = useState<"cv" | "letter" | "gap" | "interview" | null>(null);

  const detail = useQuery({
    queryKey: ["opportunity", "detail", id, signedIn],
    queryFn: () => fetchOpportunity(id, signedIn),
  });
  const opportunity = detail.data;

  const eligibility = useQuery({
    queryKey: ["opportunity", "eligibility", id, signedIn],
    queryFn: () => fetchEligibility(id, signedIn),
    enabled: signedIn && Boolean(opportunity),
  });
  const similar = useQuery({
    queryKey: ["opportunity", "similar", id, signedIn],
    queryFn: () => fetchSimilar(id, signedIn, 6),
    enabled: Boolean(opportunity),
  });
  const applications = useQuery({
    queryKey: ["opportunity", "applications", "all"],
    queryFn: () => fetchApplications({ page: 1, pageSize: 100 }),
    enabled: signedIn && Boolean(opportunity),
  });
  const existingApplication = applications.data?.items.find(
    (application) => application.opportunity.id === opportunity?.id
  );
  const requirements = useQuery({
    queryKey: ["opportunity", "application-requirements", existingApplication?.id],
    queryFn: () => fetchApplicationRequirements(existingApplication!.id),
    enabled: signedIn && Boolean(existingApplication?.id),
  });

  const cvMutation = useMutation({
    mutationFn: () => optimizeCv({ opportunityId: opportunity!.id }),
    onError: () => toast.error("Couldn't prepare your CV right now"),
  });
  const letterMutation = useMutation({
    mutationFn: () => generateCoverLetter({ opportunityId: opportunity!.id, tone: "professional" }),
    onError: () => toast.error("Couldn't generate a cover letter right now"),
  });
  const gapMutation = useMutation({
    mutationFn: () => skillGapAnalysis({ opportunityId: opportunity!.id }),
    onError: () => toast.error("Couldn't analyse your skill gap right now"),
  });
  const interviewMutation = useMutation({
    mutationFn: () => interviewPreparation({ opportunityId: opportunity!.id }),
    onError: () => toast.error("Couldn't prepare interview questions right now"),
  });

  const saveMutation = useMutation({
    mutationFn: async (nextSaved: boolean) =>
      nextSaved ? saveOpportunity(opportunity!.id) : unsaveOpportunity(opportunity!.id),
    onSuccess: (result) => {
      setSaved(result.saved);
      toast.success(result.saved ? "Saved to your opportunities" : "Removed from saved");
      void queryClient.invalidateQueries({ queryKey: ["opportunity"] });
    },
    onError: () => toast.error("Couldn't update saved state"),
  });

  const startApplication = useMutation({
    mutationFn: () => createApplication({ opportunityId: opportunity!.id }),
    onSuccess: (application) => {
      toast.success("Application draft ready");
      router.push(`/opportunities/applications/${application.id}`);
    },
    onError: () => toast.error("Couldn't start an application. Please try again."),
  });

  const reportMutation = useMutation({
    mutationFn: () =>
      reportOpportunity(opportunity!.id, {
        reason: reportReason,
        details: reportDetails.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Thanks — our moderation team will review this listing.");
      setReportOpen(false);
      setReportDetails("");
    },
    onError: () => toast.error("Couldn't submit the report"),
  });

  if (detail.isLoading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-8 w-28 animate-pulse rounded-full bg-gold-700/25" />
        <div className="h-[300px] animate-pulse rounded-[28px] border border-gold-200/10 bg-gold-700/[0.08]" />
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex flex-col gap-4">
            <div className="h-64 animate-pulse rounded-[22px] border border-gold-200/10 bg-gold-700/[0.08]" />
            <div className="h-48 animate-pulse rounded-[22px] border border-gold-200/10 bg-gold-700/[0.08]" />
          </div>
          <div className="h-72 animate-pulse rounded-[22px] border border-gold-200/10 bg-gold-700/[0.08]" />
        </div>
      </div>
    );
  }
  if (detail.isError || !opportunity) {
    return (
      <div>
        <Link
          href="/opportunities/explore"
          prefetch={false}
          className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/20 px-3 py-1.5 text-[12px] text-gold-100/80 hover:border-gold-200/40 hover:text-gold-100"
        >
          <ArrowLeft size={13} /> Back to explore
        </Link>
        <div className="rounded-[22px] border border-gold-200/12 bg-gradient-to-b from-white/[0.04] to-gold-700/[0.12] p-4">
          <AsyncError
            error={detail.error}
            subject="this opportunity"
            onRetry={() => void detail.refetch()}
          />
        </div>
      </div>
    );
  }

  const title = cleanInline(opportunity.title);
  const orgName = cleanInline(opportunity.organization.name);
  const isSaved = saved ?? Boolean(opportunity.saved);
  const category = categoryRoute(opportunity.category);
  const descriptionParagraphs = splitParagraphs(opportunity.description);
  const summaryText = cleanText(opportunity.summary);
  const cleanTags = [
    ...new Set(
      [...opportunity.tags, ...opportunity.subcategories].map(cleanInline).filter(Boolean)
    ),
  ];
  const detailEntries = Object.entries(opportunity.details ?? {})
    .filter(([key]) => !HIDDEN_DETAIL_KEYS.has(key))
    .map(([key, value]) => [key, formatDetailValue(value)] as const)
    .filter(([, value]) => Boolean(value));
  const compensationDisplay = cleanInline(
    formatCompensationDisplay({
      compensation: {
        display: "Not specified",
        type: opportunity.compensation.type,
        minimum: opportunity.compensation.minimum,
        maximum: opportunity.compensation.maximum,
        currency: opportunity.compensation.currency,
        period: opportunity.compensation.period,
        isPaid: opportunity.compensation.isPaid,
      },
      fundingType: opportunity.fundingType,
    }) || ""
  );
  const requirementList = opportunity.eligibility;
  const locationPrimary =
    cleanInline(
      [opportunity.location.city, opportunity.location.country].filter(Boolean).join(", ")
    ) ||
    MODE_LABELS[opportunity.location.mode] ||
    "Not specified";
  const locationSub =
    [
      MODE_LABELS[opportunity.location.mode] ?? opportunity.location.mode,
      opportunity.location.region,
    ]
      .map((v) => (v ? cleanInline(v) : ""))
      .filter(Boolean)
      .join(" · ") || "Participation mode not specified";
  const orgWebsiteHost = hostnameFromUrl(opportunity.organization.website);
  const officialHost = hostnameFromUrl(opportunity.application.officialUrl);
  const sourceName = cleanInline(opportunity.source.sourceName ?? "Organisation");
  const isNative = opportunity.application.method === "NATIVE";
  const hasEligibilityRules =
    requirementList.educationLevels.length > 0 ||
    requirementList.minimumExperienceYears !== null ||
    requirementList.nationalityRequirements.length > 0 ||
    requirementList.languages.length > 0 ||
    requirementList.minimumAge !== null ||
    requirementList.maximumAge !== null ||
    opportunity.location.eligibleCountries.length > 0 ||
    opportunity.location.excludedCountries.length > 0;

  const requireSignIn = () => {
    toast.info("Sign in with your TsionArk account to continue", {
      action: { label: "Sign in", onClick: openSignIn },
    });
  };

  const runAiTool = (tool: "cv" | "letter" | "gap" | "interview") => {
    if (!signedIn) {
      requireSignIn();
      return;
    }
    const sameTool = aiTool === tool;
    setAiTool(sameTool ? null : tool);
    if (sameTool) return;
    if (tool === "cv" && !cvMutation.data) cvMutation.mutate();
    if (tool === "letter" && !letterMutation.data) letterMutation.mutate();
    if (tool === "gap" && !gapMutation.data) gapMutation.mutate();
    if (tool === "interview" && !interviewMutation.data) interviewMutation.mutate();
  };

  const aiLoading =
    (aiTool === "cv" && cvMutation.isPending) ||
    (aiTool === "letter" && letterMutation.isPending) ||
    (aiTool === "gap" && gapMutation.isPending) ||
    (aiTool === "interview" && interviewMutation.isPending);

  const applyButtons = (size: "default" | "large" = "default") => (
    <div className="flex flex-col gap-2">
      <a
        href={opportunity.application.officialUrl}
        target="_blank"
        rel="noreferrer noopener"
        className={cn(primaryButtonClass, "w-full", size === "large" && "h-11")}
      >
        {isNative ? "Open application" : "Official application"} <ExternalLink size={14} />
      </a>
      {existingApplication ? (
        <Link
          href={`/opportunities/applications/${existingApplication.id}`}
          prefetch={false}
          className={cn(secondaryButtonClass, "w-full", size === "large" && "h-11")}
        >
          <FileText size={14} /> View application ·{" "}
          {STATUS_LABELS[existingApplication.status] ?? existingApplication.status}
        </Link>
      ) : (
        <button
          type="button"
          className={cn(secondaryButtonClass, "w-full", size === "large" && "h-11")}
          disabled={startApplication.isPending}
          onClick={() => (signedIn ? startApplication.mutate() : requireSignIn())}
        >
          <Sparkles size={14} />
          {startApplication.isPending ? "Preparing…" : "Apply with AI assistance"}
        </button>
      )}
    </div>
  );

  const matchSummary = (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <EligibilityChip status={opportunity.eligibilityStatus ?? eligibility.data?.status} />
        {typeof opportunity.matchScore === "number" ? (
          <span className="font-serif text-[13px] font-bold text-gold-200">
            {Math.round(opportunity.matchScore)}% relevance
          </span>
        ) : null}
      </div>
      <p className="text-[12px] leading-relaxed text-white/45">
        {!signedIn
          ? "Sign in to see your eligibility and relevance score."
          : opportunity.eligibilityStatus === "INELIGIBLE"
            ? "One or more mandatory requirements are not met. Review the eligibility section before applying."
            : "Eligibility is assessed before ranking. Relevance is not a probability of acceptance."}
      </p>
    </div>
  );

  return (
    <div>
      <Link
        href={category?.route ?? "/opportunities/explore"}
        prefetch={false}
        className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/20 px-3 py-1.5 text-[12px] text-gold-100/80 transition-colors hover:border-gold-200/40 hover:bg-gold-700/35 hover:text-gold-100"
      >
        <ArrowLeft size={13} /> Back to {category?.label ?? "explore"}
      </Link>

      <section className="relative mb-5 overflow-hidden rounded-[28px] border border-gold-200/25 bg-[linear-gradient(135deg,#584b12_0%,#493d0f_28%,#241f07_58%,#0c0a04_100%)] p-5 shadow-[inset_0_1px_0_rgba(251,234,167,0.22),0_28px_80px_-42px_rgba(88,75,18,0.95)] sm:p-7">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-44 -right-20 h-[420px] w-[520px] rounded-full bg-[radial-gradient(circle_at_center,rgba(255,212,37,0.28),rgba(251,234,167,0.08)_40%,transparent_68%)] blur-2xl"
        />
        <div className="relative">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <CompanyMark name={orgName} logoUrl={opportunity.organization.logoUrl} size={58} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {category ? (
                    <Link
                      href={category.route}
                      prefetch={false}
                      className="inline-flex items-center gap-1.5 rounded-full border border-gold-200/25 bg-gold-200/10 px-2.5 py-1 text-[10.5px] font-medium text-gold-200 transition-colors hover:border-gold-200/45 hover:bg-gold-200/15 hover:text-gold-100"
                    >
                      <CategoryIcon category={opportunity.category} size={11} />
                      {CATEGORY_LABELS[opportunity.category]}
                    </Link>
                  ) : null}
                  <VerificationChip status={opportunity.verificationStatus} />
                  <EligibilityChip status={opportunity.eligibilityStatus} />
                </div>
                <h1 className="ws-display mt-3 max-w-3xl font-serif text-[26px] leading-[1.06] tracking-[-0.03em] break-words text-white sm:text-[34px] lg:text-[40px]">
                  {title}
                </h1>
                <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gold-100/75">
                  <span className="font-medium text-gold-100">{orgName}</span>
                  {opportunity.organization.verified ? (
                    <span className="text-up inline-flex items-center gap-1 text-[11px]">
                      <CheckCircle2 size={12} /> Verified organisation
                    </span>
                  ) : null}
                  {opportunity.organization.website ? (
                    <>
                      <span className="text-white/25">·</span>
                      <a
                        href={opportunity.organization.website}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-gold-100/70 underline decoration-gold-200/25 underline-offset-2 transition-colors hover:text-gold-200"
                      >
                        {orgWebsiteHost ?? "Organisation website"} <ExternalLink size={11} />
                      </a>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!signedIn) return requireSignIn();
                  saveMutation.mutate(!isSaved);
                }}
                disabled={saveMutation.isPending}
                className={cn(
                  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium transition-all active:scale-[0.98]",
                  isSaved
                    ? "border-gold-200/45 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-8px_rgba(255,212,37,0.6)]"
                    : "border-gold-200/25 bg-black/20 text-gold-100 hover:border-gold-200/50 hover:bg-gold-700/35 hover:text-gold-100"
                )}
              >
                {isSaved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                {isSaved ? "Saved" : "Save"}
              </button>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(window.location.href)
                    .then(() => toast.success("Link copied"))
                    .catch(() => toast.error("Couldn't copy link"));
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-gold-200/25 bg-black/20 px-3.5 text-[12px] font-medium text-gold-100 transition-colors hover:border-gold-200/50 hover:bg-gold-700/35 hover:text-gold-100"
              >
                <Share2 size={14} /> Share
              </button>
              <button
                type="button"
                onClick={() => (signedIn ? setReportOpen((open) => !open) : requireSignIn())}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-gold-200/25 bg-black/20 px-3.5 text-[12px] font-medium text-gold-100 transition-colors hover:border-gold-200/50 hover:bg-gold-700/35 hover:text-gold-100"
              >
                <Flag size={14} /> Report
              </button>
            </div>
          </div>

          {reportOpen ? (
            <div className="relative mt-4 flex flex-col gap-3 rounded-[18px] border border-gold-200/20 bg-black/35 p-4">
              <p className="text-[13px] font-medium text-white">Report this opportunity</p>
              <select
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
                className={inputClass}
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              <textarea
                className={textareaClass}
                placeholder="Add details (optional)"
                value={reportDetails}
                onChange={(event) => setReportDetails(event.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={reportMutation.isPending}
                  onClick={() => reportMutation.mutate()}
                >
                  {reportMutation.isPending ? "Submitting…" : "Submit report"}
                </button>
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => setReportOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          <div className="relative mt-5 grid grid-cols-2 gap-2.5 border-t border-gold-200/18 pt-5 sm:gap-3 lg:grid-cols-4">
            <MetaTile
              icon={<MapPin size={12} />}
              label="Location"
              value={locationPrimary}
              sub={locationSub}
            />
            <MetaTile
              icon={<Wallet size={12} />}
              label="Compensation"
              value={
                compensationDisplay && compensationDisplay !== "Not specified"
                  ? compensationDisplay
                  : "Not specified"
              }
              sub={formatEnum(opportunity.compensation.type)}
            />
            <MetaTile
              icon={<CalendarClock size={12} />}
              label="Deadline"
              value={
                opportunity.application.deadline
                  ? formatDate(opportunity.application.deadline)
                  : "No deadline listed"
              }
              sub={
                opportunity.application.deadline
                  ? relativeDeadline(opportunity.application.deadline)
                  : "Rolling or unspecified"
              }
            />
            <MetaTile
              icon={<GraduationCap size={12} />}
              label="Application"
              value={isNative ? "Apply on TsionArk" : "Official site"}
              sub={
                opportunity.application.applicationFee
                  ? `Fee ${opportunity.application.feeCurrency ?? ""} ${opportunity.application.applicationFee}`
                  : "No application fee listed"
              }
            />
          </div>

          <div className="relative mt-4 flex flex-col gap-2.5 sm:flex-row lg:hidden">
            <a
              href={opportunity.application.officialUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={cn(primaryButtonClass, "h-11 flex-1")}
            >
              {isNative ? "Open application" : "Official application"} <ExternalLink size={14} />
            </a>
            {existingApplication ? (
              <Link
                href={`/opportunities/applications/${existingApplication.id}`}
                prefetch={false}
                className={cn(secondaryButtonClass, "h-11 flex-1")}
              >
                <FileText size={14} /> View application
              </Link>
            ) : (
              <button
                type="button"
                className={cn(secondaryButtonClass, "h-11 flex-1")}
                disabled={startApplication.isPending}
                onClick={() => (signedIn ? startApplication.mutate() : requireSignIn())}
              >
                <Sparkles size={14} />
                {startApplication.isPending ? "Preparing…" : "Apply with AI assistance"}
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="About this opportunity" icon={<FileText size={15} />}>
            {descriptionParagraphs.length > 0 ? (
              <div className="flex flex-col gap-3.5 text-[13.5px] leading-7 text-white/65">
                {descriptionParagraphs.map((paragraph, index) => (
                  <p key={index} className="break-words whitespace-pre-line">
                    {paragraph}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-[13.5px] leading-relaxed text-white/50">
                {summaryText || "No description was provided for this listing."}
              </p>
            )}
            {cleanTags.length > 0 ? (
              <div className="mt-5 flex flex-wrap gap-1.5 border-t border-gold-200/12 pt-4">
                {cleanTags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-gold-200/15 bg-gold-700/20 px-2.5 py-1 text-[11px] text-gold-100/75"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </Panel>

          {detailEntries.length > 0 ? (
            <Panel title="Programme details" icon={<ClipboardList size={15} />}>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {detailEntries.map(([key, value]) => (
                  <DetailItem key={key} label={formatEnum(key)} value={value as string} />
                ))}
              </div>
            </Panel>
          ) : null}

          <Panel title="Eligibility requirements" icon={<ShieldCheck size={15} />}>
            {hasEligibilityRules ? (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {requirementList.nationalityRequirements.length > 0 ? (
                  <DetailItem
                    label="Nationality / region"
                    value={requirementList.nationalityRequirements.map(cleanInline).join(", ")}
                  />
                ) : null}
                {opportunity.location.eligibleCountries.length > 0 ? (
                  <DetailItem
                    label="Eligible countries"
                    value={opportunity.location.eligibleCountries.map(cleanInline).join(", ")}
                  />
                ) : null}
                {opportunity.location.excludedCountries.length > 0 ? (
                  <DetailItem
                    label="Excluded countries"
                    value={opportunity.location.excludedCountries.map(cleanInline).join(", ")}
                  />
                ) : null}
                {requirementList.educationLevels.length > 0 ? (
                  <DetailItem
                    label="Education"
                    value={requirementList.educationLevels.map(formatEnum).join(", ")}
                  />
                ) : null}
                {requirementList.minimumExperienceYears !== null ? (
                  <DetailItem
                    label="Experience"
                    value={`${requirementList.minimumExperienceYears}+ years`}
                  />
                ) : null}
                {requirementList.minimumAge !== null || requirementList.maximumAge !== null ? (
                  <DetailItem
                    label="Age"
                    value={`${requirementList.minimumAge !== null ? `${requirementList.minimumAge}+` : "Any"}${
                      requirementList.maximumAge !== null ? ` to ${requirementList.maximumAge}` : ""
                    }`}
                  />
                ) : null}
                {requirementList.languages.length > 0 ? (
                  <DetailItem
                    label="Languages"
                    value={requirementList.languages.map(cleanInline).join(", ")}
                  />
                ) : null}
                {requirementList.visaSponsorship !== null ? (
                  <DetailItem
                    label="Visa sponsorship"
                    value={requirementList.visaSponsorship ? "Available" : "Not available"}
                  />
                ) : null}
              </div>
            ) : (
              <p className="text-[13px] leading-relaxed text-white/50">
                No mandatory eligibility restrictions are stated. Always confirm requirements on the
                official source before applying.
              </p>
            )}

            {signedIn && eligibility.data ? (
              <div className="mt-4 rounded-[18px] border border-gold-200/15 bg-gold-950/40 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-white">Your eligibility assessment</p>
                  <EligibilityChip status={eligibility.data.status} />
                </div>
                <ul className="flex flex-col gap-2">
                  {eligibility.data.reasons.map((reason, index) => (
                    <li
                      key={`${reason.rule}-${index}`}
                      className="flex items-start gap-2 text-[12.5px]"
                    >
                      {reason.status === "satisfied" ? (
                        <CheckCircle2 size={14} className="text-up mt-0.5 shrink-0" />
                      ) : reason.status === "failed" ? (
                        <XCircle size={14} className="text-down mt-0.5 shrink-0" />
                      ) : (
                        <HelpCircle size={14} className="mt-0.5 shrink-0 text-gold-200/60" />
                      )}
                      <span className="break-words text-white/65">{reason.detail}</span>
                    </li>
                  ))}
                </ul>
                {typeof eligibility.data.relevanceScore === "number" ? (
                  <div className="mt-4 border-t border-gold-200/12 pt-4">
                    <div className="mb-3 flex items-end justify-between gap-3">
                      <span className="text-[12px] text-white/45">Relevance score</span>
                      <span className="font-serif text-[20px] leading-none font-bold text-white">
                        {eligibility.data.relevanceScore}%
                      </span>
                    </div>
                    <div className="grid gap-2">
                      {Object.entries(eligibility.data.breakdown ?? {}).map(([key, value]) => (
                        <div key={key} className="flex items-center gap-2.5 text-[11.5px]">
                          <span className="w-[92px] shrink-0 text-white/40">{formatEnum(key)}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gold-900/70">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-gold-700 via-gold-400 to-gold-200"
                              style={{
                                width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`,
                              }}
                            />
                          </div>
                          <span className="w-9 text-right text-white/55">
                            {Math.round(Math.max(0, Math.min(1, value)) * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-[11px] leading-relaxed text-white/30">
                      Relevance is not a probability of acceptance. Mandatory eligibility is checked
                      separately.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : !signedIn ? (
              <div className="mt-4 flex flex-col items-start gap-2.5 rounded-[18px] border border-gold-200/15 bg-gold-950/40 p-4 text-[12.5px] text-gold-100/75">
                <p>Sign in to see whether your profile meets these requirements.</p>
                <button type="button" onClick={openSignIn} className={smallButtonClass}>
                  Sign in to check eligibility
                </button>
              </div>
            ) : null}
          </Panel>

          <Panel title="Application process" icon={<FileCheck2 size={15} />}>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-[16px] border border-gold-200/12 bg-black/28 p-4">
                <p className="mb-2.5 flex items-center gap-2 text-[10.5px] font-medium tracking-[0.1em] text-gold-200/55 uppercase">
                  <FileText size={12} /> Required documents
                </p>
                {opportunity.application.requiredDocuments.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {opportunity.application.requiredDocuments.map((doc) => (
                      <li key={doc} className="flex items-center gap-2 text-[13px] text-white/70">
                        <span className="size-1 shrink-0 rounded-full bg-gold-400" />{" "}
                        {formatEnum(doc)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-white/45">No specific documents listed.</p>
                )}
              </div>
              <div className="rounded-[16px] border border-gold-200/12 bg-black/28 p-4">
                <p className="mb-2.5 flex items-center gap-2 text-[10.5px] font-medium tracking-[0.1em] text-gold-200/55 uppercase">
                  <Send size={12} /> How to apply
                </p>
                <p className="text-[12.5px] leading-relaxed text-white/60">
                  {isNative
                    ? "Submit directly through TsionArk. Prepare your profile, generate documents, approve and submit from your application dashboard."
                    : "Open the official application page to complete your submission. TsionArk can help you prepare your CV, cover letter and answers, then track your progress."}
                </p>
                {officialHost ? (
                  <p className="mt-2.5 text-[11px] text-white/35">
                    Official destination: <span className="text-white/55">{officialHost}</span>
                  </p>
                ) : null}
              </div>
            </div>

            {signedIn && requirements.data ? (
              <div className="mt-4 border-t border-gold-200/12 pt-4">
                <p className="mb-3 text-[10.5px] font-medium tracking-[0.1em] text-gold-200/55 uppercase">
                  Your application checklist
                </p>
                <ul className="grid gap-2.5 sm:grid-cols-2">
                  {requirements.data.steps.map((step) => (
                    <li key={step.id} className="flex items-start gap-2 text-[12.5px]">
                      {step.done ? (
                        <CheckCircle2 size={14} className="text-up mt-0.5 shrink-0" />
                      ) : (
                        <span className="mt-[3px] size-3 shrink-0 rounded-full border border-gold-200/40" />
                      )}
                      <span className={step.done ? "text-white/75" : "text-white/45"}>
                        {step.label}
                      </span>
                    </li>
                  ))}
                </ul>
                {!existingApplication ? (
                  <p className="mt-3 text-[11.5px] leading-relaxed text-white/35">
                    Start an application to generate documents, prepare responses and track
                    progress.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4 flex flex-col gap-1.5 border-t border-gold-200/12 pt-4 text-[11.5px] leading-relaxed text-white/45">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ShieldCheck size={13} className="text-gold-300/80" />
                <span>Source: {sourceName}</span>
                <span>· Last verified {formatDateTime(opportunity.source.lastVerifiedAt)}</span>
                {opportunity.source.attributionText ? (
                  <span>· {cleanInline(opportunity.source.attributionText)}</span>
                ) : null}
              </p>
              <p>
                {VERIFICATION_LABELS[opportunity.verificationStatus] ??
                  opportunity.verificationStatus}
                . Verification labels reduce risk but do not guarantee an opportunity is risk-free.
              </p>
              <TrustNote />
            </div>
          </Panel>

          <Panel
            title="AI application assistant"
            icon={<Sparkles size={15} />}
            subtitle="Drafts are built from your universal profile — review everything before submitting."
          >
            {!signedIn ? (
              <div className="flex flex-col items-start gap-3 text-[13px] text-white/55">
                <p>
                  Sign in to generate a tailored CV, cover letter, skill-gap analysis and interview
                  preparation from your profile.
                </p>
                <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
                  Sign in to use AI tools
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {AI_TOOLS.map((tool) => {
                    const Icon = tool.icon;
                    const active = aiTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => runAiTool(tool.id)}
                        className={cn(
                          "flex cursor-pointer flex-col items-start gap-2 rounded-[16px] border p-3 text-left transition-all duration-200 active:scale-[0.99]",
                          active
                            ? "border-gold-200/45 bg-gold-700/45 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]"
                            : "border-gold-200/12 bg-gold-950/40 hover:border-gold-200/35 hover:bg-gold-700/25"
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 place-items-center rounded-[10px] border",
                            active
                              ? "border-gold-200/30 bg-gold-700/60 text-gold-200"
                              : "border-gold-200/12 bg-gold-700/20 text-gold-200/70"
                          )}
                        >
                          <Icon size={15} />
                        </span>
                        <span className="text-[12.5px] font-medium text-white/85">
                          {tool.label}
                        </span>
                        <span className="text-[10.5px] leading-snug text-white/35">
                          {tool.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {aiTool ? (
                  <div className="mt-4 rounded-[18px] border border-gold-200/15 bg-gold-950/40 p-4">
                    {aiLoading ? (
                      <AsyncLoading rows={3} label="Preparing AI assistance" />
                    ) : aiTool === "cv" && cvMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-white">Tailored CV draft</p>
                          <span className="text-[11px] text-white/35">
                            Provider: {cvMutation.data.provider}
                          </span>
                        </div>
                        <pre className="max-h-[320px] overflow-auto rounded-[14px] border border-gold-200/15 bg-black/40 p-3.5 font-sans text-[12px] leading-relaxed break-words whitespace-pre-wrap text-gold-100/80">
                          {cvMutation.data.cvText}
                        </pre>
                        <div className="flex flex-wrap gap-1.5">
                          {cvMutation.data.matchedSkills.slice(0, 8).map((skill) => (
                            <StatusChip key={skill} tone="win" label={skill} />
                          ))}
                          {cvMutation.data.missingSkills.slice(0, 8).map((skill) => (
                            <StatusChip key={skill} tone="neutral" label={`Missing: ${skill}`} />
                          ))}
                        </div>
                        {cvMutation.data.suggestions.length > 0 ? (
                          <ul className="list-disc space-y-1 pl-4 text-[12px] text-white/55">
                            {cvMutation.data.suggestions.map((suggestion) => (
                              <li key={suggestion}>{suggestion}</li>
                            ))}
                          </ul>
                        ) : null}
                        <button
                          type="button"
                          className={cn(smallButtonClass, "self-start")}
                          onClick={() => {
                            void navigator.clipboard?.writeText(cvMutation.data.cvText);
                            toast.success("CV draft copied");
                          }}
                        >
                          <Copy size={12} /> Copy CV text
                        </button>
                      </div>
                    ) : aiTool === "letter" && letterMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-white">Cover letter draft</p>
                          <span className="text-[11px] text-white/35">
                            Provider: {letterMutation.data.provider}
                          </span>
                        </div>
                        <pre className="max-h-[320px] overflow-auto rounded-[14px] border border-gold-200/15 bg-black/40 p-3.5 font-sans text-[12px] leading-relaxed break-words whitespace-pre-wrap text-gold-100/80">
                          {letterMutation.data.coverLetter}
                        </pre>
                        <button
                          type="button"
                          className={cn(smallButtonClass, "self-start")}
                          onClick={() => {
                            void navigator.clipboard?.writeText(letterMutation.data.coverLetter);
                            toast.success("Cover letter copied");
                          }}
                        >
                          <Copy size={12} /> Copy cover letter
                        </button>
                      </div>
                    ) : aiTool === "gap" && gapMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-white">Skill gap analysis</p>
                          <StatusChip
                            tone="done"
                            label={`${gapMutation.data.readinessPercent}% readiness`}
                          />
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {gapMutation.data.matched.map((skill) => (
                            <StatusChip key={skill} tone="win" label={skill} />
                          ))}
                          {gapMutation.data.missingRequired.map((skill) => (
                            <StatusChip key={skill} tone="pending" label={`Missing: ${skill}`} />
                          ))}
                        </div>
                        {gapMutation.data.recommendations.length > 0 ? (
                          <ul className="list-disc space-y-1 pl-4 text-[12px] text-white/55">
                            {gapMutation.data.recommendations.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-[12px] text-white/50">
                            No required skill gaps detected.
                          </p>
                        )}
                      </div>
                    ) : aiTool === "interview" && interviewMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <p className="text-[13px] font-medium text-white">Interview preparation</p>
                        <ol className="flex flex-col gap-3">
                          {interviewMutation.data.questions.map((item, index) => (
                            <li key={index} className="text-[12.5px]">
                              <p className="font-medium text-white/80">{item.question}</p>
                              <p className="mt-0.5 leading-relaxed text-white/45">
                                {item.guidance}
                              </p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-white/45">
                        Select a tool above to see results here.
                      </p>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </Panel>
        </div>

        <aside className="hidden flex-col gap-4 lg:sticky lg:top-[96px] lg:flex lg:self-start">
          <div className="rounded-[22px] border border-gold-200/25 bg-[linear-gradient(145deg,#584b12_0%,#3b320c_38%,#171304_100%)] p-5 shadow-[inset_0_1px_0_rgba(251,234,167,0.2),0_22px_60px_-34px_rgba(88,75,18,0.9)]">
            <div className="mb-3 flex items-end justify-between gap-3">
              <p className="text-[10.5px] font-medium tracking-[0.1em] text-gold-200/70 uppercase">
                Your match
              </p>
              {typeof opportunity.matchScore === "number" ? (
                <span className="font-serif text-[26px] leading-none font-bold text-gold-200">
                  {Math.round(opportunity.matchScore)}%
                </span>
              ) : null}
            </div>
            <div className="mb-4">{matchSummary}</div>
            {applyButtons()}
            {opportunity.application.deadline ? (
              <div className="mt-4 border-t border-gold-200/18 pt-3.5">
                <StatusChip
                  tone={closingTone(opportunity.application.deadline)}
                  label={relativeDeadline(opportunity.application.deadline)}
                />
                <p className="mt-1.5 text-[11.5px] text-white/40">
                  Deadline {formatDate(opportunity.application.deadline)}
                </p>
              </div>
            ) : null}
          </div>

          <div className="rounded-[22px] border border-gold-200/14 bg-gradient-to-b from-white/[0.04] to-gold-700/[0.14] p-5 text-[11.5px] leading-relaxed text-white/45">
            <p className="mb-2 text-[10.5px] font-medium tracking-[0.1em] text-gold-200/70 uppercase">
              About this listing
            </p>
            <div className="flex flex-col gap-1">
              <p>Published {formatDate(opportunity.publishedAt ?? opportunity.createdAt)}</p>
              <p>First seen {formatDate(opportunity.source.firstSeenAt)}</p>
              {opportunity.source.originalUrl ? (
                <a
                  href={opportunity.source.originalUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="mt-1 inline-flex items-start gap-1 break-all text-gold-100/75 underline decoration-gold-200/25 underline-offset-2 hover:text-gold-200"
                >
                  View original source <ExternalLink size={11} className="mt-0.5 shrink-0" />
                </a>
              ) : null}
            </div>
          </div>
        </aside>
      </div>

      {similar.isLoading ? (
        <section className="mt-10">
          <h2 className="mb-4 font-serif text-[20px] font-bold text-white sm:text-[22px]">
            Similar opportunities
          </h2>
          <OpportunityGridSkeleton count={3} />
        </section>
      ) : similar.isError ? (
        <section className="mt-10">
          <h2 className="mb-4 font-serif text-[20px] font-bold text-white sm:text-[22px]">
            Similar opportunities
          </h2>
          <div className="rounded-[22px] border border-gold-200/12 bg-gradient-to-b from-white/[0.04] to-gold-700/[0.12] p-4">
            <AsyncError
              error={similar.error}
              subject="similar opportunities"
              onRetry={() => void similar.refetch()}
            />
          </div>
        </section>
      ) : similar.data && similar.data.length > 0 ? (
        <section className="mt-10">
          <div className="mb-4 flex flex-col items-start gap-2 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
            <div>
              <h2 className="font-serif text-[20px] leading-tight font-bold tracking-[-0.015em] text-white sm:text-[22px]">
                Similar opportunities
              </h2>
              <p className="mt-1 text-[12.5px] text-gold-100/50">
                More roles and programmes like this one.
              </p>
            </div>
            <Link
              href={category?.route ?? "/opportunities/explore"}
              prefetch={false}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/25 px-3 text-[12px] font-medium text-gold-100/85 transition-colors hover:border-gold-200/40 hover:bg-gold-700/45 hover:text-gold-100"
            >
              See all
            </Link>
          </div>
          <OpportunityCardGrid items={similar.data} />
        </section>
      ) : null}
    </div>
  );
}
