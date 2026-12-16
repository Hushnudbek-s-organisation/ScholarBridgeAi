"use client";
import {Replay} from "./Replay";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Mic, Send, Square, Volume2, AudioLines, ArrowRight, ChevronRight, MessageSquareText, BookOpen, Clock, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { WhiteSpeakingOrb } from "./WhiteSpeakingOrb";
import { SpeakingRoom } from "./SpeakingRoom";
import { allowsPersona, languageFor, scriptedPractice, styleFor, type Activity } from "@/lib/speakingPractice";
import { speakerProfiles, type SpeakerStyle } from "@/lib/daily-speaking";
import { VISA_COUNTRIES, type VisaMessage } from "@/lib/visa-interview";

type Recognition = {onspeechstart?:()=>void;onspeechend?:()=>void; lang: string; start(): void; stop(): void; abort(): void; onend():void; onerror():void;
  onresult(event: { results:{0:{0:{transcript:string}}} }):void };
const field = "sb-field mt-1 min-h-11 w-full rounded-control border px-3 py-2";

export default function SpeakingPractice({visa, onDocuments}: {visa: React.ReactNode; onDocuments?: () => void}) {
  const [visaMode, setVisaMode] = useState(true);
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
  const [reference,modelText]=useState("");
  const [stats,showStats]=useState<{words:string[];wpm:number;gaps:number;repeats:string[];lang:string}>();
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
  const playback=useRef<AbortController|null>(null);
  const [voice,setVoice]=useState<"gemini"|"browser"|"silent"|null>(null);
  function stopSpeech(){
    playback.current?.abort();playback.current=null;
    window.speechSynthesis?.cancel();setSpeaking(false);
  }
  useEffect(()=>()=>{ request.current?.abort(); mic.current?.abort();playback.current?.abort();window.speechSynthesis?.cancel(); },[]);
  useEffect(()=>{ if(feed.current) feed.current.scrollTop=feed.current.scrollHeight; },[turns,busy]);
  function exit() {
    request.current?.abort(); request.current=null;
    const active=mic.current; mic.current=null; active?.abort(); stopSpeech();setVoice(null);
    showStats(undefined);modelText("");setSpeaking(false); setFeedback(null); setTurns([]); setBusy(false); setListening(false); setMicError(false); setDraft(""); setSource("script");
  }
  async function speak(text:string) {
    stopSpeech();
    const controller=new AbortController();playback.current=controller;
    const active=()=>playback.current===controller;
    try{
      const res=await fetch("/api/visa/tts",{method:"POST",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8500)]),
        headers:{"Content-Type":"application/json"},body:JSON.stringify({text,style,language:language.locale,gender:"female",gemini:true,practice:true})});
      if(res.ok&&res.headers.get("x-tts-provider")==="google"){
        const blob=await res.blob();if(!active())return;
        const audio=new Audio(), url=URL.createObjectURL(blob);
        const cleanup=()=>{audio.pause();URL.revokeObjectURL(url);if(active())setSpeaking(false)};
        controller.signal.addEventListener("abort",cleanup,{once:true});audio.onended=cleanup;
        audio.onerror=()=>{cleanup();if(active())setVoice("silent")};
        audio.src=url;audio.playbackRate=pace;
        try{await audio.play()}catch{cleanup();throw Error("Playback unavailable")}
        if(active()){setVoice("gemini");setSpeaking(true)}return;
      }
    }catch{/* Device speech remains available without a Google connection. */}
    if(!active())return;
    if (!window.speechSynthesis){setVoice("silent");return}
    setVoice("browser");
    const speech=new SpeechSynthesisUtterance(text);
    speech.lang=language.locale; speech.rate=speakerProfiles[style].rate*pace; speech.pitch=speakerProfiles[style].pitch;
    speech.onstart=()=>{if(active())setSpeaking(true)};
    speech.onend=speech.onerror=()=>{if(active())setSpeaking(false)};
    window.speechSynthesis.speak(speech);
  }
  function record() {
    if (mic.current) { mic.current.stop(); return; }
    stopSpeech();
    const host=window as unknown as { SpeechRecognition?: new()=>Recognition; webkitSpeechRecognition?: new()=>Recognition };
    const Recognizer=host.SpeechRecognition ?? host.webkitSpeechRecognition;
    if (!Recognizer) { setMicError(true); return; }
    const engine=new Recognizer(); mic.current=engine; engine.lang=language.locale;
    let start=performance.now(),end=0,gaps=0,started=false;
    engine.onspeechstart=()=>{const now=performance.now();if(!started){start=now;started=true}else if(end&&now-end>=650)gaps++;end=0};
    engine.onspeechend=()=>{end=performance.now()};
    engine.onresult=e=>{if(mic.current!==engine)return;
     const text=e.results[0][0].transcript;
     const words=text.toLowerCase().match(/[\p{L}\p{N}’']+/gu)??[];
     const elapsed=(end||performance.now())-start;
     const repeats=[...new Set(words.filter((word,i)=>i&&words[i-1]===word))];
     if(words.length&&elapsed>0)showStats({words,wpm:Math.round(words.length*60000/elapsed),gaps,repeats,lang:engine.lang});
     setDraft(old=>(old+" "+text).trim().slice(0,2000));
    };
    engine.onend=()=>{if(mic.current===engine){mic.current=null;setListening(false);}};
    engine.onerror=()=>{if(mic.current===engine){setMicError(true);engine.onend();}};
    try { setMicError(false); setListening(true); engine.start(); } catch {engine.onerror();}
  }
  async function respond(review:boolean) {
    if (request.current || listening || (!review && !draft.trim())) return;
    stopSpeech();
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
  const options = [
    ["visa", Send], ["daily", MessageSquareText], ["part1", BookOpen], ["part2", Clock],
    ["part3", MessageSquareText], ["admission", GraduationCap], ["teacher", BookOpen], ["free", Mic],
  ] as const;
  const heading = t("Mashq turi", "Practice type", "Тип практики");
  return <>
    {onDocuments && <Button variant="unstyled" type="button" onClick={onDocuments} className="sb-practice-docs">
      {t("Viza hujjatlari", "Visa documents", "Документы на визу")} <ArrowRight size={16}/>
    </Button>}
    <div className="sb-practice">
      <aside className="sb-practice-menu" aria-label={heading}>
        <h2>{heading}</h2>
        <div>{options.map(([id, Icon]) => (
          <Button type="button" variant="unstyled" key={id} aria-pressed={visaMode ? id === "visa" : id === mode}
            onClick={() => {
              setVisaMode(id === "visa");
              if (id !== "visa") setMode(id);
            }}>
            <span><Icon size={17} aria-hidden /></span>
            {id === "visa" ? t("Viza suhbati","Visa interview","Визовое интервью") : titles[id]}
            <ChevronRight className="ml-auto opacity-60" size={16} aria-hidden />
          </Button>
        ))}</div>
      </aside>
      <div className="min-w-0">
      {visaMode ? visa : <section className="sb-practice-options space-y-4 text-sm">
        <div className="flex items-center gap-3">
          <span className="sb-speech-photo" aria-hidden />
          <h2>{titles[mode]}</h2>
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
          <div className="w-28 shrink-0 sm:w-44"><WhiteSpeakingOrb synthetic temperament={style} listening={listening} thinking={busy} speaking={speaking} mouthOpen={speaking?0.6:0}/></div>
          <div className="min-w-0 flex-1">
            {voice&&<small className="opacity-80">{voice==="gemini"?"Gemini TTS":voice==="browser"?t("Qurilma ovozi","Device voice","Голос устройства"):t("Ovoz mavjud emas","Audio unavailable","Нет звука")}</small>}
          <div className="font-semibold text-indigo-800 dark:text-indigo-200">
            {listening?t("Tinglayapman…","Listening…","Слушаю…"):speaking?t("Gapiryapman…","Speaking…","Говорю…"):busy?t("Kuting…","One moment…","Подождите…"):feedback===null?t("Sizning navbatingiz","Your turn","Ваш ход"):t("Mashq tugadi","Practice complete","Готово")}
          </div>
          <span className="text-xs">{source==="ai"?"AI":source==="script"?t("Tayyor savol","Scripted prompt","Готовый вопрос"):t("Aloqa uzildi · tayyor savol","Offline · scripted prompt","Нет связи · готовый вопрос")}</span>
          </div>
          <span className="text-sm font-semibold">{t("Javoblar","Answers","Ответы")} · {own.length}</span>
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
          <details className="my-2 text-sm"><summary className="cursor-pointer">{t("Talaffuzni mashq qilish","Pronunciation practice","Тренировка произношения")}</summary>
            <input className={field} placeholder={t("Iborani yozing va mikrofonga o‘qing","Type a phrase and read it into the mic","Введите фразу и прочитайте в микрофон")} value={reference} onChange={e=>modelText(e.target.value)} maxLength={200}/>
            {reference.trim()&&<Button size="sm" variant="outline" type="button" onClick={()=>void speak(reference)}>{t("Tinglash","Listen","Послушать")}</Button>}
            {stats&&reference.trim()&&<p>{t("Ovozdan aniqlanmagan so‘zlar. Mikrofon ham xato qilishi mumkin.","Words not recognized. Microphone errors are possible.","Нераспознанные слова. Возможны ошибки микрофона.")} · {reference.toLowerCase().match(/[\p{L}\p{N}’']+/gu)?.filter(word=>!stats.words.includes(word)).join(", ")||"—"}</p>}
          </details>
          {stats&&stats.lang===language.locale&&<details className="my-2 text-sm"><summary className="cursor-pointer">{t("Oxirgi ovozli javob","Last voice answer","Последний голосовой ответ")} · ≈ {stats.wpm} WPM</summary>
          <p>{t("Aniqlangan pauzalar","Detected pauses","Замеченные паузы")} ≥ 0.65s · {stats.gaps} · {t("Ketma-ket takror","Repeated words","Повтор подряд")} · {stats.repeats.join(", ")||"—"}</p>
          <p>{t("Talaffuz mashqi uchun so‘zni bosing. Bu baho emas.","Tap a word to hear it for pronunciation practice. No pronunciation score.","Нажмите слово для образца произношения. Без оценки.")}</p>
          <div className="flex flex-wrap gap-1">{[...new Set(stats.words)].slice(0,40).map(word=><Button variant="outline" size="sm" type="button" key={word} onClick={()=>void speak(word)}>{word}</Button>)}</div></details>}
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
      </section>}
      </div>
    </div>
  </>;
}
