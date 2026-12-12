"use client";
import {Replay} from "./Replay";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Mic, Send, Square, Volume2, AudioLines } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { WhiteSpeakingOrb } from "./WhiteSpeakingOrb";
import { SpeakingRoom } from "./SpeakingRoom";
import { activities, allowsPersona, languageFor, scriptedPractice, styleFor, type Activity } from "@/lib/speakingPractice";
import { speakerProfiles, type SpeakerStyle } from "@/lib/daily-speaking";
import { VISA_COUNTRIES, type VisaMessage } from "@/lib/visa-interview";

type Recognition = { lang: string; start(): void; stop(): void; abort(): void; onend():void; onerror():void;
  onresult(event: { results:{0:{0:{transcript:string}}} }):void };
const field = "sb-field mt-1 min-h-11 w-full rounded-control border px-3 py-2";

export default function SpeakingPractice() {
  const locale = useLocale();
  const t = (uz:string,en:string,ru:string) => locale==="uz" ? uz : locale==="ru" ? ru : en;
  const [mode,setMode] = useState<Activity>("daily");
  const [destination,setDestination] = useState("US");
  const [pace,setPace]=useState(1);
  const [challenge,setChallenge]=useState("normal");
  const [persona,setPersona] = useState<SpeakerStyle>("calm");
  const [turns,setTurns] = useState<VisaMessage[]>([]);
  const [draft,setDraft] = useState("");
  const [feedback,setFeedback] = useState<string | null>(null);
  const [source,setSource] = useState<"script"|"ai"|"unavailable">("script");
  const [busy,setBusy] = useState(false);
  const [speaking,setSpeaking] = useState(false);
  const [listening,setListening] = useState(false);
  const [micError,setMicError] = useState(false);
  const mic=useRef<Recognition|null>(null);
  const request=useRef<AbortController|null>(null);
  const feed=useRef<HTMLDivElement>(null);
  const country=VISA_COUNTRIES.find(c=>c.code===destination) ?? VISA_COUNTRIES[0];
  const language=languageFor(mode,country);
  const style=styleFor(mode,persona);
  const titles = {
    daily:t("Kundalik suhbat","Daily conversation","Бытовой разговор"),
    part1:"IELTS · Part 1",part2:"IELTS · Part 2",part3:"IELTS · Part 3",
    teacher:t("Ingliz tili o‘qituvchisi","English teacher","Учитель английского"),
    admission:t("Universitet intervyusi","Admissions interview","Интервью в вуз"),
    free:t("Erkin mavzu","Free conversation","Свободная тема"),
  };
  useEffect(()=>()=>{ request.current?.abort(); mic.current?.abort(); window.speechSynthesis?.cancel(); },[]);
  useEffect(()=>{ if(feed.current) feed.current.scrollTop=feed.current.scrollHeight; },[turns,busy]);
  function exit() {
    request.current?.abort(); request.current=null;
    const active=mic.current; mic.current=null; active?.abort(); window.speechSynthesis?.cancel();
    setSpeaking(false); setFeedback(null); setTurns([]); setBusy(false); setListening(false); setMicError(false); setDraft(""); setSource("script");
  }
  function speak(text:string) {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const speech=new SpeechSynthesisUtterance(text);
    speech.lang=language.locale; speech.rate=speakerProfiles[style].rate*pace; speech.pitch=speakerProfiles[style].pitch;
    speech.onstart=()=>setSpeaking(true);
    speech.onend=speech.onerror=()=>setSpeaking(false);
    window.speechSynthesis.speak(speech);
  }
  function record() {
    if (mic.current) { mic.current.stop(); return; }
    window.speechSynthesis?.cancel();
    const host=window as unknown as { SpeechRecognition?: new()=>Recognition; webkitSpeechRecognition?: new()=>Recognition };
    const Recognizer=host.SpeechRecognition ?? host.webkitSpeechRecognition;
    if (!Recognizer) { setMicError(true); return; }
    const engine=new Recognizer(); mic.current=engine; engine.lang=language.locale;
    engine.onresult=e=>{ if(mic.current===engine) setDraft(old=>(old+" "+e.results[0][0].transcript).trim().slice(0,2000)); };
    engine.onend=()=>{if(mic.current===engine){mic.current=null;setListening(false);}};
    engine.onerror=()=>{if(mic.current===engine){setMicError(true);engine.onend();}};
    try { setMicError(false); setListening(true); engine.start(); } catch {engine.onerror();}
  }
  async function respond(review:boolean) {
    if (request.current || listening || (!review && !draft.trim())) return;
    window.speechSynthesis?.cancel();
    const history:VisaMessage[]=review ? turns : [...turns,{role:"user",text:draft.trim()}];
    setBusy(true); setDraft(""); setTurns(history);
    const controller=new AbortController();request.current=controller;
    let reply="", ai=false, failed=false;
    const timer=setTimeout(()=>controller.abort(),15000);
    try {
      const res=await fetch("/api/visa/chat",{method:"POST",signal:controller.signal,headers:{"Content-Type":"application/json"},
        body:JSON.stringify({countryCode:country.code,practice:mode,challenge,persona:style,review,locale,messages:history.slice(-48)})});
      if(!res.ok) throw new Error("Unavailable");
      const data=await res.json();reply=data.reply;ai=!!data.aiUsed;
    } catch {failed=true;} finally {clearTimeout(timer);}
    if (request.current!==controller) return;
    request.current=null;setBusy(false);setSource(failed?"unavailable":ai?"ai":"script");
    if(review){setFeedback(reply||"");return;}
    const text=reply||scriptedPractice(mode,country,style,history);
    setTurns([...history,{role:"officer",text}]);speak(text);
  }
  const own=turns.filter(x=>x.role==="user");
  const last=turns.filter(x=>x.role==="officer").at(-1)?.text;
  return <section className="space-y-4 rounded-overlay border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-surface">
    <div className="flex flex-wrap gap-2">
      {activities.map(id=><Button type="button" key={id} aria-pressed={id===mode} variant={id===mode?"primary":"outline"} onClick={()=>setMode(id)}>{titles[id]}</Button>)}
    </div>
    <div className="grid items-end gap-3 sm:grid-cols-3">
      {mode.startsWith("part")||mode==="teacher"?<strong>English · UK</strong>:<label>{t("Davlat va til","Country and language","Страна и язык")}
        <select className={field} value={destination} onChange={e=>setDestination(e.target.value)}>
          {VISA_COUNTRIES.map(c=><option key={c.code} value={c.code}>{c.flag} {c.name} · {c.language}</option>)}
        </select>
      </label>}
      {allowsPersona(mode)&&<label>{t("Suhbatdosh","Personality","Характер")}
        <select className={field} value={persona} onChange={e=>setPersona(e.target.value as SpeakerStyle)}>
          <option value="calm">{t("Xotirjam","Patient","Спокойный")}</option>
          <option value="fast">{t("Serharakat","Energetic","Энергичный")}</option>
          <option value="irritated">{t("Jahldor · qo‘pol iboralar","Irritated · mild swearing","Сердитый · брань")}</option>
        </select>
      </label>}
      <label>{t("Ovoz tezligi","Voice speed","Темп")} · {pace}×<input className="block w-full" type="range" min="0.7" max="1.3" step="0.1" value={pace} onChange={e=>setPace(+e.target.value)}/></label>
      <label>{t("AI savoli","AI difficulty","Сложность ИИ")}<select className={field} value={challenge} onChange={e=>setChallenge(e.target.value)}>
        <option value="basic">A1–A2</option><option value="normal">B1–B2</option><option value="advanced">C1–C2</option></select></label>
      <Button type="button" onClick={()=>{const text=scriptedPractice(mode,country,style,[]);setTurns([{role:"officer",text}]);speak(text);}}><AudioLines size={18}/>{t("Mashqni boshlash","Start practice","Начать практику")}</Button>
    </div>
    <SpeakingRoom open={!!turns.length} title={titles[mode]+" · "+language.language} onExit={exit} exitLabel={t("Mashqlarga qaytish","Back to practice","К упражнениям")}>
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="flex flex-wrap items-center gap-3 rounded-overlay bg-indigo-50 px-4 py-2 dark:bg-indigo-950">
          <div className="w-16 shrink-0"><WhiteSpeakingOrb preview speaking={speaking} mouthOpen={speaking?0.6:0}/></div>
          <div className="min-w-0 flex-1">
          <div className="font-semibold text-indigo-800 dark:text-indigo-200">
            {listening?t("Tinglayapman…","Listening…","Слушаю…"):speaking?t("Gapiryapman…","Speaking…","Говорю…"):busy?t("Kuting…","One moment…","Подождите…"):feedback===null?t("Sizning navbatingiz","Your turn","Ваш ход"):t("Mashq tugadi","Practice complete","Готово")}
          </div>
          <span className="text-xs">{source==="ai"?"AI":source==="script"?t("Tayyor savol","Scripted prompt","Готовый вопрос"):t("Aloqa uzildi · tayyor savol","Offline · scripted prompt","Нет связи · готовый вопрос")}</span>
          </div>
          <span>{t("Javoblar","Answers","Ответы")} · {own.length}</span>
        </div>
        {!!turns.length&&<Replay finished={feedback!==null}/>}
        <div className="max-h-[42dvh] space-y-3 overflow-y-auto rounded-overlay bg-slate-100 p-4 dark:bg-slate-900" role="log" ref={feed}>
          {turns.map((m,i)=><p key={i} className={"w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-surface p-3 text-base "+(m.role==="user"?"ml-auto bg-indigo-600 text-white":"bg-white dark:bg-slate-800")}>{m.text}</p>)}
          {busy&&<p role="status">{t("Kuting…","One moment…","Подождите…")}</p>}
        </div>
        {feedback!==null ? <section className="rounded-overlay border border-slate-200 p-4 dark:border-slate-700">
          <h3 className="text-lg font-bold">{t("Tahlil","Feedback","Разбор")}</h3>
          <p className="whitespace-pre-line">{feedback||t("AI tahlili mavjud emas. Javoblaringizni yuqorida tekshirishingiz mumkin.","AI feedback unavailable. Review your replies above.","Разбор ИИ недоступен. Проверьте ответы выше.")}</p>
        </section> : <>
          <textarea rows={3} maxLength={2000} aria-label={t("Javob","Answer","Ответ")} value={draft} onChange={e=>setDraft(e.target.value)} className={field} disabled={busy}
            placeholder={t("Gapiring yoki yozing…","Speak or type…","Говорите или напишите…")}/>
          {micError&&<p role="alert">{t("Mikrofonni tekshiring yoki javobni yozing.","Check your microphone or type instead.","Проверьте микрофон или напишите ответ.")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy} variant="outline" onClick={record}>{listening?<Square size={16}/>:<Mic size={16}/>}{listening?t("To‘xtatish","Stop","Стоп"):t("Gapirish","Speak","Говорить")}</Button>
            <Button type="button" variant="outline" disabled={!last||listening||busy} onClick={()=>last&&speak(last)}><Volume2 size={16}/>{t("Tinglash","Replay","Повтор")}</Button>
            <Button type="button" disabled={busy||listening||!draft.trim()} onClick={()=>void respond(false)}><Send size={16}/>{t("Yuborish","Send","Отправить")}</Button>
            <Button type="button" variant="ghost" disabled={!own.length||busy||listening||!!draft.trim()} onClick={()=>void respond(true)}>{t("Yakunlash va tahlil","Finish and review","Завершить и разобрать")}</Button>
          </div>
        </>}
      </div>
    </SpeakingRoom>
  </section>;
}
