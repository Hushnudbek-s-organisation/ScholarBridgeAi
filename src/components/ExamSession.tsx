"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Clock3, Flag, ChevronRight, Check } from "lucide-react";
import { Button } from "./ui/Button";
import { PanelDialog } from "./ui/PanelDialog";
import type { MockQuestion,MockSummary } from "@/lib/practiceExams";

type Question = Omit<MockQuestion,"correct"|"explanation">;
export type Session = {paper:MockSummary; questions:Question[]; storage:string};
type Draft = {attempt:string; answers:number[]; flags:number[]; index:number; timed:boolean; start:number};
export function examKey(owner:number,id:number){return "sb:mock:v1:"+owner+":"+id}
function read(storage:string,n:number) {
  try {
    const draft=JSON.parse(localStorage.getItem(storage)??"null") as Draft|null;
    if(draft && draft.answers.length===n && Array.isArray(draft.flags) && draft.index>=0 && draft.index<n && Number.isFinite(draft.start))return draft;
  }catch{}
}
export function resumable(owner:number,paper:MockSummary){return !!read(examKey(owner,paper.id),paper.count)}

export function ExamSession({session,close,save,busy,error}:{session:Session;close:()=>void;
  save:(body:unknown)=>Promise<boolean>; busy:boolean; error:boolean}) {
  const locale=useLocale(),t=(uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
  const {questions,paper,storage}=session;
  const title=paper.exam+" · "+paper.title;
  const [draft,setDraft]=useState(()=>read(storage,questions.length));
  const [now,setNow]=useState(()=>Date.now());
  const [failed,setFailed]=useState(false);
  const auto=useRef(false);
  const sections=[...new Set(questions.map(q=>q.section||paper.exam))];
  const seconds=questions.reduce((n,q)=>n+(q.seconds??90),0);
  const left=draft?.timed?Math.max(0,Math.ceil((draft.start+seconds*1000-now)/1000)):Infinity;
  const expired=left===0;
  function update(next:Draft){
    setDraft(next);
    try{localStorage.setItem(storage,JSON.stringify(next));setFailed(false)}catch{setFailed(true)}
  }
  function begin(timed:boolean){
    const start=Date.now();setNow(start);
    update({index:0,answers:questions.map(()=>-1),attempt:crypto.randomUUID(),flags:[],start,timed});
  }
  async function finish(d:Draft) {
    const ok=await save({action:"submit",id:paper.id,answers:d.answers,attempt:d.attempt,timed:d.timed});
    if(ok)try{localStorage.removeItem(storage)}catch{}
  }
  useEffect(()=>{
    if(!draft?.timed||expired)return;
    const tick=()=>setNow(Date.now());
    const timer=setInterval(tick,500);
    window.addEventListener("focus",tick);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",tick)};
  },[draft?.timed,expired]);
  useEffect(()=>{
    const retry=()=>{if(draft&&expired&&!busy&&error)void finish(draft)};
    window.addEventListener("online",retry);
    return ()=>window.removeEventListener("online",retry);
  });
  useEffect(()=>{
    if(!draft||!expired||busy||auto.current)return;
    auto.current=true;
    void finish(draft);
  });
  if(!draft)return <PanelDialog title={title} onClose={close}>
    <ul className="mb-5 divide-y divide-slate-200 dark:divide-slate-700">{sections.map(name=><li key={name} className="flex justify-between gap-3 py-2"><b>{name}</b>{questions.filter(q=>(q.section||paper.exam)===name).length}</li>)}</ul>
    <p className="mb-4 text-sm">{t("Vaqt tugaganda javoblar yuboriladi. Oynani yopish vaqtni to‘xtatmaydi.","The timer keeps running if you close this window. Answers submit at expiry.","Таймер не останавливается при закрытии. По истечении времени ответы отправятся.")}</p>
    <div className="flex flex-wrap gap-2"><Button onClick={()=>begin(true)}><Clock3 size={16}/>{t("Imtihon","Timed","Экзамен")} · {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</Button>
    <Button variant="outline" onClick={()=>begin(false)}>{t("Vaqtsiz mashq","Untimed practice","Без таймера")}</Button></div>
  </PanelDialog>;
  const d=draft,i=d.index,q=questions[i],marked=d.flags.includes(i);
  const answered=d.answers.filter(x=>x>=0).length;
  const jump=(index:number)=>update({...d,index});
  return <PanelDialog title={title} busy={busy} onClose={close} className="max-w-2xl">
    <div className="space-y-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{q.section||paper.exam} · {q.topic}</strong>
      <span>{answered}/{questions.length} · {failed?t("Saqlanmadi","Not saved","Не сохранено"):t("Qurilmada saqlandi","Saved on device","На устройстве")}</span>
      {d.timed&&<b role="timer" className={left<60?"text-rose-700 dark:text-rose-300":"tabular-nums"}>{Math.floor(left/60)}:{String(left%60).padStart(2,"0")}</b>}
    </div>
    <progress aria-label={t("Javoblar","Answers","Ответы")} className="sb-practice-meter block h-2 w-full" value={answered} max={questions.length}/>
    <fieldset disabled={expired||busy} className="min-w-0 space-y-2">
      <legend className="mb-3 whitespace-pre-wrap break-words text-base font-semibold">{i+1}. {q.prompt}</legend>
      {q.choices.map((text,n)=><label key={n} className={"flex cursor-pointer gap-3 rounded-surface border p-3 "+(d.answers[i]===n?"border-indigo-500 bg-indigo-50 dark:bg-indigo-950":"border-slate-200 dark:border-slate-700")}>
        <input type="radio" name="practice-choice" checked={d.answers[i]===n} onChange={()=>update({...d,answers:d.answers.map((v,j)=>i===j?n:v)})}/><span className="min-w-0 break-words">{text}</span>
      </label>)}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <Button size="sm" variant="outline" disabled={!i} onClick={()=>jump(i-1)}>{t("Ortga","Back","Назад")}</Button>
        <Button size="sm" variant="ghost" aria-pressed={marked} onClick={()=>update({...d,flags:marked?d.flags.filter(x=>x!==i):[...d.flags,i]})}><Flag size={16} fill={marked?"currentColor":"none"}/>{t("Belgilash","Flag","Отметить")}</Button>
        {i+1<questions.length&&<Button size="sm" onClick={()=>jump(i+1)}>{t("Keyingi","Next","Далее")}<ChevronRight size={14}/></Button>}
      </div>
      <details open={i+1===questions.length || undefined}><summary className="cursor-pointer py-2">{t("Savollar","Questions","Вопросы")} · ⚑ {d.flags.length}</summary>
        {sections.map(s=><div key={s} className="mb-2"><b>{s}</b><div className="mt-1 flex flex-wrap gap-1">{questions.map((x,j)=>(x.section||paper.exam)===s&&<Button variant="unstyled" key={j} type="button" aria-current={j===i?"step":undefined} onClick={()=>jump(j)} className={"min-h-10 min-w-10 rounded-control border px-1 "+(j===i?"border-indigo-500 ring-1 ring-indigo-500":"border-slate-300 dark:border-slate-600")}>{j+1}{d.flags.includes(j)?" ⚑":d.answers[j]>=0?" ✓":""}</Button>)}</div></div>)}
      </details>
    </fieldset>
    {expired&&<p role="status">{t("Vaqt tugadi","Time is up","Время истекло")}</p>}
    {error&&<p role="alert">{t("Yuborilmadi. Internet tiklangach qayta urining.","Could not submit. Retry when online.","Ошибка. Повторите при подключении.")}</p>}
    {(expired||i===questions.length-1||answered===questions.length)&&<Button disabled={busy||(!expired&&answered<questions.length)} onClick={()=>void finish(d)}><Check size={16}/>{error?t("Qayta yuborish","Retry","Повторить"):t("Yakunlash","Finish","Завершить")}</Button>}
    </div>
  </PanelDialog>
}
