"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, ChartPie, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { groupFor, useDateLabels } from "./dates";
import type { MonthOverviewProps } from "./StudentCalendar";

const groups = ["upcoming", "late", "done"] as const;

export function MonthOverview({ events, month, today, agendaId, filter, onFilter, onChoose }: MonthOverviewProps) {
  const t = useTranslations("deadlineCenter");
  const labels = useDateLabels();
  const heading = useId();
  const counts = { upcoming: 0, late: 0, done: 0 };
  const dates = new Map<string, number>();
  for (const event of events) {
    const status = groupFor(event);
    if (!event.date || status === "undated") continue;
    counts[status]++;
    dates.set(event.date, (dates.get(event.date) ?? 0) + 1);
  }
  // Compare calendar days, not individual records. Prefer the next matching
  // date over one that has passed when several days have the same total.
  const peak = [...dates].sort(([a, x], [b, y]) => y - x ||
    Number(a < today) - Number(b < today) || (a < today ? b.localeCompare(a) : a.localeCompare(b)))[0];
  const total = counts.done + counts.upcoming + counts.late;
  const start = { upcoming: 0, late: counts.upcoming, done: counts.upcoming + counts.late };
  const segments = groups.filter(group => counts[group] > 0);
  return (
    <section className="sb-month-overview" aria-labelledby={heading}>
      <h3 id={heading}><ChartPie size={17} aria-hidden />{t("monthOverview")}
        <span className="sr-only"> · {labels.month(new Date(month))}</span>
      </h3>
      <div className="sb-month-breakdown">
        <div className="sb-month-ring" key={month}>
          <svg viewBox="0 0 100 100" aria-hidden>
            <circle cx="50" cy="50" r="43" />
            {segments.map(group => {
              const length = 100 * counts[group] / total;
              const gap = segments.length > 1 ? Math.min(1.3, length * .15) : 0;
              return <circle key={group} cx="50" cy="50" r="43" data-status={group} data-dim={filter && filter !== group || undefined} pathLength={100}
                strokeDasharray={`${length - gap} ${100 - length + gap}`}
                strokeDashoffset={-(100 * start[group] / total + gap / 2)} />;
            })}
          </svg>
          <strong>{total}</strong><small>{t("monthTotal")}</small>
        </div>
        {total ? <div className="sb-month-key" role="group" aria-labelledby={heading}>
          {groups.map(group => (
            <Button variant="unstyled" key={group} data-status={group} aria-controls={agendaId}
              aria-pressed={filter === group} disabled={!counts[group] && filter !== group}
              onClick={() => onFilter(filter === group ? null : group)}>
              <span>{t(`groups.${group}`)}</span><b>{counts[group]}</b>
              <ChevronRight aria-hidden size={14} />
            </Button>
          ))}
        </div> : <p className="sb-month-quiet">{t("monthEmpty")}</p>}
      </div>
      {peak && <Button variant="unstyled" className="sb-peak-day" aria-controls={agendaId} onClick={() => onChoose(peak[0])}>
        <span>{t(peak[1] > 1 ? "busiestDay" : "featuredDate")}</span>
        <strong><time dateTime={peak[0]} title={labels.day(peak[0])}>{Number(peak[0].slice(-2))} {labels.short(new Date(peak[0]))}</time> · {t("results", { count: peak[1] })}</strong>
        <ArrowUpRight size={16} aria-hidden />
      </Button>}
    </section>
  );
}
