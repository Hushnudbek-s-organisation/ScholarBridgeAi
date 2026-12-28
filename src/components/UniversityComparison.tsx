"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { type Locale } from "@/i18n/config";
import { formatMoney, formatPercent } from "@/lib/format";
import { CountryFlag } from "./CountryFlag";
import { ComparisonChart } from "./ComparisonChart";
import { DecisionPillStrip } from "./DecisionPillStrip";
import { EvidenceNote } from "./EvidenceNote";
import { MatchEvidenceBadge } from "./MatchEvidenceBadge";
import type { StudentProfile } from "./Navbar";
import type { University } from "./UniversityExplorer";
import { ScrollRegion } from "./ui/hubs";
import styles from "./UniversityComparison.module.css";

const copy = {
  en: "Some selections could not be loaded. Close and reopen the comparison to try again.",
  uz: "Ba’zi tanlovlar yuklanmadi. Qayta urinish uchun oynani yopib, yana oching.",
  ru: "Не все варианты загрузились. Закройте и снова откройте сравнение.",
};
const checks = { en: "Quick checks", uz: "Asosiy mezonlar", ru: "Основные условия" };

/** Keep the expanded comparison and its visualisation out of initial search. */
export function UniversityComparison({ items, locale, activeProfile, expected }: {
  items: University[];
  locale: Locale;
  activeProfile: StudentProfile | null;
  expected: number;
}) {
  const t = useTranslations("university");
  const catalog = useTranslations("publicCatalog");
  const number = new Intl.NumberFormat(locale);
  const prices = (field: "annualTuitionUsd" | "annualLivingEstUsd") => {
    const known = items.map(item => item[field]).filter((value): value is number => value != null);
    const lowest = new Set(known).size >= 2 ? Math.min(...known) : null;
    return function priceCell(item: University) {
      const value = item[field];
      const tone = value == null || lowest == null ? undefined : value === lowest ? "lower" : "higher";
      return <strong data-price={tone}>{formatMoney(value, "USD", { placeholder: "—" })}</strong>;
    };
  };
  const rows: [string, (item: University) => ReactNode][] = [
    [t("exMWorldRanking"), u => u.qsRanking
      ? t("exQsRank", { year: u.qsRanking.year, rank: u.qsRanking.label }) : t("notSpecified")],
    [checks[locale], u => <DecisionPillStrip university={u} profile={activeProfile} compact />],
    [t("exMMatchScore"), u => <>
      <strong>{u.matchScore != null ? t("exMatchPct", { score: u.matchScore }) : t("exMatchUnavailable")}</strong>
      {u.matchScore != null && <span className={styles.match} aria-hidden>
        <span style={{ width: `${Math.max(0, Math.min(100, u.matchScore))}%` }} />
      </span>}
      {u.matchBreakdown && <MatchEvidenceBadge
        comparedDimensions={u.matchBreakdown.comparedDimensions}
        totalDimensions={u.matchBreakdown.totalDimensions}
        evidenceCoveragePct={u.matchBreakdown.evidenceCoveragePct}
        evidenceLevel={u.matchBreakdown.evidenceLevel}
        className="mt-1"
      />}
    </>],
    [t("exMAnnualTuition"), prices("annualTuitionUsd")],
    [`${t("exMLivingExpenses")} · ${catalog("perYear")}`, prices("annualLivingEstUsd")],
    [`${t("exMPsWorkVisa")} · ${catalog("years")}`, u => u.postStudyWorkVisaYears == null ? "—" : number.format(u.postStudyWorkVisaYears)],
    [t("exMMinGpa"), u => <>
      {u.academicRequirements?.summary.gpa ? `${u.academicRequirements.summary.gpa.single} / ${u.academicRequirements.summary.gpa.unit}` : t("notSpecified")}
      <EvidenceNote compact summarizeMissing label="GPA" fact={u.academicRequirements?.evidence.gpa ?? null} />
      {u.minGpa != null && <p>{t("recordedCatalogueValue")}: {u.minGpa} ({t("scoreScaleNotRecorded")})</p>}
    </>],
    [t("exMMinIelts"), u => <>
      {u.academicRequirements?.summary.ielts?.single ?? t("notSpecified")}
      <EvidenceNote compact summarizeMissing label="IELTS" fact={u.academicRequirements?.evidence.ielts ?? null} />
      {u.minIelts != null && <p>{t("recordedCatalogueValue")}: {u.minIelts}</p>}
    </>],
    [t("exMAcceptanceRate"), u => formatPercent(u.acceptanceRate, { placeholder: "—" })],
  ];

  return <>
    {items.length < expected && <p role="status" className="mb-3 text-sm">{copy[locale]}</p>}
    {items.length > 0 && <>
      <ComparisonChart items={items.map(u => ({
        id: u.id, title: u.name, costs: { tuition: u.annualTuitionUsd, living: u.annualLivingEstUsd },
      }))} locale={locale} />
      <ScrollRegion label={t("exCompare")} className={styles.frame}>
        <table>
          <thead><tr><th scope="col">{t("exMetric")}</th>
            {items.map(u => <th key={u.id} scope="col">
              <CountryFlag country={u.country} flagEmoji={u.flagEmoji} size="xs" /> {u.name}
            </th>)}
          </tr></thead>
          <tbody>
            {rows.map(([label, render]) => <tr key={label}>
              <th scope="row">{label}</th>
              {items.map(item => <td key={item.id}>{render(item)}</td>)}
            </tr>)}
          </tbody>
        </table>
      </ScrollRegion>
    </>}
  </>;
}
