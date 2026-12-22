"use client";

import { useId, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ArrowUpRight, ChevronLeft, ChevronRight, CalendarCheck, Check, CornerDownLeft, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { groupFor, shiftDay, useDateLabels, useTitleForDate, type DeadlineItem } from "./dates";

type MonthGroup = Exclude<ReturnType<typeof groupFor>, "undated">;

export interface MonthOverviewProps {
  events: DeadlineItem[];
  month: string;
  today: string;
  agendaId: string;
  filter: MonthGroup | null;
  onFilter: (group: MonthGroup | null) => void;
  onChoose: (day: string) => void;
}

interface Props {
  today: string;
  items: DeadlineItem[];
  compact?: boolean;
  onSelect: (item: DeadlineItem) => void;
  onOpen?: (selected: string | null) => void;
  actions?: (date: string, choose: (day: string) => void) => ReactNode;
  overview?: ComponentType<MonthOverviewProps>;
  initialDay?: string | null;
}

function monthStart(iso: string, delta = 0) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + delta, 1);
  return date.toISOString().slice(0, 10);
}

export function StudentCalendar({ today, items, compact, onSelect, onOpen, actions, overview: Overview, initialDay }: Props) {
  const t = useTranslations("deadlineCenter");
  const tj = useTranslations("journey");
  const pages = useTranslations("pagination");
  const titleFor = useTitleForDate();
  const labels = useDateLabels();
  const agendaId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState({ start: 0, key: "" });
  const [chosen, setChosen] = useState<string | null>(initialDay ?? null);
  const [filter, setFilter] = useState<MonthGroup | null>(null);
  const [browsing, setBrowsing] = useState<string | null>(initialDay ? monthStart(initialDay) : null);
  const currentMonth = monthStart(today);
  const month = browsing ?? currentMonth;
  const first = new Date(month);
  const offset = (first.getUTCDay() + 6) % 7;
  const last = shiftDay(monthStart(month, 1), -1);
  const days = Number(last.slice(-2));
  const { byDay, upcoming } = useMemo(() => {
    const byDay = new Map<string, DeadlineItem[]>();
    const upcoming: DeadlineItem[] = [];
    for (const item of items) {
      if (!item.date) continue;
      const events = byDay.get(item.date);
      if (events) events.push(item);
      else byDay.set(item.date, [item]);
      if (groupFor(item) === "upcoming") upcoming.push(item);
    }
    upcoming.sort((a,b) => a.date!.localeCompare(b.date!));
    return { byDay, upcoming };
  }, [items]);
  // Iterate at most 31 entries in the index, even with the entire catalogue.
  const inMonth = useMemo(() => {
    const events: DeadlineItem[] = [];
    for (let i=1; i<=days; i++) {
      const onDay = byDay.get(month.slice(0, 8) + String(i).padStart(2, "0"));
      if (onDay) events.push(...onDay);
    }
    return events;
  }, [month, days, byDay]);
  const monthEvents = filter ? inMonth.filter(event => groupFor(event) === filter)
    : browsing && month !== currentMonth ? inMonth : null;
  const selection = chosen ? byDay.get(chosen) ?? [] : monthEvents ?? upcoming;
  const limit = compact ? 2 : 3;
  const key = [chosen ?? month, filter, selection[0]?.id, selection.length].join("/");
  const start = cursor.key === key ? cursor.start : 0;
  const pageItems = selection.slice(start, start + limit);
  const active = chosen ?? (month === currentMonth ? today : month);
  const next = upcoming[0]?.date;
  const agendaTitle = filter ? `${t(`groups.${filter}`)} · ${labels.short(first)}`
    : chosen ? labels.day(chosen) : monthEvents ? labels.month(first) : t("upNext");

  function choose(iso: string | null) {
    setFilter(null);
    setChosen(iso);
    setBrowsing(iso ? monthStart(iso) : null);
    setCursor({ start: 0, key: "" });
  }

  function focusAgenda() {
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "nearest" });
    });
  }

  function showGroup(group: MonthGroup | null) {
    setFilter(group);
    setChosen(null);
    setCursor({ start: 0, key: "" });
    focusAgenda();
  }

  function keyDay(event: KeyboardEvent<HTMLButtonElement>, iso: string) {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const day = event.key === "Home" ? month : event.key === "End" ? last
      : event.key === "PageUp" ? monthStart(month, -1) : event.key === "PageDown" ? monthStart(month, 1)
      : Object.hasOwn(steps, event.key) ? shiftDay(iso, steps[event.key]) : null;
    if (!day) return;
    event.preventDefault();
    choose(day);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus());
  }

  function move(delta: number) {
    setChosen(null);
    setFilter(null);
    setCursor({ start: 0, key: "" });
    setBrowsing(monthStart(month, delta));
  }

  return (
    <div className="sb-calendar" data-compact={compact || undefined} aria-label={t("monthCalendar")} role="region">
      <div className="sb-calendar-body">
        <div className="sb-month">
          <div className="sb-month-nav">
            <strong aria-live="polite">{labels.month(first)}</strong>
            <Button variant="unstyled" className="sb-month-today" onClick={() => choose(today)}>{t("today")}</Button>
            <Button variant="unstyled" aria-label={t("calendarPrevious")} onClick={() => move(-1)}><ChevronLeft size={17} aria-hidden /></Button>
            <Button variant="unstyled" aria-label={t("calendarNext")} onClick={() => move(1)}><ChevronRight size={17} aria-hidden /></Button>
          </div>
          <div key={month} className="sb-month-days" ref={grid}>
            {labels.weekdays.map(label => <span className="sb-weekday" key={label}>{label}</span>)}
            {Array.from({ length: offset }, (_, i) => <span aria-hidden key={i} />)}
            {Array.from({ length: days }, (_, index) => {
              const iso = month.slice(0, 8) + String(index+1).padStart(2, "0");
              const events = byDay.get(iso) ?? [];
              const types = [...new Set(events.map(item => groupFor(item) === "done" ? "done" : item.type))];
              return (
                <Button variant="unstyled" key={iso} tabIndex={active === iso ? 0 : -1}
                  data-date={iso} data-count={events.length || undefined}
                  data-match={filter && events.some(event => groupFor(event) === filter) || undefined}
                  aria-label={t("calendarDay", { date: labels.day(iso), count: events.length })}
                  aria-pressed={chosen === iso} aria-controls={agendaId} aria-current={today === iso ? "date" : undefined}
                  onClick={() => chosen === iso ? setChosen(null) : choose(iso)} onKeyDown={event => keyDay(event, iso)}>
                  {index+1}
                  {types.length > 0 && <span className="sb-date-dots" aria-hidden>
                    {types.slice(0,3).map(type => <i key={type} data-date-kind={type} />)}
                  </span>}
                </Button>
              );
            })}
          </div>
          {!compact && <div className="sb-date-legend">
            {[...new Set(inMonth
              .map(item => groupFor(item) === "done" ? "done" as const : item.type))]
              .map(type => <span key={type}><i data-date-kind={type} />{type === "done" ? t("groups.done") : t(`types.${type}`)}</span>)}
          </div>}
        </div>
        <div id={agendaId} className="sb-agenda">
          <div className="sb-agenda-top">
            <h3 ref={heading} tabIndex={-1} aria-live="polite">{agendaTitle}</h3>
            {selection.length > limit && <div className="sb-agenda-pagination" role="group" aria-label={pages("aria")}>
              <Button variant="unstyled" disabled={!start} aria-label={pages("previous")} onClick={() => setCursor({ key, start: start-limit })}><ChevronLeft size={15} aria-hidden /></Button>
              <span aria-live="polite">{1+start/limit} / {Math.ceil(selection.length/limit)}</span>
              <Button variant="unstyled" disabled={start+limit >= selection.length} aria-label={pages("next")} onClick={() => setCursor({ key, start: start+limit })}><ChevronRight size={15} aria-hidden /></Button>
            </div>}
            {chosen || monthEvents ? <Button variant="unstyled" aria-label={t("upNext")} title={t("upNext")} onClick={() => choose(null)}><X size={16} aria-hidden /></Button>
              : next && next > last && <Button variant="unstyled" aria-label={t("nextDate")} title={t("nextDate")} onClick={() => choose(next)}><CornerDownLeft size={16} aria-hidden /></Button>}
          </div>
          {selection.length ? (
            <ol key={`${key}/${start}`} start={start+1} className="sb-agenda-list">
              {pageItems.map(item => {
                const date = new Date(item.date!);
                const group = groupFor(item);
                const days = item.daysRemaining;
                const status = group === "done" ? t("groups.done") : item.status === "CLOSED" ? t("statuses.closed")
                  : days == null ? "" : days === 0 ? t("today") : days === 1 ? t("tomorrow")
                  : days < 0 ? t("daysOverdue", { days: -days }) : t("daysLeft", { days });
                return <li key={item.id}>
                  <Button variant="unstyled" className="sb-agenda-event" onClick={() => onSelect(item)}
                    data-date-kind={group === "done" ? "done" : item.type}>
                    <time dateTime={item.date!}><b>{date.getUTCDate()}</b>{labels.short(date)}</time>
                    <span className="sb-agenda-content">
                      <span className="sb-agenda-meta"><i aria-hidden />{t(`types.${item.type}`)}</span>
                      <strong>{titleFor(item)}</strong>
                      <span className="sb-date-status" data-urgent={group !== "done" && days !== null && days <= 2 || undefined}>
                        {group === "done" && <Check size={13} aria-hidden />}{status}
                      </span>
                      {item.type === "scholarship" && item.saved && item.verificationStatus !== "verified" && <small>{t("unverifiedDeadline")}</small>}
                    </span>
                    {!compact && <ChevronRight aria-hidden size={16} />}
                  </Button>
                </li>;
              })}
            </ol>
          ) : <div className="sb-agenda-empty"><CalendarCheck size={22} aria-hidden />
            <p>{chosen ? t("selectedEmpty") : filter ? t("emptyFiltered") : monthEvents ? t("monthEmpty") : t("emptyGroups.upcoming")}</p>
          </div>}
          {actions?.(chosen ?? (month === currentMonth ? today : month), choose)}
          {onOpen && <Button variant="unstyled" className="sb-agenda-open" onClick={() => onOpen(chosen)}>
            {tj("overviewOpenCalendar")} <ArrowUpRight size={16} aria-hidden />
          </Button>}
        </div>
        {Overview && <Overview month={month} events={inMonth} today={today} agendaId={agendaId}
          filter={filter} onFilter={showGroup} onChoose={day => { choose(day); focusAgenda(); }} />}
      </div>
    </div>
  );
}
