"use client";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { Button } from "./ui/Button";
import type { JourneyDashboard } from "./journey/JourneyControlCenter";

export type SchollySave = (kind:"university"|"scholarship", id:number) => Promise<boolean>;
export function SchollyChoices({ profileId, kind, close, save }: {
  profileId:number; kind:"university"|"scholarship"; close:()=>void; save?:SchollySave;
}) {
  const locale=useLocale();
  const t=(uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
  const [items,setItems]=useState<{id:number;title:string;saved:boolean;detail:string}[]>();
  const [error,setError]=useState(false);
  const [busy,setBusy]=useState<number>();
  useEffect(()=>{
    const controller=new AbortController();
    void fetch("/api/dashboard?profileId="+profileId,{cache:"no-store",signal:controller.signal})
      .then(async r=>{
        if(!r.ok) throw new Error();
        const {recommended}=await r.json() as JourneyDashboard;
        if(controller.signal.aborted) return;
        setItems(kind==="university" ? recommended.universities.slice(0,3).map(row=>({
          id:row.id,title:row.name,saved:!!row.saved,detail:row.country,
        })) : recommended.scholarships.slice(0,3).map(row=>({
          id:row.id,title:row.title,saved:!!row.saved,detail:row.provider,
        })));
      }).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[profileId,kind]);
  return <section aria-live="polite">
    {error && <p>{t("Ulanishni tekshiring.","Check your connection.","Проверьте соединение.")}</p>}
    {!items && !error && <p>{t("Qidiryapman…","Searching…","Ищу…")}</p>}
    {items?.length===0 && <p>{t("Mos tavsiya topilmadi. Profildagi maqsadlaringizni tekshiring.","No matches yet. Check your profile goals.","Совпадений пока нет. Проверьте цели в профиле.")}</p>}
    {items?.map(row=><div key={row.id} className="mt-2 rounded-control border p-2">
      <Button variant="unstyled" type="button" onClick={()=>{
        close();window.dispatchEvent(new CustomEvent("scholarbridge:focus-record",{detail:{kind,id:row.id,title:row.title}}));
      }}>{row.title} →</Button>
      <small>{row.detail}</small>
      {save && <Button type="button" variant="ghost" size="sm" disabled={busy!==undefined || row.saved} onClick={async()=>{
        setBusy(row.id); setError(false);
        try {
          if(!(await save(kind,row.id))) throw new Error();
          setItems(current=>current?.map(r=>r.id===row.id?{...r,saved:true}:r));
        } catch {setError(true);} finally {setBusy(undefined);}
      }}>{row.saved?t("Saqlandi","Saved","Сохранено"):t("Ro‘yxatga saqlash","Save to list","Сохранить")}</Button>}
    </div>)}
  </section>;
}
