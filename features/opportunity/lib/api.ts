"use client";

import { createServiceClient } from "@/lib/api/service";
import { wsapiService } from "@/lib/wsapi-base";
import type {
  AiCvResult,
  ApplicationDetail,
  ApplicationListResponse,
  ApplicationRecord,
  ApplicationRequirements,
  CalendarResponse,
  CoverLetterResult,
  EligibilityResult,
  InterviewPrepResult,
  NotificationItem,
  NotificationListResponse,
  NotificationPreferences,
  OpportunityCard,
  OpportunityCategoryInfo,
  OpportunityDetail,
  OpportunityDocument,
  OpportunityListResponse,
  OpportunityProfile,
  OrganizationRecord,
  ParseCvResult,
  PrepareResult,
  ProfileResponse,
  SavedSearch,
  SearchResponse,
  SkillGapResult,
} from "./types";

const FALLBACK = "Couldn't complete that request. Please try again.";

export const opportunityClient = createServiceClient(wsapiService("opportunity"), FALLBACK);

export type QueryParams = Record<string, string | number | boolean | undefined>;

function cleanParams(params?: Record<string, unknown>): QueryParams {
  const out: QueryParams = {};
  if (!params) return out;
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out[key] = value;
    }
  }
  return out;
}

async function optionalGet<T>(
  path: string,
  params: Record<string, unknown> | undefined,
  authed: boolean,
  fallback = FALLBACK
): Promise<T> {
  const query = cleanParams(params);
  if (authed) return opportunityClient.authedGet<T>(path, query);
  // The public route returns the same envelope without credentials.
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const base = wsapiService("opportunity");
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) search.set(key, String(value));
  const url = `${base}${path}${search.toString() ? `?${search.toString()}` : ""}`;
  const response = await apiFetch(url, {}, { anonymous: true });
  return unwrap<T>(response, fallback);
}

export async function fetchOpportunities(
  params: Record<string, unknown>,
  authed: boolean
): Promise<OpportunityListResponse> {
  return optionalGet<OpportunityListResponse>("/opportunities", params, authed);
}

export async function fetchCategories(): Promise<OpportunityCategoryInfo[]> {
  const data = await optionalGet<{ items: OpportunityCategoryInfo[] }>(
    "/opportunities/categories",
    undefined,
    false
  );
  return data.items;
}

export async function fetchTrending(limit = 8, authed = false): Promise<OpportunityCard[]> {
  const data = await optionalGet<{ items: OpportunityCard[] }>(
    "/opportunities/trending",
    { limit },
    authed
  );
  return data.items;
}

export async function fetchClosingSoon(
  limit = 8,
  authed = false,
  withinDays = 30
): Promise<OpportunityCard[]> {
  const data = await optionalGet<{ items: OpportunityCard[] }>(
    "/opportunities/closing-soon",
    { limit, withinDays },
    authed
  );
  return data.items;
}

export async function fetchRecentlyPublished(limit = 8): Promise<OpportunityCard[]> {
  const data = await optionalGet<{ items: OpportunityCard[] }>(
    "/opportunities/recently-published",
    { limit },
    false
  );
  return data.items;
}

export async function fetchOpportunity(id: string, authed: boolean): Promise<OpportunityDetail> {
  return optionalGet<OpportunityDetail>(
    `/opportunities/${encodeURIComponent(id)}`,
    undefined,
    authed
  );
}

export async function fetchEligibility(id: string, authed: boolean): Promise<EligibilityResult> {
  return optionalGet<EligibilityResult>(
    `/opportunities/${encodeURIComponent(id)}/eligibility`,
    undefined,
    authed
  );
}

export async function fetchSimilar(
  id: string,
  authed: boolean,
  limit = 6
): Promise<OpportunityCard[]> {
  const data = await optionalGet<{ items: OpportunityCard[] }>(
    `/opportunities/${encodeURIComponent(id)}/similar`,
    { limit },
    authed
  );
  return data.items;
}

export async function fetchRecommended(
  params: { limit?: number; category?: string } = {}
): Promise<{
  items: OpportunityCard[];
  generatedAt: string;
  profileCompletion: { percent: number; missing: string[] };
  totalEvaluated: number;
}> {
  return opportunityClient.authedGet("/opportunities/recommended", cleanParams(params));
}

export async function fetchSavedOpportunities(
  page = 1,
  pageSize = 20
): Promise<OpportunityListResponse> {
  return opportunityClient.authedGet<OpportunityListResponse>("/opportunities/saved", {
    page,
    pageSize,
  });
}

export async function saveOpportunity(id: string): Promise<{ saved: boolean }> {
  return opportunityClient.post(`/opportunities/${encodeURIComponent(id)}/save`);
}

export async function unsaveOpportunity(id: string): Promise<{ saved: boolean }> {
  return opportunityClient.del(`/opportunities/${encodeURIComponent(id)}/save`);
}

export async function reportOpportunity(
  id: string,
  body: { reason: string; details?: string }
): Promise<{ reported: boolean; reportId: string }> {
  return opportunityClient.post(`/opportunities/${encodeURIComponent(id)}/report`, body);
}

export async function semanticSearch(
  body: { query: string; category?: string; limit?: number; filters?: Record<string, unknown> },
  authed: boolean
): Promise<SearchResponse> {
  const data = await optionalPost<SearchResponse>("/search/semantic", body, authed);
  return data;
}

async function optionalPost<T>(path: string, body: unknown, authed: boolean): Promise<T> {
  if (authed) return opportunityClient.post<T>(path, body);
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const url = `${wsapiService("opportunity")}${path}`;
  const response = await apiFetch(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { anonymous: true }
  );
  return unwrap<T>(response, FALLBACK);
}

export async function fetchSavedSearches(): Promise<SavedSearch[]> {
  const data = await opportunityClient.authedGet<{ items: SavedSearch[] }>("/search/saved");
  return data.items;
}

export async function createSavedSearch(body: {
  name: string;
  query?: string;
  filters?: Record<string, unknown>;
}): Promise<SavedSearch> {
  return opportunityClient.post("/search/saved", body);
}

export async function deleteSavedSearch(id: string): Promise<{ deleted: boolean }> {
  return opportunityClient.del(`/search/saved/${encodeURIComponent(id)}`);
}

export async function fetchSearchHistory(): Promise<
  Array<{ id: string; query: string; filters: Record<string, unknown>; createdAt: string }>
> {
  const data = await opportunityClient.authedGet<{
    items: Array<{
      id: string;
      query: string;
      filters: Record<string, unknown>;
      createdAt: string;
    }>;
  }>("/search/history");
  return data.items;
}

export async function clearSearchHistory(): Promise<{ deleted: number }> {
  return opportunityClient.del("/search/history");
}

export async function fetchCalendar(from?: string, to?: string): Promise<CalendarResponse> {
  return opportunityClient.authedGet<CalendarResponse>("/calendar", cleanParams({ from, to }));
}

// Profile
export async function fetchProfile(): Promise<ProfileResponse> {
  return opportunityClient.authedGet<ProfileResponse>("/profiles/me");
}

export async function patchProfile(body: Partial<OpportunityProfile>): Promise<ProfileResponse> {
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const url = `${wsapiService("opportunity")}/profiles/me`;
  const response = await apiFetch(
    url,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { requireAuth: true }
  );
  return unwrap<ProfileResponse>(response, FALLBACK);
}

export async function addEducation(body: Record<string, unknown>): Promise<unknown> {
  return opportunityClient.post("/profiles/me/education", body);
}

export async function deleteEducation(id: string): Promise<{ deleted: boolean }> {
  return opportunityClient.del(`/profiles/me/education/${encodeURIComponent(id)}`);
}

export async function addExperience(body: Record<string, unknown>): Promise<unknown> {
  return opportunityClient.post("/profiles/me/experience", body);
}

export async function deleteExperience(id: string): Promise<{ deleted: boolean }> {
  return opportunityClient.del(`/profiles/me/experience/${encodeURIComponent(id)}`);
}

export async function addSkill(body: {
  name?: string;
  skills?: string[];
  level?: string;
}): Promise<ProfileResponse> {
  return opportunityClient.post("/profiles/me/skills", body);
}

export async function removeSkill(name: string): Promise<ProfileResponse> {
  return opportunityClient.del(`/profiles/me/skills/${encodeURIComponent(name)}`);
}

// Documents
export async function fetchDocuments(): Promise<OpportunityDocument[]> {
  const data = await opportunityClient.authedGet<{ items: OpportunityDocument[] }>("/documents");
  return data.items;
}

export async function uploadDocument(
  file: File,
  kind: string,
  label?: string
): Promise<OpportunityDocument> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  if (label) form.append("label", label);
  return opportunityClient.postForm("/documents/upload", form);
}

export async function deleteDocument(id: string): Promise<{ deleted: boolean }> {
  return opportunityClient.del(`/documents/${encodeURIComponent(id)}`);
}

export function documentDownloadUrl(document: OpportunityDocument): string | null {
  if (!document.download?.url) return null;
  return `${wsapiService("opportunity")}${document.download.url}`;
}

// Applications
export async function createApplication(body: {
  opportunityId: string;
  notes?: string;
}): Promise<ApplicationRecord> {
  return opportunityClient.post("/applications", body);
}

export async function fetchApplications(
  params: {
    status?: string;
    page?: number;
    pageSize?: number;
  } = {}
): Promise<ApplicationListResponse> {
  return opportunityClient.authedGet<ApplicationListResponse>("/applications", cleanParams(params));
}

export async function fetchApplication(id: string): Promise<ApplicationDetail> {
  return opportunityClient.authedGet<ApplicationDetail>(`/applications/${encodeURIComponent(id)}`);
}

export async function updateApplication(
  id: string,
  body: { notes?: string | null; answers?: Record<string, unknown> }
): Promise<ApplicationRecord> {
  // The service exposes PATCH /applications/:id; use apiFetch so the method is PATCH.
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const url = `${wsapiService("opportunity")}/applications/${encodeURIComponent(id)}`;
  const response = await apiFetch(
    url,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { requireAuth: true }
  );
  return unwrap<ApplicationRecord>(response, FALLBACK);
}

export async function fetchApplicationRequirements(id: string): Promise<ApplicationRequirements> {
  return opportunityClient.authedGet<ApplicationRequirements>(
    `/applications/${encodeURIComponent(id)}/requirements`
  );
}

export async function prepareApplication(id: string): Promise<PrepareResult> {
  return opportunityClient.post<PrepareResult>(
    `/applications/${encodeURIComponent(id)}/prepare`,
    {}
  );
}

export async function generateApplicationDocuments(
  id: string,
  types: Array<"CV" | "COVER_LETTER"> = ["CV", "COVER_LETTER"]
): Promise<ApplicationDetail> {
  return opportunityClient.post<ApplicationDetail>(
    `/applications/${encodeURIComponent(id)}/generate-documents`,
    { types }
  );
}

export async function approveApplication(id: string): Promise<ApplicationDetail> {
  return opportunityClient.post<ApplicationDetail>(
    `/applications/${encodeURIComponent(id)}/approve`,
    {}
  );
}

export async function submitApplication(
  id: string,
  body: { answers?: Record<string, unknown> } = {}
): Promise<ApplicationRecord> {
  return opportunityClient.post<ApplicationRecord>(
    `/applications/${encodeURIComponent(id)}/submit`,
    body
  );
}

export async function confirmExternalSubmission(id: string): Promise<ApplicationRecord> {
  return opportunityClient.post<ApplicationRecord>(
    `/applications/${encodeURIComponent(id)}/confirm-external`,
    {}
  );
}

export async function withdrawApplication(id: string): Promise<ApplicationRecord> {
  return opportunityClient.post<ApplicationRecord>(
    `/applications/${encodeURIComponent(id)}/withdraw`,
    {}
  );
}

export async function fetchApplicationTimeline(
  id: string
): Promise<{
  applicationId: string;
  status: string;
  events: Array<{ id: string; type: string; message: string; data: unknown; createdAt: string }>;
}> {
  return opportunityClient.authedGet(`/applications/${encodeURIComponent(id)}/timeline`);
}

// Notifications
export async function fetchNotifications(): Promise<NotificationListResponse> {
  return opportunityClient.authedGet<NotificationListResponse>("/notifications");
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  return opportunityClient.post(`/notifications/${encodeURIComponent(id)}/read`, {});
}

export async function markAllNotificationsRead(): Promise<{ updated: number }> {
  return opportunityClient.post("/notifications/read-all", {});
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  return opportunityClient.authedGet<NotificationPreferences>("/notifications/preferences");
}

export async function updateNotificationPreferences(
  body: Partial<NotificationPreferences>
): Promise<NotificationPreferences> {
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const url = `${wsapiService("opportunity")}/notifications/preferences`;
  const response = await apiFetch(
    url,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { requireAuth: true }
  );
  return unwrap<NotificationPreferences>(response, FALLBACK);
}

// AI
export async function parseCv(body: {
  documentId?: string;
  text?: string;
  apply?: boolean;
}): Promise<ParseCvResult> {
  return opportunityClient.post<ParseCvResult>("/ai/parse-cv", body);
}

export async function optimizeCv(body: {
  opportunityId: string;
  documentId?: string;
}): Promise<AiCvResult> {
  return opportunityClient.post<AiCvResult>("/ai/optimize-cv", body);
}

export async function generateCoverLetter(body: {
  opportunityId: string;
  tone?: "professional" | "enthusiastic" | "concise";
}): Promise<CoverLetterResult> {
  return opportunityClient.post<CoverLetterResult>("/ai/generate-cover-letter", body);
}

export async function interviewPreparation(body: {
  opportunityId: string;
}): Promise<InterviewPrepResult> {
  return opportunityClient.post<InterviewPrepResult>("/ai/interview-preparation", body);
}

export async function skillGapAnalysis(body: { opportunityId: string }): Promise<SkillGapResult> {
  return opportunityClient.post<SkillGapResult>("/ai/skill-gap-analysis", body);
}

export async function draftApplicationAnswers(body: {
  opportunityId: string;
  questions: Array<{ question: string; type?: string }>;
}): Promise<{
  opportunityId: string;
  answers: Array<{ question: string; answer: string; source: string; needsReview: boolean }>;
}> {
  return opportunityClient.post("/ai/application-answers", body);
}

// Organizations
export async function fetchMyOrganizations(): Promise<OrganizationRecord[]> {
  const data = await opportunityClient.authedGet<{ items: OrganizationRecord[] }>("/organizations");
  return data.items;
}

export async function createOrganization(body: {
  name: string;
  description?: string;
  website?: string;
  type?: string;
}): Promise<OrganizationRecord> {
  return opportunityClient.post("/organizations", body);
}

export async function createOrganizationOpportunity(
  organizationId: string,
  body: Record<string, unknown>
): Promise<unknown> {
  return opportunityClient.post(
    `/organizations/${encodeURIComponent(organizationId)}/opportunities`,
    body
  );
}

export async function fetchOrganizationApplications(
  organizationId: string,
  params: Record<string, unknown> = {}
): Promise<{
  items: Array<{
    id: string;
    status: string;
    submittedAt: string | null;
    createdAt: string;
    opportunity: { id: string; title: string; slug: string; category: string };
    applicant: {
      fullName: string | null;
      headline: string | null;
      country: string | null;
      skills: string[];
    } | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  return opportunityClient.authedGet(
    `/organizations/${encodeURIComponent(organizationId)}/applications`,
    cleanParams(params)
  );
}

export async function updateOrganizationApplicationStatus(
  organizationId: string,
  applicationId: string,
  body: { status: string; note?: string }
): Promise<{ id: string; status: string }> {
  const { apiFetch } = await import("@/lib/api");
  const { unwrap } = await import("@/lib/api/envelope");
  const url = `${wsapiService("opportunity")}/organizations/${encodeURIComponent(organizationId)}/applications/${encodeURIComponent(applicationId)}`;
  const response = await apiFetch(
    url,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    { requireAuth: true }
  );
  return unwrap(response, FALLBACK);
}

export { cleanParams };
