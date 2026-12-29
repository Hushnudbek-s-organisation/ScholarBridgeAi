"use client";

import { DashboardDates } from "../calendar/DashboardDates";
import { SpeakingShortcut } from "../visa/SpeakingShortcut";
import {DashboardTools} from "./DashboardTools";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight, Bookmark, LayoutGrid, CalendarDays, CheckCircle2, ChevronRight,
  Circle, CircleDot, FileCheck2, ListChecks, Sparkles, Target,
} from "lucide-react";
import Image from "next/image";
import { campusPhotoSrc } from "@/lib/wikimediaThumb";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ProgressRing, SourceTag } from "@/components/ui/journey";
import { SCHOLLY_DASHBOARD_MESSAGES, SCHOLLY_DEADLINE_NEAR, type SchollyDashboardMessages, type SchollyDeadlineCue } from "@/lib/scholly-client-events";
import type { SchollyQueuedMessage } from "@/lib/scholly-messages";
import { selectSchollyDailyGrant } from "@/lib/scholly-daily-grant";
import type { SchollyIeltsExercise } from "@/lib/scholly-ielts.server";
import { SchollyIeltsMission } from "./SchollyIeltsMission";
import type { SchollyMissionTheme, SchollyMissionType } from "@/lib/scholly-missions";
import type { JourneyDashboard } from "./JourneyControlCenter";
import { SchollyWeeklyReport } from "./SchollyWeeklyReport";
import { announceSchollyPointsChanged } from "@/lib/scholly-points-client";
import { SchollyPointsBreakdown, SchollyPointsSummary, useSchollyPoints } from "./SchollyPointsSummary";
import { SchollySprint, schollySprintStartLabel, type SchollySprintTiming } from "./SchollySprint";
import "./scholly-points.css";
import progress from "./DashboardProgress.module.css";

function CampusPreview({ images, name }: { images: { url: string; logo: boolean }[]; name: string }) {
  const [index, setIndex] = useState(0);
  const options = images.flatMap(({ url, logo }) =>
    [...new Set([campusPhotoSrc(url, 500), campusPhotoSrc(url, 960)])].map(src => ({ src, logo })));
  const current = options[index];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 3).map(part => part[0]).join("").toUpperCase();
  return <span className="sbOverviewRecommendationFallback sb-campus-preview" aria-hidden>
    {current ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img key={current.src} src={current.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
        className={current.logo ? "object-contain p-3" : "object-cover"}
        onError={() => setIndex(value => value + 1)} />
    ) : <span>{initials}</span>}
  </span>;
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

type MissionView = {
  id: number;
  day: string;
  type: SchollyMissionType;
  theme: SchollyMissionTheme;
  status: "pending" | "done" | "skipped";
  sizeMin: number;
  points: number;
  progress: number;
  target: number;
  complete: boolean;
  anotherUsed: boolean;
  exercise?: SchollyIeltsExercise;
  sprint?: SchollySprintTiming | null;
};

type MissionResponse = { mission?: MissionView; justCompleted?: boolean; ieltsCorrect?: number };
type SchollyWeekendMission = "daily_quiz" | "weekly_review";

function completionKey(profileId: number) {
  return `scholly:mission-dismissed:${profileId}`;
}

function isCompletionDismissed(profileId: number, missionId: number) {
  try {
    return localStorage.getItem(completionKey(profileId)) === String(missionId);
  } catch {
    return false;
  }
}

const missionCopy = {
  uz: {
    steps: "Navbatdagi ishlar", checklist: "Tayyorgarlik", breakdown: "Tafsilotlar",
    onFile: "Kiritilgan ma’lumotlar ulushi. Har bir bo‘limni ochib, ma’lumotlarni to‘ldirishingiz mumkin.",
    unrecorded: "Ma’lumot kiritilmagan", noApplications: "Arizangizni qo‘shing va holatini kuzating.",
    title: "Bugungi missiya", dailyGrant: "Bugungi grant", readiness: "Ariza tayyorligi", chosen: "Scholly tanladi",
    theme: { plan: "Reja", writing: "Yozuv", language: "Til", search: "Qidiruv", speaking: "Speaking va viza", light: "Yengil kun", review: "Hafta yakuni" },
    finished: "Bugunga bo‘ldi!", dismiss: "Bugunni yakunlash", tomorrow: "Ertaga yangi missiya kutadi.", loading: "Missiya yuklanmoqda…", error: "Bugungi missiya hozir ochilmadi.",
    tasks: { fill_profile_fields: "Profil ma’lumotlarini to‘ldiring", save_universities: "Universitetlarni saqlang", upload_document: "Hujjat yuklang", visa_practice: "Viza suhbatini mashq qiling", daily_quiz: "Kunlik mini-o‘yinni bajaring", weekly_review: "Haftalik hisobotni ko‘rib chiqing" },
    ieltsTask: (words: number) => `${words} ta IELTS so‘zini o‘rganing va mini-testni bajaring`,
    sopTask: (words: number) => `SOP uchun ${words} ta so‘z yozing`,
    open: "Vazifani ochish", check: "Progressni tekshirish", another: "Boshqa missiya", skip: "Bugun o‘tkazib yuborish", retry: "Qayta urinish",
    done: "Bajarildi — ball hisoblandi", skipped: "Bugungi missiya o‘tkazib yuborildi", points: "ball", minutes: "daq", progress: "Bajarilish",
  },
  en: {
    steps: "Today’s steps", checklist: "Checklist", breakdown: "Breakdown",
    onFile: "Each bar shows how much you’ve recorded. Open a section to update it.",
    unrecorded: "No record yet", noApplications: "Add an application to track its progress.",
    title: "Today’s mission", dailyGrant: "Today’s scholarship", readiness: "Application readiness", chosen: "Chosen by Scholly",
    theme: { plan: "Planning", writing: "Writing", language: "Language", search: "Discovery", speaking: "Speaking and visas", light: "Light day", review: "Weekly review" },
    finished: "You’re done for today!", dismiss: "Done for today", tomorrow: "A new mission will be ready tomorrow.", loading: "Loading mission…", error: "Today's mission is unavailable right now.",
    tasks: { fill_profile_fields: "Complete profile details", save_universities: "Save universities", upload_document: "Upload a document", visa_practice: "Practise a visa interview", daily_quiz: "Complete the daily mini-game", weekly_review: "Review your weekly report" },
    ieltsTask: (words: number) => `Learn ${words} IELTS vocabulary words and take a short quiz`,
    sopTask: (words: number) => `Write ${words} words for your SOP`,
    open: "Open task", check: "Check progress", another: "Another mission", skip: "Skip for today", retry: "Retry",
    done: "Completed — points awarded", skipped: "Today's mission was skipped", points: "points", minutes: "min", progress: "Progress",
  },
  ru: {
    steps: "План на сегодня", checklist: "Готовность", breakdown: "Подробнее",
    onFile: "Шкалы показывают, сколько данных вы внесли. Откройте раздел, чтобы их обновить.",
    unrecorded: "Нет данных", noApplications: "Добавьте заявку, чтобы следить за её статусом.",
    title: "Задание на сегодня", dailyGrant: "Стипендия дня", readiness: "Готовность заявки", chosen: "Выбор Scholly",
    theme: { plan: "Планирование", writing: "Письмо", language: "Язык", search: "Поиск", speaking: "Разговорная практика и визы", light: "Лёгкий день", review: "Итоги недели" },
    finished: "На сегодня всё!", dismiss: "Завершить день", tomorrow: "Завтра вас ждёт новое задание.", loading: "Загрузка задания…", error: "Сегодняшнее задание сейчас недоступно.",
    tasks: { fill_profile_fields: "Заполните профиль", save_universities: "Сохраните университеты", upload_document: "Загрузите документ", visa_practice: "Потренируйтесь проходить собеседование на визу", daily_quiz: "Пройдите ежедневную мини-игру", weekly_review: "Просмотрите отчёт за неделю" },
    ieltsTask: (words: number) => `Изучите слова для IELTS (${words}) и пройдите мини-тест`,
    sopTask: (words: number) => `Добавьте слова в SOP (${words})`,
    open: "Открыть задачу", check: "Проверить прогресс", another: "Другое задание", skip: "Пропустить сегодня", retry: "Повторить",
    done: "Выполнено — баллы начислены", skipped: "Задание на сегодня пропущено", points: "баллов", minutes: "мин", progress: "Прогресс",
  },
} as const;

/** Compact production dashboard. Every task, date, application count and recommendation comes from /api/dashboard. */
export function DashboardOverview({ showSpeaking, onResume,data, primaryTitle, primaryDetail, primaryLabel, primaryTab, currentStage, stageLabel, remaining, onNavigate, getStepTitle, getStepDetail }: {
  data: JourneyDashboard;
  primaryTitle: string;
  primaryDetail: string;
  primaryLabel: string;
  primaryTab: string;
  currentStage: string;
  remaining: JourneyDashboard["nextSteps"];
  stageLabel: (id:string,fallback:string) => string;
  showSpeaking?: boolean;
  onResume?: (tab:string)=>void;
  onNavigate: (tab: string) => void;
  getStepTitle: (step: JourneyDashboard["nextSteps"][number]) => string;
  getStepDetail: (step: JourneyDashboard["nextSteps"][number]) => string;
}) {
  const t = useTranslations("journey");
  const locale = useLocale();
  const [recommendationTab, setRecommendationTab] = useState<"universities" | "scholarships" | "opportunities">("universities");
  const [mission, setMission] = useState<MissionView | null>(null);
  const [missionError, setMissionError] = useState(false);
  const [missionBusy, setMissionBusy] = useState(false);
  const [ieltsScore, setIeltsScore] = useState<number | null>(null);
  const [dismissedMission, setDismissedMission] = useState<number | null>(null);
  const missionHeading = useRef<HTMLHeadingElement>(null);
  const weeklyPanel = useRef<HTMLDivElement>(null);
  const stepsPanel = useRef<HTMLElement>(null);
  const panelId = useId();
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [practiceRevision, setPracticeRevision] = useState(0);
  const profileId = data.profile.id;
  const [hidden,change]=useState<number[]>([]);
  const [order,reorder]=useState([0,1,2]);
  useEffect(()=>{
    const refreshDay=(event:Event)=>{
      if((event as CustomEvent<{profileId:number}>).detail?.profileId!==profileId)return;
      setIeltsScore(null);
      setPracticeRevision(revision=>revision+1);
    };
    window.addEventListener("scholly:timezone",refreshDay);
    return()=>window.removeEventListener("scholly:timezone",refreshDay);
  },[profileId]);
  const points = useSchollyPoints(profileId);
  const missionLocale = locale.startsWith("ru") ? "ru" : locale.startsWith("en") ? "en" : "uz";
  const copy = missionCopy[missionLocale];
  const [greetingBefore, greetingAfter] = t("overviewGreeting", { name: "\uFFF0" }).split("\uFFF0");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/scholly/mission?profileId=${profileId}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("mission_unavailable");
        return response.json() as Promise<MissionResponse>;
      })
      .then(({ mission: next, justCompleted }) => {
        if (controller.signal.aborted) return;
        if (!next) throw new Error("mission_unavailable");
        if (justCompleted) {
          window.dispatchEvent(new Event("scholly:mission-done"));
          announceSchollyPointsChanged(profileId, next.points);
        }
        setDismissedMission(isCompletionDismissed(profileId, next.id) ? next.id : null);
        setMission(next);
        setMissionError(false);
      })
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === "AbortError")) setMissionError(true); });
    return () => controller.abort();
  }, [profileId, practiceRevision]);

  useEffect(() => {
    if (mission?.status !== "pending") return;
    function handlePractice(event: Event) {
      const detail = (event as CustomEvent<{ profileId: number; type: SchollyWeekendMission }>).detail;
      if (detail?.profileId === profileId && detail.type === mission?.type) setPracticeRevision((value) => value + 1);
    }
    window.addEventListener("scholly:mission-practice", handlePractice);
    return () => window.removeEventListener("scholly:mission-practice", handlePractice);
  }, [mission?.status, mission?.type, profileId]);

  function openWeekendMission(type: SchollyWeekendMission) {
    if (type === "daily_quiz") {
      window.dispatchEvent(new CustomEvent("sb:daily-quiz", { detail: profileId }));
      return;
    }
    const details = weeklyPanel.current?.querySelector("details");
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ block: "nearest" });
    details.querySelector("summary")?.focus({ preventScroll: true });
  }

  async function updateMission(action: "skip" | "another" | "refresh" | "submit_ielts" | "start_sprint", answers?: number[]) {
    setMissionBusy(true);
    setMissionError(false);
    try {
      const response = await fetch("/api/scholly/mission", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, action, missionId: mission?.id, answers }),
      });
      const result = await response.json() as MissionResponse;
      if (!response.ok || !result.mission) throw new Error("mission_update_failed");
      if (result.justCompleted) {
        window.dispatchEvent(new Event("scholly:mission-done"));
        announceSchollyPointsChanged(profileId, result.mission.points);
      }
      setDismissedMission(isCompletionDismissed(profileId, result.mission.id) ? result.mission.id : null);
      setMission(result.mission);
      setIeltsScore(result.ieltsCorrect ?? null);
      setMissionError(false);
    } catch {
      setMissionError(true);
    } finally {
      setMissionBusy(false);
    }
  }

  function dismissCompletion(missionId: number) {
    try {
      localStorage.setItem(completionKey(profileId), String(missionId));
    } catch {
      // The summary can still be dismissed when storage is disabled.
    }
    setDismissedMission(missionId);
    missionHeading.current?.focus();
  }

  const nextDeadline = data.schollyDeadline === undefined
    ? data.deadlines.find((deadline) =>
        deadline.daysRemaining != null && deadline.daysRemaining >= 0 && deadline.daysRemaining <= 3
      )
    : data.schollyDeadline;
  const deadlineId = nextDeadline?.id;
  const deadlineDate = nextDeadline?.dueDate;
  const deadlineDays = nextDeadline?.daysRemaining;
  useEffect(() => {
    if (!deadlineId || !deadlineDate || deadlineDays == null) return;
    window.dispatchEvent(new CustomEvent<SchollyDeadlineCue>(SCHOLLY_DEADLINE_NEAR, {
      detail: { id: deadlineId, dueDate: deadlineDate, daysRemaining: deadlineDays, profileId },
    }));
  }, [deadlineDate, deadlineDays, deadlineId, profileId]);

  const missionTab = {
    fill_profile_fields: "profile", save_universities: "universities", upload_document: "documents",
    sop_paragraph: "essays", visa_practice: "speaking", ielts_vocabulary: null, daily_quiz: null, weekly_review: null,
  };
  const missionTitle = mission && (mission.type === "sop_paragraph" ? copy.sopTask(mission.target)
    : mission.type === "ielts_vocabulary" ? copy.ieltsTask(mission.target) : copy.tasks[mission.type]);
  const dailyGrant = mission && selectSchollyDailyGrant(data.recommended.scholarships, mission.day);
  useEffect(() => {
    const signals = data.schollySignals;
    if ((!mission && !missionError) || !signals) return;
    const messages: SchollyQueuedMessage[] = signals.achievements.badges.map((badge) => ({
      kind: "badge", key: `badge:${badge.id}`, name: badge.name,
    }));
    const { level } = signals.achievements;
    if (level) messages.push({ kind: "level", key: `level:${level.id}`, name: level.name });
    if (mission?.status === "pending") {
      messages.push({ kind: "mission", key: `mission:${mission.id}`, sizeMin: mission.sizeMin });
    }
    if (mission?.status === "done") {
      messages.push({ kind: "mission-done", key: `mission-done:${mission.id}`, points: mission.points });
    }
    const matchingGrants = data.recommended.personalised
      ? data.recommended.scholarships.filter((grant) => grant.matchScore >= 75)
      : [];
    const grantDay = mission?.day ?? dateKey(new Date());
    const match = selectSchollyDailyGrant(matchingGrants, grantDay);
    if (match) messages.push({ kind: "grant", key: `grant:${match.id}`, match: Math.round(match.matchScore) });
    const tip = signals.audience.includes("returned") ? "welcome-back"
      : signals.audience.includes("incomplete-profile") ? "profile-tip" : "tip";
    messages.push({ kind: tip, key: tip });
    window.dispatchEvent(new CustomEvent<SchollyDashboardMessages>(SCHOLLY_DASHBOARD_MESSAGES, {
      detail: { profileId, audience: signals.audience, messages },
    }));
  }, [data.recommended, data.schollySignals, mission, missionError, profileId]);
  const recommendations: { title: string; detail: string; tab: string; university?: JourneyDashboard["recommended"]["universities"][number] }[] = recommendationTab === "universities"
    ? data.recommended.universities.slice(0, 3).map((item) => ({ university: item, title: item.name, detail: [item.city, item.country].filter(Boolean).join(", "), tab: "universities" }))
    : recommendationTab === "scholarships"
      ? data.recommended.scholarships.slice(0, 3).map((item) => ({ title: item.title, detail: item.provider, tab: "scholarships" }))
      : data.recommended.opportunities.slice(0, 3).map((item) => ({ title: item.title, detail: [item.provider, item.country].filter(Boolean).join(" · "), tab: "opportunities" }));
  const tasks = remaining.slice(0, 3);
  const appCounts = data.applications;
  const applicationMetrics = [
    { label: t("overviewPreparing"), count: appCounts.preparing, key: "preparing" },
    { label: t("overviewSubmitted"), count: appCounts.submitted, key: "submitted" },
    { label: t("overviewDecisions"), count: appCounts.decision, key: "decisions" },
  ];
  const readiness = Math.max(0, Math.min(100, Math.round(data.readiness.overall)));
  const categories = data.readiness.categories ?? [];
  const checklist = categories.length > 0 && (showBreakdown || !tasks.length);
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const openChecklist = () => {
    setShowBreakdown(true);
    const panel = stepsPanel.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    const bounds = panel.getBoundingClientRect();
    if (bounds.top < 80 || bounds.bottom > window.innerHeight - 100) {
      panel.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  };

  return <>
    <header className="sb-overview-heading">
      <h1>{greetingBefore}<span>{data.profile.name}</span>{greetingAfter}</h1>
      <Button variant="ghost" onClick={() => window.dispatchEvent(new CustomEvent("scholarbridge:focus-record", { detail: {kind:"university-filter", savedOnly:true, query:""} }))}>
        <Bookmark size={16} aria-hidden/>{locale==="uz"?"Saqlanganlar":locale==="ru"?"Сохранённые":"Saved"}{data.activity && " · "+data.activity.savedUniversities}
      </Button>
      <Button variant="outline" onClick={() => onNavigate("directory")}>
        <LayoutGrid size={16} aria-hidden/>{locale==="uz"?"Barcha bo‘limlar":locale==="ru"?"Все разделы":"All sections"}
      </Button>
    </header>
    <div className="sbOverviewTopGrid">
      <section className="sb-overview-panel sb-overview-hero sbOverviewNextStep" data-testid="dashboard-next-action">
        <div className="sb-overview-hero-copy">
          <h2>{locale==="uz"?"Keyingi qadam":t("overviewNextAction")}</h2>
          <p className="sb-overview-action-title">{primaryTitle}</p>
          <p className="sbOverviewDetail">{primaryDetail}</p>
          <div className="sb-overview-actions">
            <Button data-action="primary" onClick={() => onNavigate(primaryTab)}>{primaryLabel}<ArrowRight aria-hidden className="h-4 w-4" /></Button>
            <Button variant="unstyled" type="button" className="sbOverviewStudyPlan" onClick={() => onNavigate("tasks/tasks")}><CalendarDays aria-hidden />{locale==="uz"?"Vazifalar va taqvim":locale==="ru"?"Задачи и календарь":"Tasks & calendar"}</Button>
          </div>
          <p className="sb-overview-stage">{t("overviewCurrentStage", { stage: currentStage })}</p>
        </div>
        <div className={`sbOverviewReadiness ${progress.readiness}`}>
          <ProgressRing pct={readiness} size={72} strokeWidth={6} label={copy.readiness} />
          {categories.length > 0 && (
            <Button variant="unstyled" className={progress.inspect} aria-controls={panelId} onClick={openChecklist}>
              {copy.breakdown}<ChevronRight aria-hidden size={14} />
            </Button>
          )}
        </div>
      </section>
      <section className="sb-overview-panel sbOverviewPlan">
        <h2><FileCheck2 aria-hidden />{locale==="uz"?"Ariza rejasi":t("overviewPlan")}</h2>
        <ol>
          {data.journey.stages.slice(0, 4).map((stage) => <li key={stage.id} aria-current={stage.current ? "step" : undefined} className={progress.stage}>
            <span className={stage.done ? "sbOverviewDone" : "sbOverviewStageCircle"}>{stage.done ? <CheckCircle2 aria-hidden /> : stage.current ? <CircleDot aria-hidden /> : <Circle aria-hidden />}</span>
            <Button variant="unstyled" type="button" onClick={() => onNavigate(stage.tab)}>{stageLabel(stage.id,stage.label)}</Button>
            <ChevronRight aria-hidden className="sbOverviewChevron" />
          </li>)}
        </ol>
      </section>
      {showSpeaking && <div className="sb-speech-frame"><SpeakingShortcut onOpen={() => onNavigate("visa/speaking")} /></div>}
    </div>

    <div className="sbOverviewMiddleGrid">
      <section className={`sb-overview-panel sbOverviewTasks ${progress.steps}`} id={panelId}
        aria-labelledby={panelId + "-title"} ref={stepsPanel} tabIndex={-1}>
        <div className={progress.heading}>
          <h2 id={panelId + "-title"}><ListChecks aria-hidden />{checklist ? copy.readiness : `${copy.steps} · ${tasks.length}`}</h2>
          {categories.length > 0 && tasks.length > 0 && (
            <Button variant="unstyled" className={progress.switcher} aria-controls={panelId + "-content"}
              onClick={() => setShowBreakdown(!checklist)}>
              {checklist ? `${copy.steps} · ${tasks.length}` : copy.checklist}<ArrowRight aria-hidden size={15} />
            </Button>
          )}
          {checklist && !tasks.length && (
            <Button variant="unstyled" className={progress.switcher} onClick={() => onNavigate("tasks/tasks")}>
              {t("overviewAllTasks")}<ArrowRight aria-hidden size={15} />
            </Button>
          )}
        </div>
        <div id={panelId + "-content"} className={progress.body}>
          {checklist ? <>
            <p className={progress.intro}>{copy.onFile}</p>
            <div className={progress.checklist}>
              {categories.map(category => {
                const value = Math.max(0, Math.min(100, category.pct));
                const missing = category.unknown || category.state === "unknown" || !Number.isFinite(value);
                const name = t(`ccReadinessCategory.${category.key}` as never);
                return (
                  <Button variant="unstyled" key={category.key} onClick={() => onNavigate(category.tab)}
                    className={progress.record} data-state={missing ? "unknown" : category.state}>
                    <span>{name}</span>
                    <strong>{missing ? <><span className="sr-only">{copy.unrecorded}</span><span aria-hidden>—</span></> : percent.format(value / 100)}</strong>
                    <span aria-hidden className={progress.track}>{!missing && <span style={{ width: `${value}%` }} />}</span>
                    <ChevronRight aria-hidden size={14} />
                  </Button>
                );
              })}
            </div>
          </> : <>
            {!tasks.length && <div className="flex flex-1 flex-col items-start justify-center gap-3 py-5">
              <p className="text-sm text-slate-600 dark:text-slate-300">{locale==="uz"?"Hozircha boshqa vazifa yo‘q.":locale==="ru"?"Других задач пока нет.":"No other tasks yet."}</p>
              <Button variant="outline" onClick={() => onNavigate("tasks/tasks")}>
                {locale==="uz"?"Vazifalar va reja":locale==="ru"?"Задачи и план":"Tasks & plan"}<ArrowRight size={16} aria-hidden/>
              </Button>
            </div>}
            <ul>{tasks.map((task,i) => <li key={task.id}>
              <span className="sbOverviewTaskDot">{i+1}</span>
              <Button variant="unstyled" type="button" onClick={() => onNavigate(task.tab)}><strong>{getStepTitle(task)}</strong><small>{getStepDetail(task)}</small></Button>
              <ArrowRight aria-hidden className="sbOverviewChevron" />
            </li>)}</ul>
            {tasks.length > 0 && <Button variant="unstyled" type="button" className="sbOverviewMoreLink" onClick={() => onNavigate("tasks")}>{t("overviewAllTasks")} <ArrowRight aria-hidden /></Button>}
          </>}
        </div>
      </section>
      <DashboardDates key={profileId} profileId={profileId} fallback={data.deadlines} onNavigate={onNavigate} />
    </div>

    <div className="sb-optional-dashboard contents">
    {order.map(index=>hidden.includes(index)?null:[
    <section key={0} className={`sb-overview-panel sbOverviewApplications ${progress.applications}`}>
      <h2><FileCheck2 aria-hidden />{t("ccApplications")}</h2>
      {appCounts.total > 0 ? (
        <dl className={progress.counts} aria-label={t("overviewApplicationProgress")}>
          <div><dt>{t("overviewTotal")}</dt><dd>{appCounts.total}</dd></div>
          {/* Decisions may also be submitted applications. Each bar uses the
              total count as its denominator, so a decision never inflates it. */}
          {applicationMetrics.map(({ label, count, key }) => (
            <div key={key} data-metric={key}>
              <dt>{label}</dt><dd>{count}</dd>
              <dd aria-hidden className={progress.track}>
                <span style={{ width: `${Math.min(100, count / appCounts.total * 100)}%` }} />
              </dd>
            </div>
          ))}
        </dl>
      ) : <p className={progress.noApps}>{copy.noApplications}</p>}
      <Button variant="outline" onClick={() => onNavigate("applications")}>{t("overviewApplicationsWorkspace")}<ArrowRight aria-hidden className="h-4 w-4" /></Button>
    </section>,
    <section key={1} className="sb-overview-panel sbOverviewRecommendations">
      <div className="sbOverviewRecommendationHeading"><h2><Sparkles aria-hidden />{t("overviewRecommended")}</h2><Button variant="unstyled" type="button" onClick={() => onNavigate(recommendationTab)}>{t("overviewViewAll")} <ArrowRight aria-hidden /></Button></div>
      <div className="sbOverviewTabs" role="tablist" aria-label={t("overviewRecommended")}>
        {(["universities", "scholarships", "opportunities"] as const).map((tab) => <Button variant="unstyled" key={tab} type="button" role="tab" aria-selected={recommendationTab === tab} onClick={() => setRecommendationTab(tab)}>{t(tab === "universities" ? "ccUnisHeading" : tab === "scholarships" ? "ccScholarshipsHeading" : "ccOpportunitiesHeading")}</Button>)}
      </div>
      {recommendations.length ? <div className="sbOverviewRecommendationGrid">{recommendations.map((item, i) => <Button variant="unstyled" type="button" key={`${item.title}-${i}`} onClick={() => {
        if (item.university) window.dispatchEvent(new CustomEvent("scholarbridge:focus-record", { detail: { kind: "university", id: item.university.id } }));
        else onNavigate(item.tab);
      }}>
        {item.university ? <CampusPreview key={item.university.id} name={item.title} images={item.university.images ?? []} />
          : <span className="sbOverviewRecommendationFallback">{recommendationTab === "scholarships" ? <Bookmark aria-hidden /> : <Sparkles aria-hidden />}</span>}
        <strong>{item.title}</strong><small>{item.detail}</small>
      </Button>)}</div> : <p className="sbOverviewEmpty">{t("overviewNoRecommendations")}</p>}
    </section>,
    <section key={2} className="sb-overview-panel sbOverviewMission" aria-labelledby="sb-daily-mission-title">
      <div className="sbOverviewMissionHeading">
        <h2 id="sb-daily-mission-title" ref={missionHeading} tabIndex={-1}><Target aria-hidden />{copy.title}</h2>
        {mission && <span className="sbOverviewMissionPoints">{mission.sizeMin} {copy.minutes} · {mission.points} {copy.points}</span>}
      </div>
      {points && <SchollyPointsSummary snapshot={points} locale={missionLocale} />}
      {!mission && !missionError && <p className="sbOverviewMissionMessage" role="status">{copy.loading}</p>}
      {missionError && <div><p className="sbOverviewMissionMessage" role="status">{copy.error}</p><Button variant="unstyled" className="sbOverviewMissionRetry" type="button" disabled={missionBusy} onClick={() => updateMission("refresh")}>{copy.retry}</Button></div>}
      {mission && <>
        <div className="sbOverviewMissionSource">
          <Image src="/scholly-front.webp" alt="" width={28} height={28} />
          <span>{copy.chosen}</span>
          <span className="sbOverviewMissionTheme">{copy.theme[mission.theme]}</span>
        </div>
        <p className="sbOverviewMissionTask">{missionTitle}</p>
        <p className="sbOverviewMissionStatus" role="status">
          {mission.status === "done" ? copy.done : mission.status === "skipped" ? copy.skipped : `${copy.progress}: ${mission.progress} / ${mission.target}`}
        </p>
        <progress className="sbOverviewMissionProgress" value={mission.status === "done" ? mission.target : mission.progress} max={Math.max(1, mission.target)} aria-label={copy.progress} />
        {mission.status === "done" && dismissedMission !== mission.id && (
          <div className="sbOverviewMissionFinish">
            <div role="status">
              <h3>{copy.finished}</h3>
              <p>+{mission.points} {copy.points} · {copy.readiness} {new Intl.NumberFormat(locale, { style: "percent" }).format(readiness / 100)}</p>
              <p>{copy.tomorrow}</p>
              {points && <SchollyPointsBreakdown snapshot={points} locale={missionLocale} />}
            </div>
            <Button variant="outline" onClick={() => dismissCompletion(mission.id)}>{copy.dismiss}</Button>
          </div>
        )}
        {mission.status === "pending" && mission.exercise && (
          <SchollyIeltsMission key={`${profileId}-${mission.id}`} locale={missionLocale} exercise={mission.exercise}
            busy={missionBusy} score={ieltsScore} onSubmit={(answers) => void updateMission("submit_ielts", answers)} />
        )}
        {mission.status === "pending" && mission.sprint && (
          <SchollySprint sprint={mission.sprint} points={mission.points} locale={missionLocale} />
        )}
        {mission.status === "pending" && <div className="sbOverviewMissionActions">
            {(mission.type === "daily_quiz" || mission.type === "weekly_review") && (
              <Button variant="unstyled" type="button" className="sbOverviewMissionPrimary" onClick={() => openWeekendMission(mission.type as SchollyWeekendMission)}>{copy.open}<ArrowRight aria-hidden /></Button>
            )}
            {missionTab[mission.type] && <>
              <Button variant="unstyled" type="button" className="sbOverviewMissionPrimary" onClick={() => onNavigate(missionTab[mission.type]!)}>{copy.open}<ArrowRight aria-hidden /></Button>
              <Button variant="unstyled" type="button" disabled={missionBusy} onClick={() => updateMission("refresh")}>{copy.check}</Button>
            </>}
            {mission.sprint === null && <Button variant="unstyled" type="button" disabled={missionBusy}
              onClick={() => void updateMission("start_sprint")}>{schollySprintStartLabel(missionLocale)}</Button>}
            {!mission.anotherUsed && <Button variant="unstyled" type="button" disabled={missionBusy} onClick={() => updateMission("another")}>{copy.another}</Button>}
            <Button variant="unstyled" type="button" disabled={missionBusy} onClick={() => updateMission("skip")}>{copy.skip}</Button>
        </div>}
      </>}
    </section>
    ][index])}

    {dailyGrant && <section className="sb-overview-panel" aria-labelledby="sb-daily-grant-title">
      <h2 id="sb-daily-grant-title" className="flex items-center gap-2">
        <Bookmark aria-hidden className="h-5 w-5 shrink-0 text-indigo-500" />{copy.dailyGrant}
      </h2>
      <Link href={`/scholarships/${dailyGrant.id}?from=app`} className="mt-2 inline-block font-semibold underline-offset-4 hover:underline">
        {dailyGrant.title}
      </Link>
      <p className="text-sm text-[var(--sb-ink-muted)]">{dailyGrant.provider}</p>
      <SourceTag url={dailyGrant.sourceUrl} lastVerified={dailyGrant.lastVerifiedAt} verificationStatus={dailyGrant.verificationStatus} />
    </section>}

    </div>
    <DashboardTools owner={profileId} go={onResume??onNavigate} hidden={hidden} change={change} order={order} reorder={reorder} sections={[t("ccApplications"),t("overviewRecommended"),locale==="uz"?"Kunlik vazifa":locale==="ru"?"Задание дня":"Daily mission"]}/>
    <div ref={weeklyPanel}><SchollyWeeklyReport profileId={profileId} onNavigate={onNavigate} /></div>
  </>;
}
