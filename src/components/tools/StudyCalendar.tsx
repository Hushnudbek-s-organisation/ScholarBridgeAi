"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { CalendarDays, CalendarPlus, Clock3, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { displayDate } from "@/i18n/displayDate";
import { practiceKind, type MockResult } from "@/lib/practiceExams";
import { initialStudyPlan, localDay, sessionMinutes, studyCalendarFile, studyDays, type StudyPlan } from "@/lib/studySchedule";
import { download, examSection, field, read, storeValue, useData, useText } from "./common";

type Props = {
  profileId: number;
  test?: { testType: string; nextTestDate?: string | null };
  history?: MockResult[];
};
const tones = ["bg-indigo-500", "bg-teal-500", "bg-amber-500", "bg-sky-500", "bg-rose-400"];
const shell = "min-w-0 rounded-surface border border-slate-200 bg-white dark:border-slate-700 dark:bg-surface";
const heading = "font-semibold text-slate-900 dark:text-slate-100";
const hint = "text-sm text-slate-600 dark:text-slate-300";
const week = [1, 2, 3, 4, 5, 6, 0];

export default function StudyCalendar({ profileId, test, history }: Props) {
  const t = useText();
  const locale = useLocale();
  const [start] = useState(() => new Date());
  const prefix = "sb:calendar:" + profileId;
  const [plan, setPlan] = useState(() => {
    const saved = read<StudyPlan | null>(prefix, null);
    const chosen = initialStudyPlan(saved, start, test);
    return initialStudyPlan(read(prefix + ":" + chosen.exam, chosen), start, test);
  });
  const [saveError, setSaveError] = useState(false);
  const data = useData<{ results: MockResult[] }>(history ? "" : "/api/practice-exams?history=1");
  const missed = (history ?? data?.results ?? [])
    .filter(row => practiceKind(row.exam) === plan.exam.toLowerCase())
    .slice(0, 2).flatMap(row => row.missed);
  const topics = [...new Set([...missed, ...(plan.exam === "IELTS"
    ? ["Reading", "Writing", "Listening", "Speaking"] : ["Reading & Writing", "Math"])])];
  const topic = (i: number) => examSection(topics[i % topics.length], t);
  const days = studyDays(plan, start);
  const minutes = plan.mins * days.length;
  const duration = [
    minutes >= 60 && Math.floor(minutes / 60) + t(" soat", " h", " ч"),
    minutes % 60 !== 0 && minutes % 60 + t(" daq", " min", " мин"),
  ].filter(Boolean).join(" ");
  const dates = displayDate(locale, { month: "short", day: "numeric", weekday: "short" });
  const weekdays = displayDate(locale, { weekday: "short" });
  const fullDays = displayDate(locale, { weekday: "long" });
  const tomorrow = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  const sameExam = test?.testType === plan.exam.toLowerCase();
  const confirmed = sameExam && test?.nextTestDate && test.nextTestDate >= localDay(tomorrow) ? test.nextTestDate : "";
  const breakdown = topics.slice(0, Math.min(days.length, 4)).map((_, i) => ({
    name: topic(i), count: Math.floor((days.length - i - 1) / topics.length) + 1,
  }));
  const others = days.length - breakdown.reduce((n, row) => n + row.count, 0);
  if (others > 0) breakdown.push({ name: t("Boshqa mavzular", "Other topics", "Другие темы"), count: others });

  function update(patch: Partial<StudyPlan>) {
    const next = { ...plan, ...patch };
    setPlan(next);
    setSaveError(!storeValue(prefix + ":" + next.exam, next) || !storeValue(prefix, next));
  }

  function switchExam(exam: StudyPlan["exam"]) {
    if (plan.exam === exam) return;
    const saved = read<StudyPlan | null>(prefix + ":" + exam, null);
    const match = test?.testType === exam.toLowerCase() ? test : { testType: exam.toLowerCase() };
    update(initialStudyPlan(saved ?? { ...plan, exam, date: "" }, start, match));
  }

  function exportPlan() {
    const text = studyCalendarFile(plan, days, topic);
    download(t("Mashg‘ulotlar.ics", "Study.ics", "Занятия.ics"), new Blob([text], { type: "text/calendar;charset=utf-8" }));
  }

  return (
    <section data-study-calendar className="grid min-w-0 items-start gap-4 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1.03fr)]">
      <div className={shell + " space-y-4 p-3 sm:p-5"}>
        <h3 className={heading + " flex items-center gap-2 text-base"}>
          <CalendarDays size={19} aria-hidden className="text-indigo-500" />
          {t("Mashg‘ulotlar jadvali", "Study schedule", "Расписание занятий")}
        </h3>
        <div className="grid grid-cols-2 gap-1 rounded-control bg-slate-100 p-1 dark:bg-slate-900" role="group" aria-label={t("Imtihon", "Exam", "Экзамен")}>
          {(["IELTS", "SAT"] as const).map(exam => (
            <Button key={exam} className="min-h-11" variant={plan.exam === exam ? "primary" : "ghost"}
              aria-pressed={plan.exam === exam} onClick={() => switchExam(exam)}>{exam}</Button>
          ))}
        </div>
        <label className="block space-y-1.5">
          <span className={heading}>{t("Imtihon sanasi", "Test date", "Дата экзамена")}</span>
          <input type="date" className={field + " min-h-11"} value={plan.date} min={localDay(tomorrow)}
            onChange={event => update({ date: event.target.value })} />
        </label>
        {confirmed && (confirmed === plan.date
          ? <p className={hint}>{t("Sana imtihon rejangizdan olindi.", "Date from your test plan.", "Дата из вашего плана подготовки.")}</p>
          : <Button size="sm" variant="outline" onClick={() => update({ date: confirmed })}>
            {t("Rejadagi sanani olish", "Use my planned date", "Взять дату из плана")}
          </Button>)}
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 space-y-1.5">
            <span className={heading}>{t("Boshlanishi", "Start", "Начало")}</span>
            <input type="time" className={field + " min-h-11"} value={plan.time} onChange={event => update({ time: event.target.value })} />
          </label>
          <label className="min-w-0 space-y-1.5">
            <span className={heading}>{t("Davomiyligi", "Duration", "Длительность")}</span>
            <select className={field + " min-h-11"} value={plan.mins} onChange={event => update({ mins: Number(event.target.value) })}>
              {sessionMinutes.map(n => <option key={n} value={n}>{n}{t(" daq", " min", " мин")}</option>)}
            </select>
          </label>
        </div>
        <fieldset className="min-w-0">
          <legend className={heading + " mb-2"}>{t("Hafta kunlari", "Study days", "Дни занятий")}</legend>
          <div className="sb-task-week grid grid-cols-7 gap-1">
            {week.map(n => {
              const on = plan.days.includes(n);
              const date = new Date(2024, 0, 7 + n);
              return (
                <Button key={n} aria-pressed={on} aria-label={fullDays.format(date)} size="unstyled"
                  className="min-h-11 w-full min-w-0 rounded-control px-0 text-xs font-semibold" variant={on ? "primary" : "outline"}
                  onClick={() => update({ days: on ? plan.days.filter(x => x !== n) : [...plan.days, n] })}>
                  {weekdays.format(date)}
                </Button>
              );
            })}
          </div>
        </fieldset>
        <p className={hint}>{t(
          "Mashg‘ulotlar mahalliy vaqtda, imtihondan bir kun oldingacha tuziladi. Jadval ko‘pi bilan 12 oyni qamrab oladi.",
          "Sessions use local time and stop before the exam day. You can plan up to 12 months ahead.",
          "Занятия указаны по местному времени до дня экзамена. План можно составить на 12 месяцев вперёд.",
        )}</p>
        {saveError && <p role="status" className="text-amber-700 dark:text-amber-300">{t(
          "Brauzer sozlamalarni saqlay olmadi. Jadvalni yuklab olishingiz mumkin.",
          "This browser couldn’t save your settings. You can still download your schedule.",
          "Не удалось сохранить настройки в браузере. Расписание можно скачать.",
        )}</p>}
      </div>
      <div className={shell + " overflow-hidden"}>
        {days.length > 0 ? (
          <>
            <div className="space-y-4 border-b border-slate-200 bg-indigo-50/70 p-3 sm:p-5 dark:border-slate-700 dark:bg-indigo-500/10">
              <dl className="grid grid-cols-2 gap-3" aria-live="polite">
                {[
                  [t("Mashg‘ulotlar", "Sessions", "Занятия"), days.length],
                  [t("Jami vaqt", "Total time", "Всего времени"), duration],
                ].map(([name, value]) => (
                  <div key={name} className="min-w-0">
                    <dt className={hint}>{name}</dt>
                    <dd className={heading + " mt-0.5 text-xl tabular-nums sm:text-2xl"}>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                {breakdown.map(({ count }, i) => <span key={i} style={{ flex: count }} className={tones[i] + " transition-[flex] motion-reduce:transition-none"} />)}
              </div>
              <ul className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {breakdown.map(({ name, count }, i) => (
                  <li key={i} className="flex min-w-0 items-center gap-1.5">
                    <span aria-hidden className={"size-2 shrink-0 rounded-full " + tones[i]} />
                    <span className="min-w-0 break-words">{name}</span>
                    <b className="ms-auto tabular-nums">{count}</b>
                  </li>
                ))}
              </ul>
              <Button className="min-h-11 w-full gap-2 whitespace-normal" onClick={exportPlan}>
                <Download aria-hidden size={16} />
                {t("Taqvimga yuklash", "Export calendar", "Экспорт календаря")}
              </Button>
            </div>
            <div className="space-y-2 p-3 sm:p-5">
              <h3 className={heading + " flex items-center gap-2"}>
                <Clock3 size={16} aria-hidden className="text-indigo-500" />
                {t("Keyingi mashg‘ulotlar", "Upcoming sessions", "Ближайшие занятия")}
              </h3>
              {missed.length > 0 && <p className={hint}>
                {t("Avval oxirgi sinovlarda qiynalgan mavzularingizni takrorlaysiz.", "Topics you missed on recent tests come first.", "Сначала темы, в которых вы недавно допускали ошибки.")}
              </p>}
              <ol className="max-h-60 divide-y divide-slate-200 overflow-auto overscroll-contain pe-1 dark:divide-slate-700">
                {days.map((date, i) => (
                  <li className="flex min-w-0 items-center justify-between gap-3 py-2.5" key={date.getTime()}>
                    <time className="shrink-0" dateTime={date.toISOString()}>
                      {dates.format(date)}<span className={hint + " block tabular-nums"}>{plan.time}</span>
                    </time>
                    <span className={heading + " min-w-0 break-words text-right"}>{topic(i)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : (
          <div className="grid min-h-48 content-center justify-items-center gap-3 px-5 py-6 text-center md:min-h-80" role="status">
            <span className="rounded-full bg-indigo-100 p-4 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <CalendarPlus size={26} aria-hidden />
            </span>
            <h3 className={heading + " text-lg"}>{t("Mashg‘ulotlar rejasi", "Your study plan", "Ваш план занятий")}</h3>
            <p className={hint + " max-w-xs"}>
              {!plan.date || plan.date < localDay(tomorrow)
                ? t("Mashg‘ulotlarni rejalashtirish uchun kelgusi imtihon sanasini tanlang.",
                  "Choose a future exam date to see your study sessions.",
                  "Выберите будущую дату экзамена, чтобы увидеть занятия.")
                : !plan.days.length || !plan.time
                ? t("Boshlanish vaqti va kamida bir kunni tanlang.", "Select a start time and at least one day.", "Выберите время начала и хотя бы один день.")
                : t("Imtihongacha mos vaqt qolmadi. Boshqa kun yoki vaqtni tanlang.",
                  "No sessions fit before the exam. Try another day or an earlier time.",
                  "До экзамена нет подходящего времени. Выберите другой день или время.")}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
