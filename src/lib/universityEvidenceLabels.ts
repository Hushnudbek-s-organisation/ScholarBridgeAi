import type { Locale } from "@/i18n/config";

type Labels = readonly [uz: string, ru: string];

// Only replace a recognized label. Preserve an institution's own name,
// domain, QS edition and rank exactly as published.
const sourceLabels = new Map<string, Labels>([
  ["Official Website", ["Rasmiy sayt", "Официальный сайт"]],
  ["official About page", ["Universitet haqida rasmiy ma’lumot", "Официальная страница об университете"]],
  ["Official Admissions Portal", ["Rasmiy qabul portali", "Официальный портал приёма"]],
  ["Official Online Admissions Portal", ["Onlayn qabulning rasmiy portali", "Официальный портал онлайн-приёма"]],
  ["Official Prospective Students Admissions", ["Abituriyentlar uchun rasmiy qabul ma’lumoti", "Официальная информация для поступающих"]],
  ["Undergraduate Degrees in English", ["Ingliz tilidagi bakalavriat dasturlari", "Программы бакалавриата на английском языке"]],
  ["Overseas Admission", ["Xorijlik talabalar qabuli", "Приём иностранных студентов"]],
  ["official ranking table", ["Rasmiy reyting jadvali", "Официальная таблица рейтинга"]],
  ["Official programme source", ["Dastur bo‘yicha rasmiy manba", "Официальный источник о программе"]],
  ["Official admissions guidance", ["Qabul bo‘yicha rasmiy qo‘llanma", "Официальные правила приёма"]],
  ["Stanford University Identity Guide | Wordmarks", [
    "Stanford University uslubiy qo‘llanmasi | Matnli logotiplar",
    "Руководство по фирменному стилю Stanford University | Текстовые логотипы",
  ]],
]);
const rounds = new Map<string, Labels>([
  ["early", ["Erta qabul", "Ранний приём"]],
  ["regular", ["Asosiy qabul", "Основной приём"]],
  ["early decision ii", ["Ikkinchi majburiy erta qabul bosqichi", "Второй этап раннего приёма с обязательством зачислиться"]],
  ["first-year regular action", ["Birinchi kursga asosiy qabul", "Основной приём на первый курс"]],
  ["first-year regular decision", ["Birinchi kursga asosiy qabul", "Основной приём на первый курс"]],
  ["first-year undergraduate — regular decision", ["Bakalavriatning birinchi kursiga asosiy qabul", "Основной приём на первый курс бакалавриата"]],
  ["first-year undergraduate regular decision", ["Bakalavriatning birinchi kursiga asosiy qabul", "Основной приём на первый курс бакалавриата"]],
  ["first-year undergraduate application", ["Bakalavriatning birinchi kursiga ariza", "Заявка на первый курс бакалавриата"]],
  ["international first-year application", ["Xorijlik abituriyentlarning birinchi kursga arizalari", "Заявки иностранных абитуриентов на первый курс"]],
  ["regular decision", ["Asosiy qabul bosqichi", "Основной этап приёма"]],
  ["transfer", ["O‘qishni ko‘chirish", "Перевод из другого вуза"]],
  ["transfer admission", ["O‘qishni ko‘chirish orqali qabul", "Приём в порядке перевода"]],
  ["all applicants", ["Barcha abituriyentlar", "Все поступающие"]],
]);

export function admissionRoundLabel(raw: string, locale: Locale): string {
  if (locale === "en") return raw;
  return rounds.get(raw.trim().toLowerCase())?.[locale === "ru" ? 1 : 0] ?? raw;
}

export function universitySourceLabel(raw: string, locale: Locale): string {
  if (locale === "en") return raw;
  const label = (part: string) => sourceLabels.get(part)?.[locale === "ru" ? 1 : 0] ?? part;
  return raw.split(/( [–—] )/).map(label).join("")
    .replace(/^QS World University Rankings\b/, locale === "ru" ? "Мировой рейтинг университетов QS" : "QS jahon universitetlari reytingi");
}
