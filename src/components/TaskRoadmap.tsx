"use client";

import React, { useCallback, useState, useEffect, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { StudentProfile } from "./Navbar";
import { CheckSquare, Plus, Trash2, Check, Clock, ChevronDown, X } from "lucide-react";
import { AppNote } from "@/components/AppNote";
import { ShowMoreToggle } from "@/components/ui/hubs";
import { Button } from "@/components/ui/Button";
import { shiftDay, useToday, useDateLabels } from "@/components/calendar/dates";
import { ProgressBar, ProgressFill } from "@/components/ui/ProgressBar";
import { listenForTaskReminder } from "@/lib/taskReminder";

export interface TaskItem {
  id: number;
  profileId: number;
  universityId?: number | null;
  title: string;
  category: string;
  categoryKey?: string;
  dueDate: string;
  isCompleted: boolean;
  priority: string;
  universityName?: string | null;
}

interface TaskRoadmapProps {
  activeProfile: StudentProfile | null;
}

function byPriority(a: TaskItem, b: TaskItem) {
  return Number(a.isCompleted) - Number(b.isCompleted) || a.dueDate.localeCompare(b.dueDate);
}

function notifyTasksUpdated(profileId: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("scholarbridge:tasks-updated", { detail: { profileId } }));
}

export function TaskRoadmap({ activeProfile }: TaskRoadmapProps) {
  const tr = useTranslations("taskRoadmap");
  const locale = useLocale();
  const dates = useDateLabels();
  const td = useTranslations("deadlineCenter");
  const today = useToday();
  const [dayFilter, setDayFilter] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<number[]>([]);
  const [failure, setFailure] = useState<"load" | "save" | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const cancelRead = useCallback(() => request.current?.abort(), []);
  const profileId = activeProfile?.id;
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"All" | "Pending" | "Completed">("All");

  // Clean-UI pass: the flat list opens with the six most relevant tasks —
  // the rest unfold through one quiet Show-more pill (labels keep wrapping;
  // nothing here truncates).
  const [visibleTaskCount, setVisibleTaskCount] = useState(6);

  const categoryLabel = (task: TaskItem) => {
    switch (task.categoryKey || task.category) {
      case "Document Prep": return tr("categories.documentPrep");
      case "Standardized Test": return tr("categories.standardizedTest");
      case "SOP & Essays": return tr("categories.essays");
      case "LOR": return tr("categories.recommendations");
      case "Financials": return tr("categories.finance");
      case "Visa & Departure": return tr("categories.visaDeparture");
      case "Other": return tr("categories.other");
      default: return task.category || tr("categories.other");
    }
  };

  const filterLabel = (value: "All" | "Pending" | "Completed") => {
    switch (value) {
      case "All": return tr("filter.all");
      case "Pending": return tr("filter.pending");
      case "Completed": return tr("filter.completed");
    }
  };

  // New task form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState("Document Prep");
  const [newDueDate, setNewDueDate] = useState("");
  const newPriority = "Medium";

  const fetchTasks = useCallback(async () => {
    if (!profileId) return;
    cancelRead();
    const read = new AbortController();
    request.current = read;
    setLoading(true);
    setFailure(null);
    try {
      const res = await fetch(`/api/tasks?profileId=${profileId}&locale=${locale}`, { signal: read.signal });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.tasks)) throw new Error("tasks");
      if (!read.signal.aborted) setTasks(data.tasks);
    } catch {
      if (!read.signal.aborted) setFailure("load");
    } finally {
      if (!read.signal.aborted) setLoading(false);
    }
  }, [profileId, cancelRead, locale]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) void fetchTasks(); });
    const onGenerated = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.profileId === profileId && detail.source === "roadmap-generation") void fetchTasks();
    };
    window.addEventListener("scholarbridge:tasks-updated", onGenerated);
    return () => {
      active = false;
      cancelRead();
      window.removeEventListener("scholarbridge:tasks-updated", onGenerated);
    };
  }, [fetchTasks, profileId, cancelRead]);
  useEffect(() => {
    if (showAddForm) titleField.current?.focus();
  }, [showAddForm]);

  useEffect(() => {
    if (!profileId || loading || failure === "load") return;
    return listenForTaskReminder(profileId, id => {
      const index = [...tasks].sort(byPriority).findIndex(task => task.id === id);
      if (index < 0) return;
      setDayFilter(null);
      setFilter("All");
      setVisibleTaskCount(count => Math.max(count, index + 1));
      setFocusRequest({ id });
    });
  }, [profileId, loading, failure, tasks]);

  // Wait for React to commit the expanded list before focusing a hidden row.
  useEffect(() => {
    if (!focusRequest) return;
    const row = document.getElementById(`task-${profileId}-${focusRequest.id}`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [focusRequest, profileId]);

  const handleToggleTask = async (id: number, currentCompleted: boolean) => {
    if (!profileId || busy.includes(id)) return;
    setBusy(prev => [...prev,id]);
    setFailure(null);
    try {
      const res = await fetch("/api/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, isCompleted: !currentCompleted }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.task) throw new Error("task");
      setTasks((prev) => prev.map((task) => task.id === id ? { ...task, isCompleted: data.task.isCompleted } : task));
      notifyTasksUpdated(profileId);
    } catch {
      setFailure("save");
    } finally {
      setBusy(prev => prev.filter(value => value !== id));
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || !newTitle.trim() || !newDueDate || saving) return;
    setSaving(true);
    setFailure(null);

    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: activeProfile.id,
          title: newTitle.trim(),
          category: newCategory,
          dueDate: newDueDate,
          priority: newPriority,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.task) {
        setTasks((prev) => [data.task, ...prev]);
        notifyTasksUpdated(activeProfile.id);
        setNewTitle("");
        setNewDueDate("");
        setDayFilter(null);
        setFilter("All");
        setShowAddForm(false);
      } else setFailure("save");
    } catch {
      setFailure("save");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTask = async (id: number) => {
    if (!profileId || busy.includes(id)) return;
    setBusy(prev => [...prev,id]);
    setFailure(null);
    try {
      const res = await fetch(`/api/tasks?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("task");
      setTasks((prev) => prev.filter((task) => task.id !== id));
      notifyTasksUpdated(profileId);
    } catch {
      setFailure("save");
    } finally {
      setBusy(prev => prev.filter(value => value !== id));
    }
  };

  const completedCount = tasks.filter((t) => t.isCompleted).length;
  const progressPercent = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const week = Array.from({length: 7}, (_,i) => {
    const iso = shiftDay(today, i);
    return { iso, count: tasks.filter(task => !task.isCompleted && task.dueDate === iso).length };
  });
  const peak = Math.max(1, ...week.map(day => day.count));
  const filteredTasks = tasks.filter((t) => {
    if (dayFilter && dayFilter !== t.dueDate) return false;
    if (filter === "Pending") return !t.isCompleted;
    if (filter === "Completed") return t.isCompleted;
    return true;
  }).sort(byPriority);

  // Monthly plan (spec §4): the same tasks grouped by due-date month, so the
  // student sees "September → October → November" at a glance, not just a
  // flat list. Month names follow the browser locale.
  const monthPlan: { key: string; label: string; tasks: TaskItem[] }[] = [];
  for (const t of [...filteredTasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    const d = new Date(t.dueDate);
    if (Number.isNaN(d.getTime())) continue;
    const key = t.dueDate.slice(0,7);
    let bucket = monthPlan.find((m) => m.key === key);
    if (!bucket) {
      bucket = { key, label: dates.month(d), tasks: [] };
      monthPlan.push(bucket);
    }
    bucket.tasks.push(t);
  }

  return (
    <div className="space-y-6">
      {/* Header & Progress Bar */}
      <div className="min-w-0 space-y-4 rounded-overlay border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            {/* h2 — the Deadline hub owns this screen's single <h1>. */}
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <CheckSquare className="h-5 w-5 text-indigo-600" />
              {tr("title")}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {tr("subtitle")}
            </p>
          </div>

          <Button variant="unstyled"
            type="button"
            disabled={saving || loading}
            onClick={() => { setShowAddForm(!showAddForm); if (!showAddForm && dayFilter) setNewDueDate(dayFilter); }}
            aria-expanded={showAddForm}
            aria-controls="task-roadmap-add-form"
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> {tr("addTask")}
          </Button>
        </div>

        {/* Progress Bar */}
        <div className="grid items-center gap-4 rounded-surface border border-slate-100 bg-slate-50 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(290px,0.85fr)]">
          <div className="space-y-2">
          <div className="flex justify-between items-center text-xs font-semibold text-slate-700">
            <span className="break-words">{tr("progress", { done: completedCount, total: tasks.length })}</span>
            <span className="text-indigo-600 font-bold">{progressPercent}%</span>
          </div>
          <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
            <ProgressFill value={progressPercent} className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 motion-safe:transition-all motion-safe:duration-300" />
          </div>
          </div>
          {!loading && (dayFilter || week.some(day => day.count)) && <div className="sb-task-week grid grid-cols-7 items-end gap-1 max-[421px]:-mx-2 max-[421px]:gap-x-0.5" role="group" aria-label={tr("thisWeek")}>
            <h3 className="col-span-full text-xs font-semibold text-slate-700 max-[421px]:mx-2">{tr("thisWeek")}</h3>
            {week.map(({iso, count}) => {
              const date = new Date(iso);
              const label = tr("pendingOn", {date: dates.day(iso), count});
              const height = Math.round(count * 27 / peak);
              return <Button key={iso} variant="unstyled" aria-label={label} title={label}
                className="group grid min-h-11 min-w-0 justify-items-center rounded-control py-1 text-xs text-slate-700 hover:bg-indigo-100 aria-pressed:bg-indigo-100 aria-pressed:font-bold dark:hover:bg-indigo-950 dark:aria-pressed:bg-indigo-950"
                aria-pressed={dayFilter === iso} disabled={!count && dayFilter !== iso}
                onClick={() => { setDayFilter(dayFilter === iso ? null : iso); setFilter("Pending"); setVisibleTaskCount(6); }}>
                <span className="font-semibold tabular-nums">{count || "–"}</span>
                <svg width="18" height="31" aria-hidden>
                  <rect y={29-height} width="18" height={height+2} rx="3" className="fill-indigo-500 motion-safe:transition-all group-aria-pressed:fill-teal-500" />
                </svg>
                {dates.weekdays[(date.getUTCDay()+6)%7]}
              </Button>;
            })}
          </div>}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-2" role="group" aria-label={tr("filterTasks")}>
          {(["All", "Pending", "Completed"] as const).map((st) => (
            <Button variant="unstyled"
              key={st}
              type="button"
              aria-pressed={filter === st}
              onClick={() => { setFilter(st); setDayFilter(null); setVisibleTaskCount(6); }}
              className={`min-h-11 rounded-control px-3 py-2 text-xs font-semibold transition-all ${
                filter === st
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {filterLabel(st)}
            </Button>
          ))}
          {dayFilter && <Button variant="outline" className="min-h-11" onClick={() => setDayFilter(null)}>{dates.day(dayFilter)} <X size={14} aria-hidden /></Button>}
        </div>
        {failure && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{failure === "load" ? <Button variant="outline" onClick={() => void fetchTasks()}>{td("refresh")}</Button> : tr("saveFailed")}</p>}
      </div>

      {/* New Task Inline Form */}
      {showAddForm && (
        <form id="task-roadmap-add-form" onSubmit={handleAddTask} className="min-w-0 space-y-4 rounded-overlay border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5">
          <h3 className="break-words text-xs font-bold uppercase tracking-wider text-slate-900">{tr("formTitle")}</h3>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor="task-roadmap-title" className="mb-1 block font-semibold text-slate-700">{tr("taskTitle")}</label>
              <input
                ref={titleField}
                maxLength={300}
                id="task-roadmap-title"
                type="text"
                required
                placeholder={tr("taskPlaceholder")}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="min-h-11 w-full rounded-surface border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="task-roadmap-category" className="mb-1 block font-semibold text-slate-700">{tr("category")}</label>
              <select
                id="task-roadmap-category"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="min-h-11 w-full rounded-surface border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="Document Prep">{tr("categories.documentPrep")}</option>
                <option value="Standardized Test">{tr("categories.standardizedTest")}</option>
                <option value="SOP & Essays">{tr("categories.essays")}</option>
                <option value="LOR">{tr("categories.recommendations")}</option>
                <option value="Financials">{tr("categories.finance")}</option>
                <option value="Visa & Departure">{tr("categories.visaDeparture")}</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-roadmap-due-date" className="mb-1 block font-semibold text-slate-700">{tr("dueDate")}</label>
              <input
                id="task-roadmap-due-date"
                type="date"
                required
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="min-h-11 w-full rounded-surface border border-slate-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {([[0, td("today")], [1, td("tomorrow")], [7, tr("inWeek")]] as const).map(([days, label]) => {
              const value = shiftDay(today, days);
              return <Button key={value} variant={newDueDate === value ? "primary" : "outline"} className="min-h-11" aria-pressed={newDueDate === value} onClick={() => setNewDueDate(value)}>{label}</Button>;
            })}
            <div className="flex-1" />
            <Button variant="unstyled"
              type="button"
              disabled={saving}
              onClick={() => setShowAddForm(false)}
              className="min-h-11 rounded-control px-3 py-2 text-xs text-slate-600 hover:bg-slate-200"
            >
              {tr("cancel")}
            </Button>
            <Button variant="unstyled"
              type="submit"
              disabled={saving || !newTitle.trim() || !newDueDate}
              className="min-h-11 rounded-control bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {tr("saveTask")}
            </Button>
          </div>
        </form>
      )}

      {/* Monthly plan — grouped view of the same tasks (spec §4) */}
      {!loading && monthPlan.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {monthPlan.map((m) => {
            const done = m.tasks.filter((t) => t.isCompleted).length;
            return (
              <details key={m.key} className="group min-w-0 rounded-overlay border border-slate-200 bg-white p-4 shadow-xs">
                <summary className="grid min-h-11 cursor-pointer list-none grid-cols-[1fr_auto_auto] items-center gap-2">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-800">
                    {m.label}
                  </h3>
                  <span className="text-xs font-bold text-slate-500" aria-label={tr("monthProgress", { done, total: m.tasks.length })}>
                    {done}/{m.tasks.length}
                  </span>
                  <ChevronDown size={16} className="motion-safe:transition-transform group-open:rotate-180" aria-hidden />
                  <ProgressBar value={done*100/m.tasks.length} className="col-span-full h-1.5" label={tr("monthProgress", { done, total: m.tasks.length })} tone={done === m.tasks.length ? "good" : "brand"} />
                </summary>
                <ul className="mt-3 space-y-1.5">
                  {m.tasks.map((t) => (
                    <li key={t.id} className="flex items-center gap-2">
                      <Button variant="unstyled"
                        disabled={busy.includes(t.id) || loading} onClick={() => handleToggleTask(t.id, t.isCompleted)}
                        aria-label={tr(t.isCompleted ? "markIncomplete" : "markComplete", { title: t.title })}
                        className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border transition-colors ${
                          t.isCompleted
                            ? "bg-emerald-700 border-emerald-600 text-white"
                            : "border-slate-300 hover:border-indigo-500 bg-white"
                        }`}
                      >
                        {t.isCompleted && <Check className="h-3.5 w-3.5" />}
                      </Button>
                      <span
                        className={`min-w-0 break-words text-xs font-semibold ${
                          t.isCompleted ? "line-through text-slate-500" : "text-slate-700"
                        }`}
                      >
                        {t.title}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}

      {/* Task List */}
      {loading ? (
        <div className="p-8 text-center text-slate-500 font-medium bg-white rounded-overlay border border-slate-200">
          {tr("loading")}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="p-8 text-center text-slate-500 bg-white rounded-overlay border border-slate-200">
          {tr("empty")}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTasks.slice(0, visibleTaskCount).map((t) => (
            <div
              key={t.id}
              id={`task-${profileId}-${t.id}`} tabIndex={-1}
              className={`flex min-w-0 items-center justify-between gap-3 rounded-overlay border bg-white p-4 shadow-xs focus:ring-2 focus:ring-indigo-500 motion-safe:transition-colors sm:gap-4 ${
                t.isCompleted
                  ? "border-emerald-200 bg-emerald-50/20"
                  : "border-slate-200 hover:border-indigo-300"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <Button variant="unstyled"
                  disabled={busy.includes(t.id) || loading} onClick={() => handleToggleTask(t.id, t.isCompleted)}
                  aria-label={tr(t.isCompleted ? "markIncomplete" : "markComplete", { title: t.title })}
                  className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border transition-colors ${
                    t.isCompleted
                      ? "bg-emerald-700 border-emerald-600 text-white"
                      : "border-slate-300 hover:border-indigo-500 bg-white"
                  }`}
                >
                  {t.isCompleted && <Check className="h-4 w-4" />}
                </Button>

                <div className="min-w-0 flex-1 space-y-1">
                  <span
                    className={`block break-words text-sm font-bold ${
                      t.isCompleted ? "line-through text-slate-500" : "text-slate-900"
                    }`}
                  >
                    {t.title}
                  </span>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="max-w-full break-words rounded-control bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {categoryLabel(t)}
                    </span>

                    <span className="flex items-center gap-1 font-semibold text-amber-700">
                      <Clock className="h-3 w-3 shrink-0" /> {tr("dueOn", { date: dates.day(t.dueDate) })}
                    </span>

                    {t.universityName && (
                      <span className="break-words font-semibold text-indigo-600">
                        🎓 {t.universityName}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <Button variant="unstyled"
                disabled={busy.includes(t.id) || loading} onClick={() => handleDeleteTask(t.id)}
                aria-label={tr("deleteTask")}
                title={tr("deleteTask")}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <ShowMoreToggle
            className="pt-1"
            totalCount={filteredTasks.length}
            visibleCount={Math.min(visibleTaskCount, filteredTasks.length)}
            expanded={visibleTaskCount > 6}
            onToggle={() => setVisibleTaskCount(visibleTaskCount >= filteredTasks.length ? 6 : filteredTasks.length)}
          />
        </div>
      )}
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="planning" className="mt-2" />
    </div>
  );
}
