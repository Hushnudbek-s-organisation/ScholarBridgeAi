"use client";

import { displayDate } from "@/i18n/displayDate";
import {PanelDialog} from "./ui/PanelDialog";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { BookOpenCheck, ChevronRight, ChartNoAxesColumn, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ExamSession,examKey,resumable,type Session } from "./ExamSession";
import {MockReview} from "./MockReview";
import { practiceKind, practicePercent } from "@/lib/practiceExams";
import type { MockQuestion, MockResult, MockSummary } from "@/lib/practiceExams";

const field = "sb-field min-w-0 w-full rounded-control border px-3 py-2";
const surface = "space-y-4 rounded-overlay border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-surface";

const empty = (): MockQuestion => ({ prompt: "", topic: "", choices: ["", "", "", ""], correct: 0 });
function useCopy() {
  const locale = useLocale();
  return (uz: string, en: string, ru: string) => locale === "uz" ? uz : locale === "ru" ? ru : en;
}
async function api(query = "", body?: unknown, signal?: AbortSignal) {
  const result = await fetch("/api/practice-exams" + query, {
    method: body ? "POST" : "GET", cache: "no-store", signal,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  if (!result.ok) throw new Error("Practice unavailable");
  return result.json();
}

function Results({ rows, owner, scoped = false }: {owner:number; rows: MockResult[]; scoped?: boolean }) {
  const locale = useLocale();
  const t = useCopy();
  const [exam, setExam] = useState("");
  const selected = rows.some(row => row.exam === exam) ? exam : rows[0]?.exam;
  const history = rows.filter(row => row.exam === selected).slice(0, 10);
  if (!history.length) return null;
  const latest = history[0];
  const score = practicePercent;
  const kinds = [...new Set(rows.map(row => row.exam))];
  return <section className="rounded-surface bg-indigo-50 p-4 dark:bg-indigo-950">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="flex items-center gap-2"><ChartNoAxesColumn size={18} />{t("Mashq natijalari","Practice results","Результаты тренировок")}</strong>
      {kinds.length > 1 ? <select className="sb-field max-w-full rounded-control border p-2" aria-label={t("Imtihon","Exam","Экзамен")} value={selected} onChange={e => setExam(e.target.value)}>
        {kinds.map(kind => <option key={kind}>{kind}</option>)}
      </select> : !scoped && <span className="text-sm">{selected}</span>}
    </div>
    <p className="mt-2 break-words font-semibold">{latest.title} · {latest.correct}/{latest.total} · {score(latest)}%</p>
    {history.length === 1 ? <progress max={100} value={score(latest)} aria-label={t("Aniqlik","Accuracy","Точность")} className="sb-practice-meter mt-2 block h-2 w-full text-indigo-600 dark:text-indigo-400"/> : <ol className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {[...history].reverse().map(row => <li key={row.id} className="min-w-14 flex-1 text-center text-sm" title={row.title}>
        <strong>{score(row)}%</strong>
        <svg className="mx-auto h-14 w-8 text-indigo-600 dark:text-indigo-300" viewBox="0 0 32 100" aria-hidden>
          <rect width="32" height="100" rx="7" fill="currentColor" opacity=".12" />
          <rect width="32" y={100-score(row)} height={score(row)} rx="6" fill="currentColor" />
        </svg>
        <time dateTime={row.date}>{displayDate(locale, { month: "short", day: "numeric" }).format(new Date(row.date))}</time>
      </li>)}
    </ol>}
    <p className="mt-2">{latest.missed.length ? t("Takrorlang","Review","Повторите") + " · " + latest.missed.join(", ") : t("Hammasi to‘g‘ri","All correct","Всё верно")}</p>
    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t("Mashq foizi rasmiy ballni almashtirmaydi.","Practice accuracy is separate from official scores.","Процент верных ответов не заменяет официальный балл.")}</p>
    <MockReview owner={owner} key={latest.id} history={history}/>
  </section>;
}

function QuestionBank({exam,add}:{exam:string;add:(q:MockQuestion[])=>void}){
 const t=useCopy(),[n,N]=useState(10),[level,L]=useState(0),[section,S]=useState(""),[message,M]=useState("");
 async function build(){try{
 const {questions}:{questions:MockQuestion[]}=await api("?admin=1&bank=1&exam="+encodeURIComponent(exam));
 const pool=questions.filter(q=>(!level||q.level===level)&&(!section||q.section?.toLowerCase().includes(section.toLowerCase())));
 if(pool.length<n){M(t("Mos savollar","Matching questions","Подходящие вопросы")+" · "+pool.length);return}
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 add(pool.slice(0,n));M("")
 }catch{M(t("Yuklanmadi","Unavailable","Недоступно"))}}
 return <details><summary className="cursor-pointer font-semibold">{t("Savollar bankidan tuzish","Build from question bank","Собрать из банка вопросов")} · {exam}</summary><div className="my-3 grid gap-2 sm:grid-cols-3">
 <input className={field} placeholder={t("Bo‘lim","Section","Раздел")} value={section} onChange={e=>S(e.target.value)}/>
 <select aria-label={t("Daraja","Level","Уровень")} className={field} value={level} onChange={e=>L(+e.target.value)}><option value="0">{t("Barcha darajalar","Any level","Все уровни")}</option>{[1,2,3].map(l=><option key={l}>{l}</option>)}</select>
 <input className={field} type="number" aria-label={t("Savollar soni","Question count","Количество вопросов")} min={1} max={150} value={n} onChange={e=>N(+e.target.value)}/></div><Button variant="outline" type="button" disabled={!Number.isInteger(n)||n<1||n>150} onClick={build}>{t("Qo‘shish","Append","Добавить")}</Button> {message}</details>
}
function Composer({ save, busy }: { save: (body: unknown) => Promise<boolean>; busy: boolean }) {
  const t = useCopy();
  const [exam, setExam] = useState("SAT");
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState([empty()]);
  const update = (index: number, patch: Partial<MockQuestion>) => setQuestions(rows => rows.map((q,i) => i === index ? { ...q, ...patch } : q));
  return <form className="space-y-3" onSubmit={async e => {
    e.preventDefault();
    if (await save({ action: "create", exam: exam.trim(), title, questions })) {
      setTitle(""); setQuestions([empty()]);
    }
  }}>
    <fieldset className="min-w-0 space-y-3" disabled={busy}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>{t("Imtihon turi","Exam type","Вид экзамена")}<input className={field} list="practice-kinds" value={exam} onChange={e=>setExam(e.target.value)} required maxLength={48} /></label>
        <datalist id="practice-kinds">{["SAT","IELTS","TOEFL","ACT","GRE","Duolingo","TOPIK","AP"].map(x=><option key={x}>{x}</option>)}</datalist>
        <label className="sm:col-span-2">{t("Test nomi","Test title","Название теста")}<input className={field} required value={title} maxLength={130} onChange={e=>setTitle(e.target.value)} /></label>
      </div>
      <QuestionBank exam={exam} add={items=>setQuestions(prev=>[...prev.filter(q=>q.prompt||q.topic||q.choices.some(Boolean)),...items.filter(q=>!prev.some(p=>p.prompt===q.prompt))].slice(0,150))}/>
      {questions.map((q, i) => <fieldset key={i} className="min-w-0 space-y-2 rounded-surface border border-slate-200 p-3 dark:border-slate-700">
        <legend className="font-bold">{t("Savol","Question","Вопрос")} {i+1}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
        <label>{t("Bo‘lim","Section","Раздел")}<input className={field} maxLength={70} value={q.section??""} onChange={e=>update(i,{section:e.target.value})}/></label>
        <label>{t("Daraja","Difficulty","Уровень")}<select className={field} value={q.level??2} onChange={e=>update(i,{level:+e.target.value})}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label>
        <label>{t("Vaqt (soniya)","Time (seconds)","Время (сек)")}<input type="number" required className={field} min={5} max={3600} value={q.seconds??90} onChange={e=>update(i,{seconds:+e.target.value})}/></label>
        </div>
        <label className="block">{t("Izoh (testdan keyin)","Explanation after grading","Пояснение после проверки")}<textarea className={field} maxLength={1500} value={q.explanation??""} onChange={e=>update(i,{explanation:e.target.value})}/></label>
        <label className="block">{t("Mavzu","Topic","Тема")}<input className={field} value={q.topic} required maxLength={80} onChange={e => update(i, { topic:e.target.value })} /></label>
        <label className="block">{t("Matn va savol","Passage and question","Текст и вопрос")}<textarea className={field} rows={3} value={q.prompt} required maxLength={4000} onChange={e=>update(i,{prompt:e.target.value})} /></label>
        <p>{t("To‘g‘ri javobni belgilang","Choose the correct answer","Отметьте правильный ответ")}</p>
        {q.choices.map((choice, j) => <div key={j} className="flex items-center gap-2">
          <label className="flex items-center gap-2">
          <input type="radio" name={"correct-"+i} checked={q.correct === j} onChange={()=>update(i,{correct:j})} />
          {String.fromCharCode(65+j)}</label>
          <input aria-label={t("Variant","Option","Вариант")+" "+String.fromCharCode(65+j)} required maxLength={700} className={field} value={choice} onChange={e=>update(i,{choices:q.choices.map((v,k)=>j===k?e.target.value:v)})} />
        </div>)}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={q.choices.length>=6} onClick={()=>update(i,{choices:[...q.choices,""]})}>+ {t("Variant","Option","Вариант")}</Button>
          <Button type="button" variant="ghost" size="sm" disabled={q.choices.length<=2} onClick={()=>update(i,{choices:q.choices.slice(0,-1),correct:Math.min(q.correct,q.choices.length-2)})}>− {t("Variant","Option","Вариант")}</Button>
          {questions.length>1 && <Button type="button" variant="ghost" size="sm" onClick={()=>setQuestions(questions.filter((_,k)=>i!==k))}><Trash2 size={15}/>{t("Savolni o‘chirish","Remove question","Удалить вопрос")}</Button>}
        </div>
      </fieldset>)}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" type="button" disabled={questions.length>=150} onClick={()=>setQuestions([...questions,empty()])}><Plus size={16}/>{t("Savol qo‘shish","Add question","Добавить вопрос")}</Button>
        <Button type="submit">{t("Qoralama saqlash","Save draft","Сохранить черновик")}</Button>
      </div>
    </fieldset>
  </form>;
}

type Mode = "admin" | "student" | "profile";

export function usePracticeLibrary(mode: Mode = "student") {
  const [data, setData] = useState<{ profileId:number; papers: MockSummary[]; results: MockResult[] }>();
  const [reload, setReload] = useState(0);
  const [error, setError] = useState(false);
  const admin = mode === "admin";
  useEffect(()=>{
    const controller = new AbortController();
    void api(admin ? "?admin=1" : mode === "profile" ? "?history=1" : "", undefined,controller.signal)
      .then(value=>{ if(!controller.signal.aborted) { setData(value); setError(false); } })
      .catch(()=>{ if(!controller.signal.aborted) setError(true); });
    const refresh = () => setReload(value=>value+1);
    if (mode === "profile") window.addEventListener("scholarbridge:practice-result",refresh);
    return ()=>{ controller.abort(); window.removeEventListener("scholarbridge:practice-result",refresh); };
  },[reload,admin,mode]);
  const reset = () => { setError(false); setReload(r=>r+1); };

  function record(result: MockResult) {
    setData(current => current && {
      ...current,
      results: [result, ...current.results.filter(item=>item.id!==result.id)].sort((a,b)=>b.id-a.id).slice(0,100),
    });
  }
  return { mode, admin, data, error, setError, reset, record };
}

export default function PracticeExams({ mode = "student" }: { mode?: Mode }) {
  const library = usePracticeLibrary(mode);
  return <PracticeLibrary library={library}/>;
}

export function PracticeLibrary({ library, planType, planLabel, action }: {
  library: ReturnType<typeof usePracticeLibrary>; planType?: string; planLabel?: string; action?: React.ReactNode;
}) {
  const t = useCopy();
  const [preview,show]=useState<MockQuestion[]>();
  const { mode, admin, data, error, setError, reset } = library;
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState<Session>();
  const [filter, setFilter] = useState("");
  async function save(body: unknown) {
    if(busy) return false;
    setBusy(true); setError(false);
    try {
      const response = await api("",body);
      setRound(undefined); setFilter("");
      if (admin || !response.result) reset();
      else {
        library.record(response.result);
        window.dispatchEvent(new Event("scholarbridge:practice-result"));
      }
      return true;
    } catch { setError(true); return false; } finally { setBusy(false); }
  }
  async function start(paper: MockSummary) {
    setBusy(true); setError(false);
    try {
      const { questions } = await api("?id="+paper.id);
      if(data)setRound({paper,questions,storage:examKey(data.profileId,paper.id)});
    } catch { setError(true); } finally { setBusy(false); }
  }
  const warning = error && <div role="alert" className="flex flex-wrap items-center gap-2">{t("Testni tekshiring yoki qayta urining.","Check the test or try again.","Проверьте тест или повторите попытку.")}<Button type="button" size="sm" variant="outline" onClick={reset}>{t("Yangilash","Refresh","Обновить")}</Button></div>;
  if(mode==="profile") return warning || (data?.results.length ? <Results owner={data.profileId} rows={data.results}/> : null);
  if (round) return <ExamSession session={round} close={()=>{ setRound(undefined);setError(false) }} busy={busy} error={error} save={save}/>;
  const relevant = (exam:string) => !planType || practiceKind(exam) === planType;
  const papers = data?.papers.filter(p=>relevant(p.exam)) ?? [];
  const history = data?.results.filter(row=>relevant(row.exam)) ?? [];
  const kinds = [...new Set(papers.map(p=>p.exam))];
  const visible = filter && kinds.includes(filter) ? papers.filter(p=>p.exam===filter) : papers;
  return <section className={surface}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold"><BookOpenCheck size={20}/>{t("Sinov imtihonlari","Mock exams","Пробные экзамены")}{planLabel && <span className="rounded-control bg-indigo-50 px-2 py-1 text-sm text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">{planLabel}</span>}</h2>
      {action}
    </div>
    {!data && !error && <p role="status">{t("Yuklanmoqda…","Loading…","Загрузка…")}</p>}
    {warning}
    {admin&&preview&&<PanelDialog title={t("Ko‘rib chiqish","Preview","Предпросмотр")} onClose={()=>show(undefined)}>{preview.map((q,i)=><div className="my-3 space-y-2" key={i}><b>{i+1}. {q.prompt}</b>{q.choices.map(choice=><p key={choice}>○ {choice}</p>)}</div>)}</PanelDialog>}
    {admin && <Composer save={save} busy={busy}/>}
    {data && <>
      <Results owner={data.profileId} key={history[0]?.id} rows={history} scoped={!!planType}/>
      {kinds.length>1 && <div className="flex flex-wrap gap-2">
        {["",...kinds].map(kind=><Button variant={filter===kind?"primary":"outline"} type="button" key={kind} size="sm" aria-pressed={filter===kind} onClick={()=>setFilter(kind)}>{kind || t("Barchasi","All","Все")}</Button>)}
      </div>}
      {!papers.length && <p>{t("Hozircha sinov testi e’lon qilinmagan.","No practice tests yet.","Пробных тестов пока нет.")}</p>}
      {visible.map(p=><div className="flex flex-wrap items-center justify-between gap-2 rounded-surface border border-slate-200 p-3 dark:border-slate-700" key={p.id}>
        <div className="min-w-0 break-words"><strong>{p.title}</strong><p>{p.exam} · {p.count} {t("savol",p.count===1?"question":"questions",p.count===1?"вопрос":"вопросов")}</p></div>
        {admin&&<Button variant="outline" size="sm" onClick={()=>api("?admin=1&preview="+p.id).then(r=>show(r.questions)).catch(()=>setError(true))}>{t("Ko‘rish","Preview","Просмотр")}</Button>}
        {admin ? <Button type="button" disabled={busy} variant={p.published?"outline":"primary"} onClick={()=>void save({action:"publish",id:p.id,published:!p.published})}>{p.published?t("Yashirish","Unpublish","Скрыть"):t("E’lon qilish","Publish","Опубликовать")}</Button> :
          <Button type="button" disabled={busy} onClick={()=>void start(p)}>{resumable(data.profileId,p)?t("Davom etish","Resume","Продолжить"):t("Boshlash","Start","Начать")}<ChevronRight size={16}/></Button>}
      </div>)}
    </>}
  </section>;
}
