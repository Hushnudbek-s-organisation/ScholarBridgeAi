"use client";
import {useSaved} from "./tools/common";
import {useState} from "react";
import {useLocale} from "next-intl";
import {Button} from "./ui/Button";
import {PanelDialog} from "./ui/PanelDialog";
import type {MockResult,ReviewItem} from "@/lib/practiceExams";

function useTri(){
 const locale=useLocale();
 return (uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
}
function Drill({items}:{items:ReviewItem[]}){
 const t=useTri();
 const [level,setLevel]=useState(2),[done,setDone]=useState<number[]>([]),[pick,setPick]=useState<number>(),[points,setPoints]=useState(0);
 const weak=new Set(items.filter(q=>q.answer!==q.correct).map(q=>q.topic));
 const order=items.map((q,i)=>({i,rank:Math.abs((q.level??2)-level)*2+Number(q.answer===q.correct)}))
 .filter(x=>!done.includes(x.i)&&(!weak.size||weak.has(items[x.i].topic))).sort((a,b)=>a.rank-b.rank);
 const i=order[0]?.i, q=items[i];
 if(!q||done.length>=10)return <p className="py-4 text-lg font-bold">{t("Mashq yakunlandi","Drill complete","Тренировка завершена")} · {points}/{done.length}</p>;
 return <div className="space-y-3"><b>Scholly · {q.topic} · {t("Daraja","Level","Уровень")} {q.level??2}/3</b>
 <p className="whitespace-pre-wrap">{q.prompt}</p>
 {q.choices.map((v,n)=><Button key={n} className="h-auto w-full whitespace-normal break-words" variant={pick===n?"primary":"outline"} disabled={pick!==undefined} onClick={()=>setPick(n)}>{v}</Button>)}
 {pick!==undefined&&<><p>{pick===q.correct?"✓":"✗"} {q.choices[q.correct]}</p><p>{q.explanation}</p><Button onClick={()=>{
 const right=pick===q.correct;setPoints(points+Number(right));setLevel(Math.min(3,Math.max(1,(q.level??2)+(right?1:-1))));setDone([...done,i]);setPick(undefined)
 }}>{t("Davom etish","Continue","Далее")}</Button></>}
 </div>
}
export function MockReview({history,owner}:{owner:number;history:MockResult[]}){
 const [memory,M]=useSaved("sb:mistake-consent:"+owner,false);
 const t=useTri(),latest=history[0];
 const [rows,setRows]=useState<ReviewItem[]>(),[mode,setMode]=useState(""),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false);
 const ranked=[...(latest.skills??[])].sort((a,b)=>a.right/a.count-b.right/b.count);
 const weak=ranked.filter(s=>s.right<s.count).slice(0,3);
 const [selected,setSelected]=useState(0);
 const attempt=history.find(h=>h.id===selected)??latest;
 async function open(view:string){
 setFailed(false);setBusy(true);
 try{const r=await fetch("/api/practice-exams?review="+attempt.id+(view==="drill"?"&drill=1"+(memory?"&memory=1":""):""),{cache:"no-store"});if(!r.ok)throw Error();setRows((await r.json()).items);setMode(view)}catch{setFailed(true)}finally{setBusy(false)}
 }
 if(!ranked.length)return null;
 const mistakes=t("Xatolar daftari","Mistake notebook","Тетрадь ошибок");
 const review=t("Javoblar tahlili","Answer review","Разбор ответов");
 return <div className="mt-4 space-y-3">
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={memory} onChange={e=>M(e.target.checked)}/>{t("Scholly eski sinovlarimdagi xatolarni ham mashqda ishlatsin","Include mistakes from my past attempts in Scholly Tutor","Использовать мои прежние ошибки в Scholly Tutor")}</label>
 <div className="grid gap-3 sm:grid-cols-2">{ranked.map(s=><div key={s.name}><div className="flex justify-between gap-2"><span>{s.name} · {s.right/s.count>=.8?t("Kuchli","Strong","Сильно"):t("Mashq qiling","Practise","Повторить")}</span><b>{s.right}/{s.count}</b></div>
 <progress className={"block h-2 w-full "+(s.right/s.count>=.8?"accent-emerald-600":"accent-amber-600")} aria-label={s.name} max={s.count} value={s.right}/></div>)}</div>
 <details><summary className="cursor-pointer py-2 font-semibold">{t("Scholly tavsiya qilgan reja","Scholly’s study plan","План от Scholly")}</summary>
 {weak.length?weak.map((s,i)=><p key={s.name}>{i+1}. {s.name} · {Math.ceil(3*(1-s.right/s.count))*10} {t("daqiqa","min","мин")} · {t("Xatolarni ko‘rib chiqib, qayta ishlang","Review mistakes and retry","Разберите ошибки и повторите")}</p>):<p>{t("Keyingi murakkablik darajasini sinang.","Try a harder set.","Попробуйте уровень выше.")}</p>}</details>
 <div className="flex flex-wrap gap-2">
 {history.length>1&&<select className="sb-field max-w-full rounded-control p-2" disabled={busy} aria-label={review} value={attempt.id} onChange={e=>setSelected(+e.target.value)}>{history.filter(h=>h.skills).map(h=><option key={h.id} value={h.id}>{h.title} · {h.date.slice(0,10)} · {h.correct}/{h.total}</option>)}</select>}
 {["drill","wrong","all"].map(v=><Button key={v} size="sm" disabled={busy} variant={v==="drill"?"primary":"outline"} onClick={()=>void open(v)}>{v==="drill"?"Scholly Tutor":v==="wrong"?mistakes:review}</Button>)}</div>
 {failed&&<p role="alert">{t("Tahlil yuklanmadi","Review unavailable","Разбор недоступен")}</p>}
 {rows&&<PanelDialog title={mode==="drill"?"Scholly Tutor":mode==="wrong"?mistakes:review} onClose={()=>setRows(undefined)} className="max-w-2xl">
 {mode==="drill"?<Drill items={rows}/>:<div className="space-y-4 break-words text-sm">
 {mode==="wrong"&&rows.every(q=>q.answer===q.correct)&&<p>{t("Xato yo‘q","No mistakes","Нет ошибок")}</p>}
 {rows.map((q,i)=>(mode!=="wrong"||q.answer!==q.correct)&&<article className="space-y-2 rounded-surface border border-slate-200 p-4 dark:border-slate-700" key={i}><strong>{i+1}. {q.topic}</strong><p className="whitespace-pre-wrap">{q.prompt}</p>
 {q.answer!==q.correct&&<p className="text-rose-700 dark:text-rose-300">✗ {q.choices[q.answer]??"—"}</p>}
 <p className="text-emerald-700 dark:text-emerald-300">✓ {q.choices[q.correct]}</p><p>{q.explanation}</p></article>)}</div>}
 </PanelDialog>}
 </div>
}
