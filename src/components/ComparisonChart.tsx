"use client";

import { useState } from "react";
import { Button } from "./ui/Button";
import type { Locale } from "@/i18n/config";
import styles from "./ComparisonChart.module.css";

export type ComparisonRow = {
  id: number;
  title: string;
  costs?: { tuition: number | null; living: number | null; estimated?: boolean };
  days?: number | null;
};

const labels = {
  en: {
    title: "Yearly costs · USD", both: "Tuition + living", tuition: "Tuition", living: "Living costs",
    missing: "No figure", partial: "Incomplete", note: "Other expenses and scholarships are excluded.",
    deadlines: "Time to apply", days: "Days until the deadline", noDate: "No upcoming deadline on file",
  },
  uz: {
    title: "Yillik xarajatlar · USD", both: "Kontrakt + yashash", tuition: "Kontrakt", living: "Yashash",
    missing: "Ko‘rsatilmagan", partial: "To‘liq emas", note: "Boshqa xarajatlar va grantlar hisobga olinmagan.",
    deadlines: "Ariza muddatlari", days: "Oxirgi kungacha qolgan vaqt", noDate: "Kelgusi muddat ko‘rsatilmagan",
  },
  ru: {
    title: "Расходы за год · USD", both: "Учёба и проживание", tuition: "Обучение", living: "Проживание",
    missing: "Нет данных", partial: "Неполные данные", note: "Другие расходы и стипендии не учтены.",
    deadlines: "Сроки подачи", days: "До конца приёма заявок", noDate: "Нет ближайшей даты",
  },
};

type Mode = "both" | "tuition" | "living";
const known = (value: number | undefined | null) =>
  value != null && Number.isFinite(value) && value >= 0 ? value : null;

export function ComparisonChart({ items, locale }: { items: ComparisonRow[]; locale: Locale }) {
  const [mode, setMode] = useState<Mode>("both");
  const copy = labels[locale];
  const costs = items.some(item => item.costs);
  const money = new Intl.NumberFormat(locale, { currency: "USD", style: "currency", maximumFractionDigits: 0 });
  const when = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const rows = items.map(item => {
    const tuition = known(item.costs?.tuition);
    const living = known(item.costs?.living);
    const subtotal = tuition != null && living != null ? tuition + living : null;
    const amount = !costs ? known(item.days) : mode === "both" ? subtotal : mode === "tuition" ? tuition : living;
    const missing = costs && mode === "both" && (tuition != null || living != null) ? copy.partial : copy.missing;
    return { ...item, amount, tuition, living, missing };
  });
  const largest = Math.max(1, ...rows.map(row => row.amount ?? 0));
  // Avoid drawing an empty scale for a selection with no comparable records.
  if (!rows.some(row => costs ? row.tuition != null || row.living != null : row.amount != null)) return null;

  return (
    <figure className={styles.figure} data-comparison={costs ? mode : "deadlines"}>
      <figcaption>
        <strong>{costs ? copy.title : copy.deadlines}</strong>
        {costs ? (
          <div role="group" aria-label={copy.title}>
            {(["both", "tuition", "living"] as const).map(option => (
              <Button key={option} variant="unstyled" aria-pressed={mode === option} onClick={() => setMode(option)}>
                {option !== "both" && <i aria-hidden className={styles[option]} />}{copy[option]}
              </Button>
            ))}
          </div>
        ) : <span>{copy.days}</span>}
      </figcaption>
      <ul aria-live="polite">
        {rows.map(row => {
          const approximate = costs && (mode !== "tuition" || row.costs?.estimated);
          return (
            <li key={row.id} data-available={row.amount != null}>
              <span>{row.title}</span>
              <div className={styles.scale} aria-hidden>
                {row.amount != null && (
                  costs ? <>
                    {mode !== "living" && <i className={styles.tuition} style={{ width: `${(row.tuition ?? 0) / largest * 100}%` }} />}
                    {mode !== "tuition" && <i className={styles.living} style={{ width: `${(row.living ?? 0) / largest * 100}%` }} />}
                  </> : <i className={styles.deadline} style={{ width: `${row.amount / largest * 100}%` }} />
                )}
              </div>
              <strong>{row.amount == null
                ? costs ? row.missing : copy.noDate
                : costs ? (approximate ? "≈ " : "") + money.format(row.amount)
                  : when.format(row.amount, "day")}</strong>
            </li>
          );
        })}
      </ul>
      {costs && <p>{copy.note}</p>}
    </figure>
  );
}
