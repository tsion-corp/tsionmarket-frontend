"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileText, Sparkles, Trash2, Upload } from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { toast } from "@/lib/toast";
import {
  deleteDocument,
  documentDownloadUrl,
  fetchDocuments,
  parseCv,
  uploadDocument,
} from "../lib/api";
import { formatBytes, formatDateTime, formatEnum } from "../lib/format";
import type { ParseCvResult } from "../lib/types";
import {
  FieldLabel,
  ModulePageHeader,
  Panel,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

const KINDS = [
  "CV",
  "COVER_LETTER",
  "CERTIFICATE",
  "TRANSCRIPT",
  "PORTFOLIO",
  "SUPPORTING",
  "OTHER",
];

export function DocumentsPage() {
  const signedIn = useSignedIn() === "yes";
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("CV");
  const [label, setLabel] = useState("");
  const [parsed, setParsed] = useState<{ documentId: string; result: ParseCvResult } | null>(null);

  const documentsQuery = useQuery({
    queryKey: ["opportunity", "documents"],
    queryFn: fetchDocuments,
    enabled: signedIn,
  });

  const upload = useMutation({
    mutationFn: () => {
      if (!file) throw new Error("Choose a file first");
      return uploadDocument(file, kind, label.trim() || undefined);
    },
    onSuccess: () => {
      toast.success("Document uploaded");
      setFile(null);
      setLabel("");
      if (fileRef.current) fileRef.current.value = "";
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "documents"] });
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : "Upload failed");
    },
  });

  const remove = useMutation({
    mutationFn: deleteDocument,
    onSuccess: () => {
      toast.success("Document deleted");
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "documents"] });
    },
    onError: () => toast.error("Couldn't delete the document"),
  });

  const parse = useMutation({
    mutationFn: (documentId: string) => parseCv({ documentId, apply: false }),
    onSuccess: (result, documentId) => {
      setParsed({ documentId, result });
      toast.success("Document parsed — review before applying to your profile");
    },
    onError: () =>
      toast.error("Couldn't extract text from this document. Try a text-based PDF or DOCX."),
  });

  const applyParsed = useMutation({
    mutationFn: (documentId: string) => parseCv({ documentId, apply: true }),
    onSuccess: () => {
      toast.success("Profile updated from your CV");
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "profile"] });
      void queryClient.invalidateQueries({ queryKey: ["opportunity", "recommended"] });
    },
    onError: () => toast.error("Couldn't apply the parsed details"),
  });

  if (!signedIn) {
    return (
      <div>
        <ModulePageHeader title="Document centre" />
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to upload and manage your CVs and supporting documents.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  const parsedEntries = parsed
    ? Object.entries(parsed.result.parsed).filter(
        ([, value]) =>
          value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0)
      )
    : [];

  return (
    <div>
      <ModulePageHeader
        eyebrow="Document centre"
        title="CVs and supporting documents"
        description="Upload PDF, DOCX or TXT documents. Files are stored privately, text is extracted for CV parsing, and downloads use short-lived signed links."
        actions={
          <Link prefetch={false} href="/opportunities/profile" className={secondaryButtonClass}>
            Go to profile
          </Link>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Panel title="Upload a document">
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!file) {
                  toast.info("Choose a file first");
                  return;
                }
                upload.mutate();
              }}
            >
              <div>
                <FieldLabel htmlFor="doc-file">
                  File (PDF, DOCX, TXT, MD, RTF · max 10 MB)
                </FieldLabel>
                <input
                  ref={fileRef}
                  id="doc-file"
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.rtf"
                  onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  className="block w-full cursor-pointer rounded-xl border border-gold-200/15 bg-black/35 px-3 py-2.5 text-[12.5px] text-gold-100/75 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-gold-300 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-[#211a04]"
                />
              </div>
              <div>
                <FieldLabel htmlFor="doc-kind">Document type</FieldLabel>
                <select
                  id="doc-kind"
                  className={inputClass}
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                >
                  {KINDS.map((item) => (
                    <option key={item} value={item}>
                      {formatEnum(item)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="doc-label">Label (optional)</FieldLabel>
                <input
                  id="doc-label"
                  className={inputClass}
                  placeholder="e.g. Backend CV 2026"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                />
              </div>
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={upload.isPending || !file}
              >
                <Upload size={14} /> {upload.isPending ? "Uploading…" : "Upload document"}
              </button>
            </form>
          </Panel>

          {parsed ? (
            <Panel title="Parsed CV preview">
              <p className="mb-3 text-[11.5px] text-gold-100/55">
                Provider: {parsed.result.provider}. Only extracted facts are shown. Apply to prefill
                empty profile fields.
              </p>
              {parsedEntries.length === 0 ? (
                <p className="text-[12.5px] text-white/50">
                  No structured details could be extracted automatically. You can still copy details
                  into your profile manually.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {parsedEntries.map(([key, value]) => (
                    <li key={key}>
                      <p className="text-[11px] tracking-wide text-gold-200/60 uppercase">
                        {formatEnum(key)}
                      </p>
                      <p className="text-[12.5px] break-words text-white/75">
                        {Array.isArray(value)
                          ? value
                              .map((item) =>
                                typeof item === "object" && item
                                  ? Object.values(item as Record<string, unknown>)
                                      .filter(Boolean)
                                      .join(" · ")
                                  : String(item)
                              )
                              .join("; ")
                          : typeof value === "object"
                            ? JSON.stringify(value)
                            : String(value)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                className={`${primaryButtonClass} mt-4 w-full`}
                disabled={applyParsed.isPending}
                onClick={() => applyParsed.mutate(parsed.documentId)}
              >
                {applyParsed.isPending ? "Applying…" : "Apply to empty profile fields"}
              </button>
            </Panel>
          ) : null}
        </div>

        <div>
          <Panel title="Your documents">
            {documentsQuery.isLoading ? (
              <AsyncLoading rows={4} label="Loading documents" />
            ) : documentsQuery.isError ? (
              <AsyncError
                error={documentsQuery.error}
                subject="your documents"
                onRetry={() => void documentsQuery.refetch()}
              />
            ) : !documentsQuery.data || documentsQuery.data.length === 0 ? (
              <AsyncEmpty>No documents uploaded yet.</AsyncEmpty>
            ) : (
              <ul className="flex flex-col gap-3">
                {documentsQuery.data.map((document) => {
                  const downloadUrl = documentDownloadUrl(document);
                  return (
                    <li
                      key={document.id}
                      className="ws-inset flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-gold-200/18 bg-gold-700/35 text-gold-200">
                          <FileText size={17} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium text-white/85">
                            {document.label || document.originalName}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/40">
                            <span>{formatEnum(document.kind)}</span>
                            <span>· v{document.version}</span>
                            <span>· {formatBytes(document.sizeBytes)}</span>
                            <span>· {formatDateTime(document.createdAt)}</span>
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <StatusChip
                              tone={
                                document.extractionStatus === "PARSED"
                                  ? "done"
                                  : document.extractionStatus === "FAILED"
                                    ? "loss"
                                    : "neutral"
                              }
                              label={`Text: ${document.extractionStatus.toLowerCase()}`}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {document.kind === "CV" || document.kind === "COVER_LETTER" ? (
                          <button
                            type="button"
                            className={smallButtonClass}
                            disabled={parse.isPending && parse.variables === document.id}
                            onClick={() => parse.mutate(document.id)}
                          >
                            <Sparkles size={12} />
                            {parse.isPending && parse.variables === document.id
                              ? "Parsing…"
                              : "Parse CV"}
                          </button>
                        ) : null}
                        {downloadUrl ? (
                          <a
                            href={downloadUrl}
                            target="_blank"
                            rel="noreferrer noopener"
                            className={smallButtonClass}
                          >
                            <Download size={12} /> Download
                          </a>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Delete ${document.originalName}`}
                          className={smallButtonClass}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (window.confirm(`Delete ${document.originalName}?`))
                              remove.mutate(document.id);
                          }}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
