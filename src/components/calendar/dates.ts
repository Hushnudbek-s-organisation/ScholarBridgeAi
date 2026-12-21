import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export const TYPE_PAGES = {
  scholarship: "scholarships/browse",
  university: "universities/search",
  milestone: "tasks/tasks",
  application: "applications/tracker",
  test: "study-plan/tests",
  document: "materials/documents",
  recommendation: "materials/essays",
  requirement: "materials/requirements",
  departure: "visa/departure",
  offer: "offers",
  deposit: "offers",
} as const;

export interface DeadlineItem {
  id: string;
  type: keyof typeof TYPE_PAGES;
  title: string;
  subtitle: string;
  date: string | null;
  status: string;
  daysRemaining: number | null;
  source: string | null;
  saved: boolean;
  taskId?: number;
  testType?: string;
  testLocation?: string | null;
  testRegistered?: boolean;
  testDateKind?: "booking" | "planned_exam" | "preparation_target";
  recommended?: boolean | null;
  verificationStatus?: string | null;
  coverageState?: "applicable" | "not_applicable" | "unknown";
}

export const EMPTY = { items: [] as DeadlineItem[] };

// One in-memory handoff when opening the full calendar from the dashboard.
// Do not persist dates or allow a selection to follow a profile switch.
let pendingDay: { profileId: number; day: string } | null = null;
export function rememberDay(profileId: number, day: string | null) {
  pendingDay = day ? { profileId, day } : null;
}
export function useInitialDay(profileId: number | null) {
  const [initial] = useState(() => pendingDay?.profileId === profileId ? pendingDay.day : null);
  useEffect(() => { pendingDay = null; }, []);
  return initial;
}

export function datesUrl(profileId: number | null, locale: string, personal = true) {
  return `/api/deadlines?profileId=${profileId}&locale=${locale}${personal ? "&view=personal" : ""}`;
}

// Once submitted, the application deadline is met. Offer response and deposit
// dates stay separate and can still be upcoming after an admissions decision.
const submitted = new Set(["SUBMITTED", "INTERVIEW", "DECISION", "ACCEPTED", "REJECTED", "WAITLISTED", "DEFERRED"]);
export function groupFor(item: DeadlineItem) {
  if (item.status === "COMPLETED" || (item.type === "application" && submitted.has(item.status))) return "done";
  if (item.daysRemaining === null) return "undated";
  return item.daysRemaining < 0 || item.status === "CLOSED" ? "late" : "upcoming";
}

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// These are calendar dates, not instants. Use the student's local *day* and
// UTC arithmetic for whole-day differences across timezone and DST changes.
export function shiftDay(iso: string, amount: number) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function useToday() {
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    let timer: number;
    const sync = () => {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(localDay(now));
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate()+1);
      timer = window.setTimeout(sync, next.getTime() - now.getTime() + 50);
    };
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return today;
}

export function useLocalDates(items: DeadlineItem[], today: string) {
  return useMemo(() => {
    const start = Date.parse(today);
    return items.map(item => item.date
      ? { ...item, daysRemaining: Math.round((Date.parse(item.date) - start) / 86400000) }
      : item);
  }, [items, today]);
}

const UZ_MONTHS = ["Yanvar","Fevral","Mart","Aprel","May","Iyun","Iyul","Avgust","Sentabr","Oktabr","Noyabr","Dekabr"];
const UZ_WEEKDAYS = ["Du","Se","Cho","Pa","Ju","Sha","Yak"];

export function dateLabels(locale: string) {
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const month = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const short = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return {
    weekdays: locale === "uz" ? UZ_WEEKDAYS : Array.from({ length: 7 }, (_, i) => weekday.format(Date.UTC(2024,0,i+1))),
    month: (date: Date) => locale === "uz" ? UZ_MONTHS[date.getUTCMonth()] + " " + date.getUTCFullYear() : month.format(date),
    short: (date: Date) => locale === "uz" ? UZ_MONTHS[date.getUTCMonth()].slice(0,3) : short.format(date),
    day: (iso: string) => {
      const date = new Date(iso);
      if (Number.isNaN(date.getTime())) return iso;
      return locale === "uz"
        ? `${date.getUTCDate()}-${UZ_MONTHS[date.getUTCMonth()].toLowerCase()}, ${date.getUTCFullYear()}`
        : day.format(date);
    },
  };
}

export function useDateLabels() {
  const locale = useLocale();
  return useMemo(() => dateLabels(locale), [locale]);
}

export function useTitleForDate() {
  const t = useTranslations("deadlineCenter");
  const tj = useTranslations("journey");
  return (item: DeadlineItem) => {
    if (item.type === "departure") return t("plannedDeparture");
    if (item.type !== "test" || !item.testType) return item.title || t(`types.${item.type}`);
    const test = tj.has(`tpTestType.${item.testType}`) ? tj(`tpTestType.${item.testType}`) : item.testType.toUpperCase();
    if (item.testDateKind === "preparation_target") return t("testPreparationTarget", { test });
    if (item.testDateKind === "planned_exam") return t("testExamDate", { test });
    return item.testLocation ? t("testAtLocation", { test, location: item.testLocation }) : t("testTitle", { test });
  };
}
