"use client";
import {useState} from "react";
import {useLocale} from "next-intl";
import {Button} from "../ui/Button";
import type {performanceReport} from "@/db/performance";
export function QueryPerformance(){
 const [data,setData]=useState<ReturnType<typeof performanceReport>>();
 const [state,set]=useState("idle");
 const locale=useLocale(),t=(u:string,e:string,r:string)=>locale==="uz"?u:locale==="ru"?r:e;
 async function load(){
 set("busy");
 try{const r=await fetch("/api/admin/diagnostics?view=performance",{cache:"no-store"});if(!r.ok)throw Error();setData(await r.json());set("ready")}catch{set("error")}
 }
 return <details className="mb-4 min-w-0 rounded-overlay border border-slate-200 p-4 text-sm dark:border-slate-700" onToggle={e=>{if(e.currentTarget.open&&!data)void load()}}>
 <summary className="cursor-pointer font-semibold">{t("Baza tezligi va xatolar","Query performance and errors","Скорость запросов и ошибки")}</summary>
 <Button className="mt-2" size="sm" variant="outline" disabled={state==="busy"} onClick={()=>void load()}>{t("Yangilash","Refresh","Обновить")}</Button>
 {state==="error"&&<p role="alert">{t("Yuklanmadi","Unavailable","Ошибка")}</p>}
 {data?.pages?.length?<div className="my-3 rounded-control bg-well p-3"><b>{t("Sahifa so‘rovlari · o‘rtacha / eng sekin","Page requests · average / slowest","Запросы · среднее / макс.")}</b>{data.pages.map(p=><div className="flex justify-between gap-2" key={p.name}><span>{p.name} × {p.calls}</span><span>{p.avg} / {p.max} ms · {p.errors} ⚠</span></div>)}</div>:null}
 {data&&<><p className="my-3">{t("Joriy server ishga tushgan vaqt","Worker started","Запуск сервера")} · {new Date(data.since).toLocaleString(locale)}</p>
 <div className="grid grid-cols-3 gap-2">{[t("So‘rovlar","Calls","Запросы"),"≥ 500 ms",t("Xatolar","Errors","Ошибки")].map((x,i)=><p key={x} className="rounded-surface bg-indigo-50 p-3 dark:bg-indigo-950">{x}<b className="block text-lg">{[data.calls,data.slow,data.errors][i]}</b></p>)}</div>
 <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs tabular-nums"><thead><tr>{["ID","Σ","Avg ms","Max ms","≥500 ms",t("Xatolar","Errors","Ошибки")].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>
 {data.rows.map(row=><tr className="border-t border-slate-200 dark:border-slate-700" key={row.key}>{[row.operation+" · "+row.key,row.calls,row.avg,row.max,row.slow,row.errors].map((x,i)=><td className="p-2" key={i}>{x}</td>)}</tr>)}
 </tbody></table></div></>}
 </details>
}
