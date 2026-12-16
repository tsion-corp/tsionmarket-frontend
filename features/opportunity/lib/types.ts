export type OpportunityCategory =
  | "EMPLOYMENT"
  | "HACKATHON"
  | "SCHOLARSHIP"
  | "FELLOWSHIP"
  | "GRANT"
  | "INTERNSHIP"
  | "ACCELERATOR"
  | "COMPETITION"
  | "BOUNTY"
  | "BOOTCAMP"
  | "CONFERENCE"
  | "FREELANCING";

export type EligibilityStatusValue = "ELIGIBLE" | "LIKELY_ELIGIBLE" | "INELIGIBLE" | "UNKNOWN";

export interface OpportunityCategoryInfo {
  slug: OpportunityCategory;
  name: string;
  description: string | null;
  icon: string | null;
  sortOrder: number;
  isActive: boolean;
  count: number;
}

export interface OpportunityCard {
  id: string;
  slug: string;
  title: string;
  summary: string;
  category: OpportunityCategory;
  tags: string[];
  organizationName: string;
  organizationLogoUrl: string | null;
  location: {
    country: string | null;
    city: string | null;
    mode: string;
  };
  compensation: {
    type: string;
    minimum: string | null;
    maximum: string | null;
    currency: string | null;
    period: string | null;
    isPaid: boolean | null;
    display: string;
  };
  fundingType: string | null;
  deadline: string | null;
  publishedAt: string | null;
  verificationStatus: string;
  applicationMethod: string;
  officialUrl: string;
  details: Record<string, unknown>;
  saved?: boolean;
  matchScore?: number;
  eligibilityStatus?: EligibilityStatusValue;
  eligibilityReasons?: Array<{
    rule: string;
    status: "satisfied" | "failed" | "unknown";
    detail: string;
  }>;
  breakdown?: Record<string, number>;
  weights?: Record<string, number>;
  savedAt?: string;
  expired?: boolean;
  score?: number;
}

export interface OpportunityListResponse {
  items: OpportunityCard[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  nextCursor?: string | null;
}

export interface OpportunityDetail {
  id: string;
  slug: string;
  title: string;
  description: string;
  summary: string;
  category: OpportunityCategory;
  subcategories: string[];
  tags: string[];
  organization: {
    id: string | null;
    name: string;
    slug: string | null;
    logoUrl: string | null;
    website: string | null;
    verified: boolean;
  };
  location: {
    country: string | null;
    city: string | null;
    region: string | null;
    mode: string;
    eligibleCountries: string[];
    excludedCountries: string[];
  };
  compensation: {
    type: string;
    minimum: string | null;
    maximum: string | null;
    currency: string | null;
    period: string | null;
    isPaid: boolean | null;
  };
  fundingType: string | null;
  eligibility: {
    minimumAge: number | null;
    maximumAge: number | null;
    educationLevels: string[];
    requiredSkills: string[];
    preferredSkills: string[];
    minimumExperienceYears: number | null;
    nationalityRequirements: string[];
    languages: string[];
    visaSponsorship: boolean | null;
  };
  application: {
    method: string;
    officialUrl: string;
    applicationFee: string | null;
    feeCurrency: string | null;
    requiredDocuments: string[];
    deadline: string | null;
  };
  source: {
    sourceId: string | null;
    sourceName: string | null;
    externalId: string | null;
    originalUrl: string | null;
    firstSeenAt: string;
    lastVerifiedAt: string;
    attributionText: string | null;
  };
  status: string;
  verificationStatus: string;
  extractionConfidence: number | null;
  publishedAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
  updatedAt: string;
  details: Record<string, unknown>;
  saved?: boolean;
  matchScore?: number;
  eligibilityStatus?: EligibilityStatusValue;
}

export interface EligibilityResult {
  opportunityId: string;
  title: string;
  status: EligibilityStatusValue;
  reasons: Array<{ rule: string; status: "satisfied" | "failed" | "unknown"; detail: string }>;
  hardFailures: string[];
  unknowns: string[];
  relevanceScore?: number;
  breakdown?: Record<string, number>;
  weights?: Record<string, number>;
}

export interface SearchResponse {
  query: string;
  items: OpportunityCard[];
  total: number;
  mode: "SEMANTIC";
}

export interface SavedSearch {
  id: string;
  name: string;
  query: string;
  filters: Record<string, unknown>;
  createdAt: string;
}

export interface ProfileEducation {
  id?: string;
  degree: string;
  fieldOfStudy: string | null;
  institution: string | null;
  country: string | null;
  startYear: number | null;
  endYear: number | null;
  grade: string | null;
}

export interface ProfileExperience {
  id?: string;
  title: string;
  organization: string | null;
  location: string | null;
  startDate: string | null;
  endDate: string | null;
  current: boolean;
  description: string | null;
}

export interface OpportunityProfile {
  subjectKey: string;
  fullName: string | null;
  headline: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  city: string | null;
  region: string | null;
  nationality: string | null;
  residency: string | null;
  workAuthorization: string | null;
  dateOfBirth: string | null;
  summary: string | null;
  portfolio: {
    github?: string;
    linkedin?: string;
    website?: string;
    [key: string]: unknown;
  };
  preferences: {
    categories?: string[];
    countries?: string[];
    modes?: string[];
    roles?: string[];
    industries?: string[];
    [key: string]: unknown;
  };
  compensation: {
    currency?: string;
    minimumSalary?: number;
    minimumProjectBudget?: number;
    [key: string]: unknown;
  };
  availability: {
    startDate?: string;
    willingToRelocate?: boolean;
    [key: string]: unknown;
  };
  achievements: unknown[];
  education: ProfileEducation[];
  experience: ProfileExperience[];
  skills: string[];
  languages: Array<{ name: string; proficiency: string | null }>;
}

export interface ProfileResponse {
  profile: OpportunityProfile;
  completion: { percent: number; missing: string[] };
}

export interface OpportunityDocument {
  id: string;
  kind: string;
  label: string | null;
  filename: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  extractionStatus: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  download?: { url: string; expiresAt: string };
}

export type ApplicationStatus =
  | "SAVED"
  | "DRAFT"
  | "AWAITING_APPROVAL"
  | "SUBMITTING"
  | "SUBMITTED"
  | "SUBMISSION_UNCONFIRMED"
  | "UNDER_REVIEW"
  | "SHORTLISTED"
  | "INTERVIEW"
  | "ACCEPTED"
  | "REJECTED"
  | "WITHDRAWN"
  | "FAILED";

export interface ApplicationDocument {
  id: string;
  documentId: string | null;
  kind: string;
  name: string;
  content: string | null;
  createdAt: string;
}

export interface ApplicationTimelineEvent {
  id: string;
  type: string;
  message: string;
  data: unknown;
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  status: ApplicationStatus;
  notes: string | null;
  answers: Record<string, unknown>;
  approved: boolean;
  approvedAt: string | null;
  submittedAt: string | null;
  confirmationId: string | null;
  submissionMethod: string | null;
  failureReason: string | null;
  generatedCv: string | null;
  generatedCoverLetter: string | null;
  createdAt: string;
  updatedAt: string;
  opportunity: OpportunityCard;
  timeline?: ApplicationTimelineEvent[];
  documents?: ApplicationDocument[];
  requiresExternalConfirmation?: boolean;
  externalUrl?: string;
  message?: string;
}

export interface ApplicationListResponse {
  items: ApplicationRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  statusCounts: Record<string, number>;
}

export interface ApplicationRequirements {
  applicationId: string;
  opportunityId: string;
  title: string;
  applicationMethod: string;
  officialUrl: string;
  deadline: string | null;
  requiredDocuments: string[];
  profileCompletion: { percent: number; missing: string[] };
  eligibility: EligibilityResult;
  approved: boolean;
  hasGeneratedCv: boolean;
  hasGeneratedCoverLetter: boolean;
  formFields: Array<{
    id?: string;
    label?: string;
    required?: boolean;
    type?: string;
    options?: string[];
  }>;
  steps: Array<{ id: string; label: string; done: boolean }>;
}

export interface ApplicationDetail extends ApplicationRecord {
  timeline: ApplicationTimelineEvent[];
  documents: ApplicationDocument[];
}

export interface PrepareResult {
  application: ApplicationDetail;
  eligibility: EligibilityResult;
  suggestedAnswers: Array<{
    question: string;
    answer: string;
    source: string;
    needsReview: boolean;
  }>;
  profileCompletion: { percent: number; missing: string[] };
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  data: unknown;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  unreadCount: number;
}

export interface NotificationPreferences {
  emailEnabled: boolean;
  pushEnabled: boolean;
  inAppEnabled: boolean;
  digestFrequency: string;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  categories: string[];
}

export interface CalendarResponse {
  from: string;
  to: string;
  events: Array<{
    id: string;
    type: "DEADLINE" | "APPLICATION_DEADLINE";
    title: string;
    date: string;
    opportunityId: string;
    category: string;
    link: string;
  }>;
}

export interface AiCvResult {
  cvText: string;
  matchedSkills: string[];
  missingSkills: string[];
  suggestions: string[];
  provider: string;
}

export interface CoverLetterResult {
  coverLetter: string;
  tone: string;
  provider: string;
}

export interface InterviewPrepResult {
  opportunityId: string;
  questions: Array<{ question: string; guidance: string }>;
  focusAreas: string[];
  gapsToAddress: string[];
  provider: string;
}

export interface SkillGapResult {
  opportunityId: string;
  matched: string[];
  missingRequired: string[];
  missingPreferred: string[];
  readinessPercent: number;
  recommendations: string[];
}

export interface ParseCvResult {
  parsed: Record<string, unknown>;
  applied: boolean;
  provider: string;
}

export interface OrganizationRecord {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  website: string | null;
  domain: string | null;
  logoUrl: string | null;
  type: string | null;
  verificationStatus: string;
  verificationNote?: string | null;
  verifiedAt: string | null;
  createdAt: string;
  role?: string;
}

export interface OpportunityFormFields {
  [key: string]: unknown;
}
