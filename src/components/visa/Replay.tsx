"use client";
import {useState,useRef,useEffect} from "react";
import {useLocale} from "next-intl";
import {Button} from "../ui/Button";

export function Replay({finished=false}:{finished?:boolean}){
 const locale=useLocale(),t=(uz:string,en:string,ru:string)=>locale==="uz"?uz:locale==="ru"?ru:en;
 const [status,set]=useState("idle"),[url,link]=useState("");
 const recorder=useRef<MediaRecorder|null>(null),alive=useRef(false),ended=useRef(false);
 useEffect(()=>{
   alive.current=true;
   return ()=>{alive.current=false;const r=recorder.current;if(r){r.onstop=null;r.stream.getTracks().forEach(t=>t.stop())}}
 },[]);
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url)},[url]);
 useEffect(()=>{ended.current=finished;if(finished&&recorder.current?.state==="recording")recorder.current.stop()},[finished]);
 async function start(){
   set("waiting");
   let stream:MediaStream|undefined;
   try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(!alive.current||ended.current){stream.getTracks().forEach(x=>x.stop());if(alive.current)set("idle");return}
    const r=new MediaRecorder(stream),parts:Blob[]=[];
    r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
    r.onstop=()=>{
      r.stream.getTracks().forEach(x=>x.stop());recorder.current=null;
      if(!alive.current)return;
      if(!parts.length){set("failed");return}
      link(URL.createObjectURL(new Blob(parts,{type:r.mimeType})));set("idle");
    };
    r.start(1000);recorder.current=r;set("recording");
   }catch{stream?.getTracks().forEach(x=>x.stop());set("failed")}
 }
 if(finished && !url && status!=="failed")return null;
 return <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-surface border border-slate-200 p-2 text-xs dark:border-slate-700">
 {!finished&&!url&&<><Button type="button" variant="outline" size="sm" disabled={status==="waiting"} onClick={()=>status==="recording"?recorder.current?.stop():void start()}>
 {status==="recording"?t("● Yozishni tugatish","● Stop recording","● Остановить"):t("Mikrofonimni yozishga roziman","Record my microphone","Записать мой голос")}</Button>
 <span>{t("Faqat shu qurilmada, chiqquncha","Local until you exit","На устройстве до выхода")}</span></>}
 {url&&<><audio className="h-10 max-w-full" controls src={url}/><a className="underline" href={url} download="speaking">{t("Yuklab olish","Save","Скачать")}</a><Button type="button" size="sm" variant="ghost" onClick={()=>link("")}>{t("O‘chirish","Delete","Удалить")}</Button></>}
 {status==="failed"&&<span role="alert">{t("Yozib bo‘lmadi","Recording unavailable","Запись недоступна")}</span>}
 </div>
}
