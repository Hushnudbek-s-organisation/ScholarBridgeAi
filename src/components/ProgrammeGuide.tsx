"use client";
import {explainPageElement} from "@/lib/scholly-page-guide";
import {useData,useText,field,grid,Status} from "./tools/common";
import { textFilter } from "@/lib/searchText";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/config";
import { CatalogueOriginal } from "./SourceLanguageProse";
import { ArrowUpRight, BookOpen, ChevronDown, FileText, Landmark, Search, Wallet } from "lucide-react";
import type { GuideRecord, GuideSection } from "@/lib/programmeGuide";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import style from "./UniversityView.module.css";

const sections = [
  ["curriculum", BookOpen], ["entry", FileText], ["fees", Wallet], ["funding", Landmark],
] as const;

function Source({ url }: { url: string }) {
  const t = useTranslations("university");
  return <a href={url} className={style.source} target="_blank" rel="noopener noreferrer">
    {t("guide.infoLink")} <ArrowUpRight size={14} aria-hidden />
  </a>;
}

function CourseList({ record }: { record: GuideRecord }) {
  const t = useTranslations("university");
  const locale = useLocale() as Locale;
  const [term, setTerm] = useState("");
  const [group, setGroup] = useState("");
  const [limit, setLimit] = useState(8);
  const courses = record.courses ?? [];
  const groups = [...new Set(courses.flatMap(course => course.groups))];
  const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, "");
  const query = normalize(term);
  const match = textFilter(term);
  const matches = courses.filter(course => (!group || course.groups.includes(group))
    && (normalize(course.code ?? "").startsWith(query) || match(course.title) || (!!course.officialTitle && match(course.officialTitle))));

  return <div className={style.courseList}>
    <p>{t("guide.courseHint")}</p>
    {record.text && <p>{record.text}</p>}
    <CatalogueOriginal locale={locale} values={[record.originalScope, record.originalText]} />
    <div className={style.filters}>
      <label className={style.search}>
        <Search size={17} aria-hidden />
        <input type="search" aria-label={t("guide.findCourse")} placeholder={t("guide.findCourse")} value={term}
          onChange={event => { setTerm(event.target.value); setLimit(8); }} />
      </label>
      {groups.length > 0 && <select value={group} aria-label={t("guide.groupLabel")}
        onChange={event => { setGroup(event.target.value); setLimit(8); }}>
        <option value="">{t("guide.group")}</option>
        {groups.map(label => <option key={label} value={label}>{label}</option>)}
      </select>}
    </div>
    <div className={style.between}>
      <span role="status">{matches.length ? t("guide.courseCount", { count: matches.length, total: courses.length }) : t("guide.emptyCourse")}</span>
      <Source url={record.source} />
    </div>
    {matches.length > 0 && <table className={style.courseTable}>
      <thead><tr><th scope="col">{t("guide.courses")}</th><th scope="col">{t("guide.units")}</th></tr></thead>
      <tbody>{matches.slice(0, limit).map(({ code, title, units, source, officialTitle }, i) =>
        <tr key={code + i}><th scope="row">
          <strong>{source ? <a href={source} target="_blank" rel="noopener noreferrer">{code} ↗</a> : code}</strong>
          {title}
          {officialTitle && <small className="block mt-1 font-normal text-ink-body" dir="auto">{officialTitle}</small>}
        </th><td>{units || "—"}</td></tr>)}</tbody>
    </table>}
    {matches.length > limit && <Button type="button" variant="secondary" onClick={() => setLimit(n => n + 20)}>
      {t("guide.seeMore")} (+{Math.min(matches.length - limit, 20)})
    </Button>}
  </div>;
}

function GuideContent({ section, rows }: { section: GuideSection; rows: GuideRecord[] }) {
  const t = useTranslations("university");
  const locale = useLocale() as Locale;
  const tr = useText();
  const unit = (raw: string) => {
    const label = raw.replaceAll("_", " ");
    if (/^units?$/i.test(label)) return tr("birlik", label, "ед.");
    if (/^credits?$/i.test(label)) return tr("kredit", label, "кред.");
    if (/^quarter units?$/i.test(label)) return tr("chorak krediti", label, "четвертных ед.");
    if (/^semester units?$/i.test(label)) return tr("semestr krediti", label, "семестровых ед.");
    return label;
  };
  const years = [...new Set(rows.map(row => row.year).filter(Boolean))];
  const [year, setYear] = useState(() => {
    const main = rows.find(row => row.year && (section === "fees"
      ? row.amount != null && !row.field.endsWith("application_fee")
      : Boolean(row.courses)));
    return main?.year ?? years[0];
  });
  const current = rows.filter(row => !row.year || row.year === year);
  const units = current.filter(row => row.field.endsWith("minimum_units") && row.amount != null);
  const notes = current.filter(row => !row.courses && !units.includes(row));
  const period = (key: string) => {
    switch (key) {
      case "year": case "academic year": return t("exFeeYear");
      case "quarter": return t("guide.quarter");
      case "semester": return t("exFeeSemester");
      case "one_time": case "total": return t("exFeeTotal");
      default: return key;
    }
  };
  return <div className={style.content}>
    {years.length > 0 && <div className={style.between}>
      <strong>{t("guide.year")}</strong>
      {years.length > 1 ? <select aria-label={t("guide.year")} value={year} onChange={event => setYear(event.target.value)}>
        {years.map(value => <option key={value}>{value}</option>)}
      </select> : <span>{year}</span>}
    </div>}
    {units.length > 0 && <>
      <div className={style.units}>{units.map((row, index) => <div key={index}>
        <span>{t(row.field === "program_minimum_units" ? "guide.programUnits" : "guide.degreeUnits")}</span>
        <b>{row.amount} <small>{unit(row.unit)}</small></b>
        {row.text && <p>{row.text}</p>}
        <CatalogueOriginal locale={locale} values={[row.originalScope, row.originalText]} />
        <Source url={row.source} />
      </div>)}</div>
      {units.length > 1 && <p>{t("guide.unitHint")}</p>}
    </>}
    {current.filter(record => record.courses).map((record, index) =>
      <CourseList key={record.year + index} record={record} />)}
    {notes.map((row, index) => <div key={index} className={style.item}>
      {row.estimate && <strong className={style.estimate}>{t("guide.estimate")}</strong>}
      {section === "fees" && row.amount != null && <div className={style.price}>
        {t(row.field.endsWith("application_fee") ? "guide.fee" : "guide.charges")} · {formatMoney(row.amount, row.currency)} {period(row.period)}
      </div>}
      {row.scope && <strong>{row.scope}</strong>}
      {row.text && <p>{row.text}</p>}
      <CatalogueOriginal locale={locale} values={[row.originalScope, row.originalText]} />
      <Source url={row.source} />
    </div>)}
  </div>;
}

export function ProgrammeGuide({ universityId, programId,options=[] }: { options?:{id:number;name:string}[]; universityId: number; programId: number }) {
  const t = useTranslations("university");
  const locale = useLocale();
  const [pin,pinProgram]=useState<{universityId:number;programId:number;name:string}|null>(()=>{try{
    const p=JSON.parse(sessionStorage.getItem("sb:compare-program")||"null");
    return p&&Number.isSafeInteger(p.universityId)&&Number.isSafeInteger(p.programId)&&typeof p.name==="string"?p:null;
  }catch{return null}});
  const [simple,explain]=useState<{key:string;answer:string}>();
  const tr=useText(),[other,compare]=useState(0);
  const [records, setRecords] = useState<GuideRecord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/universities/" + universityId + "/programs/" + programId + "?locale=" + locale, { signal: request.signal })
      .then(async response => {
        if (response.status === 404) return [];
        if (!response.ok) throw new Error("Unable to load programme");
        const result = await response.json();
        return Array.isArray(result.entries) ? result.entries as GuideRecord[] : [];
      })
      .then(rows => { if (!request.signal.aborted) setRecords(rows); })
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [universityId, programId, attempt, locale]);
  if (failed) return <div className={style.between} role="alert">{t("loadFailed")}
    <Button type="button" variant="secondary" onClick={() => { setFailed(false); setAttempt(v => v + 1); }}>{t("exTryAgain")}</Button>
  </div>;
  if (!records) return <p role="status" className={style.quiet}>{t("loading")}</p>;
  if (!records.length) return <p className={style.quiet}>{t("guide.availability")}</p>;
  return <div className={style.guide}>
    {options.length>0&&<Button size="sm" variant="outline" onClick={()=>{
    const next=pin?.programId===programId&&pin.universityId===universityId?null:{universityId,programId,name:options.find(o=>o.id===programId)?.name??""};
    try{sessionStorage.setItem("sb:compare-program",JSON.stringify(next))}catch{}
    compare(0);pinProgram(next)
   }}>{pin?.programId===programId&&pin.universityId===universityId?tr("Taqqoslashdan olish","Unpin program","Открепить"):tr("Boshqa universitet bilan taqqoslash uchun belgilash","Pin to compare across universities","Закрепить для сравнения с другим вузом")}</Button>}
   {(options.length>1||pin&&pin.universityId!==universityId)&&<label>{tr("Fan va kreditlarni taqqoslash","Compare courses and credits","Сравнить курсы и кредиты")}<select className={field} value={other} onChange={e=>compare(+e.target.value)}><option value={0}>—</option>{pin&&pin.universityId!==universityId&&<option value={-1}>★ {pin.name}</option>}{options.filter(o=>o.id!==programId).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
    {other===-1&&pin&&<Compare key={pin.programId + locale} url={"/api/universities/"+pin.universityId+"/programs/"+pin.programId+"?locale="+locale} names={[options.find(o=>o.id===programId)?.name,pin.name]} records={records}/>}
    {other>0&&<Compare key={other + locale} url={"/api/universities/"+universityId+"/programs/"+other+"?locale="+locale} names={[programId,other].map(id=>options.find(o=>o.id===id)?.name)} records={records}/>}
    {sections.map(([section, Icon]) => {
      const rows = records.filter(item => item.section === section);
      if (!rows.length) return null;
      return <details key={section} data-scholly-help={section}>
        <summary><Icon size={18} aria-hidden /> {t("guide." + section)} <ChevronDown size={18} aria-hidden /></summary>
        {(section==="entry"||section==="fees")&&<><Button size="sm" variant="outline" data-scholly-help={section} onClick={e=>explain(simple?.key===section?undefined:{key:section,answer:explainPageElement(e.currentTarget,tr("uz","en","ru") as "uz"|"en"|"ru").answer})}>Scholly · {tr("Sodda tushuntir","Explain simply","Объясни проще")}</Button>
        {simple?.key===section&&<p>{simple.answer}</p>}</>}
        <GuideContent section={section} rows={rows} />
      </details>;
    })}
    <p className={style.quiet}>{t("guide.officialNote")}</p>
  </div>;
}

function Compare({url,names,records}:{url:string;names:(string|undefined)[];records:GuideRecord[]}){
 const t=useTranslations("university"),data=useData<{entries:GuideRecord[]}>(url);
 if(!data)return <Status failed={data===null}/>;
 return <div className={grid}>{[records,data.entries].map((list,i)=>{
 const rows=list.filter(x=>x.section==="curriculum");
 return <section key={i} className="min-w-0 space-y-2 break-words"><strong>{names[i]}</strong>{!rows.length&&<p>{t("guide.availability")}</p>}{rows.length>0&&<GuideContent section="curriculum" key={i} rows={rows}/>}</section>
 })}</div>
}
