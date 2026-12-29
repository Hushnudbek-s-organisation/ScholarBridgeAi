"use client";
import { textFilter } from "@/lib/searchText";

import React, { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { PlayCircle, BookOpen, Clock, BarChart3, Search, Layers, Video, X } from "lucide-react";
import {
  COURSE_TRACKS,
  COURSE_TRACK_LABEL_KEYS,
  courseMatchesTrack,
  courseTrackOf,
  type CourseTrack,
} from "@/lib/courseTracks";
import { Button } from "@/components/ui/Button";
import { ProgressFill } from "@/components/ui/ProgressBar";

export interface CourseItem {
  id: number;
  title: string;
  description: string;
  instructorName: string;
  level: string;
  thumbnailUrl: string;
  isPublished: boolean;
  createdAt: string;
  lessonCount: number;
  completedLessons: number;
  progressPct: number;
  moduleCount?: number;
  totalDurationSeconds?: number;
  hasVideo?: boolean;
}

interface CourseCatalogProps {
  courses: CourseItem[];
  onOpen: (courseId: number) => void;
}

/** "2 h 15 m" / "45 m" — never a raw seconds count. */
function formatDuration(totalSeconds: number, hourSuffix: string, minuteSuffix: string): string {
  const minutes = Math.round((totalSeconds || 0) / 60);
  if (minutes < 60) return `${minutes}${minuteSuffix}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}${hourSuffix}` : `${hours}${hourSuffix} ${rest}${minuteSuffix}`;
}

const levels = new Map([
  ["beginner", ["Boshlang‘ich", "Начальный"]],
  ["intermediate", ["O‘rta", "Средний"]],
  ["advanced", ["Yuqori", "Продвинутый"]],
  ["all levels", ["Barcha darajalar", "Все уровни"]],
]);

function levelName(value: string, locale: string) {
  const pair = levels.get(value?.trim().toLowerCase());
  return pair && (locale === "uz" || locale === "ru") ? pair[locale === "uz" ? 0 : 1] : value;
}

export function CourseCatalog({ courses, onOpen }: CourseCatalogProps) {
  const t = useTranslations("courses");
  const locale = useLocale();
  const [track, setTrack] = useState<CourseTrack>("all");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const matches = textFilter(query);
    return courses.filter((course) => {
      if (!courseMatchesTrack(course, track)) return false;
      return matches([course.title, course.description, course.instructorName, course.level, levelName(course.level, locale)].join(" "));
    });
  }, [courses, track, query, locale]);

  const trackCounts = useMemo(() => {
    const counts = new Map<CourseTrack, number>();
    for (const key of COURSE_TRACKS) {
      counts.set(
        key,
        key === "all" ? courses.length : courses.filter((c) => courseTrackOf(c.title, c.description) === key).length,
      );
    }
    return counts;
  }, [courses]);

  if (courses.length === 0) {
    return (
      <div className="bg-white rounded-overlay border border-slate-200 shadow-xs p-10 text-center dark:border-slate-700 dark:bg-surface">
        <BookOpen className="h-10 w-10 text-indigo-400 mx-auto mb-3" />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{t("noCourses")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Track filter + instant search */}
      <div className="space-y-3 rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-surface">
        <div className="relative">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("searchCourses")}
            aria-label={t("searchCourses")}
            className="min-h-11 w-full rounded-surface border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
          />
          {query && (
            <Button variant="unstyled"
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("clearSearch")}
              className="absolute right-2 top-2.5 rounded-control p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {COURSE_TRACKS.map((key) => {
            const active = track === key;
            return (
              <Button variant="unstyled"
                key={key}
                type="button"
                onClick={() => setTrack(key)}
                aria-pressed={active}
                className={`min-h-9 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {t(COURSE_TRACK_LABEL_KEYS[key])}
                <span className={`ml-1.5 ${active ? "text-indigo-100" : "text-slate-500"}`}>
                  {trackCounts.get(key) ?? 0}
                </span>
              </Button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-overlay border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {t("noTrackMatches")}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visible.map((course) => {
            const inProgress = course.progressPct > 0 && course.progressPct < 100;
            const done = course.progressPct >= 100;
            const clip = course.totalDurationSeconds
              ? formatDuration(course.totalDurationSeconds, t("durationHourShort"), t("durationMinuteShort"))
              : null;
            return (
              <div
                key={course.id}
                className="bg-white rounded-overlay border border-slate-200 shadow-xs overflow-hidden hover:shadow-lg hover:border-indigo-300 transition-all flex flex-col dark:border-slate-700 dark:bg-surface"
              >
                <Button variant="unstyled"
                  type="button"
                  onClick={() => onOpen(course.id)}
                  className="relative block h-40 w-full bg-gradient-to-br from-indigo-500 via-blue-600 to-violet-600 text-left"
                  aria-label={`${t("continueCourse")} — ${course.title}`}
                >
                  {course.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={course.thumbnailUrl} alt={course.title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <BookOpen className="h-12 w-12 text-white/60" />
                    </div>
                  )}
                  <div className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/50 backdrop-blur text-white text-xs font-bold">
                    {levelName(course.level, locale)}
                  </div>
                  {(course.hasVideo ?? true) && (
                    <div className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2 py-1 text-xs font-bold text-white backdrop-blur">
                      <Video className="h-3 w-3" /> {t("videoGuideBadge")}
                    </div>
                  )}
                  {done && (
                    <div className="absolute inset-0 bg-emerald-600/70 flex items-center justify-center">
                      <span className="text-white font-extrabold text-lg">✓ {t("certificate")}</span>
                    </div>
                  )}
                </Button>

                <div className="p-4 flex flex-col flex-1">
                  <h3 className="font-bold text-slate-900 text-sm leading-snug dark:text-slate-100">{course.title}</h3>
                  <p className="mt-1 break-words text-sm text-slate-500">{course.description}</p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="h-3.5 w-3.5" /> {course.moduleCount ?? 0} {t("modules")}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="h-3.5 w-3.5" /> {course.lessonCount} {t("lessons")}
                    </span>
                    {clip && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {clip}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <BarChart3 className="h-3.5 w-3.5" /> {course.progressPct}%
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden dark:bg-slate-800">
                      <ProgressFill value={course.progressPct} className="h-full bg-indigo-600 rounded-full transition-all" />
                    </div>
                  </div>

                  <div className="mt-auto pt-3">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => onOpen(course.id)}
                      className={`w-full py-2 rounded-surface text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                        inProgress ? "bg-amber-500 text-white sb-ink-on-warm hover:bg-amber-600" : done ? "bg-emerald-700 text-white hover:bg-emerald-800" : "bg-indigo-600 text-white hover:bg-indigo-700"
                      }`}
                    >
                      <PlayCircle className="h-4 w-4" />
                      {done ? t("viewCertificate") : inProgress ? t("continueCourse") : t("startCourse")}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
