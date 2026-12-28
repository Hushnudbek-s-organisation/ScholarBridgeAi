import type { ReactNode } from "react";
import type { Locale } from "@/i18n/config";
import type { ScholarshipApplicationStatus } from "@/lib/scholarshipStatus";
import { countryTranslationKey } from "@/lib/countries";
import { localizeCountry } from "@/lib/catalogLocalizer";
import styles from "./PublicCatalog.module.css";

const labels = {
  en: { countries: "Results by country", rest: "Other", rounds: "Application status", active: "Open or rolling", next: "Upcoming", past: "Closed", unknown: "No confirmed dates" },
  uz: { countries: "Davlatlar bo‘yicha", rest: "Boshqa", rounds: "Ariza holati", active: "Ochiq yoki doimiy", next: "Tez kunda", past: "Yopilgan", unknown: "Sana tasdiqlanmagan" },
  ru: { countries: "Результаты по странам", rest: "Другие", rounds: "Приём заявок", active: "Открыт или круглый год", next: "Скоро", past: "Закрыт", unknown: "Даты не подтверждены" },
};
type Group = { label: string; count: number; tone: "indigo" | "teal" | "sky" | "amber" | "muted" };

/** Aggregate the filtered results before pagination. Never send the full
 * list of schools or awards to the client just to draw the chart. */
export function countryGroups(countries: string[], locale: Locale): Group[] {
  const counts = new Map<string, { country: string; count: number }>();
  for (const country of countries) {
    const key = countryTranslationKey(country) ?? country.trim().toLowerCase();
    const entry = counts.get(key);
    if (entry) entry.count++;
    else counts.set(key, { country, count: 1 });
  }
  const tones: Group["tone"][] = ["indigo", "teal", "sky"];
  const top = [...counts.values()].sort((a,b) => b.count - a.count).slice(0, 3);
  const rest = countries.length - top.reduce((sum, item) => sum + item.count, 0);
  const groups = top.map(({ country, count }, index) => ({
    label: localizeCountry(country, locale) || labels[locale].rest, count, tone: tones[index],
  }));
  if (rest > 0) groups.push({ label: labels[locale].rest, count: rest, tone: "muted" });
  return groups;
}

export function roundGroups(states: ScholarshipApplicationStatus[], locale: Locale): Group[] {
  const copy = labels[locale];
  const buckets: Group[] = [
    { label: copy.active, count: 0, tone: "teal" },
    { label: copy.next, count: 0, tone: "indigo" },
    { label: copy.past, count: 0, tone: "amber" },
    { label: copy.unknown, count: 0, tone: "muted" },
  ];
  for (const state of states) {
    buckets[state === "open" || state === "rolling" ? 0 : state === "upcoming" ? 1 : state === "closed" ? 2 : 3].count++;
  }
  return buckets.filter(item => item.count > 0);
}

export function PublicCatalogSummary({ title, summary, icon, kind, groups, locale }: {
  title: string;
  summary: string;
  icon: ReactNode;
  kind: "countries" | "rounds";
  groups: Group[];
  locale: Locale;
}) {
  const number = new Intl.NumberFormat(locale);
  return (
    <header className={styles.heading}>
      <div>
        <h1><span aria-hidden>{icon}</span>{title}</h1>
        <p>{summary}</p>
      </div>
      {groups.length > 1 && (
        <figure className={styles.distribution} data-breakdown={kind}>
          <figcaption>{labels[locale][kind]}</figcaption>
          <div aria-hidden>{groups.map(group => (
            <span key={group.tone} data-tone={group.tone} style={{ flex: group.count }} />
          ))}</div>
          <ul>{groups.map(group => (
            <li key={group.tone}><i aria-hidden data-tone={group.tone} />{group.label} <b>{number.format(group.count)}</b></li>
          ))}</ul>
        </figure>
      )}
    </header>
  );
}
