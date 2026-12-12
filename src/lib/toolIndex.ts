const school = "universities/search",
  test = "study-plan/tests",
  docs = "materials/documents";
export const tools = [
  [
    "atlas",
    school,
    "Universitetlar xaritasi",
    "University map",
    "Карта вузов",
    "campus city transport weather shahar hayot ob-havo atlas",
  ],
  [
    "whatIf",
    school,
    "Ballim oshsa nima o‘zgaradi?",
    "What if my score changes?",
    "Если изменить балл?",
    "SAT IELTS scenario simulator moslik",
  ],
  [
    "folders",
    school,
    "To‘plamlar va oflayn nusxa",
    "Collections & offline copy",
    "Подборки и офлайн-копия",
    "saved dream target safety saqlangan",
  ],
  [
    "aid",
    "scholarships/browse",
    "Grantlarni birga hisoblash",
    "Combine awards",
    "Расчёт стипендий",
    "stacking grants kalkulyator scholarship",
  ],
  [
    "simulator",
    test,
    "To‘liq sinov imtihoni",
    "Full mock exam",
    "Пробный экзамен",
    "Digital SAT IELTS adaptive mock listening reading writing speaking simulator",
  ],
  [
    "writing",
    test,
    "IELTS yozma ish tahlili",
    "IELTS writing review",
    "Проверка IELTS Writing",
    "examiner band essay insho",
  ],
  [
    "vocab",
    test,
    "Lug‘at va kartochkalar",
    "Vocabulary & flashcards",
    "Словарь и карточки",
    "words offline spaced repetition so‘zlar",
  ],
  [
    "calendar",
    test,
    "Tayyorgarlik taqvimi",
    "Study calendar",
    "Календарь подготовки",
    "jadval sanalar schedule plan",
  ],
  ["duel", test, "Do‘st bilan bellashuv", "Challenge a friend", "Вызов другу", "duel invite challenge mock"],
  ["scan", docs, "Hujjatdan matn olish", "Scan a document", "Сканер документа", "OCR scanner"],
  ["pack", docs, "ZIP tayyorlash", "Create ZIP", "Создать ZIP", "documents archive arxiv"],
  [
    "check",
    "applications/tracker",
    "Arizani tekshirish",
    "Application preflight",
    "Проверить заявку",
    "preview CV essay consistency moslik tekshiruv",
  ],
] as const;
export const local = (language: string, uz: string, en: string, ru: string) =>
  language === "uz" ? uz : language === "ru" ? ru : en;
export type ToolId = (typeof tools)[number][0];
let pending: { id: ToolId; until: number } | undefined;
export function toolDestination(value: string) {
  const tool = tools.find(([id]) => "tool:" + id === value);
  if (!tool) return value;
  pending = { id: tool[0], until: Date.now() + 20000 };
  window.dispatchEvent(new Event("sb-tool"));
  return tool[1];
}
export function takeTool(route: string) {
  if (pending && Date.now() < pending.until && tools.some((t) => t[0] === pending?.id && t[1] === route)) {
    const id = pending.id;
    pending = undefined;
    return id;
  }
}
