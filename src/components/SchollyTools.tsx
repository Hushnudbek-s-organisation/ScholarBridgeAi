"use client";
import {useState} from "react";
import type {SchollySave} from "./SchollyChoices";
import type {SchoolContext} from "@/lib/returnPath";
import {Button} from "./ui/Button";
import {PanelDialog} from "./ui/PanelDialog";
type Mode="task"|"plan"|"save"|"";
export function SchollyTools({school,owner,save,locale,goal,question}:{school?:SchoolContext|null;owner:number;save?:SchollySave;locale:string;goal:string;question:string}){
 const t=(u:string,e:string,r:string)=>locale==="uz"?u:locale==="ru"?r:e;
 const [mode,setMode]=useState<Mode>(""),[busy,set]=useState(false),[status,show]=useState("");
 const [date,when]=useState(""),[title,edit]=useState((goal||school?.name||question).slice(0,160));
 const labels={task:t("Vazifa yaratish","Create task","Создать задачу"),plan:t("Reja yaratish","Create plan","Создать план"),save:t("Universitetni saqlash","Save university","Сохранить вуз")};
 const src=t("Rasmiy manba","Official source","Источник");
 async function confirm(){
 if(!mode||busy)return;set(true);show("");
 try{
  if(mode==="save"){if(!school||!await save?.("university",school.id))throw Error()}
  else {
   const task=mode==="task";
   const r=await fetch(task?"/api/tasks":"/api/study-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({profileId:owner,title:title.trim(),...(task?{dueDate:date,universityId:school?.id}:{onlyIfMissing:true})})});
   if(!task&&r.status===409){show(t("Faol reja bor. Uni Rejam bo‘limida tahrirlang.","A plan exists. Edit it in My plan.","Активный план уже есть. Измените его в вашем плане."));return}
   if(!r.ok)throw Error();
  }
  setMode("");show(t("Saqlandi","Saved","Сохранено"));
 }catch{show(t("Saqlanmadi. Qayta urining.","Not saved. Retry.","Не сохранено. Повторите."))}finally{set(false)}
 }
 return <div className="mt-2 space-y-2 text-sm">
 {school&&<div className="space-y-1 rounded-control bg-indigo-50 p-2 dark:bg-indigo-950">
 <strong>{school.name}</strong>
 {school.tuition!=null&&<p>{t("Katalogdagi yillik kontrakt","Annual catalogue tuition","Годовая стоимость в каталоге")} · &#36;{school.tuition.toLocaleString()}</p>}
 {school.criteria.map(c=><a key={c.field} className="block underline" href={c.source} target="_blank" rel="noopener noreferrer">{c.field.toUpperCase()} · {c.value} {c.cycle} ↗</a>)}
 {!school.criteria.length&&<p>{t("Tasdiqlangan minimumlarni rasmiy saytdan tekshiring.","Check minimum requirements at the official site.","Уточните минимумы на сайте вуза.")}</p>}
 {school.site?.startsWith("https://")&&<a className="underline" target="_blank" rel="noopener noreferrer" href={school.site}>{src} ↗</a>}</div>}
 <details><summary className="cursor-pointer font-semibold">{t("Amallar","Actions","Действия")}</summary>
 {(["task","plan","save"] as const).map(x=>x==="save"&&(!school||!save)?null:<Button key={x} type="button" size="sm" variant="outline" onClick={()=>{show("");setMode(x)}}>{labels[x]}</Button>)}</details>
 {!mode&&<span role="status">{status}</span>}
 {mode&&<PanelDialog title={labels[mode]} busy={busy} onClose={()=>{setMode("");show("")}}>
 <div className="space-y-3">{mode==="save"?<strong>{school?.name}</strong>:<input aria-label={labels[mode]} className="sb-field block w-full rounded-control border p-2" value={title} maxLength={160} onChange={e=>edit(e.target.value)}/>}
 {mode==="task"&&<label className="block">{t("Muddat","Due date","Срок")}<input className="sb-field block w-full rounded-control border p-2" type="date" value={date} onChange={e=>when(e.target.value)}/></label>}
 {status&&<p role="status">{status}</p>}
 <Button type="button" disabled={busy||(mode!=="save"&&!title.trim())||(mode==="task"&&!date)} onClick={()=>void confirm()}>{t("Tasdiqlash","Confirm","Подтвердить")}</Button></div></PanelDialog>}
 </div>
}
