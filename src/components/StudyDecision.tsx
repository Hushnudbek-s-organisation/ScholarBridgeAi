"use client";
import {useState} from "react";
import {useLocale} from "next-intl";
import { isLocale, defaultLocale } from "@/i18n/config";
import { YearlyCostSplit } from "./YearlyCostSplit";
import styles from "./YearlyCostSplit.module.css";
import {evaluateRecordedAcademicCriteria,type OriginalAcademicProfile,type ResolvedAcademicDecisionInput} from "@/lib/academicDecision";
import type {RequirementEvaluation} from "@/lib/requirementGroups";
function useText(){
 const locale=useLocale();
 return (uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
}
export function Gaps({requirements,profile}:{requirements?:ResolvedAcademicDecisionInput|null;profile:OriginalAcademicProfile}){
 const t=useText();
 const decision=evaluateRecordedAcademicCriteria(requirements,profile,new Date().toISOString().slice(0,10));
 function missing(node:RequirementEvaluation):RequirementEvaluation[]{
   if(node.state==="met"||node.state==="not_applicable")return [];
   if(node.operator==="anyOf")return [node];
   return node.children.length?node.children.flatMap(missing):node.field?[node]:[];
 }
 const gaps=missing(decision);
 if(!gaps.length)return null;
 return <div className="mt-3 rounded-surface bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
 <b>{t("Qabul uchun tekshiring","Admission gaps","Проверьте перед подачей")}</b>
 {gaps.map((x,i)=><div className="mt-1 flex flex-wrap justify-between gap-1" key={i}>
 <span>{x.operator==="anyOf"?t("Muqobil talablar","Alternative criteria","Альтернативы"):x.field?.toUpperCase()}</span>
 <b>{x.state==="unmet"&&x.reason==="comparison"&&typeof x.actual==="number"&&x.required!=null?
 x.actual+" → "+x.required+" (+"+Number((x.required-x.actual).toFixed(3))+")":
 x.state==="unmet"?t("Talab bajarilmagan","Not met","Не выполнено"):t("Ma’lumotni tekshiring","Check evidence","Проверьте данные")}</b></div>)}
 </div>
}

export function AnnualCost({ tuition, living }: { tuition: number | null; living: number | null }) {
  const t = useText();
  const language = useLocale();
  const locale = isLocale(language) ? language : defaultLocale;
  const labels = [
    t("Kontrakt", "Tuition", "Обучение"), t("Yashash", "Living costs", "Проживание"),
    t("Qo‘shimcha sug‘urta", "Extra insurance", "Доп. страховка"),
    t("Boshqa xarajatlar", "Other fees", "Прочие расходы"), t("Grant", "Award", "Грант"),
  ];
  const [values, update] = useState([tuition?.toString() ?? "", living?.toString() ?? "", "0", "0", "0"]);
  const numbers = values.map(Number);
  const total = numbers.slice(0, 4).reduce((sum, value) => sum + value, 0);
  const valid = Number.isFinite(total) && numbers.every((n, i) => values[i] !== "" && Number.isFinite(n) && n >= 0);
  const award = Math.min(total, numbers[4]);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });

  return (
    <details className={styles.calculator} data-cost-calculator="">
      <summary>{t("Yillik xarajat hisoblagichi", "Annual cost calculator", "Расчёт расходов за год")} · USD</summary>
      <p>{t("Yillik summalarni kiriting. Hisobga kiritilgan xarajatni qayta qo‘shmang.",
        "Enter annual amounts. Only add costs not already covered.", "Укажите суммы за год. Не учитывайте расходы дважды.")}</p>
      <div className={styles.inputs}>
        {labels.map((label, index) => (
          <label key={index}>{label}
            <input type="number" min="0" step="any" inputMode="decimal" value={values[index]}
              onChange={event => update(values.map((value, i) => i === index ? event.target.value : value))} />
          </label>
        ))}
      </div>
      {valid && <YearlyCostSplit locale={locale} tuition={numbers[0]} living={numbers[1]}
        extras={{ insurance: numbers[2], other: numbers[3] }} />}
      <output>{valid ? <>
        {t("Siz to‘laysiz", "Estimated net cost", "Итого к оплате")}
        <strong>{money.format(total - award)}</strong>
      </> : t("Yetishmagan yoki manfiy summalarni tekshiring", "Check for missing or negative amounts", "Проверьте пустые или отрицательные суммы")}</output>
      {valid && total > 0 && (
        <div className={styles.coverage}>
          {t("Grant qoplaydi", "Covered by the award", "Покрывается стипендией")} · {percent.format(award / total)}
          <progress aria-label={labels[4]} value={award} max={total} />
        </div>
      )}
    </details>
  );
}
