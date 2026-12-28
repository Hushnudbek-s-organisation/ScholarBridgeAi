"use client";

import { useMemo, useState } from "react";
import { programmeTypeKey } from "@/lib/programmeTypeKey";
import { ArrowUpRight, ChevronRight, GraduationCap, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { normalizeDegreeLevel } from "@/lib/degreeLevels";
import { programmeAliases } from "@/lib/universityProgrammeOrder";
import { normalizeStudySearchText } from "@/lib/studyInterests";
import { localizeDegreeLevel, localizeProgramName } from "@/lib/catalogLocalizer";
import { formatMoney } from "@/lib/format";
import type { VerifiedCardProgramme } from "@/lib/universityCardSummary";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { ProgrammeGuide } from "./ProgrammeGuide";
import style from "./UniversityView.module.css";

export function PublicProgrammeBrowser({ programmes }: { programmes: (VerifiedCardProgramme & { displayName?: string })[] }) {
  const { locale } = useLocaleContext();
  const t = useTranslations("university");
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [limit, setLimit] = useState(8);
  const rows = useMemo(() => programmes.map(program => {
    const name = program.displayName ?? localizeProgramName(program.name, locale);
    const degree = normalizeDegreeLevel(program.degreeLevel) || program.degreeLevel || "";
    const special = programmeTypeKey(program.degreeLevel);
    const label = special ? t(special) : degree ? localizeDegreeLevel(degree, locale) : t("detailNavigation.otherLevels");
    const search = normalizeStudySearchText([name, program.name, program.field, label, programmeAliases(program.name)].join(" "));
    return { program, name, degree, label, search };
  }).sort((a, b) => a.name.localeCompare(b.name, locale)), [programmes, locale, t]);
  const levels = new Map(rows.map(row => [row.degree, row.label]));
  const words = normalizeStudySearchText(query).split(/\s+/);
  const found = rows.filter(row => (!level || row.degree === level) && words.every(word => row.search.includes(word)));
  const current = rows.find(row => row.program.id === selected);
  return <div className={style.browser}>
    <div className={style.filters}>
      <label className={style.search}><Search size={18} aria-hidden />
        <input type="search" aria-label={t("detailNavigation.searchPrograms")} placeholder={t("guide.findProgramme")}
          value={query} onChange={event => { setQuery(event.target.value); setLimit(8); }} />
      </label>
      <select aria-label={t("detailNavigation.degreeFilters")} value={level}
        onChange={event => { setLevel(event.target.value); setLimit(8); }}>
        <option value="">{t("detailNavigation.allLevels")}</option>
        {[...levels].map(([key, label]) => key && <option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    <div className={style.between}>
      <span role="status">{t("guide.results", { count: found.length, total: rows.length })}</span>
      {(query || level) && <Button type="button" variant="unstyled" onClick={() => { setQuery(""); setLevel(""); setLimit(8); }}>
        {t("guide.reset")}
      </Button>}
    </div>
    {!found.length && <p>{t("detailNavigation.noMatchingPrograms")}</p>}
    <ul className={style.list}>
      {found.slice(0, limit).map(({ program, name, label }) => <li key={program.id}>
        <Button type="button" variant="unstyled" className={style.row} aria-haspopup="dialog" onClick={() => setSelected(program.id)}>
          <span className={style.symbol}><GraduationCap size={19} aria-hidden /></span>
          <span className={style.rowMain}><strong>{name}</strong><small>{label}</small></span>
          {program.tuition && <span className={style.price}>{formatMoney(program.tuition.amount, program.tuition.currency)}
            <small>{t(program.tuition.period === "semester" ? "exFeeSemester" : program.tuition.period === "year" ? "exFeeYear" : "exFeeTotal")}</small>
          </span>}
          <ChevronRight size={18} aria-hidden />
        </Button>
      </li>)}
    </ul>
    {found.length > limit && <Button type="button" variant="secondary" onClick={() => setLimit(l => l + 12)}>
      {t("detailNavigation.morePrograms", { count: Math.min(12, found.length - limit) })}
    </Button>}
    {current && <PanelDialog title={current.name} onClose={() => setSelected(null)} className={"max-w-2xl " + style.dialog}>
      {current.name !== current.program.name && (
        <p className="mb-2 break-words text-sm text-ink-body" dir="auto">{current.program.name}</p>
      )}
      <div className={style.between}>
        <strong>{current.label}</strong>
        <a href={current.program.sourceUrl} className={style.source} target="_blank" rel="noopener noreferrer">
          {t("viewProgram")} <ArrowUpRight size={16} aria-hidden />
        </a>
      </div>
      {current.program.tuition && <a className={style.source} href={current.program.tuition.sourceUrl}
        target="_blank" rel="noopener noreferrer">{current.program.tuition.sourceTitle || t("exFeeScope")} ↗</a>}
      <ProgrammeGuide key={current.program.id} universityId={current.program.universityId} programId={current.program.id} />
    </PanelDialog>}
  </div>;
}
