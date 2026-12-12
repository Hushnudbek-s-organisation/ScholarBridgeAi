"use client";
import {useState} from "react";
import {useLocale} from "next-intl";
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
export function AnnualCost({tuition,living}:{tuition:number|null;living:number|null}){
 const t=useText();
 const labels=[t("Kontrakt","Tuition","Обучение"),t("Yashash","Living","Проживание"),t("Qo‘shimcha sug‘urta","Extra insurance","Доп. страховка"),t("Boshqa xarajatlar","Other fees","Расходы"),t("Grant","Award","Грант")];
 const [values,update]=useState([tuition?.toString()??"",living?.toString()??"","0","0","0"]);
 const nums=values.map(Number);
 const valid=nums.every((n,i)=>values[i]!==""&&Number.isFinite(n)&&n>=0);
 const total=nums.slice(0,4).reduce((a,b)=>a+b,0);
 return <details className="mt-4 rounded-surface bg-indigo-50 p-4 text-sm dark:bg-indigo-950">
 <summary className="cursor-pointer font-bold">{t("Yillik xarajat hisoblagichi","Annual cost calculator","Расчёт расходов за год")} · USD</summary>
 <p className="my-2">{t("Yillik summalarni kiriting. Hisobga kiritilgan xarajatni qayta qo‘shmang.","Enter annual amounts. Only add costs not already covered.","Укажите суммы за год. Не учитывайте расходы дважды.")}</p>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{labels.map((s,i)=><label key={s}>{s}<input type="number" min="0" step="any" className="sb-field w-full rounded-control border p-2" value={values[i]} onChange={e=>update(values.map((x,j)=>i===j?e.target.value:x))}/></label>)}</div>
 <output className="mt-3 block font-bold">{valid?t("Siz to‘laysiz","Estimated net cost","Итого к оплате")+" · $"+Math.max(0,total-nums[4]).toLocaleString():t("Yetishmagan summalarni kiriting","Complete missing amounts","Заполните суммы")}</output>
 {valid&&total>0&&<progress className="mt-2 block h-2 w-full accent-emerald-600" aria-label={labels[4]} value={Math.min(total,nums[4])} max={total}/>}
 </details>
}
