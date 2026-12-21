"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { withFeatureMessages } from "@/i18n/messages";
import { Award, CalendarDays, CheckSquare, CalendarPlus, ClipboardCheck, Mail, Plane, Wallet, ScrollText, ExternalLink, FileText, FlaskConical, GraduationCap, RefreshCw } from "lucide-react";
import { StudentCalendar } from "@/components/calendar/StudentCalendar";
import { NewDateTask } from "@/components/calendar/NewDateTask";
import { MonthOverview } from "@/components/calendar/MonthOverview";
import { requestTaskFocus } from "@/lib/taskReminder";
import { datesUrl, EMPTY, groupFor, TYPE_PAGES, useDateLabels, useInitialDay, useLocalDates, useTitleForDate, useToday, type DeadlineItem } from "@/components/calendar/dates";
import { AppNote } from "@/components/AppNote";
import { AwardCoverageNote } from "@/components/AwardCoverageNote";
import { getJson, sendJson, useResource } from "@/components/journey/useResource";
import { Button } from "@/components/ui/Button";
import { ShowMoreToggle } from "@/components/ui/hubs";
import { Empty, ErrorNote, Field, inputClass, JourneyCard, Loading, Pill } from "@/components/ui/journey";

const SmartTimelineCalendar = dynamic(() => withFeatureMessages(import("./SmartTimelineCalendar").then((module) => module.SmartTimelineCalendar)), { loading: () => <TimelineLoading /> });

function TimelineLoading() {
  const t = useTranslations("deadlineCenter");
  return <Loading label={t("loading")} />;
}

type Scope = "mine" | "catalogue";
type Group = "upcoming" | "late" | "undated" | "done";
type Kind = DeadlineItem["type"];
type Period = "all" | "7" | "30";

const PREVIEW_LIMIT = 6;
const GROUPS: Group[] = ["upcoming", "late", "undated", "done"];
const KINDS = Object.keys(TYPE_PAGES) as Kind[];

const TYPE_ICONS = {
  scholarship: Award,
  university: GraduationCap,
  milestone: CheckSquare,
  application: FileText,
  test: FlaskConical,
  document: ScrollText,
  requirement: ClipboardCheck,
  recommendation: Mail,
  offer: CalendarPlus,
  deposit: Wallet,
  departure: Plane,
};

const STATUS_TRANSLATIONS = {
  OPEN: "open",
  CLOSED: "closed",
  UPCOMING: "upcoming",
  ROLLING: "rolling",
  "DATE NOT ANNOUNCED": "dateNotAnnounced",
  "NO DEADLINE ON FILE": "noDeadlineOnFile",
  UNKNOWN: "unknown",
  PENDING: "pending",
  COMPLETED: "completed",
  REGISTERED: "registered",
  NOT_STARTED: "notStarted",
  PREPARING: "preparing",
  ESSAY: "essay",
  DOCUMENTS: "documents",
  RECOMMENDATIONS: "recommendations",
  FEE_PAID: "feePaid",
  SUBMITTED: "submitted",
  INTERVIEW: "interview",
  DECISION: "decision",
  ACCEPTED: "accepted",
  REJECTED: "rejected",
  WAITLISTED: "waitlisted",
  DEFERRED: "deferred",
  WITHDRAWN: "withdrawn",
} as const;

function isPersonal(item: DeadlineItem) {
  return item.saved || item.type === "application" || item.type === "milestone" || item.type === "test";
}

function safeHttpsUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function DeadlineCenter({ profileId, onNavigateTab }: { profileId: number | null; onNavigateTab?: (id: string) => void }) {
  const t = useTranslations("deadlineCenter");
  const tc = useTranslations("common");
  const [scope, setChosenScope] = useState<Scope>("mine");
  const today = useToday();
  const initialDay = useInitialDay(profileId);
  const labels = useDateLabels();
  const titleFor = useTitleForDate();
  const locale = useLocale();
  const url = datesUrl(profileId, locale, scope === "mine");
  const { data, loading, error, reload, setData } = useResource(
    useCallback(() => getJson<typeof EMPTY>(url, t("loadFailed")), [url, t]),
    [profileId, locale, scope],
    { initial: EMPTY, enabled: profileId !== null, errorFallback: t("loadFailed"), preloadedUrl: url }
  );
  const [group, setGroup] = useState<Group>("upcoming");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [period, setPeriod] = useState<Period>("all");
  const [expanded, setExpanded] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const dialogTitleId = useId();
  const timelineId = useId();

  const items = useLocalDates(data.items, today);
  useEffect(() => {
    function onGenerated(event: Event) {
      const { source, profileId: owner } = (event as CustomEvent).detail ?? {};
      if (source === "roadmap-generation" && profileId === owner && scope === "mine") void reload();
    }
    window.addEventListener("scholarbridge:tasks-updated", onGenerated);
    return () => window.removeEventListener("scholarbridge:tasks-updated", onGenerated);
  }, [profileId, scope, reload]);
  const selected = items.find((item) => item.id === selectedId);
  const showDetail = !!selected;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!showDetail || !dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [showDetail]);

  if (!profileId) return <JourneyCard title={t("title")}><p className="text-sm text-slate-600 dark:text-slate-300">{t("noProfile")}</p></JourneyCard>;

  function chooseScope(value: Scope) {
    if (scope === value) return;
    setChosenScope(value);
    setGroup("upcoming");
    setKind("all");
    setPeriod("all");
    setExpanded(false);
    setTimelineOpen(false);
    setNotice("");
  }
  const toolbar = (
    <div className="sb-calendar-scopes flex items-center justify-between gap-2">
      <div role="group" aria-label={t("scopeLabel")} className="grid min-w-0 grid-cols-2 gap-2">
        {(["mine", "catalogue"] as const).map((value) => (
          <Button key={value} type="button" variant={scope === value ? "primary" : "outline"} className="min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:px-4 sm:text-sm" aria-pressed={scope === value} onClick={() => chooseScope(value)}>{t(`scope.${value}`)}</Button>
        ))}
      </div>
      <Button type="button" variant="ghost" aria-label={t("refresh")} title={t("refresh")} className="min-h-11 min-w-11 shrink-0 px-2" disabled={loading} onClick={() => void reload()}><RefreshCw className="size-4" aria-hidden /><span className="hidden sm:inline">{t("refresh")}</span></Button>
    </div>
  );
  // Keep both scopes reachable even when an optional catalogue request fails.
  if (!items.length && (loading || error)) {
    return <div className="space-y-4">
      {toolbar}
      {error ? <ErrorNote message={t("loadFailed")} /> : <Loading label={t("loading")} />}
    </div>;
  }

  const scoped = items.filter((item) => (scope === "mine") === isPersonal(item) && (kind === "all" || item.type === kind));
  const buckets: Record<Group, DeadlineItem[]> = { upcoming: [], late: [], undated: [], done: [] };
  for (const item of scoped) buckets[groupFor(item)].push(item);
  buckets.upcoming.sort((a, b) => (a.daysRemaining ?? Infinity) - (b.daysRemaining ?? Infinity));
  function newestFirst(a: DeadlineItem, b: DeadlineItem) {
    return (b.daysRemaining ?? -Infinity) - (a.daysRemaining ?? -Infinity) || 0;
  }
  buckets.late.sort(newestFirst);
  buckets.done.sort(newestFirst);
  const visibleUpcoming = period === "all" ? buckets.upcoming : buckets.upcoming.filter((item) => item.daysRemaining !== null && item.daysRemaining <= Number(period));
  const visible = group === "upcoming" ? visibleUpcoming : buckets[group];
  const pageItems = expanded ? visible : visible.slice(0, PREVIEW_LIMIT);
  const hasFilters = kind !== "all" || (group === "upcoming" && period !== "all");
  function statusFor(item: DeadlineItem) {
    return t(`statuses.${STATUS_TRANSLATIONS[item.status as keyof typeof STATUS_TRANSLATIONS] ?? "other"}`);
  }

  function countdownFor(item: DeadlineItem) {
    const days = item.daysRemaining;
    if (item.status === "CLOSED" || groupFor(item) === "done") return statusFor(item);
    if (days === null) return null;
    if (days === 0) return t("today");
    if (days === 1) return t("tomorrow");
    return days < 0 ? t("daysOverdue", { days: Math.abs(days) }) : t("daysLeft", { days });
  }

  function dateFor(item: DeadlineItem) {
    return item.date ? <time dateTime={item.date}>{labels.day(item.date)}</time> : t("dateTba");
  }

  function openDetails(id: string) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActionError("");
    setSelectedId(id);
  }

  function closeDetails() {
    dialogRef.current?.close();
    setSelectedId(null);
  }

  async function toggleTask(item: DeadlineItem, currentProfile: number) {
    if (item.type !== "milestone" || !item.taskId || savingTask) return;
    setSavingTask(true);
    setActionError("");
    setNotice("");
    try {
      const { task } = await sendJson<{ task: { isCompleted: boolean } }>("/api/tasks", {
        method: "PATCH",
        body: JSON.stringify({ id: item.taskId, isCompleted: item.status !== "COMPLETED" }),
      }, t("taskSaveFailed"));
      if (typeof task?.isCompleted !== "boolean") throw new Error(t("taskSaveFailed"));
      closeDetails();
      setData((previous) => ({
        items: previous.items.map((row) => row.id === item.id ? { ...row, status: task.isCompleted ? "COMPLETED" : "PENDING" } : row),
      }));
      setNotice(t(task.isCompleted ? "taskCompleted" : "taskReopened"));
      window.dispatchEvent(new CustomEvent("scholarbridge:tasks-updated", { detail: { profileId: currentProfile } }));
      const opener = trigger.current;
      requestAnimationFrame(() => {
        // A completed list row may disappear. Preserve the scroll position
        // and keep keyboard focus in the agenda when its trigger survives.
        const target = opener?.isConnected ? opener : controlsRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
        target?.focus({ preventScroll: true });
      });
    } catch {
      setActionError(t("taskSaveFailed"));
    } finally {
      setSavingTask(false);
    }
  }

  return (
    <div className="space-y-4">
      {toolbar}
      {error && <ErrorNote message={t("loadFailed")} />}
      <section className="sb-dates-panel" aria-label={t(`summary.${scope}`)}>
        <div className="sb-dates-heading">
          <h2><CalendarDays aria-hidden size={21} />{t("monthCalendar")}</h2>
          <dl>
            {([
              [t("today"), buckets.upcoming.filter(item => item.daysRemaining === 0).length],
              [t("withinWeek"), buckets.upcoming.filter(item => item.daysRemaining !== null && item.daysRemaining <= 7).length],
              [t("groups.late"), buckets.late.length],
            ] as const).map(([label, count]) => (
              <div key={label}><dt>{label}</dt><dd>{count}</dd></div>
            ))}
          </dl>
        </div>
        <StudentCalendar key={scope} today={today} initialDay={scope === "mine" ? initialDay : null}
          items={group === "upcoming" && period !== "all" ? visibleUpcoming : scoped}
          onSelect={item => openDetails(item.id)}
          overview={MonthOverview}
          actions={scope === "mine" ? (date, choose) => <NewDateTask profileId={profileId} date={date} onCreate={item => {
            setKind("all"); setPeriod("all"); setGroup(item.date! < today ? "late" : "upcoming");
            setData(previous => ({ items: [item, ...previous.items.filter(row => row.id !== item.id)].sort((a,b) => (a.date ?? "~").localeCompare(b.date ?? "~")) }));
            setNotice(t("taskAdded"));
            choose(item.date!);
          }} /> : undefined}
        />
        <div className="sb-dates-bottom">
          <p>{scope === "mine" ? t("automatic") : t("calendarHint")}</p>
          <Button type="button" variant="ghost" className="min-h-11 whitespace-normal" aria-expanded={timelineOpen} aria-controls={timelineId} onClick={() => setTimelineOpen(value => !value)}>
            <CalendarPlus size={16} aria-hidden />{t("backwardsPlan")}
          </Button>
        </div>
        <div id={timelineId} hidden={!timelineOpen}>
          {timelineOpen && <SmartTimelineCalendar profileId={profileId} deadlineItems={scope === "catalogue" ? data.items : undefined} onTasksSynced={() => void reload()} onNavigateTab={onNavigateTab} />}
        </div>
      </section>

      <JourneyCard title={t("listTitle")} action={<p className="text-sm text-slate-600 dark:text-slate-300" role="status">{t("results", { count: visible.length })}</p>}>
        <div className="grid max-w-lg grid-cols-2 gap-2">
          <Field label={t("periodLabel")}>
            <select className={`${inputClass} min-h-11 min-w-0 disabled:opacity-60`} value={period} disabled={group !== "upcoming"} onChange={(event) => { setPeriod(event.target.value as Period); setExpanded(false); }}>
              <option value="all">{t("periodAny")}</option>
              <option value="7">{t("periodDays", { days: 7 })}</option>
              <option value="30">{t("periodDays", { days: 30 })}</option>
            </select>
          </Field>
          <Field label={t("kindLabel")}>
            <select className={`${inputClass} min-h-11 min-w-0`} value={kind} onChange={(event) => { setKind(event.target.value as Kind | "all"); setExpanded(false); }}>
              <option value="all">{t("kindAny")}</option>
              {KINDS.map((key) => <option key={key} value={key}>{t(`types.${key}`)}</option>)}
            </select>
          </Field>
        </div>
        <div ref={controlsRef} role="group" aria-label={t("groupLabel")} className="sb-deadline-groups my-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          {GROUPS.map((value) => (
            <Button
              key={value}
              type="button"
              variant={group === value ? "primary" : "outline"}
              aria-pressed={group === value}
              className="min-h-11 min-w-0 gap-1.5 whitespace-normal break-words px-1.5"
              onClick={() => { setGroup(value); setExpanded(false); setNotice(""); }}
            >
              <span className="min-w-0">{t(`groups.${value}`)}</span>
              <span className="shrink-0 tabular-nums">{value === "upcoming" ? visibleUpcoming.length : buckets[value].length}</span>
            </Button>
          ))}
        </div>
        {notice && <p className="mb-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300" role="status">{notice}</p>}
        <div data-deadline-list>
          {pageItems.length > 0 ? (
            <ul key={`${scope}/${kind}/${period}/${group}`} className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-700 dark:border-slate-700">
              {pageItems.map((item) => {
                const title = titleFor(item);
                const countdown = countdownFor(item);
                const hot = item.daysRemaining !== null && item.daysRemaining <= 2 && groupFor(item) !== "done";
                const Icon = TYPE_ICONS[item.type];
                return (
                  <li key={item.id} data-deadline-kind={item.type} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2.5 md:grid-cols-[8rem_minmax(0,1fr)_auto]">
                    <div className="order-2 text-sm md:order-1">
                      <p className="font-semibold">{dateFor(item)}</p>
                      {countdown && <small className={`block text-xs ${hot ? "font-semibold text-rose-700 dark:text-rose-300" : "text-slate-600 dark:text-slate-300"}`}>{countdown}</small>}
                    </div>
                    <div className="order-1 col-span-2 min-w-0 md:order-2 md:col-span-1">
                      <h3 className="break-words text-sm font-bold">{title}</h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <Pill tone="slate"><Icon className="size-3.5 shrink-0" aria-hidden />{t(`types.${item.type}`)}</Pill>
                        {item.type === "scholarship" && item.saved && item.verificationStatus !== "verified" && <Pill tone="warn">{t("unverifiedDeadline")}</Pill>}
                        {item.type !== "test" && item.subtitle && <span className="min-w-0 break-words text-xs text-slate-600 dark:text-slate-300">{item.subtitle}</span>}
                      </div>
                    </div>
                    <Button type="button" variant="outline" className="order-3 min-h-11" aria-label={t("detailsFor", { title })} onClick={() => openDetails(item.id)}>{t("details")}</Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <>
              <Empty title={hasFilters ? t("emptyFiltered") : t(`emptyGroups.${group}`)} />
              {hasFilters && <div className="mt-2 text-center"><Button type="button" variant="outline" className="min-h-11" onClick={() => { setKind("all"); setPeriod("all"); setExpanded(false); }}>{t("resetFilters")}</Button></div>}
              {!hasFilters && scope === "mine" && !items.some(isPersonal) && <div className="mt-2 text-center"><Button type="button" variant="outline" className="min-h-11" onClick={() => chooseScope("catalogue")}>{t("scope.catalogue")}</Button></div>}
            </>
          )}
          {visible.length > PREVIEW_LIMIT && <ShowMoreToggle className="mt-3" totalCount={visible.length} visibleCount={pageItems.length} expanded={expanded} onToggle={() => setExpanded((value) => !value)} />}
        </div>
      </JourneyCard>

      {selected && (
        <dialog
          ref={dialogRef}
          data-deadline-dialog
          aria-labelledby={dialogTitleId}
          className="m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto rounded-overlay border border-slate-200 bg-white p-4 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6"
          onCancel={(event) => { event.preventDefault(); if (!savingTask) closeDetails(); }}
        >
          <header className="flex flex-wrap items-start justify-between gap-2">
            <h2 id={dialogTitleId} className="min-w-0 break-words text-lg font-extrabold">{titleFor(selected)}</h2>
            <Button type="button" variant="ghost" className="min-h-11" onClick={closeDetails} disabled={savingTask}>{tc("close")}</Button>
          </header>
          <div className="my-3 space-y-2 text-sm">
            <p className="flex flex-wrap items-center gap-2"><Pill tone="brand">{t(`types.${selected.type}`)}</Pill><Pill tone={groupFor(selected) === "done" ? "good" : "slate"}>{statusFor(selected)}</Pill></p>
            <p className="font-semibold">{dateFor(selected)}{countdownFor(selected) && <> · {countdownFor(selected)}</>}</p>
            {selected.type === "scholarship" && <AwardCoverageNote state={selected.coverageState} />}
            {selected.type === "scholarship" && selected.saved && selected.verificationStatus !== "verified" && <p><Pill tone="warn">{t("unverifiedDeadline")}</Pill></p>}
            {selected.subtitle && selected.type !== "test" && <p className="break-words text-slate-600 dark:text-slate-300">{selected.subtitle}</p>}
          </div>
          {actionError && <ErrorNote message={actionError} />}
          <div className="flex flex-wrap items-center gap-2">
            {!!selected.taskId && <Button type="button" className="min-h-11 whitespace-normal" disabled={savingTask} onClick={() => void toggleTask(selected, profileId)}>{t(selected.status === "COMPLETED" ? "taskReopen" : "taskComplete")}</Button>}
            {onNavigateTab && <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={savingTask} onClick={() => {
              if (selected.taskId) requestTaskFocus(profileId, selected.taskId);
              closeDetails();
              onNavigateTab(TYPE_PAGES[selected.type]);
            }}>{t(`navigate.${selected.type}`)}</Button>}
            {safeHttpsUrl(selected.source) && <a href={safeHttpsUrl(selected.source)!} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm font-semibold text-indigo-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 dark:text-indigo-300"><ExternalLink className="size-4" aria-hidden /> {t("openReference")}</a>}
          </div>
        </dialog>
      )}
      <AppNote kind="planning" className="mt-2" />
    </div>
  );
}
