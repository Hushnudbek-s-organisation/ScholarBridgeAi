// Only reviewed, non-personal questions are eligible. Never cache the user's words.
export const reviewed = [
  [
    /^(?:common ?app(?:lication)?(?: nima| haqida| what is it)?|what is (?:the )?common ?app(?:lication)?|что такое common ?app)$/,
    "Common App bir nechta universitetga bitta asosiy ariza orqali topshirish platformasi. Har bir universitetning savollari, muddati va to‘lovini alohida tekshiring.",
    "Common App lets you use a shared application for multiple colleges. Check each college’s questions, deadlines and fees separately.",
    "Common App позволяет подать общую анкету в несколько вузов. У каждого вуза свои вопросы, сроки и сборы.",
    "https://www.commonapp.org/apply/first-year-students/",
  ],
  [
    /^(?:ielts(?: nima| haqida)?|what is ielts|что такое ielts)$/,
    "IELTS ingliz tilida tinglash, o‘qish, yozish va gapirishni baholaydi. Universitetdan qaysi test turi kerakligini tekshiring.",
    "IELTS tests listening, reading, writing and speaking. Check which version your university requires.",
    "IELTS проверяет аудирование, чтение, письмо и речь. Уточните требуемую версию у вуза.",
    "https://ielts.org/take-a-test",
  ],
  [
    /^(?:sat(?: nima| haqida)?|what is (?:the )?sat|что такое sat)$/,
    "SAT o‘qish va yozish hamda matematikani baholaydi. Ro‘yxatdan o‘tish uchun College Board orqali markaz va sanani tanlang.",
    "The SAT tests reading and writing, and math. Choose a center and date through College Board.",
    "SAT проверяет чтение и письмо, а также математику. Выберите дату и центр через College Board.",
    "https://satsuite.collegeboard.org/sat/registration",
  ],
  [
    /^(?:fee waiver nima|what is (?:an? )?(?:application )?fee waiver|что такое fee waiver)$/,
    "Fee waiver ariza yig‘imidan ozod qilishni anglatadi. Qabul bo‘limidan talablarni so‘rang va tasdiq olmaguncha yig‘imni budjetdan chiqarmang.",
    "A fee waiver removes an application fee. Check eligibility with admissions and budget for the fee until approved.",
    "Fee waiver освобождает от сбора за заявку. Уточните условия в вузе и учитывайте сбор до одобрения.",
    "https://www.commonapp.org/apply/first-year-students/",
  ],
] as const;

export function normalizeQuestion(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[’‘ʻʼ']/g, "")
    .replace(/[?!.,]+$/g, "")
    .trim()
    .replace(/\s+/g, " ");
}
export function referenceQuestion(s: string) {
  if (s.length > 150) return false;
  const q = normalizeQuestion(s);
  return (
    reviewed.some(([r]) => r.test(q)) ||
    /kontrakt|tuition|стоимость обучения/.test(q)
  );
}
type School = {
  id: number;
  name: string;
  shortName?: string | null;
  officialWebsiteUrl?: string | null;
  isActive?: boolean | null;
  verificationStatus?: string | null;
  tuitionPeriod?: string | null;
  annualTuitionUsd?: number | null;
  lastVerifiedAt?: Date | string | null;
};
export function tuitionSchool<T extends School>(s: string, rows: T[]) {
  const q = normalizeQuestion(s);
  const raw =
    /^(.+?)\s+(?:yillik )?kontrakt(?:i|ini)?(?: qancha| narxi qancha| necha pul)?$/.exec(
      q,
    )?.[1] ??
    /^(?:(?:what is|how much is) (?:the )?)?tuition (?:at|for) (.+)$/.exec(
      q,
    )?.[1] ??
    /^(?:what is |how much is )?(.+?)\s+tuition$/.exec(q)?.[1] ??
    /^стоимость обучения (?:в )?(.+)$/.exec(q)?.[1];
  if (!raw) return;
  const target = raw.replace(/ning$/, "").trim();
  const matches = rows.filter(
    (school) =>
      school.isActive !== false &&
      [
        school.name,
        school.shortName,
        school.name.replace(/\s+University$/i, ""),
        school.name.match(/\(([A-Z]{2,8})\)$/)?.[1],
      ].some((name) => name && normalizeQuestion(name) === target),
  );
  if (matches.length === 1) return matches[0];
}
