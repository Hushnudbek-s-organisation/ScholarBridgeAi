import type { Locale } from "@/i18n/config";
import type { RecommendationInput, RecommendationResult } from "./recommend";
import type { CatalogueLanguage } from "./catalogueTranslation.server";
import { formatProgrammeDuration } from "./format";
import {
  localizeCity, localizeCountry, localizeDegreeLevel, localizeMajorOrField,
  localizeProgramLanguage, localizeProgramName, localizeStudyMode,
} from "./catalogLocalizer";

// Generate recommendation explanations from the same structured values as
// the scorer. None of the applicant's information is sent to a translator.
export function presentRecommendation(row: RecommendationResult, input: RecommendationInput,
  locale: Locale, language: CatalogueLanguage) {
  const { program: p, university: school, eligibility, affordability: cost, nextCycle } = row;
  const program = {
    ...p, name: language.programme(p.name, localizeProgramName(p.name, locale)),
    field: p.field ? language.text(p.field, localizeMajorOrField(p.field, locale)) : p.field,
    language: p.language ? language.text(p.language, localizeProgramLanguage(p.language, locale)) : p.language,
    studyMode: p.studyMode ? language.text(p.studyMode, localizeStudyMode(p.studyMode, locale)) : p.studyMode,
  };
  const output = {
    ...row, program: program.name === p.name ? program : { ...program, officialName: p.name },
    eligibility: {
      ...eligibility,
      textRequirements: eligibility.textRequirements.map(r => ({ ...r, text: language.text(r.text) })),
    },
    affordability: {
      ...cost, scholarshipMatches: cost.scholarshipMatches.map(s => language.fields("awardCard", s, s)),
    },
  };
  if (locale === "en") return output;
  const tr = (uz: string, ru: string) => locale === "uz" ? uz : ru;
  const fields: Record<string, string> = {
    interests: tr("Qiziqishlar", "Интересы"), gpaScale: tr("GPA shkalasi", "Шкала GPA"),
    budget: tr("Budjet", "Бюджет"), comparableCost: tr("Yillik xarajat", "Годовые расходы"),
    fundingNeed: tr("Moliyaviy yordam", "Финансовая поддержка"), startYear: tr("O‘qishni boshlash yili", "Год поступления"),
    degreeLevel: tr("Ta’lim bosqichi", "Уровень образования"), language: tr("Ta’lim tili", "Язык обучения"),
    gpa: "GPA", ielts: "IELTS", sat: "SAT", act: "ACT", duolingo: "Duolingo", toefl: "TOEFL",
  };
  const fit = {
    exact: tr("Yo‘nalish qiziqishingizga to‘liq mos.", "Направление полностью совпадает с вашими интересами."),
    synonym: tr("Yo‘nalish qiziqishingizga juda yaqin.", "Направление близко к вашим интересам."),
    partial: tr("Yo‘nalish qiziqishingizga qisman mos.", "Направление частично совпадает с вашими интересами."),
    weak: tr("Yo‘nalish qiziqishingizga uncha yaqin emas.", "Направление мало связано с вашими интересами."),
    none: tr("Dastur yo‘nalishi haqida ma’lumot yo‘q.", "Нет сведений о направлении программы."),
    unknown: tr("Siz hali yo‘nalish tanlamagansiz.", "Вы пока не выбрали направление."),
  }[row.subjectFit.level];
  const { met, unmet, unknown } = eligibility;
  const rankingFactors = [fit, met + unmet + unknown
    ? tr(`Bajarilgan talablar — ${met}, bajarilmaganlari — ${unmet}, noma’lumlari — ${unknown}.`,
      `Выполнено требований — ${met}, не выполнено — ${unmet}, нет данных — ${unknown}.`)
    : tr("Dastur uchun minimal talablar e’lon qilinmagan.", "Минимальные требования программы не опубликованы.")];
  if (cost.withinBudget === "yes") rankingFactors.push(tr("Xarajatlar budjetingizga mos.", "Расходы укладываются в ваш бюджет."));
  else if (cost.withinBudget === "no") rankingFactors.push(tr("Xarajatlar budjetingizdan yuqori.", "Расходы превышают ваш бюджет."));
  else if (cost.annualTuition != null) rankingFactors.push(tr(
    "Kontrakt narxi ma’lum. Yillik jami xarajatni AQSH dollarida solishtirish uchun ma’lumot yetarli emas.",
    "Стоимость обучения известна. Для сравнения полных годовых расходов в долларах США не хватает данных."));
  const matches = cost.scholarshipMatches.length;
  if (matches) rankingFactors.push(tr(`${matches} ta grant sizga mos kelishi mumkin.`, `Потенциально подходящих стипендий — ${matches}.`));
  const country = localizeCountry(school.country, locale);
  if (input.countries?.some(c => c.trim().toLowerCase() === school.country.trim().toLowerCase())) {
    rankingFactors.push(tr(`${country} siz tanlagan davlatlar ro‘yxatida.`, `${country} в вашем списке предпочтительных стран.`));
  }
  const city = language.text(school.city, localizeCity(school.city, locale));
  const place = [city, country].filter(Boolean).join(", ");
  const considerations = [tr("Joylashuvi", "Местоположение") + " — " + place];
  if (program.language) considerations.push(tr("Ta’lim tili", "Язык обучения") + " — " + program.language);
  if (program.studyMode) considerations.push(tr("Ta’lim shakli", "Форма обучения") + " — " + program.studyMode);
  const duration = formatProgrammeDuration(p.durationYears, p.durationUnit, locale);
  if (duration) considerations.push(tr("Davomiyligi", "Продолжительность") + " — " + duration);
  if (cost.livingEstUsd != null) considerations.push(tr("Yashash xarajatlari kontraktdan alohida hisoblangan.", "Проживание рассчитано отдельно от стоимости обучения."));
  if (nextCycle) {
    const date = nextCycle.deadline || tr("noma’lum", "неизвестно");
    considerations.push(nextCycle.isEstimated
      ? tr(`Keyingi qabul muddati (${date}) rasmiy manbada tasdiqlanmagan.`, `Срок ближайшего приёма (${date}) не подтверждён официальным источником.`)
      : tr(`Keyingi tasdiqlangan qabul muddati — ${date}.`, `Ближайший подтверждённый срок подачи — ${date}.`));
  } else considerations.push(tr("Qabul davri hali katalogda yo‘q. Muddatni dastur sahifasida tekshiring.", "В каталоге пока нет дат приёма. Уточните сроки на странице программы."));
  if (input.startYear && nextCycle?.academicYear && !nextCycle.academicYear.startsWith(String(input.startYear))) {
    considerations.push(tr(`Katalogdagi keyingi davr — ${nextCycle.academicYear}. ${input.startYear}-yilgi qabulni rasmiy sahifada tekshiring.`,
      `Ближайший период в каталоге — ${nextCycle.academicYear}. Уточните приём на ${input.startYear} год на официальной странице.`));
  }
  if (row.degreeLevelMatch === "mismatch") {
    const wanted = localizeDegreeLevel(input.degreeLevel, locale), offered = localizeDegreeLevel(p.degreeLevel, locale);
    considerations.push(tr(`Dastur bosqichi — ${offered}, profilingizda esa ${wanted}. Ariza topshirish shartlarini tekshiring.`,
      `Уровень программы — ${offered}, в профиле указан другой уровень (${wanted}). Проверьте условия поступления.`));
  }
  return { ...output, rankingFactors, considerations, missingInputs: row.missingInputs.map(key => fields[key] ?? key) };
}
