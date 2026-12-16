"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { buildNav } from "@/components/layout/nav-items";
import { AuthGuard } from "@/components/auth/auth-guard";
import { cn } from "@/lib/utils";
import { MODULE_LINKS } from "../lib/categories";

export function OpportunitiesShell({ children }: { children: React.ReactNode }) {
  const tSections = useTranslations("sections");
  const nav = useMemo(() => buildNav(tSections), [tSections]);
  const pathname = usePathname();

  return (
    <AuthGuard>
      <DashboardShell nav={nav} activeSection="opportunities">
        <div className="mx-auto w-full max-w-[1520px] px-4 pt-5 pb-24 sm:px-6 lg:px-8">
          <ModuleNav pathname={pathname} />
          {children}
        </div>
      </DashboardShell>
    </AuthGuard>
  );
}

function ModuleNav({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Opportunities sections"
      className="mb-6 flex [scrollbar-width:none] items-center gap-1.5 overflow-x-auto rounded-full border border-white/8 bg-white/[0.03] p-1.5 [&::-webkit-scrollbar]:hidden"
    >
      {MODULE_LINKS.map((link) => {
        const active =
          "exact" in link && link.exact
            ? pathname === link.href
            : pathname === link.href || pathname?.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex shrink-0 items-center justify-center rounded-full px-3.5 py-2 text-[12.5px] font-medium whitespace-nowrap transition-colors",
              active ? "bg-accent/16 text-white" : "text-white/55 hover:bg-white/6 hover:text-white"
            )}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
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
    <header className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/40 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="ws-display font-serif text-[28px] leading-tight text-white sm:text-[34px]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-white/55">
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
  action,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={cn("ws-card p-5", className)}>
      {title || action ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title ? (
            <h2 className="font-serif text-[17px] font-bold text-white">{title}</h2>
          ) : (
            <span />
          )}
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
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/8", className)}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className="bg-accent h-full rounded-full transition-all duration-300"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-[11.5px] font-medium tracking-wide text-white/50 uppercase"
    >
      {children}
    </label>
  );
}

export const inputClass =
  "h-10 w-full rounded-xl border border-white/10 bg-black/35 px-3 text-[13px] text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/30";

export const textareaClass =
  "min-h-[96px] w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2.5 text-[13px] text-white outline-none transition-colors placeholder:text-white/30 focus:border-white/30";

export const primaryButtonClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold text-ink transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

export const secondaryButtonClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-white/12 bg-white/5 px-4 text-[13px] font-medium text-white/80 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50";

export const smallButtonClass =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-3 text-[12px] font-medium text-white/80 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50";
