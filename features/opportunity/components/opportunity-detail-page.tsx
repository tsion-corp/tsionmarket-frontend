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
  ExternalLink,
  FileText,
  Flag,
  GraduationCap,
  HelpCircle,
  MapPin,
  Share2,
  Sparkles,
  Wallet,
  XCircle,
} from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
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
  closingTone,
  formatCompensationDisplay,
  formatDate,
  formatDateTime,
  formatEnum,
  relativeDeadline,
} from "../lib/format";
import { CompanyMark, OpportunityCardGrid, TrustNote } from "./opportunity-card";
import { EligibilityChip, VerificationChip } from "./eligibility-chip";
import {
  Panel,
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

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-white/6 py-2.5 last:border-b-0">
      <span className="text-[12px] text-white/45">{label}</span>
      <span className="text-right text-[12.5px] font-medium text-white/80">{children}</span>
    </div>
  );
}

function formatDetailValue(value: unknown): string | null {
  if (value === null || value === undefined || value === false) return null;
  if (typeof value === "string") return value.trim() || null;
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

const HIDDEN_DETAIL_KEYS = new Set([
  "slugSeed",
  "applicationForm",
  "publishedByOrganization",
  "attributionUrl",
  "sourceLegal",
  "feedTitle",
]);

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
    return <AsyncLoading rows={8} label="Loading opportunity" />;
  }
  if (detail.isError || !opportunity) {
    return (
      <div>
        <Link
          href="/opportunities/explore"
          className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-white/55 hover:text-white"
        >
          <ArrowLeft size={14} /> Back to explore
        </Link>
        <AsyncError
          error={detail.error}
          subject="this opportunity"
          onRetry={() => void detail.refetch()}
        />
      </div>
    );
  }

  const isSaved = saved ?? Boolean(opportunity.saved);
  const category = categoryRoute(opportunity.category);
  const detailEntries = Object.entries(opportunity.details ?? {})
    .filter(([key]) => !HIDDEN_DETAIL_KEYS.has(key))
    .map(([key, value]) => [key, formatDetailValue(value)] as const)
    .filter(([, value]) => Boolean(value));
  const compensationDisplay = formatCompensationDisplay({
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
  });
  const requirementList = opportunity.eligibility;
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
    setAiTool(tool);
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

  return (
    <div>
      <Link
        href={category?.route ?? "/opportunities/explore"}
        className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-white/55 hover:text-white"
      >
        <ArrowLeft size={14} /> Back to {category?.label ?? "explore"}
      </Link>

      <div className="ws-card mb-5 p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <CompanyMark
              name={opportunity.organization.name}
              logoUrl={opportunity.organization.logoUrl}
              size={56}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {category ? (
                  <Link
                    href={category.route}
                    className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 text-[11px] text-white/65 hover:border-white/25 hover:text-white"
                  >
                    {CATEGORY_LABELS[opportunity.category]}
                  </Link>
                ) : null}
                <VerificationChip status={opportunity.verificationStatus} />
                <EligibilityChip status={opportunity.eligibilityStatus} />
              </div>
              <h1 className="ws-display mt-2 font-serif text-[26px] leading-tight text-white sm:text-[32px]">
                {opportunity.title}
              </h1>
              <p className="mt-2 text-[13.5px] text-white/60">
                {opportunity.organization.name}
                {opportunity.organization.verified ? (
                  <span className="text-up ml-2 inline-flex items-center gap-1 text-[11.5px]">
                    <CheckCircle2 size={12} /> Verified organisation
                  </span>
                ) : null}
                {opportunity.organization.website ? (
                  <>
                    {" · "}
                    <a
                      href={opportunity.organization.website}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline underline-offset-2 hover:text-white"
                    >
                      Organisation website
                    </a>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (!signedIn) return requireSignIn();
                saveMutation.mutate(!isSaved);
              }}
              disabled={saveMutation.isPending}
              className={isSaved ? primaryButtonClass : secondaryButtonClass}
            >
              {isSaved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}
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
              className={secondaryButtonClass}
            >
              <Share2 size={15} /> Share
            </button>
            <button
              type="button"
              onClick={() => (signedIn ? setReportOpen((open) => !open) : requireSignIn())}
              className={secondaryButtonClass}
            >
              <Flag size={15} /> Report
            </button>
          </div>
        </div>

        {reportOpen ? (
          <div className="ws-inset mt-4 flex flex-col gap-3 p-4">
            <p className="text-[13px] font-medium text-white">Report this opportunity</p>
            <select
              value={reportReason}
              onChange={(event) => setReportReason(event.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-black/35 px-3 text-[13px] text-white outline-none"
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
            <div className="flex gap-2">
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

        <div className="mt-5 grid gap-3 border-t border-white/8 pt-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="ws-inset p-3">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] tracking-wide text-white/40 uppercase">
              <MapPin size={12} /> Location
            </p>
            <p className="text-[13px] font-medium text-white/85">
              {[opportunity.location.city, opportunity.location.country]
                .filter(Boolean)
                .join(", ") ||
                MODE_LABELS[opportunity.location.mode] ||
                "Not specified"}
            </p>
            <p className="mt-0.5 text-[11.5px] text-white/45">
              {MODE_LABELS[opportunity.location.mode] ?? opportunity.location.mode}
            </p>
          </div>
          <div className="ws-inset p-3">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] tracking-wide text-white/40 uppercase">
              <Wallet size={12} /> Compensation
            </p>
            <p className="text-[13px] font-medium text-white/85">{compensationDisplay}</p>
            <p className="mt-0.5 text-[11.5px] text-white/45">
              {opportunity.compensation.type
                ? formatEnum(opportunity.compensation.type)
                : "Not specified"}
            </p>
          </div>
          <div className="ws-inset p-3">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] tracking-wide text-white/40 uppercase">
              <CalendarClock size={12} /> Deadline
            </p>
            <p className="text-[13px] font-medium text-white/85">
              {opportunity.application.deadline
                ? formatDate(opportunity.application.deadline)
                : "No deadline"}
            </p>
            <p className="mt-0.5 text-[11.5px] text-white/45">
              {relativeDeadline(opportunity.application.deadline)}
            </p>
          </div>
          <div className="ws-inset p-3">
            <p className="mb-1 flex items-center gap-1.5 text-[11px] tracking-wide text-white/40 uppercase">
              <GraduationCap size={12} /> Application
            </p>
            <p className="text-[13px] font-medium text-white/85">
              {opportunity.application.method === "NATIVE" ? "Apply on TsionArk" : "Official site"}
            </p>
            <p className="mt-0.5 text-[11.5px] text-white/45">
              {opportunity.application.applicationFee
                ? `Fee ${opportunity.application.feeCurrency ?? ""} ${opportunity.application.applicationFee}`
                : "No application fee listed"}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="About this opportunity">
            <p className="text-[13.5px] leading-relaxed whitespace-pre-line text-white/65">
              {opportunity.description}
            </p>
            {opportunity.tags.length > 0 ? (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {opportunity.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-white/8 bg-white/4 px-2.5 py-1 text-[11.5px] text-white/55"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </Panel>

          {detailEntries.length > 0 ? (
            <Panel title="Programme details">
              <div className="grid gap-x-8 sm:grid-cols-2">
                {detailEntries.map(([key, value]) => (
                  <DetailRow key={key} label={formatEnum(key)}>
                    {value}
                  </DetailRow>
                ))}
              </div>
            </Panel>
          ) : null}

          <Panel title="Eligibility requirements">
            {hasEligibilityRules ? (
              <div className="flex flex-col gap-2.5">
                {requirementList.nationalityRequirements.length > 0 ? (
                  <DetailRow label="Nationality / region">
                    {requirementList.nationalityRequirements.join(", ")}
                  </DetailRow>
                ) : null}
                {opportunity.location.eligibleCountries.length > 0 ? (
                  <DetailRow label="Eligible countries">
                    {opportunity.location.eligibleCountries.join(", ")}
                  </DetailRow>
                ) : null}
                {opportunity.location.excludedCountries.length > 0 ? (
                  <DetailRow label="Excluded countries">
                    {opportunity.location.excludedCountries.join(", ")}
                  </DetailRow>
                ) : null}
                {requirementList.educationLevels.length > 0 ? (
                  <DetailRow label="Education">
                    {requirementList.educationLevels.map(formatEnum).join(", ")}
                  </DetailRow>
                ) : null}
                {requirementList.minimumExperienceYears !== null ? (
                  <DetailRow label="Experience">
                    {requirementList.minimumExperienceYears}+ years
                  </DetailRow>
                ) : null}
                {requirementList.minimumAge !== null || requirementList.maximumAge !== null ? (
                  <DetailRow label="Age">
                    {requirementList.minimumAge !== null ? `${requirementList.minimumAge}+` : "Any"}
                    {requirementList.maximumAge !== null ? ` to ${requirementList.maximumAge}` : ""}
                  </DetailRow>
                ) : null}
                {requirementList.languages.length > 0 ? (
                  <DetailRow label="Languages">{requirementList.languages.join(", ")}</DetailRow>
                ) : null}
                {requirementList.visaSponsorship !== null ? (
                  <DetailRow label="Visa sponsorship">
                    {requirementList.visaSponsorship ? "Available" : "Not available"}
                  </DetailRow>
                ) : null}
              </div>
            ) : (
              <p className="text-[13px] text-white/50">
                No mandatory eligibility restrictions are stated. Always confirm requirements on the
                official source before applying.
              </p>
            )}

            {signedIn && eligibility.data ? (
              <div className="ws-inset mt-4 p-4">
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
                        <HelpCircle size={14} className="mt-0.5 shrink-0 text-white/40" />
                      )}
                      <span className="text-white/65">{reason.detail}</span>
                    </li>
                  ))}
                </ul>
                {typeof eligibility.data.relevanceScore === "number" ? (
                  <div className="mt-4 border-t border-white/8 pt-3">
                    <div className="mb-2 flex items-center justify-between text-[12.5px]">
                      <span className="text-white/50">Relevance score</span>
                      <span className="font-serif text-[18px] font-bold text-white">
                        {eligibility.data.relevanceScore}%
                      </span>
                    </div>
                    <div className="grid gap-1.5">
                      {Object.entries(eligibility.data.breakdown ?? {}).map(([key, value]) => (
                        <div key={key} className="flex items-center gap-2 text-[11.5px]">
                          <span className="w-[92px] shrink-0 text-white/45">{formatEnum(key)}</span>
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/8">
                            <div
                              className="bg-accent h-full rounded-full"
                              style={{
                                width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`,
                              }}
                            />
                          </div>
                          <span className="w-9 text-right text-white/60">
                            {Math.round(Math.max(0, Math.min(1, value)) * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-white/35">
                      Relevance is not a probability of acceptance. Mandatory eligibility is checked
                      separately.
                    </p>
                  </div>
                ) : null}
              </div>
            ) : !signedIn ? (
              <div className="ws-inset mt-4 flex flex-col gap-2 p-4 text-[12.5px] text-white/55">
                <p>Sign in to see whether your profile meets these requirements.</p>
                <button
                  type="button"
                  onClick={openSignIn}
                  className={cn(smallButtonClass, "self-start")}
                >
                  Sign in to check eligibility
                </button>
              </div>
            ) : null}
          </Panel>

          <Panel title="Application process">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[11px] tracking-wide text-white/40 uppercase">
                  Required documents
                </p>
                {opportunity.application.requiredDocuments.length > 0 ? (
                  <ul className="flex flex-col gap-1.5">
                    {opportunity.application.requiredDocuments.map((doc) => (
                      <li key={doc} className="flex items-center gap-2 text-[13px] text-white/70">
                        <FileText size={13} className="text-white/40" /> {formatEnum(doc)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-white/50">No specific documents listed.</p>
                )}
              </div>
              <div>
                <p className="mb-1.5 text-[11px] tracking-wide text-white/40 uppercase">
                  How to apply
                </p>
                <p className="text-[13px] leading-relaxed text-white/65">
                  {opportunity.application.method === "NATIVE"
                    ? "Submit directly through TsionArk. Prepare your profile, generate documents, approve and submit from your application dashboard."
                    : "Open the official application page to complete your submission. TsionArk can help you prepare your CV, cover letter and answers, then track your progress."}
                </p>
              </div>
            </div>
            <div className="mt-4 border-t border-white/8 pt-3 text-[11.5px] leading-relaxed text-white/40">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Source: {opportunity.source.sourceName ?? "Organisation"}</span>
                <span>· Last verified {formatDateTime(opportunity.source.lastVerifiedAt)}</span>
                {opportunity.source.attributionText ? (
                  <span>· {opportunity.source.attributionText}</span>
                ) : null}
              </p>
              <p className="mt-1">
                {VERIFICATION_LABELS[opportunity.verificationStatus] ??
                  opportunity.verificationStatus}
                . Verification labels reduce risk but do not guarantee an opportunity is risk-free.
              </p>
              <TrustNote />
            </div>
          </Panel>

          <Panel title="AI application assistant">
            {!signedIn ? (
              <div className="flex flex-col items-start gap-3 text-[13px] text-white/55">
                <p>
                  Sign in to generate a tailored CV, cover letter, skill-gap analysis and interview
                  preparation from your profile.
                </p>
                <button type="button" onClick={openSignIn} className={smallButtonClass}>
                  Sign in to use AI tools
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["cv", "Tailor my CV"],
                      ["letter", "Cover letter"],
                      ["gap", "Skill gap analysis"],
                      ["interview", "Interview preparation"],
                    ] as const
                  ).map(([tool, label]) => (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => runAiTool(tool)}
                      className={cn(
                        smallButtonClass,
                        aiTool === tool && "border-accent/50 bg-accent/15 text-white"
                      )}
                    >
                      <Sparkles size={12} /> {label}
                    </button>
                  ))}
                </div>
                {aiTool ? (
                  <div className="ws-inset mt-4 p-4">
                    {aiLoading ? (
                      <AsyncLoading rows={3} label="Preparing AI assistance" />
                    ) : aiTool === "cv" && cvMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-white">Tailored CV draft</p>
                          <span className="text-[11px] text-white/40">
                            Provider: {cvMutation.data.provider}
                          </span>
                        </div>
                        <pre className="max-h-[320px] overflow-auto rounded-xl border border-white/8 bg-black/35 p-3 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-white/70">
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
                          className={smallButtonClass}
                          onClick={() => {
                            void navigator.clipboard?.writeText(cvMutation.data.cvText);
                            toast.success("CV draft copied");
                          }}
                        >
                          Copy CV text
                        </button>
                      </div>
                    ) : aiTool === "letter" && letterMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[13px] font-medium text-white">Cover letter draft</p>
                          <span className="text-[11px] text-white/40">
                            Provider: {letterMutation.data.provider}
                          </span>
                        </div>
                        <pre className="max-h-[320px] overflow-auto rounded-xl border border-white/8 bg-black/35 p-3 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-white/70">
                          {letterMutation.data.coverLetter}
                        </pre>
                        <button
                          type="button"
                          className={smallButtonClass}
                          onClick={() => {
                            void navigator.clipboard?.writeText(letterMutation.data.coverLetter);
                            toast.success("Cover letter copied");
                          }}
                        >
                          Copy cover letter
                        </button>
                      </div>
                    ) : aiTool === "gap" && gapMutation.data ? (
                      <div className="flex flex-col gap-3">
                        <div className="flex items-center justify-between gap-2">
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
                              <p className="mt-0.5 text-white/50">{item.guidance}</p>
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

        <aside className="flex flex-col gap-4 lg:sticky lg:top-[96px] lg:self-start">
          <div className="ws-card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[12px] tracking-wide text-white/45 uppercase">Your match</p>
              {typeof opportunity.matchScore === "number" ? (
                <span className="font-serif text-[24px] font-bold text-white">
                  {Math.round(opportunity.matchScore)}%
                </span>
              ) : null}
            </div>
            {signedIn ? (
              <div className="flex flex-col gap-2">
                <EligibilityChip
                  status={opportunity.eligibilityStatus ?? eligibility.data?.status}
                />
                <p className="text-[12px] leading-relaxed text-white/45">
                  {opportunity.eligibilityStatus === "INELIGIBLE"
                    ? "One or more mandatory requirements are not met. Review the eligibility section before applying."
                    : "Eligibility is assessed before ranking. Complete your profile to improve accuracy."}
                </p>
              </div>
            ) : (
              <p className="text-[12px] leading-relaxed text-white/45">
                Sign in to see your eligibility and relevance score.
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2">
              <a
                href={opportunity.application.officialUrl}
                target="_blank"
                rel="noreferrer noopener"
                className={primaryButtonClass}
              >
                Official application <ExternalLink size={14} />
              </a>
              {existingApplication ? (
                <Link
                  href={`/opportunities/applications/${existingApplication.id}`}
                  className={secondaryButtonClass}
                >
                  <FileText size={14} /> View application (
                  {STATUS_LABELS[existingApplication.status] ?? existingApplication.status})
                </Link>
              ) : (
                <button
                  type="button"
                  className={secondaryButtonClass}
                  disabled={startApplication.isPending}
                  onClick={() => (signedIn ? startApplication.mutate() : requireSignIn())}
                >
                  <Sparkles size={14} />
                  {startApplication.isPending ? "Preparing…" : "Apply with AI assistance"}
                </button>
              )}
            </div>
            {existingApplication ? (
              <p className="mt-3 text-[11.5px] text-white/40">
                Status: {STATUS_LABELS[existingApplication.status] ?? existingApplication.status}
              </p>
            ) : null}
            {opportunity.application.deadline ? (
              <div className="mt-4 border-t border-white/8 pt-3 text-[12px] text-white/50">
                <StatusChip
                  tone={closingTone(opportunity.application.deadline)}
                  label={relativeDeadline(opportunity.application.deadline)}
                />
                <p className="mt-1.5">Deadline {formatDate(opportunity.application.deadline)}</p>
              </div>
            ) : null}
          </div>

          {requirements.data ? (
            <div className="ws-card p-5">
              <p className="mb-3 text-[12px] tracking-wide text-white/45 uppercase">
                Application checklist
              </p>
              <ul className="flex flex-col gap-2">
                {requirements.data.steps.map((step) => (
                  <li key={step.id} className="flex items-start gap-2 text-[12.5px]">
                    {step.done ? (
                      <CheckCircle2 size={14} className="text-up mt-0.5 shrink-0" />
                    ) : (
                      <span className="mt-[3px] size-3 shrink-0 rounded-full border border-white/25" />
                    )}
                    <span className={step.done ? "text-white/75" : "text-white/45"}>
                      {step.label}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="ws-card p-5 text-[11.5px] leading-relaxed text-white/40">
            <p className="mb-1 text-[12px] font-medium text-white/55">About this listing</p>
            <p>Published {formatDate(opportunity.publishedAt ?? opportunity.createdAt)}</p>
            <p>First seen {formatDate(opportunity.source.firstSeenAt)}</p>
            {opportunity.source.originalUrl ? (
              <a
                href={opportunity.source.originalUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-1 inline-block break-all underline underline-offset-2 hover:text-white/75"
              >
                View original source
              </a>
            ) : null}
          </div>
        </aside>
      </div>

      <section className="mt-9">
        <h2 className="mb-3 font-serif text-[20px] font-bold text-white">Similar opportunities</h2>
        {similar.isLoading ? (
          <AsyncLoading rows={3} label="Loading similar opportunities" />
        ) : similar.isError ? (
          <AsyncError
            error={similar.error}
            subject="similar opportunities"
            onRetry={() => void similar.refetch()}
          />
        ) : !similar.data || similar.data.length === 0 ? (
          <AsyncEmpty>No similar opportunities found yet.</AsyncEmpty>
        ) : (
          <OpportunityCardGrid items={similar.data} />
        )}
      </section>
    </div>
  );
}
