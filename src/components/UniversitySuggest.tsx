"use client";
import {Button} from "./ui/Button";
import {useEffect,useId,useState} from "react";
import {useLocale} from "next-intl";
export type SchoolHit={id:number;name:string;site?:string;country:string;correction?:boolean};
export function SchoolMark({name,site}:{name:string;site?:string}){
 const [bad,setBad]=useState("");
 let icon="";
 try{const url=new URL(site||"");if(/^https?:$/.test(url.protocol)&&/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname))icon="https://"+url.hostname+"/favicon.ico"}catch{}
 return <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-control bg-indigo-50 text-xs font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
 {icon&&bad!==icon?
 // eslint-disable-next-line @next/next/no-img-element
 <img referrerPolicy="no-referrer" alt="" src={icon} width={22} height={22} onError={()=>setBad(icon)}/>:name.split(" ").slice(0,2).map(s=>s[0]).join("").toUpperCase()}</span>
}
export function UniversitySuggest({value,change,open,label,style,initial="",matches}:{matches?:{key:string;rows:SchoolHit[]};value?:string;change?:(s:string,immediate?:boolean)=>void;open?:(id:number)=>void;label:string;style:string;initial?:string}){
 const [input,set]=useState(initial),[focus,show]=useState(false),[index,pick]=useState(-1);
 const [hits,update]=useState<{key:string;rows:SchoolHit[]}>(),id=useId(),locale=useLocale();
 const query=(value??input).trim();
 const source=open?matches:hits;
 const rows=focus&&source?.key===query?source.rows:[];
 const name=locale==="uz"?"Buni nazarda tutdingizmi?":locale==="ru"?"Возможно, вы имели в виду":"Did you mean";
 useEffect(()=>{
  if(open||!focus||query.length<2)return;
  const c=new AbortController();
  const timer=setTimeout(()=>{void fetch("/api/universities?view=suggest&term="+encodeURIComponent(query),{signal:c.signal}).then(r=>r.ok?r.json():null).then(data=>{
    if(!c.signal.aborted && Array.isArray(data?.suggestions))update({key:query,rows:data.suggestions});
  }).catch(()=>{})},190);
  return ()=>{clearTimeout(timer);c.abort()};
 },[focus,query,open]);
 function choose(row:SchoolHit){show(false);if(open)open(row.id);else location.assign("/universities/"+row.id)}
 return <div className="relative" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))show(false)}}>
 <input name="search" type={open?"text":"search"} aria-autocomplete="list" aria-haspopup="listbox" aria-controls={id} aria-activedescendant={rows[index]?id+"-"+index:undefined} autoComplete="off" maxLength={120} className={style} value={value??input} placeholder={label} aria-label={label} data-scholly-help="searchUniversity" enterKeyHint="search"
 onFocus={()=>show(true)} onChange={e=>{pick(-1);show(true);set(e.target.value);change?.(e.target.value)}}
 onKeyDown={e=>{
 if(e.nativeEvent.isComposing)return;
 if(e.key==="Escape"){show(false);pick(-1)}
 if(rows.length&&["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();pick((index+(e.key==="ArrowDown"?1:-1)+rows.length)%rows.length)}
 if(e.key==="Enter"){if(rows[index]){e.preventDefault();choose(rows[index])}else{show(false);change?.(query,true)}}
 }}/>
 <div id={id} role="listbox" aria-label={label} hidden={!rows.length} className="absolute left-0 top-full z-40 mt-1 max-h-80 w-full min-w-[min(20rem,78vw)] overflow-auto rounded-surface border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-surface">
 {rows.map((r,i)=><Button variant="unstyled" type="button" key={r.id} id={id+"-"+i} role="option" aria-selected={index===i} onMouseDown={e=>e.preventDefault()} onClick={()=>choose(r)} className="flex min-h-12 w-full items-center gap-3 rounded-control p-2 text-left text-sm hover:bg-indigo-50 aria-selected:bg-indigo-50 dark:hover:bg-indigo-950 dark:aria-selected:bg-indigo-950">
 <SchoolMark name={r.name} site={r.site}/><span className="min-w-0 break-words">{r.correction&&<small className="block">{name}</small>}<b>{r.name} · <small>{r.country}</small></b></span></Button>)}
 </div></div>
}