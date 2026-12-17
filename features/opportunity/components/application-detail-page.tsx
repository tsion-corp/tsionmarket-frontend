"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";
import { AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import {
  approveApplication,
  confirmExternalSubmission,
  fetchApplication,
  fetchApplicationRequirements,
  generateApplicationDocuments,
  prepareApplication,
  submitApplication,
  updateApplication,
  withdrawApplication,
} from "../lib/api";
import {
  ELIGIBILITY_LABELS,
  MODE_LABELS,
  STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatEnum,
} from "../lib/format";
import type {
  ApplicationDetail,
  ApplicationRecord,
  ApplicationRequirements,
  PrepareResult,
} from "../lib/types";
import { statusTone } from "./applications-page";
import { EligibilityChip } from "./eligibility-chip";
import {
  FieldLabel,
  ModulePageHeader,
  Panel,
  ProgressBar,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
  textareaClass,
} from "./opportunities-shell";

interface FormField {
  id?: string;
  label?: string;
  type?: string;
  required?: boolean;
  options?: string[];
  helpText?: string;
}

export function ApplicationDetailPage({ id }: { id: string }) {
  const signedIn = useSignedIn() === "yes";
  const applicationQuery = useQuery({
    queryKey: ["opportunity", "application", id],
    queryFn: () => fetchApplication(id),
    enabled: signedIn,
  });
  const application = applicationQuery.data;
  const requirementsQuery = useQuery({
    queryKey: ["opportunity", "application-requirements", id],
    queryFn: () => fetchApplicationRequirements(id),
    enabled: signedIn && Boolean(application),
  });

  if (!signedIn) {
    return (
      <div>
        <ModulePageHeader title="Application" />
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">Sign in to view this application.</p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  if (applicationQuery.isLoading) {
    return <AsyncLoading rows={8} label="Loading application" />;
  }
  if (applicationQuery.isError || !application) {
    return (
      <div>
        <Link
          prefetch={false}
          href="/opportunities/applications"
          className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-gold-100/75 transition-colors hover:text-gold-200"
        >
          <ArrowLeft size={14} /> Back to applications
        </Link>
        <AsyncError
          error={applicationQuery.error}
          subject="this application"
          onRetry={() => void applicationQuery.refetch()}
        />
      </div>
    );
  }

  return (
    <ApplicationDetailContent
      id={id}
      initialApplication={application}
      initialRequirements={requirementsQuery.data ?? null}
    />
  );
}

function ApplicationDetailContent({
  id,
  initialApplication,
  initialRequirements,
}: {
  id: string;
  initialApplication: ApplicationDetail;
  initialRequirements: ApplicationRequirements | null;
}) {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState(() => initialApplication.notes ?? "");
  const [genCv, setGenCv] = useState(true);
  const [genLetter, setGenLetter] = useState(true);
  const [prepareResult, setPrepareResult] = useState<PrepareResult | null>(null);
  const [submitResult, setSubmitResult] = useState<ApplicationRecord | null>(null);
  const [answers, setAnswers] = useState<Record<string, unknown>>(
    () => initialApplication.answers ?? {}
  );

  const applicationQuery = useQuery({
    queryKey: ["opportunity", "application", id],
    queryFn: () => fetchApplication(id),
    initialData: initialApplication,
  });
  const application = applicationQuery.data ?? initialApplication;
  const requirementsQuery = useQuery({
    queryKey: ["opportunity", "application-requirements", id],
    queryFn: () => fetchApplicationRequirements(id),
    ...(initialRequirements ? { initialData: initialRequirements } : {}),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["opportunity", "application", id] });
    void queryClient.invalidateQueries({ queryKey: ["opportunity", "applications"] });
    void queryClient.invalidateQueries({
      queryKey: ["opportunity", "application-requirements", id],
    });
  };

  const prepare = useMutation({
    mutationFn: () => prepareApplication(id),
    onSuccess: (result) => {
      setPrepareResult(result);
      toast.success("Application prepared — review and approve it before submitting");
      invalidate();
    },
    onError: () => toast.error("Couldn't prepare the application"),
  });
  const generateDocs = useMutation({
    mutationFn: () =>
      generateApplicationDocuments(id, [
        ...(genCv ? (["CV"] as const) : []),
        ...(genLetter ? (["COVER_LETTER"] as const) : []),
      ]),
    onSuccess: () => {
      toast.success("Documents generated");
      invalidate();
    },
    onError: () => toast.error("Couldn't generate documents. Try again shortly."),
  });
  const approve = useMutation({
    mutationFn: () => approveApplication(id),
    onSuccess: () => {
      toast.success("Application approved");
      invalidate();
    },
    onError: () => toast.error("Couldn't approve the application"),
  });
  const submit = useMutation({
    mutationFn: () => submitApplication(id, { answers }),
    onSuccess: (result) => {
      setSubmitResult(result);
      if (result.requiresExternalConfirmation && result.externalUrl) {
        toast.info("Continue on the official site to finish submitting");
        window.open(result.externalUrl, "_blank", "noopener,noreferrer");
      } else if (result.status === "SUBMITTED") {
        toast.success("Application submitted");
      }
      invalidate();
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : "Couldn't submit the application";
      toast.error(message);
    },
  });
  const confirmExternal = useMutation({
    mutationFn: () => confirmExternalSubmission(id),
    onSuccess: () => {
      setSubmitResult(null);
      toast.success("Marked as submitted — thank you");
      invalidate();
    },
    onError: () => toast.error("Couldn't update the application"),
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawApplication(id),
    onSuccess: () => {
      toast.success("Application withdrawn");
      invalidate();
    },
    onError: () => toast.error("Couldn't withdraw the application"),
  });
  const saveNotes = useMutation({
    mutationFn: () => updateApplication(id, { notes }),
    onSuccess: () => {
      toast.success("Notes saved");
      invalidate();
    },
    onError: () => toast.error("Couldn't save notes"),
  });

  const requirements = requirementsQuery.data ?? initialRequirements;
  const formFields: FormField[] = useMemo(() => {
    if (requirements?.formFields && requirements.formFields.length > 0) {
      return requirements.formFields;
    }
    return [];
  }, [requirements]);

  const opportunity = application.opportunity;
  const isNative = opportunity.applicationMethod === "NATIVE";
  const isClosed = ["SUBMITTED", "ACCEPTED", "REJECTED", "WITHDRAWN"].includes(application.status);
  const isUnconfirmed = application.status === "SUBMISSION_UNCONFIRMED";
  const canWithdraw = !["WITHDRAWN", "ACCEPTED", "REJECTED"].includes(application.status);
  const externalUrl = submitResult?.externalUrl ?? opportunity.officialUrl;
  const timeline = application.timeline ?? [];
  const documents = application.documents ?? [];

  return (
    <div>
      <Link
        prefetch={false}
        href="/opportunities/applications"
        className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-gold-100/75 transition-colors hover:text-gold-200"
      >
        <ArrowLeft size={14} /> Back to applications
      </Link>

      <ModulePageHeader
        eyebrow="Application"
        title={opportunity.title}
        description={`${opportunity.organizationName} · ${opportunity.category} · ${
          opportunity.location.city ||
          opportunity.location.country ||
          MODE_LABELS[opportunity.location.mode] ||
          ""
        }`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip
              tone={statusTone(application.status)}
              label={STATUS_LABELS[application.status] ?? application.status}
            />
            <Link
              prefetch={false}
              href={`/opportunities/details/${opportunity.id}`}
              className={smallButtonClass}
            >
              View listing
            </Link>
          </div>
        }
      />

      {isUnconfirmed ? (
        <div className="ws-card mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[14px] font-semibold text-white">Finish on the official site</p>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-white/55">
              TsionArk prepared your application and opened the official page. We do not
              automatically mark external submissions as successful. Once you have submitted on the
              official site, confirm it here so your tracker stays accurate.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a
              href={externalUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={primaryButtonClass}
            >
              Open official site <ExternalLink size={14} />
            </a>
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={confirmExternal.isPending}
              onClick={() => confirmExternal.mutate()}
            >
              {confirmExternal.isPending ? "Saving…" : "I have submitted this application"}
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {requirements ? (
            <Panel title="Application checklist">
              <div className="mb-4">
                <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                  <span className="text-white/50">Profile completion</span>
                  <span className="text-white/80">{requirements.profileCompletion.percent}%</span>
                </div>
                <ProgressBar value={requirements.profileCompletion.percent} />
                {requirements.profileCompletion.missing.length > 0 ? (
                  <p className="mt-1.5 text-[11.5px] text-white/40">
                    Missing: {requirements.profileCompletion.missing.slice(0, 5).join(", ")}
                  </p>
                ) : null}
              </div>
              <ul className="flex flex-col gap-2.5">
                {requirements.steps.map((step) => (
                  <li key={step.id} className="flex items-center gap-2.5 text-[13px]">
                    {step.done ? (
                      <CheckCircle2 size={16} className="text-up shrink-0" />
                    ) : (
                      <span className="size-[15px] shrink-0 rounded-full border border-gold-200/40" />
                    )}
                    <span className={step.done ? "text-white/80" : "text-white/50"}>
                      {step.label}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gold-200/12 pt-4">
                <span className="text-[12px] text-white/45">Eligibility:</span>
                <EligibilityChip status={requirements.eligibility.status} />
                <span className="text-[11.5px] text-white/35">
                  {ELIGIBILITY_LABELS[requirements.eligibility.status] ??
                    requirements.eligibility.status}
                </span>
              </div>
              {requirements.eligibility.reasons.length > 0 ? (
                <ul className="mt-2 flex flex-col gap-1.5">
                  {requirements.eligibility.reasons.slice(0, 5).map((reason, index) => (
                    <li key={index} className="text-[12px] text-white/50">
                      • {reason.detail}
                    </li>
                  ))}
                </ul>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="Prepare your application">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={prepare.isPending || isClosed}
                onClick={() => prepare.mutate()}
              >
                <RefreshCw size={14} className={prepare.isPending ? "animate-spin" : ""} />
                {prepare.isPending ? "Preparing…" : "Prepare & review requirements"}
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={generateDocs.isPending || isClosed || (!genCv && !genLetter)}
                onClick={() => generateDocs.mutate()}
              >
                <FileCheck2 size={14} />
                {generateDocs.isPending ? "Generating…" : "Generate documents"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-[12.5px] text-white/55">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-[#ffd425]"
                  checked={genCv}
                  onChange={(event) => setGenCv(event.target.checked)}
                />
                Tailored CV
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-[#ffd425]"
                  checked={genLetter}
                  onChange={(event) => setGenLetter(event.target.checked)}
                />
                Cover letter
              </label>
            </div>
            <p className="mt-2 text-[11.5px] leading-relaxed text-white/40">
              Documents are generated only from information in your universal profile. Nothing is
              invented. You review everything before approving.
            </p>

            {(prepareResult?.suggestedAnswers?.length ?? 0) > 0 ? (
              <div className="ws-inset mt-4 p-4">
                <p className="mb-2 text-[12.5px] font-medium text-white">
                  Suggested answers for review
                </p>
                <ul className="flex flex-col gap-3">
                  {prepareResult!.suggestedAnswers.map((answer, index) => (
                    <li key={index}>
                      <p className="text-[12px] text-white/45">{answer.question}</p>
                      <p className="mt-0.5 text-[12.5px] text-white/75">{answer.answer}</p>
                      {answer.needsReview ? (
                        <StatusChip tone="pending" label="Needs your review" className="mt-1.5" />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Panel>

          {formFields.length > 0 ? (
            <Panel title={isNative ? "Application form" : "Additional questions"}>
              <div className="flex flex-col gap-4">
                {formFields.map((field, index) => {
                  const key = field.id ?? field.label ?? `field-${index}`;
                  const value = answers[key];
                  const label = field.label ?? key;
                  return (
                    <div key={key}>
                      <FieldLabel htmlFor={`field-${key}`}>
                        {label}
                        {field.required ? " *" : ""}
                      </FieldLabel>
                      {field.type === "textarea" ? (
                        <textarea
                          id={`field-${key}`}
                          className={textareaClass}
                          value={typeof value === "string" ? value : ""}
                          onChange={(event) =>
                            setAnswers((prev) => ({ ...prev, [key]: event.target.value }))
                          }
                        />
                      ) : field.type === "select" && field.options ? (
                        <select
                          id={`field-${key}`}
                          className={inputClass}
                          value={typeof value === "string" ? value : ""}
                          onChange={(event) =>
                            setAnswers((prev) => ({ ...prev, [key]: event.target.value }))
                          }
                        >
                          <option value="">Select…</option>
                          {field.options.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : field.type === "checkbox" ? (
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-white/65">
                          <input
                            id={`field-${key}`}
                            type="checkbox"
                            className="accent-[#ffd425]"
                            checked={Boolean(value)}
                            onChange={(event) =>
                              setAnswers((prev) => ({ ...prev, [key]: event.target.checked }))
                            }
                          />
                          Yes
                        </label>
                      ) : field.type === "file" ? (
                        <div className="ws-inset flex items-center justify-between gap-3 p-3 text-[12px] text-white/50">
                          <span>
                            Upload this document in the Documents section, then mention its filename
                            here.
                          </span>
                          <Link
                            prefetch={false}
                            href="/opportunities/documents"
                            className={smallButtonClass}
                          >
                            Documents
                          </Link>
                        </div>
                      ) : (
                        <input
                          id={`field-${key}`}
                          type={
                            field.type === "number"
                              ? "number"
                              : field.type === "date"
                                ? "date"
                                : field.type === "email"
                                  ? "email"
                                  : field.type === "url"
                                    ? "url"
                                    : "text"
                          }
                          className={inputClass}
                          value={
                            typeof value === "string" || typeof value === "number"
                              ? String(value)
                              : ""
                          }
                          onChange={(event) =>
                            setAnswers((prev) => ({ ...prev, [key]: event.target.value }))
                          }
                        />
                      )}
                      {field.helpText ? (
                        <p className="mt-1 text-[11px] text-white/35">{field.helpText}</p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </Panel>
          ) : null}

          <Panel title="Your notes">
            <textarea
              className={textareaClass}
              placeholder="Keep private notes about this application — contacts, interview prep, next steps…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={isClosed}
            />
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                className={smallButtonClass}
                disabled={saveNotes.isPending || isClosed}
                onClick={() => saveNotes.mutate()}
              >
                {saveNotes.isPending ? "Saving…" : "Save notes"}
              </button>
            </div>
          </Panel>

          {documents.length > 0 ? (
            <Panel title="Application documents">
              <div className="flex flex-col gap-4">
                {documents.map((document) => (
                  <div key={document.id} className="ws-inset p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-medium text-white">{document.name}</p>
                        <p className="text-[11px] text-white/40">
                          {formatEnum(document.kind)} · {formatDateTime(document.createdAt)}
                        </p>
                      </div>
                      {document.content ? (
                        <button
                          type="button"
                          className={smallButtonClass}
                          onClick={() => {
                            void navigator.clipboard?.writeText(document.content ?? "");
                            toast.success("Copied");
                          }}
                        >
                          <Copy size={12} /> Copy
                        </button>
                      ) : null}
                    </div>
                    {document.content ? (
                      <pre className="max-h-[280px] overflow-auto rounded-xl border border-gold-200/12 bg-black/35 p-3 font-sans text-[12px] leading-relaxed whitespace-pre-wrap text-gold-100/80">
                        {document.content}
                      </pre>
                    ) : null}
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-[96px] lg:self-start">
          <div className="ws-card p-5">
            <p className="mb-3 text-[12px] tracking-wide text-white/45 uppercase">Submit</p>
            <ol className="mb-4 flex flex-col gap-2 text-[12px] text-white/50">
              <li
                className={cn(
                  application.generatedCv ||
                    application.generatedCoverLetter ||
                    documents.length > 0
                    ? "text-white/75"
                    : ""
                )}
              >
                1. Prepare and generate your documents
              </li>
              <li className={application.approved ? "text-white/75" : ""}>2. Review and approve</li>
              <li className={isClosed ? "text-white/75" : ""}>
                3. {isNative ? "Submit on TsionArk" : "Continue to the official site"}
              </li>
            </ol>
            {!application.approved ? (
              <button
                type="button"
                className={cn(primaryButtonClass, "mb-2 w-full")}
                disabled={approve.isPending || isClosed}
                onClick={() => approve.mutate()}
              >
                {approve.isPending ? "Approving…" : "Approve application"}
              </button>
            ) : (
              <p className="text-up mb-3 inline-flex items-center gap-1.5 text-[12px]">
                <CheckCircle2 size={13} /> Approved by you on{" "}
                {formatDateTime(application.approvedAt)}
              </p>
            )}
            <button
              type="button"
              className={cn(primaryButtonClass, "w-full")}
              disabled={submit.isPending || isClosed || !application.approved}
              onClick={() => submit.mutate()}
              title={!application.approved ? "Approve the application first" : undefined}
            >
              <Send size={14} />
              {submit.isPending
                ? "Submitting…"
                : isNative
                  ? "Submit application"
                  : "Continue to official application"}
            </button>
            {!application.approved ? (
              <p className="mt-2 text-[11px] text-white/35">
                Approve after reviewing your generated documents and answers.
              </p>
            ) : null}
            {submitResult?.message ? (
              <p className="mt-2 text-[11.5px] leading-relaxed text-white/50">
                {submitResult.message}
              </p>
            ) : null}
            {application.confirmationId ? (
              <p className="border-up/25 bg-up/10 text-up mt-3 rounded-xl border p-2.5 text-[12px]">
                Confirmation ID: {application.confirmationId}
              </p>
            ) : null}
            {canWithdraw ? (
              <button
                type="button"
                className={cn(smallButtonClass, "mt-3 w-full")}
                disabled={withdraw.isPending}
                onClick={() => {
                  if (window.confirm("Withdraw this application? This cannot be undone.")) {
                    withdraw.mutate();
                  }
                }}
              >
                {withdraw.isPending ? "Withdrawing…" : "Withdraw application"}
              </button>
            ) : null}
          </div>

          <div className="ws-card p-5 text-[12px] leading-relaxed text-white/50">
            <p className="mb-1.5 text-[12px] font-medium text-white/70">Application details</p>
            <p>
              Method:{" "}
              {opportunity.applicationMethod === "NATIVE"
                ? "Native TsionArk application"
                : "External official application"}
            </p>
            {opportunity.deadline ? (
              <p>Deadline: {formatDate(opportunity.deadline)}</p>
            ) : (
              <p>No deadline listed</p>
            )}
            {requirements?.requiredDocuments.length ? (
              <p>Required: {requirements.requiredDocuments.map(formatEnum).join(", ")}</p>
            ) : null}
            <a
              href={opportunity.officialUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-2 inline-flex items-center gap-1 text-gold-100/80 underline decoration-gold-200/25 underline-offset-2 hover:text-gold-200"
            >
              Official application page <ExternalLink size={12} />
            </a>
          </div>

          <div className="ws-card p-5">
            <p className="mb-3 text-[12px] tracking-wide text-white/45 uppercase">Timeline</p>
            {timeline.length === 0 ? (
              <p className="text-[12px] text-white/40">No activity yet.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {timeline.map((event) => (
                  <li key={event.id} className="relative border-l border-gold-200/15 pl-3.5">
                    <span className="absolute top-1 -left-[3px] size-1.5 rounded-full bg-gold-400" />
                    <p className="text-[12px] leading-relaxed text-white/70">{event.message}</p>
                    <p className="mt-0.5 text-[10.5px] text-white/35">
                      {formatDateTime(event.createdAt)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          {isUnconfirmed ? (
            <button
              type="button"
              className={smallButtonClass}
              onClick={() => {
                if (window.confirm("Withdraw this application?")) withdraw.mutate();
              }}
            >
              <XCircle size={13} /> Withdraw
            </button>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
