import { getCachedUniversitiesBundle } from "@/lib/catalogCache";
import {
  normalizeQuestion,
  referenceQuestion,
  reviewed,
  tuitionSchool,
} from "./publicAnswers";
import { safeAcademicLink } from "@/lib/universityCardSummary";

// Derived values only live as long as the revision-fenced catalogue snapshot.
const memo = new WeakMap<object, Map<string, string>>();
export async function publicAnswer(text: string, locale: string) {
  if (!referenceQuestion(text)) return null;
  const lang =
    locale === "uz" ? 1 : locale === "ru" ? 3 : locale === "en" ? 2 : 0;
  if (!lang) return null;
  const faq = reviewed.find(([re]) => re.test(normalizeQuestion(text)));
  if (faq) return faq[lang] + "\n" + faq[4];
  const snapshot = await getCachedUniversitiesBundle();
  const school = tuitionSchool(text, snapshot.unis);
  if (!school) return null;
  const key = lang + "-" + school.id;
  const answers = memo.get(snapshot) ?? new Map<string, string>();
  if (answers.has(key)) return answers.get(key)!;
  const link =
    safeAcademicLink(school.officialWebsiteUrl) ??
    safeAcademicLink(snapshot.sourceMap.get(school.id)?.sourceUrl);
  const cost = school.annualTuitionUsd;
  const known =
    school.verificationStatus === "verified" &&
    link &&
    cost != null &&
    cost >= 0 &&
    Number.isFinite(cost) &&
    school.tuitionPeriod === "year";
  const label = known
    ? [
        "",
        "Katalogdagi yillik kontrakt (USD)",
        "Annual catalogue tuition (USD)",
        "Годовая стоимость в каталоге (USD)",
      ][lang] +
      " · $" +
      cost.toLocaleString("en-US")
    : [
        "",
        "Yillik summa tasdiqlanmagan.",
        "Annual amount unconfirmed.",
        "Годовая стоимость не подтверждена.",
      ][lang];
  const detail = [
    "",
    "Aniq summani dastur va o‘quv yili bo‘yicha tekshiring.",
    "Check the specific programme and academic year.",
    "Уточните стоимость для программы и учебного года.",
  ][lang];
  const reply = [school.name, label, detail, link].filter(Boolean).join("\n");
  answers.set(key, reply);
  memo.set(snapshot, answers);
  return reply;
}
