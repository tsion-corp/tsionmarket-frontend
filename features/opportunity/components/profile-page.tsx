"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, X } from "lucide-react";
import { AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { toast } from "@/lib/toast";
import {
  addEducation,
  addExperience,
  addSkill,
  deleteEducation,
  deleteExperience,
  fetchProfile,
  patchProfile,
  removeSkill,
} from "../lib/api";
import { CATEGORY_ROUTES } from "../lib/categories";
import { CATEGORY_PLURAL, formatDate } from "../lib/format";
import type { OpportunityCategory, ProfileResponse } from "../lib/types";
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

interface ProfileForm {
  fullName: string;
  headline: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  region: string;
  nationality: string;
  residency: string;
  workAuthorization: string;
  dateOfBirth: string;
  summary: string;
  github: string;
  linkedin: string;
  website: string;
  preferredCategories: OpportunityCategory[];
  preferredCountries: string;
  preferredModes: string[];
  preferredRoles: string;
  preferredIndustries: string;
  currency: string;
  minimumSalary: string;
  minimumProjectBudget: string;
  startDate: string;
  willingToRelocate: boolean;
}

function formFromProfile(data: ProfileResponse): ProfileForm {
  const profile = data.profile;
  const prefs = profile.preferences ?? {};
  const comp = profile.compensation ?? {};
  const avail = profile.availability ?? {};
  const portfolio = profile.portfolio ?? {};
  const categories = Array.isArray(prefs.categories)
    ? prefs.categories
        .map((value) => String(value).toUpperCase())
        .filter((value): value is OpportunityCategory =>
          CATEGORY_ROUTES.some((route) => route.category === value)
        )
    : [];
  return {
    fullName: profile.fullName ?? "",
    headline: profile.headline ?? "",
    email: profile.email ?? "",
    phone: profile.phone ?? "",
    country: profile.country ?? "",
    city: profile.city ?? "",
    region: profile.region ?? "",
    nationality: profile.nationality ?? "",
    residency: profile.residency ?? "",
    workAuthorization: profile.workAuthorization ?? "",
    dateOfBirth: profile.dateOfBirth ? profile.dateOfBirth.slice(0, 10) : "",
    summary: profile.summary ?? "",
    github: typeof portfolio.github === "string" ? portfolio.github : "",
    linkedin: typeof portfolio.linkedin === "string" ? portfolio.linkedin : "",
    website: typeof portfolio.website === "string" ? portfolio.website : "",
    preferredCategories: categories,
    preferredCountries: Array.isArray(prefs.countries) ? prefs.countries.join(", ") : "",
    preferredModes: Array.isArray(prefs.modes) ? prefs.modes.map(String) : [],
    preferredRoles: Array.isArray(prefs.roles) ? prefs.roles.join(", ") : "",
    preferredIndustries: Array.isArray(prefs.industries) ? prefs.industries.join(", ") : "",
    currency: typeof comp.currency === "string" ? comp.currency : "USD",
    minimumSalary:
      comp.minimumSalary !== undefined && comp.minimumSalary !== null
        ? String(comp.minimumSalary)
        : "",
    minimumProjectBudget:
      comp.minimumProjectBudget !== undefined && comp.minimumProjectBudget !== null
        ? String(comp.minimumProjectBudget)
        : "",
    startDate: typeof avail.startDate === "string" ? avail.startDate.slice(0, 10) : "",
    willingToRelocate: Boolean(avail.willingToRelocate),
  };
}

function csv(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function ProfilePage() {
  const signedIn = useSignedIn() === "yes";
  const profileQuery = useQuery({
    queryKey: ["opportunity", "profile"],
    queryFn: fetchProfile,
    enabled: signedIn,
  });

  if (!signedIn) {
    return (
      <div>
        <ModulePageHeader title="Application profile" />
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to manage your universal opportunity profile.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      </div>
    );
  }

  if (profileQuery.isLoading) return <AsyncLoading rows={8} label="Loading profile" />;
  if (profileQuery.isError || !profileQuery.data) {
    return (
      <AsyncError
        error={profileQuery.error}
        subject="your profile"
        onRetry={() => void profileQuery.refetch()}
      />
    );
  }
  return <ProfileEditor initial={profileQuery.data} />;
}

function ProfileEditor({ initial }: { initial: ProfileResponse }) {
  const queryClient = useQueryClient();
  const profileQuery = useQuery({
    queryKey: ["opportunity", "profile"],
    queryFn: fetchProfile,
    initialData: initial,
  });
  const [form, setForm] = useState<ProfileForm>(() => formFromProfile(initial));
  const [newSkill, setNewSkill] = useState("");
  const [languages, setLanguages] = useState<Array<{ name: string; proficiency: string }>>(() =>
    initial.profile.languages.map((language) => ({
      name: language.name,
      proficiency: language.proficiency ?? "fluent",
    }))
  );
  const [newLanguage, setNewLanguage] = useState("");
  const [newLanguageLevel, setNewLanguageLevel] = useState("fluent");

  const [edu, setEdu] = useState({
    degree: "",
    fieldOfStudy: "",
    institution: "",
    country: "",
    startYear: "",
    endYear: "",
    grade: "",
  });
  const [exp, setExp] = useState({
    title: "",
    organization: "",
    location: "",
    startDate: "",
    endDate: "",
    current: false,
    description: "",
  });

  const refreshProfile = async () => {
    await queryClient.invalidateQueries({ queryKey: ["opportunity", "profile"] });
    await queryClient.invalidateQueries({ queryKey: ["opportunity", "recommended"] });
  };

  const save = useMutation({
    mutationFn: () => {
      const existing = profileQuery.data?.profile ?? initial.profile;
      return patchProfile({
        fullName: form.fullName.trim() || null,
        headline: form.headline.trim() || null,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        country: form.country.trim() || null,
        city: form.city.trim() || null,
        region: form.region.trim() || null,
        nationality: form.nationality.trim() || null,
        residency: form.residency.trim() || null,
        workAuthorization: form.workAuthorization.trim() || null,
        dateOfBirth: form.dateOfBirth || null,
        summary: form.summary.trim() || null,
        portfolio: {
          ...(existing.portfolio ?? {}),
          github: form.github.trim(),
          linkedin: form.linkedin.trim(),
          website: form.website.trim(),
        },
        preferences: {
          ...(existing.preferences ?? {}),
          categories: form.preferredCategories,
          countries: csv(form.preferredCountries),
          modes: form.preferredModes,
          roles: csv(form.preferredRoles),
          industries: csv(form.preferredIndustries),
        },
        compensation: {
          ...(existing.compensation ?? {}),
          currency: form.currency.trim() || "USD",
          ...(form.minimumSalary ? { minimumSalary: Number(form.minimumSalary) } : {}),
          ...(form.minimumProjectBudget
            ? { minimumProjectBudget: Number(form.minimumProjectBudget) }
            : {}),
        },
        availability: {
          ...(existing.availability ?? {}),
          ...(form.startDate ? { startDate: form.startDate } : {}),
          willingToRelocate: form.willingToRelocate,
        },
        languages: languages
          .filter((language) => language.name.trim())
          .map((language) => ({
            name: language.name.trim(),
            proficiency: language.proficiency || null,
          })),
      });
    },
    onSuccess: (data) => {
      toast.success("Profile saved");
      setForm(formFromProfile(data));
      setLanguages(
        data.profile.languages.map((language) => ({
          name: language.name,
          proficiency: language.proficiency ?? "fluent",
        }))
      );
      void refreshProfile();
    },
    onError: () => toast.error("Couldn't save your profile. Check the fields and try again."),
  });

  const skillMutation = useMutation({
    mutationFn: (name: string) => addSkill({ name }),
    onSuccess: () => {
      setNewSkill("");
      void refreshProfile();
    },
    onError: () => toast.error("Couldn't add skill"),
  });
  const removeSkillMutation = useMutation({
    mutationFn: (name: string) => removeSkill(name),
    onSuccess: () => void refreshProfile(),
    onError: () => toast.error("Couldn't remove skill"),
  });
  const eduMutation = useMutation({
    mutationFn: () =>
      addEducation({
        degree: edu.degree.trim(),
        fieldOfStudy: edu.fieldOfStudy.trim() || undefined,
        institution: edu.institution.trim() || undefined,
        country: edu.country.trim() || undefined,
        startYear: edu.startYear ? Number(edu.startYear) : undefined,
        endYear: edu.endYear ? Number(edu.endYear) : undefined,
        grade: edu.grade.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Education added");
      setEdu({
        degree: "",
        fieldOfStudy: "",
        institution: "",
        country: "",
        startYear: "",
        endYear: "",
        grade: "",
      });
      void refreshProfile();
    },
    onError: () => toast.error("Add a degree to save education"),
  });
  const removeEduMutation = useMutation({
    mutationFn: deleteEducation,
    onSuccess: () => void refreshProfile(),
    onError: () => toast.error("Couldn't remove education entry"),
  });
  const expMutation = useMutation({
    mutationFn: () =>
      addExperience({
        title: exp.title.trim(),
        organization: exp.organization.trim() || undefined,
        location: exp.location.trim() || undefined,
        startDate: exp.startDate || undefined,
        endDate: exp.current ? undefined : exp.endDate || undefined,
        current: exp.current,
        description: exp.description.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success("Experience added");
      setExp({
        title: "",
        organization: "",
        location: "",
        startDate: "",
        endDate: "",
        current: false,
        description: "",
      });
      void refreshProfile();
    },
    onError: () => toast.error("Add a job title to save experience"),
  });
  const removeExpMutation = useMutation({
    mutationFn: deleteExperience,
    onSuccess: () => void refreshProfile(),
    onError: () => toast.error("Couldn't remove experience entry"),
  });

  const data = profileQuery.data ?? initial;
  const profile = data.profile;

  return (
    <div>
      <ModulePageHeader
        eyebrow="Universal opportunity profile"
        title="Application profile"
        description="Fill this once and reuse it for eligibility checks, recommendations, AI document preparation and applications. Sensitive details are optional until a listing needs them."
        actions={
          <Link prefetch={false} href="/opportunities/documents" className={secondaryButtonClass}>
            Manage documents
          </Link>
        }
      />

      <div className="ws-card mb-5 flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-white">Profile completion</p>
            <span className="font-serif text-[20px] font-bold text-gold-200">
              {data.completion.percent}%
            </span>
          </div>
          <ProgressBar value={data.completion.percent} />
          {data.completion.missing.length > 0 ? (
            <p className="mt-2 text-[12px] text-white/45">
              Missing: {data.completion.missing.join(", ")}
            </p>
          ) : (
            <p className="text-up mt-2 text-[12px]">Your profile is complete.</p>
          )}
        </div>
        <button
          type="button"
          className={primaryButtonClass}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Saving…" : "Save profile"}
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Personal information">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="profile-fullName">Full name</FieldLabel>
              <input
                id="profile-fullName"
                className={inputClass}
                value={form.fullName}
                onChange={(event) => setForm({ ...form, fullName: event.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="profile-headline">Professional headline</FieldLabel>
              <input
                id="profile-headline"
                className={inputClass}
                placeholder="e.g. Senior Backend Engineer"
                value={form.headline}
                onChange={(event) => setForm({ ...form, headline: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-email">Email</FieldLabel>
              <input
                id="profile-email"
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-phone">Phone</FieldLabel>
              <input
                id="profile-phone"
                className={inputClass}
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-country">Country of residence</FieldLabel>
              <input
                id="profile-country"
                className={inputClass}
                placeholder="e.g. Nigeria"
                value={form.country}
                onChange={(event) => setForm({ ...form, country: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-city">City</FieldLabel>
              <input
                id="profile-city"
                className={inputClass}
                value={form.city}
                onChange={(event) => setForm({ ...form, city: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-nationality">Nationality</FieldLabel>
              <input
                id="profile-nationality"
                className={inputClass}
                placeholder="Optional — used for eligibility"
                value={form.nationality}
                onChange={(event) => setForm({ ...form, nationality: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="profile-dob">Date of birth</FieldLabel>
              <input
                id="profile-dob"
                type="date"
                className={inputClass}
                value={form.dateOfBirth}
                onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="profile-auth">Work authorisation</FieldLabel>
              <input
                id="profile-auth"
                className={inputClass}
                placeholder="Optional — e.g. Eligible to work in Nigeria and remote"
                value={form.workAuthorization}
                onChange={(event) => setForm({ ...form, workAuthorization: event.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel htmlFor="profile-summary">Professional summary</FieldLabel>
              <textarea
                id="profile-summary"
                className={textareaClass}
                value={form.summary}
                onChange={(event) => setForm({ ...form, summary: event.target.value })}
              />
            </div>
          </div>
        </Panel>

        <Panel title="Career preferences and portfolio">
          <div className="flex flex-col gap-4">
            <div>
              <FieldLabel>Preferred opportunity categories</FieldLabel>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_ROUTES.map((entry) => {
                  const selected = form.preferredCategories.includes(entry.category);
                  return (
                    <button
                      key={entry.category}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          preferredCategories: selected
                            ? form.preferredCategories.filter((item) => item !== entry.category)
                            : [...form.preferredCategories, entry.category],
                        })
                      }
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11.5px] transition-colors ${
                        selected
                          ? "border-gold-200/40 bg-gold-700 text-gold-100 shadow-[inset_0_1px_0_rgba(251,234,167,0.18)]"
                          : "border-gold-200/15 bg-gold-700/20 text-gold-100/70 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100"
                      }`}
                    >
                      {CATEGORY_PLURAL[entry.category]}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="profile-countries">Preferred countries</FieldLabel>
                <input
                  id="profile-countries"
                  className={inputClass}
                  placeholder="Comma separated, e.g. Nigeria, Germany"
                  value={form.preferredCountries}
                  onChange={(event) => setForm({ ...form, preferredCountries: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel>Preferred participation</FieldLabel>
                <div className="flex h-10 items-center gap-3 text-[12.5px] text-white/60">
                  {["REMOTE", "HYBRID", "ONSITE"].map((mode) => (
                    <label key={mode} className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        className="accent-[#ffd425]"
                        checked={form.preferredModes.includes(mode)}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            preferredModes: event.target.checked
                              ? [...form.preferredModes, mode]
                              : form.preferredModes.filter((item) => item !== mode),
                          })
                        }
                      />
                      {mode.charAt(0) + mode.slice(1).toLowerCase()}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <FieldLabel htmlFor="profile-roles">Preferred roles</FieldLabel>
                <input
                  id="profile-roles"
                  className={inputClass}
                  placeholder="Comma separated"
                  value={form.preferredRoles}
                  onChange={(event) => setForm({ ...form, preferredRoles: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-industries">Preferred industries</FieldLabel>
                <input
                  id="profile-industries"
                  className={inputClass}
                  placeholder="Comma separated"
                  value={form.preferredIndustries}
                  onChange={(event) =>
                    setForm({ ...form, preferredIndustries: event.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor="profile-github">GitHub</FieldLabel>
                <input
                  id="profile-github"
                  className={inputClass}
                  placeholder="https://github.com/…"
                  value={form.github}
                  onChange={(event) => setForm({ ...form, github: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-linkedin">LinkedIn</FieldLabel>
                <input
                  id="profile-linkedin"
                  className={inputClass}
                  placeholder="https://linkedin.com/in/…"
                  value={form.linkedin}
                  onChange={(event) => setForm({ ...form, linkedin: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-website">Website / portfolio</FieldLabel>
                <input
                  id="profile-website"
                  className={inputClass}
                  placeholder="https://…"
                  value={form.website}
                  onChange={(event) => setForm({ ...form, website: event.target.value })}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <FieldLabel htmlFor="profile-currency">Currency</FieldLabel>
                <input
                  id="profile-currency"
                  className={inputClass}
                  value={form.currency}
                  onChange={(event) =>
                    setForm({ ...form, currency: event.target.value.toUpperCase() })
                  }
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-minsalary">Minimum annual salary</FieldLabel>
                <input
                  id="profile-minsalary"
                  type="number"
                  min={0}
                  className={inputClass}
                  placeholder="e.g. 50000"
                  value={form.minimumSalary}
                  onChange={(event) => setForm({ ...form, minimumSalary: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="profile-minbudget">Minimum project budget</FieldLabel>
                <input
                  id="profile-minbudget"
                  type="number"
                  min={0}
                  className={inputClass}
                  placeholder="Freelance projects"
                  value={form.minimumProjectBudget}
                  onChange={(event) =>
                    setForm({ ...form, minimumProjectBudget: event.target.value })
                  }
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="profile-start">Available from</FieldLabel>
                <input
                  id="profile-start"
                  type="date"
                  className={inputClass}
                  value={form.startDate}
                  onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                />
              </div>
              <label className="mt-6 inline-flex cursor-pointer items-center gap-2 text-[13px] text-white/60">
                <input
                  type="checkbox"
                  className="accent-[#ffd425]"
                  checked={form.willingToRelocate}
                  onChange={(event) =>
                    setForm({ ...form, willingToRelocate: event.target.checked })
                  }
                />
                Willing to relocate
              </label>
            </div>
          </div>
        </Panel>

        <Panel title="Skills">
          <div className="mb-4 flex flex-wrap gap-1.5">
            {profile.skills.length === 0 ? (
              <p className="text-[12.5px] text-white/45">No skills added yet.</p>
            ) : (
              profile.skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gold-200/18 bg-gold-700/30 py-1 pr-1.5 pl-2.5 text-[12px] text-gold-100/85"
                >
                  {skill}
                  <button
                    type="button"
                    aria-label={`Remove ${skill}`}
                    onClick={() => removeSkillMutation.mutate(skill)}
                    className="grid size-4 cursor-pointer place-items-center rounded-full text-gold-200/55 hover:bg-gold-700/45 hover:text-gold-100"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))
            )}
          </div>
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = newSkill.trim();
              if (value) skillMutation.mutate(value);
            }}
          >
            <input
              className={inputClass}
              placeholder="Add a skill, e.g. Python"
              value={newSkill}
              onChange={(event) => setNewSkill(event.target.value)}
            />
            <button type="submit" className={smallButtonClass} disabled={skillMutation.isPending}>
              <Plus size={13} /> Add
            </button>
          </form>
        </Panel>

        <Panel title="Languages">
          <div className="mb-4 flex flex-col gap-2">
            {languages.length === 0 ? (
              <p className="text-[12.5px] text-white/45">No languages added yet.</p>
            ) : (
              languages.map((language, index) => (
                <div
                  key={`${language.name}-${index}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-gold-200/12 bg-gold-950/35 px-3 py-2"
                >
                  <span className="text-[12.5px] text-white/75">
                    {language.name} <span className="text-white/40">· {language.proficiency}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${language.name}`}
                    onClick={() => setLanguages(languages.filter((_, i) => i !== index))}
                    className="cursor-pointer text-white/40 hover:text-white"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              className={inputClass}
              placeholder="Language, e.g. English"
              value={newLanguage}
              onChange={(event) => setNewLanguage(event.target.value)}
            />
            <select
              className={`${inputClass} sm:w-[130px]`}
              value={newLanguageLevel}
              onChange={(event) => setNewLanguageLevel(event.target.value)}
            >
              <option value="native">Native</option>
              <option value="fluent">Fluent</option>
              <option value="professional">Professional</option>
              <option value="intermediate">Intermediate</option>
              <option value="basic">Basic</option>
            </select>
            <button
              type="button"
              className={smallButtonClass}
              onClick={() => {
                if (!newLanguage.trim()) return;
                setLanguages([
                  ...languages,
                  { name: newLanguage.trim(), proficiency: newLanguageLevel },
                ]);
                setNewLanguage("");
              }}
            >
              <Plus size={13} /> Add
            </button>
          </div>
          <p className="mt-2 text-[11px] text-white/35">
            Click “Save profile” to persist language changes.
          </p>
        </Panel>

        <Panel title="Education">
          <div className="mb-4 flex flex-col gap-2.5">
            {profile.education.length === 0 ? (
              <p className="text-[12.5px] text-white/45">No education entries yet.</p>
            ) : (
              profile.education.map((entry) => (
                <div key={entry.id} className="ws-inset flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-white/85">{entry.degree}</p>
                    <p className="text-[12px] text-white/50">
                      {[entry.fieldOfStudy, entry.institution, entry.country]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    <p className="text-[11px] text-white/35">
                      {[entry.startYear, entry.endYear].filter(Boolean).join(" – ")}
                      {entry.grade ? ` · ${entry.grade}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete education"
                    onClick={() => entry.id && removeEduMutation.mutate(entry.id)}
                    className="hover:text-down cursor-pointer text-white/35"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (edu.degree.trim()) eduMutation.mutate();
            }}
          >
            <div>
              <FieldLabel htmlFor="edu-degree">Degree</FieldLabel>
              <input
                id="edu-degree"
                className={inputClass}
                placeholder="BSc Biochemistry"
                value={edu.degree}
                onChange={(event) => setEdu({ ...edu, degree: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edu-field">Field of study</FieldLabel>
              <input
                id="edu-field"
                className={inputClass}
                value={edu.fieldOfStudy}
                onChange={(event) => setEdu({ ...edu, fieldOfStudy: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edu-inst">Institution</FieldLabel>
              <input
                id="edu-inst"
                className={inputClass}
                value={edu.institution}
                onChange={(event) => setEdu({ ...edu, institution: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edu-country">Country</FieldLabel>
              <input
                id="edu-country"
                className={inputClass}
                value={edu.country}
                onChange={(event) => setEdu({ ...edu, country: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edu-start">Start year</FieldLabel>
              <input
                id="edu-start"
                type="number"
                className={inputClass}
                value={edu.startYear}
                onChange={(event) => setEdu({ ...edu, startYear: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="edu-end">End year</FieldLabel>
              <input
                id="edu-end"
                type="number"
                className={inputClass}
                value={edu.endYear}
                onChange={(event) => setEdu({ ...edu, endYear: event.target.value })}
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <button type="submit" className={smallButtonClass} disabled={eduMutation.isPending}>
                <Plus size={13} /> {eduMutation.isPending ? "Adding…" : "Add education"}
              </button>
            </div>
          </form>
        </Panel>

        <Panel title="Work experience">
          <div className="mb-4 flex flex-col gap-2.5">
            {profile.experience.length === 0 ? (
              <p className="text-[12.5px] text-white/45">No experience entries yet.</p>
            ) : (
              profile.experience.map((entry) => (
                <div key={entry.id} className="ws-inset flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-white/85">{entry.title}</p>
                    <p className="text-[12px] text-white/50">
                      {[entry.organization, entry.location].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-[11px] text-white/35">
                      {entry.startDate ? formatDate(entry.startDate) : "—"} –{" "}
                      {entry.current ? "Present" : formatDate(entry.endDate)}
                    </p>
                    {entry.description ? (
                      <p className="mt-1 line-clamp-2 text-[12px] text-white/50">
                        {entry.description}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label="Delete experience"
                    onClick={() => entry.id && removeExpMutation.mutate(entry.id)}
                    className="hover:text-down cursor-pointer text-white/35"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (exp.title.trim()) expMutation.mutate();
            }}
          >
            <div>
              <FieldLabel htmlFor="exp-title">Job title</FieldLabel>
              <input
                id="exp-title"
                className={inputClass}
                placeholder="Software Engineer"
                value={exp.title}
                onChange={(event) => setExp({ ...exp, title: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="exp-org">Organisation</FieldLabel>
              <input
                id="exp-org"
                className={inputClass}
                value={exp.organization}
                onChange={(event) => setExp({ ...exp, organization: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor="exp-loc">Location</FieldLabel>
              <input
                id="exp-loc"
                className={inputClass}
                value={exp.location}
                onChange={(event) => setExp({ ...exp, location: event.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel htmlFor="exp-start">Start date</FieldLabel>
                <input
                  id="exp-start"
                  type="date"
                  className={inputClass}
                  value={exp.startDate}
                  onChange={(event) => setExp({ ...exp, startDate: event.target.value })}
                />
              </div>
              <div>
                <FieldLabel htmlFor="exp-end">End date</FieldLabel>
                <input
                  id="exp-end"
                  type="date"
                  className={inputClass}
                  value={exp.endDate}
                  disabled={exp.current}
                  onChange={(event) => setExp({ ...exp, endDate: event.target.value })}
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-2 inline-flex cursor-pointer items-center gap-2 text-[12.5px] text-white/60">
                <input
                  type="checkbox"
                  className="accent-[#ffd425]"
                  checked={exp.current}
                  onChange={(event) => setExp({ ...exp, current: event.target.checked })}
                />
                I currently work here
              </label>
              <FieldLabel htmlFor="exp-desc">Description</FieldLabel>
              <textarea
                id="exp-desc"
                className={textareaClass}
                value={exp.description}
                onChange={(event) => setExp({ ...exp, description: event.target.value })}
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <button type="submit" className={smallButtonClass} disabled={expMutation.isPending}>
                <Plus size={13} /> {expMutation.isPending ? "Adding…" : "Add experience"}
              </button>
            </div>
          </form>
        </Panel>
      </div>

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          className={primaryButtonClass}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? "Saving…" : "Save profile"}
        </button>
      </div>
    </div>
  );
}
