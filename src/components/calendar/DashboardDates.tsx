"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import { scheduleWhenIdle } from "@/lib/idle";
import { requestTaskFocus } from "@/lib/taskReminder";
import { Button } from "@/components/ui/Button";
import { getJson, useResource } from "@/components/journey/useResource";
import type { JourneyDashboard } from "@/components/journey/JourneyControlCenter";
import { datesUrl, EMPTY, rememberDay, TYPE_PAGES, useLocalDates, useToday, type DeadlineItem } from "./dates";
import { StudentCalendar } from "./StudentCalendar";
import "./calendar.css";

export function DashboardDates({ profileId, fallback, onNavigate }: {
  profileId: number;
  fallback: JourneyDashboard["deadlines"];
  onNavigate: (tab: string) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const locale = useLocale();
  const t = useTranslations("deadlineCenter");
  const today = useToday();
  const { data, loading, error, reload } = useResource(
    () => getJson<typeof EMPTY>(datesUrl(profileId, locale), t("loadFailed")),
    [profileId, locale, visible],
    { initial: EMPTY, enabled: visible }
  );

  // The existing dashboard response already has the closest application
  // dates. Only ask for the complete, shared feed near the viewport.
  useEffect(() => {
    let cancel = () => {};
    function start() { cancel = scheduleWhenIdle(() => setVisible(true), 900, 300); }
    if (!panel.current || typeof IntersectionObserver !== "function") {
      start();
      return () => cancel();
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      start();
    }, { rootMargin: "140px" });
    observer.observe(panel.current);
    return () => { observer.disconnect(); cancel(); };
  }, []);
  useEffect(() => {
    if (!visible) return;
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail?.profileId === profileId) void reload();
    };
    window.addEventListener("scholarbridge:tasks-updated", changed);
    return () => window.removeEventListener("scholarbridge:tasks-updated", changed);
  }, [profileId, visible, reload]);

  const preview = useMemo<DeadlineItem[]>(() => fallback.map(row => ({
    id: row.id, type: Object.hasOwn(TYPE_PAGES, row.kind) ? row.kind as DeadlineItem["type"] : "milestone",
    date: row.dueDate.slice(0,10), title: row.title, subtitle: "", daysRemaining: row.daysRemaining,
    source: null, saved: true, status: "PENDING",
  })), [fallback]);
  const usePreview = (loading || !!error) && data === EMPTY;
  const items = useLocalDates(usePreview ? preview : data.items, today);

  return <section className="sb-overview-panel sbOverviewCalendar" ref={panel}>
    <h2><CalendarDays aria-hidden />{t("monthCalendar")}</h2>
    {error && <p role="status" className="text-sm">{t("partial")} <Button variant="ghost" onClick={() => void reload()}>{t("refresh")}</Button></p>}
    <StudentCalendar compact items={items} today={today}
      onSelect={item => {
        if (item.taskId) requestTaskFocus(profileId, item.taskId);
        onNavigate((usePreview && fallback.find(row => row.id === item.id)?.tab) || TYPE_PAGES[item.type]);
      }}
      onOpen={date => { rememberDay(profileId, date); onNavigate("tasks/deadlines"); }} />
  </section>;
}
