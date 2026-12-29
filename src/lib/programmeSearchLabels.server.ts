import type { Locale } from "@/i18n/config";
import { localizeProgramName } from "./catalogLocalizer";
import { preserveProgrammeDegree } from "./catalogueTranslationText.server";
import { searchText } from "./searchText";

/** Search must recognise both the visible, reviewed programme title and the
 * public translation that may already appear in a student's saved notes.
 * Leave English to the original catalogue index. Keep phrases separate so
 * joins between two aliases cannot create a third, spurious exact title. */
export function programmeSearchLabels(source: string, saved: string | null, locale: Exclude<Locale, "en">) {
  if (!source || source.length > 350) return [];
  const local = localizeProgramName(source, locale);
  const variants: string[] = [];
  if (local && local !== source) {
    const primary = searchText(preserveProgrammeDegree(source, local, locale));
    if (primary) variants.push(" " + primary + " ");
  }
  if (saved && saved !== local && saved.length >= 2 && saved.length <= 420) {
    const secondary = searchText(preserveProgrammeDegree(source, saved, locale));
    if (secondary && variants[0] !== " " + secondary + " ") variants.push(" " + secondary + " ");
  }
  return variants;
}
