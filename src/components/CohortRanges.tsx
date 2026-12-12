import { ArrowUpRight } from "lucide-react";
import type { FirstYearRange } from "@/lib/universityDetailRequirements";
import style from "./UniversityView.module.css";

export function CohortRanges({ ranges, title, note }: { ranges?: FirstYearRange[]; title: string; note: string }) {
  if (!ranges?.length) return null;
  return <div className={style.cohort}>
    <h3>{title} · {ranges[0].year}</h3>
    <div>{ranges.map(row => <a href={row.url} key={row.test} target="_blank" rel="noopener noreferrer">
      <span>{row.test}</span><strong>{row.low}–{row.high}</strong><ArrowUpRight size={15} aria-hidden />
    </a>)}</div>
    <p>{note}</p>
  </div>;
}
