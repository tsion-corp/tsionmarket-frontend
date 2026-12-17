"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AsyncEmpty, AsyncError, AsyncLoading } from "@/components/ui/async-state";
import { StatusChip } from "@/components/ui/status-chip";
import { useSignedIn } from "@/hooks/use-signed-in";
import { openSignIn } from "@/hooks/use-sign-in";
import { fetchCalendar } from "../lib/api";
import { formatDate } from "../lib/format";
import {
  ModulePageHeader,
  Panel,
  secondaryButtonClass,
  smallButtonClass,
} from "./opportunities-shell";

function startOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function endOfMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59));
}

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function CalendarPage() {
  const signedIn = useSignedIn() === "yes";
  const today = new Date();
  const [month, setMonth] = useState(
    () => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
  );
  const from = startOfMonth(month);
  const to = endOfMonth(month);
  const query = useQuery({
    queryKey: ["opportunity", "calendar", month.toISOString()],
    queryFn: () => fetchCalendar(from.toISOString(), to.toISOString()),
    enabled: signedIn,
  });

  const eventsByDay = useMemo(() => {
    const map = new Map<
      string,
      Array<{ id: string; title: string; link: string; date: string; type: string }>
    >();
    for (const event of query.data?.events ?? []) {
      const key = event.date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), event]);
    }
    return map;
  }, [query.data]);

  const days: Array<Date | null> = useMemo(() => {
    const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
    const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
    const offset = first.getUTCDay();
    const cells: Array<Date | null> = Array.from({ length: offset }, () => null);
    for (let day = 1; day <= last.getUTCDate(); day += 1) {
      cells.push(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), day)));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [month]);

  const monthLabel = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(month);

  const shiftMonth = (delta: number) => {
    setMonth(
      (current) => new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + delta, 1))
    );
  };

  return (
    <div>
      <ModulePageHeader
        eyebrow="Deadlines and interviews"
        title="Deadline calendar"
        description="Application deadlines from your saved opportunities and active applications. Times are shown in your local timezone."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={smallButtonClass}
              onClick={() => shiftMonth(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="min-w-[140px] text-center text-[13px] font-medium text-gold-200">
              {monthLabel}
            </span>
            <button
              type="button"
              className={smallButtonClass}
              onClick={() => shiftMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        }
      />

      {!signedIn ? (
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13.5px] text-white/60">
              Sign in to see deadlines for your saved opportunities and applications.
            </p>
            <button type="button" onClick={openSignIn} className={secondaryButtonClass}>
              Sign in
            </button>
          </div>
        </Panel>
      ) : query.isLoading ? (
        <AsyncLoading rows={6} label="Loading calendar" />
      ) : query.isError ? (
        <AsyncError
          error={query.error}
          subject="your calendar"
          onRetry={() => void query.refetch()}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Panel>
            <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-medium tracking-wide text-gold-200/60 uppercase">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                <span key={day} className="py-1.5">
                  {day}
                </span>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {days.map((day, index) => {
                if (!day)
                  return (
                    <div
                      key={`empty-${index}`}
                      className="min-h-[76px] rounded-xl bg-gold-950/25"
                    />
                  );
                const key = dateKey(day);
                const dayEvents = eventsByDay.get(key) ?? [];
                const isToday = key === dateKey(today);
                return (
                  <div
                    key={key}
                    className={`min-h-[76px] rounded-xl border p-1.5 ${
                      isToday ? "border-gold-200/50 bg-gold-700/35" : "border-gold-200/10 bg-gold-950/25"
                    }`}
                  >
                    <span
                      className={`text-[11px] ${isToday ? "font-semibold text-gold-100" : "text-white/45"}`}
                    >
                      {day.getUTCDate()}
                    </span>
                    <div className="mt-1 flex flex-col gap-1">
                      {dayEvents.slice(0, 2).map((event) => (
                        <Link
                          prefetch={false}
                          key={event.id}
                          href={event.link}
                          title={event.title}
                          className={`block truncate rounded px-1 py-0.5 text-[10px] ${
                            event.type === "APPLICATION_DEADLINE"
                              ? "bg-gold-700/60 text-gold-100"
                              : "bg-gold-700/25 text-gold-100/80"
                          }`}
                        >
                          {event.title}
                        </Link>
                      ))}
                      {dayEvents.length > 2 ? (
                        <span className="px-1 text-[9.5px] text-gold-200/55">
                          +{dayEvents.length - 2} more
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel title={`Deadlines in ${monthLabel}`}>
            {!query.data || query.data.events.length === 0 ? (
              <AsyncEmpty>
                <div className="flex flex-col items-center gap-3">
                  <p>No deadlines this month.</p>
                  <Link prefetch={false} href="/opportunities/explore" className={smallButtonClass}>
                    Find opportunities
                  </Link>
                </div>
              </AsyncEmpty>
            ) : (
              <ul className="flex flex-col gap-3">
                {query.data.events.map((event) => (
                  <li
                    key={event.id}
                    className="flex items-start justify-between gap-3 border-b border-gold-200/10 pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <Link
                        prefetch={false}
                        href={event.link}
                        className="text-[12.5px] font-medium text-white/85 transition-colors hover:text-gold-200"
                      >
                        {event.title}
                      </Link>
                      <p className="mt-0.5 text-[11px] text-gold-100/50">{formatDate(event.date)}</p>
                    </div>
                    <StatusChip
                      tone={event.type === "APPLICATION_DEADLINE" ? "pending" : "neutral"}
                      label={event.type === "APPLICATION_DEADLINE" ? "Application" : "Saved"}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
