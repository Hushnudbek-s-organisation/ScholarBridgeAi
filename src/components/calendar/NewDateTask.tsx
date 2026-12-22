"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { sendJson } from "@/components/journey/useResource";
import { Button } from "@/components/ui/Button";
import { ErrorNote, Field, inputClass } from "@/components/ui/journey";
import type { DeadlineItem } from "./dates";

export function NewDateTask({ profileId, date, onCreate }: {
  profileId: number;
  date: string;
  onCreate: (item: DeadlineItem) => void;
}) {
  const tr = useTranslations("taskRoadmap");
  const t = useTranslations("deadlineCenter");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [due, setDue] = useState(date);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !title.trim() || !due) return;
    setFailed(false);
    setSaving(true);
    try {
      const { task } = await sendJson<{task: {id: number; title: string; dueDate: string}}>("/api/tasks", {
        method: "POST",
        body: JSON.stringify({ profileId, title: title.trim(), dueDate: due, category: "Other" }),
      }, t("taskSaveFailed"));
      if (!task?.id) throw new Error(t("taskSaveFailed"));
      dialog.current?.close();
      onCreate({
        id: `task-${task.id}`, taskId: task.id, type: "milestone", title: task.title,
        subtitle: tr("categories.other"), date: task.dueDate, daysRemaining: null,
        status: "PENDING", saved: false, source: null,
      });
      window.dispatchEvent(new CustomEvent("scholarbridge:tasks-updated", { detail: { profileId } }));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Button variant="outline" className="sb-agenda-add min-h-11" onClick={() => {
      setTitle(""); setFailed(false); setDue(date); dialog.current?.showModal();
    }}><Plus size={16} aria-hidden />{tr("addTask")}</Button>
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { if (saving) event.preventDefault(); }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-overlay border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-slate-950/45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
      <form className="grid gap-4" onSubmit={submit}>
        <h2 id={titleId} className="text-lg font-bold">{tr("addTask")}</h2>
        <Field label={tr("taskTitle")}><input className={inputClass} required maxLength={300} value={title} onChange={e => setTitle(e.target.value)} placeholder={tr("taskPlaceholder")} /></Field>
        <Field label={tr("dueDate")}><input className={inputClass} type="date" required value={due} onChange={e => setDue(e.target.value)} /></Field>
        {failed && <ErrorNote message={t("taskSaveFailed")} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={saving} onClick={() => dialog.current?.close()}>{tr("cancel")}</Button>
          <Button type="submit" disabled={saving || !title.trim() || !due}>{tr("saveTask")}</Button>
        </div>
      </form>
    </dialog>
  </>;
}
