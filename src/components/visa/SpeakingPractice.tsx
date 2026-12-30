"use client";
import "./speaking.css";
import {Replay} from "./Replay";
import { LongTurnClock, PracticeGuide } from "./PracticeGuide";
import { practiceReviewLabels } from "@/lib/practicePhrases";
import { spokenWords } from "@/lib/spokenWords";
import { useLocale, useTranslations } from "next-intl";
import { countryTranslationKey } from "@/lib/countries";
import { practiceLanguage } from "./practiceLanguages";
import { useEffect, useRef, useState } from "react";
import { Mic, Send, Square, Volume2, AudioLines, ArrowRight, Check, MessageSquareText, BookOpen, Clock, GraduationCap, Globe2, MessageCircle, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { WhiteSpeakingOrb } from "./WhiteSpeakingOrb";
import { SpeakingRoom } from "./SpeakingRoom";
import { allowsPersona, languageFor, scriptedPractice, styleFor, type Activity } from "@/lib/speakingPractice";
import { speakerProfiles, type SpeakerStyle } from "@/lib/daily-speaking";
import { VISA_COUNTRIES, type VisaMessage } from "@/lib/visa-interview";

type QuestionSource = "script" | "ai" | "unavailable";

function FeedbackNotes({ value, locale }: { value: string; locale: string }) {
  const [, ...headings] = practiceReviewLabels[locale === "ru" || locale === "uz" ? locale : "en"];
  return <div className="sb-practice-notes">
    {value.split(/\r?\n/).map((raw, index) => {
      const line = raw.trim().replace(/^#{1,5}\s+/, "").replaceAll("**", "");
      if (!line) return null;
      const heading = headings.find(title => line === title || line.startsWith(title + ":") || line.startsWith(title + " — "));
      if (!heading) return <p key={index} dir="auto">{line}</p>;
      const detail = line.slice(heading.length).replace(/^[: —–]+/, "");
      return <div key={index}>
        <h4>{heading}</h4>
        {detail && <p dir="auto">{detail}</p>}
      </div>;
    })}
  </div>;
}

type Recognition = {onspeechstart?:()=>void;onspeechend?:()=>void; lang: string; start(): void; stop(): void; abort(): void; onend():void; onerror():void;
  onresult(event: { results:{0:{0:{transcript:string}}} }):void };
const field = "sb-field mt-1 min-h-11 w-full rounded-control border px-3 py-2";
type PracticeGroup = "interviews" | "ielts" | "conversation";
type PracticeMode = "visa" | Activity;
const groupModes = {
  interviews: ["visa", "admission"],
  ielts: ["part1", "part2", "part3"],
  conversation: ["daily", "teacher", "free"],
} as const;
const activityIcons = {
  visa: Globe2, admission: GraduationCap, part1: BookOpen, part2: Clock,
  part3: MessageSquareText, daily: MessageCircle, teacher: BookOpen, free: Mic,
};

export default function SpeakingPractice({visa, onDocuments}: {visa: React.ReactNode; onDocuments?: () => void}) {
  const [group, setGroup] = useState<PracticeGroup>("interviews");
  const [choices, setChoices] = useState<Record<PracticeGroup, PracticeMode>>({
    interviews: "visa", ielts: "part1", conversation: "daily",
  });
  const selected = choices[group];
  const visaMode = selected === "visa";
  const mode: Activity = selected === "visa" ? "daily" : selected;
  const locale = useLocale();
  const countries = useTranslations("countryNames");
  const countryLabel = (name: string) => {
    const key = countryTranslationKey(name);
    return key && countries.has(key) ? countries(key) : name;
  };
  const t = (uz:string,en:string,ru:string) => locale==="uz" ? uz : locale==="ru" ? ru : en;
  const [destination,setDestination] = useState("US");
  const [pace,setPace]=useState(1);
  const [challenge,setChallenge]=useState("normal");
  const [persona,setPersona] = useState<SpeakerStyle>("normal");
  const [turns,setTurns] = useState<VisaMessage[]>([]);
  const [draft,setDraft] = useState("");
  const [feedback,setFeedback] = useState<string | null>(null);
  const [source,setSource] = useState<QuestionSource>("script");
  const questionSources = useRef(new WeakMap<VisaMessage, QuestionSource>());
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
    part1:t("IELTS · 1-qism","IELTS · Part 1","IELTS · Часть 1"),
    part2:t("IELTS · 2-qism","IELTS · Part 2","IELTS · Часть 2"),
    part3:t("IELTS · 3-qism","IELTS · Part 3","IELTS · Часть 3"),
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
  function record(startedAt: number) {
    if (mic.current) { mic.current.stop(); return; }
    stopSpeech();
    const host=window as unknown as { SpeechRecognition?: new()=>Recognition; webkitSpeechRecognition?: new()=>Recognition };
    const Recognizer=host.SpeechRecognition ?? host.webkitSpeechRecognition;
    if (!Recognizer) { setMicError(true); return; }
    const engine=new Recognizer(); mic.current=engine; engine.lang=language.locale;
    let start=startedAt,end=0,gaps=0,started=false;
    engine.onspeechstart=()=>{const now=performance.now();if(!started){start=now;started=true}else if(end&&now-end>=650)gaps++;end=0};
    engine.onspeechend=()=>{end=performance.now()};
    engine.onresult=e=>{if(mic.current!==engine)return;
     const text=e.results[0][0].transcript;
     const words=spokenWords(text.toLocaleLowerCase(engine.lang));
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
        body:JSON.stringify({countryCode:country.code,practice:mode,challenge,persona:style,review,locale,messages:history.length > 48 ? [history[0], ...history.slice(-47)] : history})});
      if(!res.ok) throw new Error("Unavailable");
      const data=await res.json();reply=data.reply;ai=!!data.aiUsed;
    } catch {failed=true;} finally {clearTimeout(timer);}
    if (request.current!==controller) return;
    request.current=null;setBusy(false);
    const origin: QuestionSource = failed ? "unavailable" : ai && reply ? "ai" : "script";
    setSource(origin);
    if(review){setFeedback(reply||"");return;}
    const text=reply||scriptedPractice(mode,country,style,history);
    const prompt: VisaMessage = { role: "officer", text };
    questionSources.current.set(prompt, origin);
    setTurns([...history, prompt]);speak(text);
  }
  const own=turns.filter(x=>x.role==="user");
  const last=turns.filter(x=>x.role==="officer").at(-1)?.text;
  const groups = {
    interviews: [GraduationCap, t("Intervyular","Interviews","Интервью"), t("Viza va universitet","Visa and university","Виза и поступление")],
    ielts: [BookOpen, "IELTS", t("Og‘zaki nutq · 1–3-qismlar","Speaking · Parts 1–3","Устная речь · Части 1–3")],
    conversation: [MessageCircle, t("Suhbat","Conversation","Разговор"), t("Kundalik, ustoz va erkin","Daily, teacher and free","Бытовой, учитель и тема")],
  } as const;
  const compactNames = {
    visa: t("Viza","Visa","Виза"), admission: t("Universitet","University","В вуз"),
    part1: t("1-qism","Part 1","Часть 1"), part2: t("2-qism","Part 2","Часть 2"), part3: t("3-qism","Part 3","Часть 3"),
    daily: t("Kundalik","Daily","Бытовой"), teacher: t("Ustoz","Teacher","Учитель"),
    free: t("Erkin","Free","Свободно"),
  };
  const heading = t("Mashq turi", "Practice type", "Тип практики");
  const cues: Record<Activity, string> = {
    daily:t("Oddiy vaziyatlarda suhbatni davom ettiring.","Take turns in a conversation about everyday life.","Поддерживайте разговор в повседневных ситуациях."),
    part1:t("Tanish mavzulardagi savollarga qisqa va aniq javob bering.","Give short, clear answers about familiar topics.","Кратко и понятно отвечайте на вопросы о знакомых темах."),
    part2:t("Bir daqiqa tayyorlaning, so‘ng 1–2 daqiqa gapiring.","Prepare for a minute, then speak for 1–2 minutes.","Подготовьтесь за минуту и говорите 1–2 минуты."),
    part3:t("Fikringizni sabab va misollar bilan tushuntiring.","Support your opinion with reasons and examples.","Обоснуйте своё мнение и приведите примеры."),
    admission:t("Tanlovingiz, loyihalaringiz va maqsadlaringiz haqida gapiring.","Talk about your subject, projects and ambitions.","Расскажите о выборе специальности, проектах и целях."),
    teacher:t("Gaplarni qayta tuzib, yangi iboralarni sinab ko‘ring.","Rephrase your answers and try new expressions.","Переформулируйте ответы и попробуйте новые выражения."),
    free:t("O‘zingiz qiziqqan mavzuni tanlang.","Choose a topic that interests you.","Выберите интересную вам тему."),
  };
  const prompt = !visaMode && !turns.length ? scriptedPractice(mode,country,style,[]) : "";
  const wordCount = (text:string) => spokenWords(text).length;
  const counts = own.slice(-8).map(answer => wordCount(answer.text));
  return <div className="sb-practice-shell">
    <div className="sb-practice">
      <div className="sb-practice-sidebar">
        <aside className="sb-practice-menu" aria-label={heading}>
          <h2>{heading}</h2>
          <div className="sb-practice-groups" role="group" aria-label={heading}>
            {(Object.keys(groups) as PracticeGroup[]).map(id => {
              const [Icon, label, hint] = groups[id];
              return <Button type="button" variant="unstyled" key={id} data-practice-group={id}
                aria-label={label} aria-pressed={group === id} aria-controls="speaking-activities"
                onClick={() => setGroup(id)}>
                <span className="sb-mode-icon"><Icon size={18} aria-hidden /></span>
                <span>{label}<small>{hint}</small></span>
              </Button>;
            })}
          </div>
          <div className="sb-practice-activities" id="speaking-activities" key={group}
            role="group" aria-label={groups[group][1]}>
            {groupModes[group].map(id => {
              const Icon = activityIcons[id];
              const name = id === "visa" ? t("Viza suhbati","Visa interview","Визовое интервью") : titles[id];
              return <Button type="button" variant="unstyled" key={id} data-mode={id} aria-label={name}
                aria-pressed={selected === id} onClick={() => setChoices(prev => ({ ...prev, [group]: id }))}>
                <Icon className="sb-activity-icon" size={15} aria-hidden />
                <span className="sb-mode-label">{name}</span>
                <span className="sb-mode-short">{compactNames[id]}</span>
                {id === selected && <Check className="sb-mode-check" size={15} aria-hidden />}
              </Button>;
            })}
          </div>
        </aside>
        {onDocuments && <Button variant="unstyled" type="button" onClick={onDocuments} className="sb-practice-docs">
          {t("Viza hujjatlari", "Visa documents", "Документы на визу")} <ArrowRight size={15} aria-hidden />
        </Button>}
      </div>
      <div className="min-w-0">
      {visaMode ? visa : <section className="sb-practice-training space-y-4 text-sm">
        <div className="sb-practice-intro" key={mode}>
          <div className="sb-practice-heading">
            <span className="sb-practice-glyph" aria-hidden><AudioLines size={26} /></span>
            <div><h2>{titles[mode]}</h2><p>{cues[mode]}</p></div>
          </div>
          <span className="sb-practice-language">{practiceLanguage(language.language, locale)} · {language.locale.split("-")[1] || language.locale}</span>
        </div>
        <div className="sb-practice-setup">
          <div className="sb-practice-options sb-prompt-preview">
            <h3><MessageSquareText size={18} aria-hidden />{t("Birinchi savol","Opening prompt","Первый вопрос")}</h3>
            <div aria-hidden className="sb-prompt-wave">
              <span className="sb-speech-photo" />
            </div>
            <p dir="auto" lang={language.locale}>{prompt || turns[0]?.text}</p>
            <PracticeGuide mode={mode} language={language.locale} locale={locale} style={style} />
          </div>
          <div className="sb-practice-options sb-session-settings">
            <h3><SlidersHorizontal size={18} aria-hidden />{t("Mashq sozlamalari","Practice settings","Параметры практики")}</h3>
            {!(mode.startsWith("part")||mode==="teacher") && <label>{t("Davlat va til","Country and language","Страна и язык")}
              <select className={field} value={destination} onChange={e=>setDestination(e.target.value)}>
                {VISA_COUNTRIES.map(c=><option key={c.code} value={c.code}>{countryLabel(c.name)} · {practiceLanguage(c.language, locale)}</option>)}
              </select>
            </label>}
            {allowsPersona(mode)&&<label>{t("Suhbatdosh","Personality","Характер")}
              <select className={field} value={persona} onChange={e=>setPersona(e.target.value as SpeakerStyle)}>
                <option value="normal">{t("Odatiy","Natural","Обычный")}</option>
                <option value="calm">{t("Xotirjam","Patient","Спокойный")}</option>
                <option value="fast">{t("Serharakat","Energetic","Энергичный")}</option>
                <option value="irritated">{t("Jahli chiqqan","Frustrated","Раздражённый")}</option>
              </select>
            </label>}
            <label>{t("Savollar darajasi","AI difficulty","Сложность ИИ")}<select className={field} value={challenge} onChange={e=>setChallenge(e.target.value)}>
              <option value="basic">A1–A2</option><option value="normal">B1–B2</option><option value="advanced">C1–C2</option></select></label>
            <label className="sb-pace">{t("Ovoz tezligi","Voice speed","Темп")}<output>{pace.toFixed(1)}×</output>
              <input type="range" min="0.7" max="1.3" step="0.1" value={pace} onChange={e=>setPace(+e.target.value)}/>
            </label>
            <Button type="button" className="sb-practice-start" onClick={()=>{
              setTurns([{role:"officer",text:prompt}]);void speak(prompt);
            }}><AudioLines size={18} aria-hidden />{t("Mashqni boshlash","Start practice","Начать практику")}</Button>
          </div>
        </div>
    <SpeakingRoom open={!!turns.length} title={titles[mode]+" · "+practiceLanguage(language.language, locale)} onExit={exit} exitLabel={t("Mashqlarga qaytish","Back to practice","К упражнениям")}>
      <div className="sb-dialogue mx-auto max-w-3xl space-y-3">
        <div className="sb-speaking-status">
          <div className="sb-dialogue-orb"><WhiteSpeakingOrb synthetic temperament={style} listening={listening} thinking={busy} speaking={speaking} mouthOpen={speaking?0.6:0}/></div>
          <div className="min-w-0 flex-1">
            {voice&&<small className="opacity-80">{voice==="gemini"?t("Gemini ovozi","Gemini voice","Голос Gemini"):voice==="browser"?t("Qurilma ovozi","Device voice","Голос устройства"):t("Ovoz mavjud emas","Audio unavailable","Нет звука")}</small>}
          <div className="font-semibold text-indigo-800 dark:text-indigo-200">
            {listening?t("Tinglayapman…","Listening…","Слушаю…"):speaking?t("Gapiryapman…","Speaking…","Говорю…"):busy?t("Kuting…","One moment…","Подождите…"):feedback===null?t("Sizning navbatingiz","Your turn","Ваш ход"):t("Mashq tugadi","Practice complete","Готово")}
          </div>
          <span className="text-xs">{source==="ai"?t("Sun’iy intellekt","AI","ИИ"):feedback!==null?t("Mustaqil mashq","Self-review","Самопроверка"):source==="script"?t("Tayyor savol","Scripted prompt","Готовый вопрос"):t("Aloqa uzildi · tayyor savol","Offline · scripted prompt","Нет связи · готовый вопрос")}</span>
          </div>
          <div className="sb-answer-summary">
            <b>{t("Javoblar","Answers","Ответы")} · {own.length}</b>
            {counts.length > 0 && <div className="sb-answer-history">
              <span className="sb-answer-bars" aria-hidden>{counts.map((n,i) =>
                <i key={own.length-counts.length+i} style={{ height: Math.max(5, n*100/Math.max(1,...counts)) + "%" }} />
              )}</span>
              <span>{t("Oxirgi javobdagi so‘zlar","Words in last reply","Слов в ответе")} · {counts.at(-1)}</span>
            </div>}
          </div>
        </div>
        {!!turns.length&&<Replay finished={feedback!==null}/>}
        {mode === "part2" && !own.length && feedback === null && <LongTurnClock locale={locale} />}
        <div className="sb-turns" role="log" ref={feed}>
          {turns.map((m,i)=><p key={i} dir="auto" lang={language.locale} className={"w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-surface p-3 text-base "+(m.role==="user"?"ml-auto bg-indigo-600 text-white":"bg-white dark:bg-slate-800")}>{m.text}</p>)}
          {busy&&<p role="status">{t("Kuting…","One moment…","Подождите…")}</p>}
        </div>
        {feedback!==null ? <section className="sb-coach-feedback">
          <h3>{t("Mashq tahlili","Practice review","Разбор упражнения")}</h3>
          {feedback ? <FeedbackNotes value={feedback} locale={locale} /> : <>
            <p>{t("Hozir AI tahlili mavjud emas. Oxirgi javobingizni quyidagi usulda mashq qiling.","AI feedback is unavailable. Practise your last reply with this prompt.","Сейчас разбор ИИ недоступен. Потренируйте последний ответ с этой подсказкой.")}</p>
            <PracticeGuide mode={mode} language={language.locale} locale={locale} style={style} review />
          </>}
          <Button type="button" size="sm" variant="outline" onClick={()=>{
            setDraft(own.at(-1)?.text ?? "");
            const previous = turns.slice(0, turns.lastIndexOf(own.at(-1)!));
            const question = previous.at(-1);
            setTurns(previous);
            setFeedback(null);
            setSource((question && questionSources.current.get(question)) || "script");
            showStats(undefined);
          }}>{t("Oxirgi javobni qayta mashq qilish","Retry last answer","Повторить последний ответ")}</Button>
        </section> : <>
          <textarea dir="auto" lang={language.locale} rows={2} maxLength={2000} onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing && e.key === "Enter") { e.preventDefault(); void respond(false); }
          }} aria-label={t("Javob","Answer","Ответ")} value={draft} onChange={e=>setDraft(e.target.value)} className={field} disabled={busy}
            placeholder={t("Gapiring yoki yozing…","Speak or type…","Говорите или напишите…")}/>
          <details className="my-2 text-sm"><summary className="cursor-pointer">{t("Talaffuzni mashq qilish","Pronunciation practice","Тренировка произношения")}</summary>
            <input className={field} placeholder={t("Iborani yozing va mikrofonga o‘qing","Type a phrase and read it into the mic","Введите фразу и прочитайте в микрофон")} value={reference} onChange={e=>modelText(e.target.value)} maxLength={200}/>
            {reference.trim()&&<Button size="sm" variant="outline" type="button" onClick={()=>void speak(reference)}>{t("Tinglash","Listen","Послушать")}</Button>}
            {stats&&reference.trim()&&<p>{t("Ovozdan aniqlanmagan so‘zlar. Mikrofon ham xato qilishi mumkin.","Words not recognized. Microphone errors are possible.","Нераспознанные слова. Возможны ошибки микрофона.")} · {spokenWords(reference.toLocaleLowerCase(language.locale)).filter(word=>!stats.words.includes(word)).join(", ")||"—"}</p>}
          </details>
          {stats&&stats.lang===language.locale&&<details className="my-2 text-sm"><summary className="cursor-pointer">{t("Oxirgi ovozli javob","Last voice answer","Последний голосовой ответ")} · ≈ {stats.wpm} {t("so‘z/daq","words/min","слов/мин")}</summary>
          <p>{t("Aniqlangan pauzalar","Detected pauses","Замеченные паузы")} ≥ {t("0,65 soniya","0.65 s","0,65 с")} · {stats.gaps} · {t("Ketma-ket takror","Repeated words","Повтор подряд")} · {stats.repeats.join(", ")||"—"}</p>
          <p>{t("Talaffuz mashqi uchun so‘zni bosing. Bu baho emas.","Tap a word to hear it for pronunciation practice. No pronunciation score.","Нажмите слово для образца произношения. Без оценки.")}</p>
          <div className="flex flex-wrap gap-1">{[...new Set(stats.words)].slice(0,40).map(word=><Button variant="outline" size="sm" type="button" key={word} onClick={()=>void speak(word)}>{word}</Button>)}</div></details>}
          {micError&&<p role="alert">{t("Mikrofonni tekshiring yoki javobni yozing.","Check your microphone or type instead.","Проверьте микрофон или напишите ответ.")}</p>}
          <div className="sb-dialogue-controls">
            <Button type="button" disabled={busy} variant="outline" onClick={e => record(e.timeStamp)}>{listening?<Square size={16}/>:<Mic size={16}/>}{listening?t("To‘xtatish","Stop","Стоп"):t("Gapirish","Speak","Говорить")}</Button>
            <Button type="button" variant="outline" disabled={!last||listening||busy} onClick={()=>last&&speak(last)}><Volume2 size={16}/>{t("Tinglash","Replay","Повтор")}</Button>
            <Button type="button" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={busy||listening||!draft.trim()} onClick={()=>void respond(false)}><Send size={16}/>{t("Yuborish","Send","Отправить")}</Button>
            <Button type="button" variant="ghost" disabled={!own.length||busy||listening||!!draft.trim()} onClick={()=>void respond(true)}>{t("Yakunlash va tahlil","Finish and review","Завершить и разобрать")}</Button>
          </div>
        </>}
      </div>
    </SpeakingRoom>
      </section>}
      </div>
    </div>
  </div>;
}
