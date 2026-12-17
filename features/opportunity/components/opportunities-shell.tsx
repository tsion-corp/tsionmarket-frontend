"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Bookmark,
  CalendarDays,
  Compass,
  FileText,
  Files,
  LayoutGrid,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { buildNav } from "@/components/layout/nav-items";
import { AuthGuard } from "@/components/auth/auth-guard";
import { cn } from "@/lib/utils";
import { MODULE_LINKS } from "../lib/categories";

const MODULE_ICONS: Record<string, LucideIcon> = {
  "/opportunities": LayoutGrid,
  "/opportunities/explore": Compass,
  "/opportunities/recommended": Sparkles,
  "/opportunities/saved": Bookmark,
  "/opportunities/applications": FileText,
  "/opportunities/profile": UserRound,
  "/opportunities/documents": Files,
  "/opportunities/calendar": CalendarDays,
};

export function OpportunitiesShell({ children }: { children: React.ReactNode }) {
  const tSections = useTranslations("sections");
  const nav = useMemo(() => buildNav(tSections), [tSections]);
  const pathname = usePathname();

  return (
    <AuthGuard>
      <DashboardShell nav={nav} activeSection="opportunities">
        <div className="opportunity-gold mx-auto w-full max-w-[1520px] px-4 pt-4 pb-32 sm:px-6 sm:pt-5 md:pb-16 lg:px-8">
          <ModuleNav pathname={pathname} />
          {children}
        </div>
      </DashboardShell>
    </AuthGuard>
  );
}

function ModuleNav({ pathname }: { pathname: string | null }) {
  return (
    <div className="mb-6 flex items-center">
      <nav
        aria-label="Opportunities sections"
        className="flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-gold-200/12 bg-gradient-to-r from-gold-700/45 via-gold-700/15 to-transparent p-1.5 shadow-[inset_0_1px_0_rgba(251,234,167,0.08)] backdrop-blur-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {MODULE_LINKS.map((link) => {
          const active =
            "exact" in link && link.exact
              ? pathname === link.href
              : pathname === link.href || pathname?.startsWith(`${link.href}/`);
          const Icon = MODULE_ICONS[link.href] ?? LayoutGrid;
          return (
            <Link
              key={link.href}
              href={link.href}
              prefetch={false}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-2 text-[12.5px] font-medium whitespace-nowrap transition-all duration-200 sm:px-3.5",
                active
                  ? "border-gold-200/25 bg-gold-700 text-gold-200 shadow-[inset_0_1px_0_rgba(251,234,167,0.22)]"
                  : "border-transparent text-white/55 hover:bg-gold-700/35 hover:text-gold-200"
              )}
            >
              <Icon
                size={14}
                strokeWidth={1.8}
                className={active ? "text-gold-200" : "text-gold-200/50"}
              />
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function ModulePageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:mb-7 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 text-[10.5px] font-semibold tracking-[0.18em] text-gold-200/55 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="ws-display text-[28px] leading-[1.06] tracking-[-0.025em] text-white sm:text-[34px] lg:text-[38px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-white/50 sm:text-[13.5px]">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  children,
  className,
  title,
  subtitle,
  action,
  icon,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-[22px] border border-gold-200/10 bg-gradient-to-b from-white/[0.045] via-white/[0.025] to-gold-700/[0.1] p-4 shadow-[inset_0_1px_0_rgba(251,234,167,0.08)] sm:p-5",
        className
      )}
    >
      {title || action ? (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? (
              <span className="grid size-8 shrink-0 place-items-center rounded-[11px] border border-gold-200/15 bg-gold-700/40 text-gold-200">
                {icon}
              </span>
            ) : null}
            <div className="min-w-0">
              {title ? (
                <h2 className="font-serif text-[16px] leading-tight font-bold text-white sm:text-[17px]">
                  {title}
                </h2>
              ) : (
                <span />
              )}
              {subtitle ? (
                <p className="mt-1 text-[12px] leading-relaxed text-white/40">{subtitle}</p>
              ) : null}
            </div>
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-gold-900/70", className)}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-gold-700 via-gold-400 to-gold-200 transition-all duration-500"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-[10.5px] font-medium tracking-[0.08em] text-gold-200/50 uppercase"
    >
      {children}
    </label>
  );
}

export const inputClass =
  "h-10 w-full rounded-xl border border-gold-200/12 bg-black/35 px-3 text-[13px] text-white outline-none transition-colors placeholder:text-white/25 hover:border-gold-200/25 focus:border-gold-200/45 focus:bg-black/55";

export const textareaClass =
  "min-h-[104px] w-full rounded-xl border border-gold-200/12 bg-black/35 px-3 py-2.5 text-[13px] leading-relaxed text-white outline-none transition-colors placeholder:text-white/25 hover:border-gold-200/25 focus:border-gold-200/45 focus:bg-black/55";

export const primaryButtonClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-b from-gold-200 via-gold-300 to-gold-400 px-4 text-[13px] font-semibold text-[#211a04] shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_8px_24px_-10px_rgba(255,212,37,0.45)] transition-all duration-200 hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45";

export const secondaryButtonClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-gold-200/15 bg-gold-700/20 px-4 text-[13px] font-medium text-gold-200/90 transition-all duration-200 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45";

export const smallButtonClass =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-gold-200/15 bg-gold-700/20 px-3 text-[12px] font-medium text-gold-200/90 transition-all duration-200 hover:border-gold-200/35 hover:bg-gold-700/35 hover:text-gold-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45";
