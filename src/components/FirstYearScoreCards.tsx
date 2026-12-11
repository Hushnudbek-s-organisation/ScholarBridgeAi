"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { FirstYearScoreProfile } from "@/lib/universityDetailRequirements";

const englishLabels = {
  ielts: "IELTS",
  toefl: "TOEFL",
  duolingo: "Duolingo",
  pte: "PTE Academic",
  cambridgeEnglish: "Cambridge English",
} as const;

function ScoreCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="min-w-0 break-words rounded-surface border border-slate-100 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-800/50">
      <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">{label}</h3>
      <div className="mt-1.5 space-y-1 text-sm text-slate-700 dark:text-slate-200">{children}</div>
    </section>
  );
}

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function FirstYearScoreCards({ profile }: { profile: FirstYearScoreProfile }) {
  const t = useTranslations("university");
  const format = useFormatter();
  const number = (value: number) => format.number(value, { maximumFractionDigits: 1 });
  const source = (url: string, label = t("scoreSource")) => (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-indigo-700 underline underline-offset-2 dark:text-indigo-300">{label}</a>
  );
  const satMean = (row: FirstYearScoreProfile["history"][number]) =>
    row.satReadingMean && row.satMathMean ? row.satReadingMean.value + row.satMathMean.value : null;
  const satValues = profile.history.map(satMean).filter(value => value !== null);
  const actValues = profile.history.flatMap(row => row.actMedian ? [row.actMedian.value] : []);
  const sat = mean(satValues);
  const act = mean(actValues);
  const range = (low: number | undefined, high: number | undefined) => low !== undefined && high !== undefined
    ? `${number(low)}–${number(high)}` : null;

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {Object.entries(englishLabels).map(([key, label]) => (
          <ScoreCard key={key} label={label}>
            {profile.english.some(score => score.key === key) ? profile.english.filter(score => score.key === key).map(score => (
              <div key={score.unit} className="space-y-1 [&+&]:border-t [&+&]:border-slate-200 [&+&]:pt-1 dark:[&+&]:border-slate-600">
                {key === "toefl" && <p className="text-xs font-semibold">{t(score.unit === "6" ? "toeflNewScale" : "toeflOldScale")}</p>}
                <p className="font-bold">{t("scoreMinimum", { score: number(score.minimum) })}</p>
                {score.recommended !== null && <p>{t("scoreRecommended", { score: number(score.recommended) })}</p>}
                {source(score.sourceUrl)}
              </div>
            )) : <p>{t("cohortScoreUnavailable")}</p>}
          </ScoreCard>
        ))}
        <ScoreCard label="GPA">
          <p className="font-semibold">{t("cohortGpaUnavailable")}</p>
          {profile.gpaSource && source(profile.gpaSource)}
        </ScoreCard>
        <ScoreCard label="SAT">
          {sat === null ? <p>{t("cohortScoreUnavailable")}</p> : <>
            <p className="text-base font-extrabold">{number(sat)} / 1600</p>
            <p>{t("cohortSatMean", { count: satValues.length })}</p>
          </>}
        </ScoreCard>
        <ScoreCard label="ACT">
          {act === null ? <p>{t("cohortScoreUnavailable")}</p> : <>
            <p className="text-base font-extrabold">{number(act)} / 36</p>
            <p>{t("cohortActMedianMean", { count: actValues.length })}</p>
          </>}
        </ScoreCard>
      </div>
      {profile.english.length > 0 && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t("englishCohortUnavailable")}</p>}
      {profile.currentTestPolicy && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t("firstYearSatActPolicy")} {source(profile.currentTestPolicy)}</p>}
      {profile.history.length > 0 && (
        <details className="mt-3 rounded-surface border border-slate-200 px-3 dark:border-slate-700">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-indigo-700 dark:text-indigo-300">{t("cohortScoreHistory")}</summary>
          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">{t("cohortScoreMethod")}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700 dark:text-slate-200">
              <thead><tr><th scope="col" className="p-2">{t("cohortYear")}</th><th scope="col" className="p-2">SAT</th><th scope="col" className="p-2">ACT</th><th scope="col" className="p-2">{t("scoreSource")}</th></tr></thead>
              <tbody>{profile.history.map(row => {
                const satTotal = satMean(row);
                const satRange = range(row.satLow?.value, row.satHigh?.value);
                const actRange = range(row.actLow?.value, row.actHigh?.value);
                const annualReport = row.satReadingMean?.sourceUrl;
                const cds = row.satLow?.sourceUrl ?? row.satMedian?.sourceUrl ?? row.satHigh?.sourceUrl ??
                  row.actLow?.sourceUrl ?? row.actMedian?.sourceUrl ?? row.actHigh?.sourceUrl;
                return (
                  <tr key={row.year} className="border-t border-slate-200 align-top dark:border-slate-700">
                    <th scope="row" className="p-2">{row.year}</th>
                    <td className="p-2">
                      {satTotal !== null && <div>{t("cohortRowMean", { score: number(satTotal) })}</div>}
                      {row.satMedian && <div>{t("cohortRowMedian", { score: number(row.satMedian.value) })}</div>}
                      {satRange && <div>{satRange}</div>}
                    </td>
                    <td className="p-2">
                      <div>{row.actMedian ? t("cohortRowMedian", { score: number(row.actMedian.value) }) : t("cohortMedianUnavailable")}</div>
                      {actRange && <div>{actRange}</div>}
                    </td>
                    <td className="space-y-1 p-2">
                      {annualReport && <div>{source(annualReport, t("cohortAnnualReport"))}</div>}
                      {cds && <div>{source(cds, "Common Data Set")}</div>}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </details>
      )}
      {profile.preparation && (
        <div className="mt-3 rounded-surface border border-slate-100 bg-slate-50/60 p-3.5 dark:border-slate-700 dark:bg-slate-800/50">
          <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200">{t("firstYearPreparation")}</h3>
          <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{t("firstYearPreparationSubjects")}</p>
          {source(profile.preparation)}
        </div>
      )}
    </div>
  );
}
