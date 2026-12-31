"use client";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { FileText, Lightbulb, Maximize2, Sparkles } from "lucide-react";
import { Button } from "./ui/Button";
import { SpeakingRoom } from "./visa/SpeakingRoom";
import { writingGoal } from "@/lib/writingGoals";
import { spokenWords } from "@/lib/spokenWords";
import { AiFormattedText } from "./AiFormattedText";
import { EssayHighlightField } from "./EssayHighlightField";
import { printEssay, saveDocument } from "@/lib/essayExport";

export type Draft = { text:string; prompt:string; limit:string; target:string; type:string };
export function readDraft(key:string):Draft|undefined {
  try {
    const value=JSON.parse(sessionStorage.getItem(key)??"null");
    if (value && ["text","prompt","limit","target","type"].every(k=>typeof value[k]==="string")) return value;
  } catch { /* unavailable */ }
}

export function WritingTools({ draft, change, cacheKey, sample, review=false }: {
  draft: Draft; change:(text:string)=>void; cacheKey:string; sample:boolean; review?:boolean;
}) {
  const locale=useLocale();
  const t=(uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
  const [focus,setFocus]=useState(false);
  const [quiet,hide]=useState(false);
  type Snapshot={time:number; text:string};
  const historyKey=cacheKey+":revisions";
  const [list,setList]=useState<{key:string;rows:Snapshot[]}>();
  const [preview,select]=useState<Snapshot>();
  const [historyError,fail]=useState(false);
  const versions=list?.key===historyKey?list.rows:[];
  useEffect(()=>{
   const timer=setTimeout(()=>{
    select(undefined);
    try{const rows:Snapshot[]=JSON.parse(sessionStorage.getItem(historyKey)??"[]");
      setList({key:historyKey,rows:rows.filter(v=>typeof v.text==="string").slice(0,12)})
    }catch{fail(true)}
   },0);return()=>clearTimeout(timer)
  },[historyKey]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [cached,setCached]=useState(false);
  const [result,setResult]=useState<{source:string;review:string;ai:boolean}>();
  const {text,prompt,limit,target}=draft;
  const key=JSON.stringify(draft);
  const reviewKey=locale+"|"+key;
  const words=spokenWords(text).length;
  const [title,focusTip,verbs]=writingGoal(draft.type,locale);
  const max=Number(limit);
  useEffect(()=>{
    if(sample) return;
    try {
      sessionStorage.setItem(cacheKey,key);
      void Promise.resolve().then(()=>setCached(true));
    } catch {void Promise.resolve().then(()=>setCached(false));}
  },[cacheKey,key,sample]);
  async function requestReview() {
    if (busy || sample || text.trim().length < 50 || text.length > 40000) return;
    setError(false);setBusy(true);
    try {
      const response=await fetch("/api/ai/review-sop",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({sopText:text,targetUniversity:target,language:locale,writingPrompt:prompt,writingTask:draft.type,wordLimit:max>0?max:null})});
      const data=await response.json();
      if(!response.ok||!data.review)throw new Error();
      setResult({source:reviewKey,review:data.review,ai:data.aiUsed===true});
    }catch{setError(true);}finally{setBusy(false);}
  }
  const meter=<div className="space-y-1 text-sm">
    {max>0 && <progress aria-label={t("So‘zlar","Words","Слова")} max={max} value={Math.min(words,max)}
      className={"sb-practice-meter block h-2 w-full "+(words>max?"text-rose-600":"text-indigo-600 dark:text-indigo-400")}/>}
    <div className="flex flex-wrap justify-between gap-1 text-slate-600 dark:text-slate-300">
      <span>{sample?t("Namuna","Example","Пример"):cached?t("Shu varaqda avtomatik saqlandi","Autosaved in this tab","Сохранено в этой вкладке"):t("Vaqtinchalik nusxa yo‘q","No local copy","Нет локальной копии")}</span>
      {max>0&&<strong>{Math.abs(max-words)} {words>max?t("so‘z ortiq","words over","слов сверх лимита"):t("so‘z qoldi","words left","слов осталось")}</strong>}
    </div>
  </div>;
  function snapshot(){
    if(!text.trim()||versions[0]?.text===text)return true;
    const rows=[{time:Date.now(),text},...versions].slice(0,12);
    try{sessionStorage.setItem(historyKey,JSON.stringify(rows));setList({key:historyKey,rows});fail(false);return true}catch{fail(true);return false}
  }
  const history=!sample&&<details className="rounded-control border border-slate-200 p-3 text-sm dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">{t("Shu varaqdagi versiyalar","Versions in this tab","Версии во вкладке")} · {versions.length}/12</summary>
    <Button type="button" variant="outline" size="sm" className="my-2" disabled={!words||versions[0]?.text===text} onClick={()=>snapshot()}>{t("Nusxa saqlash","Save a copy","Сохранить копию")}</Button>
    {historyError&&<p role="alert">{t("Saqlashga joy yetmadi","Storage unavailable","Недостаточно места")}</p>}
    {versions.map(row=><Button variant="unstyled" key={row.time} className="block w-full truncate py-2 text-left underline" type="button" onClick={()=>select(row)}>{new Date(row.time).toLocaleString(locale)} · {row.text.slice(0,42)}</Button>)}
    {preview&&versions.includes(preview)&&<div><p className="max-h-44 overflow-auto whitespace-pre-wrap break-words">{preview.text}</p>
    <Button type="button" size="sm" disabled={preview.text===text} onClick={()=>{if(snapshot()){change(preview.text);select(undefined)}}}>{t("Matnni tiklash","Restore text","Восстановить текст")}</Button></div>}
  </details>;
  const lesson=<div key={draft.type} className="rounded-surface border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-sm text-slate-800 dark:border-indigo-400/25 dark:bg-indigo-400/10 dark:text-slate-100" data-writing-goal={draft.type}>
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <strong className="inline-flex items-center gap-2 text-indigo-800 dark:text-indigo-200"><Lightbulb aria-hidden size={16} />{title}</strong>
      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{t("Foydali fe’llar","Useful verbs","Полезные глаголы")} · {verbs}</span>
    </div>
    <p className="mt-1 leading-relaxed">{focusTip}</p>
  </div>;
  const actions=<div className="flex flex-wrap items-center gap-2">
    {!focus && <Button type="button" variant="outline" size="sm" onClick={()=>setFocus(true)}><Maximize2 size={15}/>{t("To‘liq ekran","Focus mode","Полный экран")}</Button>}
    <Button type="button" variant="ghost" disabled={!words} size="sm" onClick={()=>saveDocument(text)}><FileText size={15}/>{t("Word fayli", "Word", "Файл Word")}</Button>
    <Button type="button" variant="ghost" disabled={!words} size="sm" onClick={()=>printEssay(text)}>{t("PDF / Chop etish","PDF / Print","PDF / Печать")}</Button>
    {review && <Button type="button" size="sm" variant="outline" disabled={text.trim().length<50||busy||sample||text.length>40000} onClick={()=>void requestReview()}>
      <Sparkles size={15}/>{busy?"…":t("AI tahlili","AI review","Разбор ИИ")}
    </Button>}
    {review && !sample && text.length > 0 && (text.trim().length < 50 || text.length > 40000) &&
      <small>{t("Tahlil uchun 50–40 000 belgi","Review needs 50–40,000 characters","Для разбора нужно 50–40 000 символов")}</small>}
  </div>;
  const notes=error?<p role="alert">{t("Tahlil olinmadi. Qayta urining.","Review unavailable. Try again.","Не удалось получить разбор.")}</p>:
    result?.source===reviewKey && <aside role="status" className="max-h-[50dvh] space-y-2 overflow-auto rounded-surface border border-slate-200 p-4 dark:border-slate-700 text-sm leading-relaxed">
      <strong>{result.ai?t("AI tavsiyalari","AI suggestions","Рекомендации ИИ"):t("Qoidalar bo‘yicha tahlil","Rule-based review","Проверка по правилам")}</strong>
      <AiFormattedText text={result.review} className="break-words text-sm" />
    </aside>;
  return <>
    <div className="my-3 space-y-3">{!focus && lesson}{meter}{actions}{!focus&&history}{!focus && notes}</div>
    <SpeakingRoom open={focus} title={target||t("Yozish","Writing","Редактор")} onExit={()=>setFocus(false)} exitLabel={t("Ortga","Back","Назад")}>
      <Button size="sm" type="button" variant="ghost" aria-pressed={quiet} onClick={()=>hide(!quiet)}>{quiet?t("Vositalarni ko‘rsatish","Show tools","Показать панель"):t("Faqat matn","Text only","Только текст")}</Button>
      <div className={quiet?"mx-auto max-w-3xl":"grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]"}>
        <div className="min-w-0 space-y-2">
          <strong>{words} {t("so‘z","words","слов")} · {text.length} {t("belgi","characters","символов")}</strong>
          {meter}
          <EssayHighlightField value={text} onChange={change} className="sb-writing-focus" ariaLabel={t("Matn","Draft","Текст")} placeholder={t("Yozishni boshlang…","Start writing…","Начните писать…")}/>
        </div>
        <aside hidden={quiet} className="min-w-0 space-y-4">
          {focus && lesson}
          {prompt && <div className="rounded-surface border border-slate-200 p-4 dark:border-slate-700"><strong>{t("Topshiriq","Prompt","Задание")}</strong><p className="mt-2 whitespace-pre-wrap break-words text-sm">{prompt}</p></div>}
          {actions}{focus&&history}{notes}
        </aside>
      </div>
    </SpeakingRoom>
  </>;
}
