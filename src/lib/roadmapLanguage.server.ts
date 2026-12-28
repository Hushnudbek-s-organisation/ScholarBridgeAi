import type { Locale } from "@/i18n/config";
import { localizeTaskRow } from "./catalogLocalizer";
import { catalogueLanguage } from "./catalogueTranslation.server";

type Award = { title: string; provider: string; requiredDocuments: string | null; isActive: boolean };

// Only construct keys that the roadmap generator can emit from published
// awards. Never send a task title, student document or note to the provider.
export async function roadmapLanguage(locale: Locale, awards: Award[]) {
  const active = awards.filter(award => award.isActive);
  const keys = new Map<string, string[]>();
  for (const award of active) {
    try {
      const list: unknown = JSON.parse(award.requiredDocuments || "[]");
      if (!Array.isArray(list)) continue;
      const docs = list.slice(0,4).filter((value): value is string => typeof value === "string")
        .map(value => value.replace(/_/g, " "));
      if (docs.length) keys.set(award.title, docs);
    } catch { /* Match the generator's handling of legacy free text. */ }
  }
  const language = await catalogueLanguage(locale, {
    awardCard: active, award: [...keys.values()].map(requiredDocuments => ({ requiredDocuments })),
  });
  const titles = new Map<string, string>();
  if (locale !== "en") for (const award of active) {
    const name = language.text(award.title);
    titles.set("Scholarship Application\nPrepare " + award.title + " application",
      locale === "uz" ? name + " uchun ariza tayyorlash" : "Подготовить заявку на стипендию «" + name + "»");
    for (const doc of keys.get(award.title) ?? []) {
      const label = language.text(doc);
      titles.set("Document Prep\nPrepare " + doc + " for " + award.title,
        locale === "uz" ? name + " uchun hujjat tayyorlash — " + label : "Подготовить документ для «" + name + "» — " + label);
    }
  }
  function task<T extends { title: string; category: string; universityName?: string | null }>(row: T) {
    const localized = localizeTaskRow(row, locale);
    const title = titles.get(row.category + "\n" + row.title);
    return title ? { ...localized, title } : localized;
  }
  return { language, task };
}
