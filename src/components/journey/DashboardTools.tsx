"use client";
import {QuickStart} from "../tools/Guidance";
import {useLocale} from "next-intl";
import {useEffect,useState} from "react";
import {lastPlace,recentVisits,type Visit,type Resume} from "@/lib/returnPath";
import Link from "next/link";
import {Settings2, History} from "lucide-react";
import {Button} from "../ui/Button";

export function DashboardTools({owner,go,sections,hidden,change,order,reorder}:{owner:number;go:(tab:string)=>void;sections:string[];hidden:number[];change:(list:number[])=>void;order:number[];reorder:(list:number[])=>void}){
 const [recent,set]=useState<Visit[]>([]),[last,restore]=useState<Resume|null>(null);
 const locale=useLocale(), t=(u:string,e:string,r:string)=>locale==="uz"?u:locale==="ru"?r:e;
 const key="sb:dashboard:"+owner;
 useEffect(()=>{
  const timer=setTimeout(()=>{
   set(recentVisits(owner));restore(lastPlace(owner));
   try{const layout=JSON.parse(localStorage.getItem(key+":order")||"null");if(Array.isArray(layout)&&layout.length===3&&[0,1,2].every(i=>layout.includes(i)))reorder(layout)}catch{}
   try{const list=JSON.parse(localStorage.getItem(key)??"[]");if(Array.isArray(list))change(list.filter(Number.isInteger))}catch{}
  },0);
  return ()=>clearTimeout(timer)
 },[owner,key,change,reorder]);
 function move(index:number,direction:number){
   const list=[...order],next=index+direction;
   [list[index],list[next]]=[list[next],list[index]];
   reorder(list);try{localStorage.setItem(key+":order",JSON.stringify(list))}catch{}
 }
 function toggle(i:number){
   const list=hidden.includes(i)?hidden.filter(n=>n!==i):[...hidden,i];
   change(list);try{localStorage.setItem(key,JSON.stringify(list))}catch{}
 }
 return <div className="flex flex-wrap items-start gap-3 text-sm">
 <QuickStart owner={owner}/>
 {last&&<Button size="sm" variant="outline" onClick={()=>go(last.tab)}>
 <History size={16}/>{t("Davom etish","Continue","Продолжить")} · {last.tab.startsWith("study-plan")?t("Reja va testlar","Plan & tests","План и тесты"):last.tab.startsWith("materials")?t("Materiallar","Materials","Материалы"):t("Arizalar","Applications","Заявки")}</Button>}
 {recent.length>0&&<details className="min-w-0"><summary className="cursor-pointer py-2 font-semibold">{t("Yaqinda ko‘rilgan","Recently viewed","Недавно просмотренные")}</summary>
 {recent.map(v=><Link className="block max-w-md break-words py-2 underline" prefetch={false} key={v.kind+v.id} href={"/"+(v.kind==="university"?"universities":"scholarships")+"/"+v.id+"?from=app"}>{v.title}</Link>)}</details>}
 <details className="ml-auto"><summary className="cursor-pointer py-2 font-semibold"><Settings2 className="mr-1 inline" size={16}/>{t("Panelni sozlash","Customize dashboard","Настроить панель")}</summary>
 {order.map((i,j)=><div className="flex items-center gap-2" key={i}><label className="mr-auto block py-2"><input type="checkbox" className="mr-2" checked={!hidden.includes(i)} onChange={()=>toggle(i)}/>{sections[i]}</label>{[-1,1].map(dir=><Button key={dir} type="button" variant="ghost" size="sm" disabled={!order.includes(order[j+dir])} aria-label={(dir===1?t("Pastga","Down","Вниз"):t("Yuqoriga","Up","Вверх"))+" · "+sections[i]} onClick={()=>move(j,dir)}>{dir===1?"↓":"↑"}</Button>)}</div>)}</details></div>
}
