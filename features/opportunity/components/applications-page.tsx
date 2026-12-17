"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Clock } from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip, type StatusTone } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { fetchApplications } from "../lib/api";
import { STATUS_LABELS, formatDate, formatDateTime, relativeDeadline } from "../lib/format";
import type { ApplicationStatus } from "../lib/types";
import {
  ModulePageHeader,
  Panel,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

const STATUS_TONE: Record<string, StatusTone> = {
  DRAFT: "neutral",
  AWAITING_APPROVAL: "pending",
  SUBMITTING: "pending",
  SUBMITTED: "done",
  SUBMISSION_UNCONFIRMED: "pending",
  UNDER_REVIEW: "pending",
  SHORTLISTED: "live",
  INTERVIEW: "live",
  ACCEPTED: "win",
  REJECTED: "loss",
  WITHDRAWN: "neutral",
  FAILED: "loss",
};

const STATUS_ORDER: ApplicationStatus[] = [
  "DRAFT",
  "AWAITING_APPROVAL",
  "SUBMISSION_UNCONFIRMED",
  "SUBMITTED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "ACCEPTED",
  "REJECTED",
  "WITHDRAWN",
];

export function statusTone(status: string): StatusTone {
  return STATUS_TONE[status] ?? "neutral";
}

export function ApplicationsPage() {
  const signedIn = useSignedIn() === "yes";
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["opportunity", "applications", "list", status, page],
    queryFn: () => fetchApplications({ status: status || undefined, page, pageSize: 20 }),
    enabled: signedIn,
  });

  return (
    <div>
      <ModulePageHeader
        eyebrow="Application tracker"
        title="My applications"
        description="Track drafts, approvals, submissions, interviews and decisions from one dashboard. External submissions stay unconfirmed until you confirm them or the destination confirms them."
        actions={
          <Link prefetch={false} href="/opportunities/explore" className={secondaryButtonClass}>
            Find opportunities
          </Link>
        }
      />
      {!signedIn ? (
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to view and manage your applications.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setStatus("");
                setPage(1);
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                status === ""
                  ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                  : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
              }`}
            >
              All
              <span className="text-gold-200/60">{query.data?.total ?? ""}</span>
            </button>
            {STATUS_ORDER.map((item) => {
              const count = query.data?.statusCounts[item] ?? 0;
              if (count === 0) return null;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setStatus(item);
                    setPage(1);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                    status === item
                      ? "border-gold-200/40 bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 text-[#211a04] shadow-[0_6px_18px_-10px_rgba(255,212,37,0.5)]"
                      : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                  }`}
                >
                  {STATUS_LABELS[item] ?? item}
                  <span className="text-gold-200/60">{count}</span>
                </button>
              );
            })}
          </div>

          {query.isLoading ? (
            <AsyncLoading rows={5} label="Loading applications" />
          ) : query.isError ? (
            <AsyncError
              error={query.error}
              subject="your applications"
              onRetry={() => void query.refetch()}
            />
          ) : !query.data || query.data.items.length === 0 ? (
            <AsyncEmpty>
              <div className="flex flex-col items-center gap-3">
                <p>
                  {status
                    ? `No applications in ${STATUS_LABELS[status] ?? status} status.`
                    : "No applications yet. Open an opportunity to start a draft."}
                </p>
                <Link prefetch={false} href="/opportunities/explore" className={primaryButtonClass}>
                  Explore opportunities
                </Link>
              </div>
            </AsyncEmpty>
          ) : (
            <>
              <div className="flex flex-col gap-3">
                {query.data.items.map((application) => {
                  const opportunity = application.opportunity;
                  const deadline = opportunity.deadline;
                  return (
                    <article
                      key={application.id}
                      className="ws-card flex flex-col gap-4 p-5 transition-colors hover:border-gold-200/35 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 flex flex-wrap items-center gap-2">
                          <StatusChip
                            tone={statusTone(application.status)}
                            label={STATUS_LABELS[application.status] ?? application.status}
                          />
                          {application.approved && !application.submittedAt ? (
                            <StatusChip tone="done" label="Approved by you" />
                          ) : null}
                          {application.confirmationId ? (
                            <span className="text-[11px] text-gold-100/50">
                              Conf {application.confirmationId}
                            </span>
                          ) : null}
                        </div>
                        <Link
                          prefetch={false}
                          href={`/opportunities/applications/${application.id}`}
                          className="font-serif text-[17px] font-bold text-white transition-colors hover:text-gold-200"
                        >
                          {opportunity.title}
                        </Link>
                        <p className="mt-0.5 text-[12.5px] text-gold-100/55">
                          {opportunity.organizationName}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-white/40">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} /> Updated {formatDateTime(application.updatedAt)}
                          </span>
                          {deadline ? (
                            <span>
                              Deadline {formatDate(deadline)} · {relativeDeadline(deadline)}
                            </span>
                          ) : null}
                          {application.submittedAt ? (
                            <span>Submitted {formatDate(application.submittedAt)}</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link
                          prefetch={false}
                          href={`/opportunities/details/${opportunity.id}`}
                          className={smallButtonClass}
                        >
                          View opportunity
                        </Link>
                        <Link
                          prefetch={false}
                          href={`/opportunities/applications/${application.id}`}
                          className={primaryButtonClass}
                        >
                          Open <ArrowRight size={14} />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
              {query.data.totalPages > 1 ? (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </button>
                  <span className="text-[12.5px] text-white/50">
                    Page {page} of {query.data.totalPages}
                  </span>
                  <button
                    type="button"
                    className={smallButtonClass}
                    disabled={page >= query.data.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
