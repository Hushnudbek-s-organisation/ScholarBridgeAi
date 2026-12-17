"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { field, request, Status, useText } from "./common";

type Fit = {
  universityId: number;
  universityName: string;
  fitScore: number | null;
  comparedDimensions: number;
  totalDimensions: number;
  contributions: { key: "gpa" | "english" | "standardised_test" | "cost"; points: number | null }[];
  fitIssues: string[];
  programmes: { id: number; name: string; eligibilityStatus?: string }[];
};
type Comparison = Fit & { before: number | null; changes: string[]; reasons: string[]; delta: number | null };

function signed(points: number | null) {
  return points == null ? "—" : points > 0 ? "+" + points : String(points);
}
type ScenarioProps = {
  profileId: number;
  universityId?: number;
  openSchool?: (id: number) => void;
};
const empty = { scenarioSat: "", scenarioIelts: "", scenarioGpa4: "", scenarioBudgetUsd: "" };

export function FitScenario({ profileId, universityId, openSchool }: ScenarioProps) {
  const t = useText();
  const [values, setValues] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Comparison[] | null>();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const fields = [
    ["scenarioSat", "SAT", 400, 1600, 10],
    ["scenarioIelts", "IELTS", 0, 9, 0.5],
    ["scenarioGpa4", "GPA / 4.0", 0, 4, 0.01],
    ["scenarioBudgetUsd", t("Yillik budjet ($)", "Annual budget ($)", "Бюджет в год ($)"), 0, 100_000_000, 1],
  ] as const;
  const hasInput = Object.values(values).some((value) => value !== "");
  function change(next: typeof empty) {
    controller.current?.abort();
    setBusy(false);
    setResults(undefined);
    setValues(next);
  }
  async function compare() {
    if (!hasInput || busy) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setResults(undefined);
    const query = new URLSearchParams({ view: "changes", profileId: String(profileId) });
    if (universityId != null) query.set("universityId", String(universityId));
    else query.set("all", "1");
    const base = "/api/chancing?" + query;
    query.set("scenario", "1");
    for (const [key, value] of Object.entries(values)) {
      if (value !== "") query.set(key, value);
    }
    try {
      const [before, after] = await Promise.all([base, "/api/chancing?" + query].map((url) =>
        request<{ results: Fit[] }>(url, undefined, current.signal),
      ));
      if (current.signal.aborted) return;
      const previous = new Map(before.results.map((school) => [school.universityId, school]));
      const status = (value?: string) =>
        value === "met" ? t("Mos", "Met", "Выполнено")
          : value === "unmet" ? t("Talab bajarilmadi", "Unmet", "Не выполнено")
          : value === "not_applicable" ? t("Tegishli emas", "Not applicable", "Неприменимо")
          : t("Noma’lum", "Unknown", "Неизвестно");
      const labels = {
        gpa: "GPA", english: "IELTS", standardised_test: "SAT",
        cost: t("Xarajat", "Cost", "Расходы"),
      };
      const comparisons = after.results.flatMap((school): Comparison[] => {
        const old = previous.get(school.universityId);
        if (!old) return [];
        const byProgram = new Map(old.programmes.map((p) => [p.id, p.eligibilityStatus]));
        const changes = school.programmes
          .filter((p) => byProgram.has(p.id) && byProgram.get(p.id) !== p.eligibilityStatus)
          .map((p) => p.name + " · " + status(byProgram.get(p.id)) + " → " + status(p.eligibilityStatus));
        const delta = old.fitScore == null || school.fitScore == null ? null : school.fitScore - old.fitScore;
        const reasons = school.contributions.flatMap(({ key, points }) => {
          const initial = old.contributions.find((part) => part.key === key)?.points ?? null;
          if (initial === points) return [];
          return [labels[key] + " · " + signed(initial) + " → " + signed(points)];
        });
        return [{ ...school, before: old.fitScore, changes, reasons, delta }];
      });
      setResults(comparisons.sort((a, b) =>
        Number(!!b.changes.length) - Number(!!a.changes.length)
        || Number(b.delta != null) - Number(a.delta != null)
        || (b.delta ?? 0) - (a.delta ?? 0)
        || b.comparedDimensions - a.comparedDimensions || a.universityId - b.universityId,
      ));
    } catch {
      if (!current.signal.aborted) setResults(null);
    } finally {
      if (!current.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="min-w-0 space-y-3 text-sm font-normal text-ink-body">
      <p className="text-sm leading-5">{t(
        "Faqat sinab ko‘rmoqchi bo‘lgan qiymatlarni kiriting. Qolganlari profildan olinadi. Profil o‘zgarmaydi. Moslik qabul ehtimolini bildirmaydi.",
        "Enter only the values to test. The rest come from your saved profile. Your profile stays unchanged. Fit does not predict admission.",
        "Введите только новые значения. Остальные берутся из профиля. Профиль не изменится. Соответствие не прогнозирует поступление.",
      )}</p>
      <form className="grid grid-cols-2 gap-2" onSubmit={(event) => {
        event.preventDefault();
        void compare();
      }}>
        {fields.map(([key, label, min, max, step]) => (
          <label key={key} className="flex min-w-0 flex-col justify-between gap-1 text-sm font-medium">
            {label}
            <input className={field} type="number" inputMode={step < 1 ? "decimal" : "numeric"}
              min={min} max={max} step={step} value={values[key]} placeholder="—"
              onChange={(e) => change({ ...values, [key]: e.target.value })} />
          </label>
        ))}
        <div className="col-span-2 flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={busy || !hasInput}>
            {busy ? t("Hisoblanmoqda…", "Comparing…", "Сравнение…") : t("Taqqoslash", "Compare", "Сравнить")}
          </Button>
          {hasInput && <Button variant="unstyled" className="min-h-10 px-2 text-sm underline" type="button"
            onClick={() => change(empty)}>{t("Tozalash", "Reset", "Сбросить")}</Button>}
        </div>
      </form>
      <div aria-live="polite" aria-busy={busy} className="max-h-80 overflow-y-auto break-words">
        {results === null && <Status failed />}
        {results?.length === 0 && (universityId == null
          ? t("Avval universitet saqlang.", "Save a university first.", "Сначала сохраните вуз.")
          : t("Solishtirish uchun ma’lumot yetarli emas.", "No comparable data.", "Недостаточно данных."))}
        {!!results?.length && results.every((s) => !s.changes.length && !s.reasons.length && s.delta === 0) &&
          <p>{t("Mavjud talablar bo‘yicha farq topilmadi.", "No change under available rules.", "По доступным требованиям изменений нет.")}</p>}
        {results?.map((s) => (
          <div className="space-y-1 border-t border-slate-200 py-3 dark:border-slate-700" key={s.universityId}>
            {openSchool && <Button type="button" variant="unstyled" className="text-start font-bold underline"
              onClick={() => openSchool(s.universityId)}>{s.universityName}</Button>}
            <p className="font-semibold tabular-nums">
              {t("Moslik", "Fit", "Соответствие")} · {s.before ?? "—"} → {s.fitScore ?? "—"} / 100
              {s.delta != null && s.delta !== 0 && <span> ({s.delta > 0 ? "+" : ""}{s.delta})</span>}
            </p>
            <p className="text-sm">{t("Baholangan mezonlar", "Criteria compared", "Сравнено критериев")} · {s.comparedDimensions}/{s.totalDimensions}</p>
            {s.fitScore == null && <p>{t("Baholash uchun dalil yetarli emas.", "Insufficient evidence for a score.", "Недостаточно данных для оценки.")}</p>}
            {s.reasons.length > 0 && (
              <details className="text-sm leading-5">
                <summary className="cursor-pointer py-2 font-medium">
                  {t("Qaysi mezonlar o‘zgardi?", "Which criteria changed?", "Какие критерии изменились?")}
                </summary>
                <p>{t("Yaxlitlashdan oldingi ballar. Chiziqcha ma’lumot yetishmasligini bildiradi.",
                  "Points before rounding. A dash means there was no comparison.",
                  "Баллы до округления. Прочерк означает, что сравнение недоступно.")}</p>
                {s.reasons.map((reason) => <p key={reason} className="tabular-nums">{reason}</p>)}
              </details>
            )}
            {s.fitIssues?.[0] && <p>{s.fitIssues[0]}</p>}
            {s.changes.map((text, i) => <p key={i} className="rounded-control bg-well p-2">{text}</p>)}
          </div>
        ))}
      </div>
    </div>
  );
}
