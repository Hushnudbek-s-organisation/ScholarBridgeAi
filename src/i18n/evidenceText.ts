/** Display only. Trust, source links, dates, and official statements stay attached to the same fact. */
const translations = new Map<string, readonly [uz: string, ru: string]>([
  ["awardAmount", ["Grant miqdori", "Размер стипендии"]],
  ["amountUsdValue", ["Grant miqdori (USD)", "Размер стипендии (USD)"]],
  ["livingAllowance", ["Yashash uchun nafaqa", "Выплата на проживание"]],
  ["minGpa", ["Minimal GPA", "Минимальный GPA"]],
  ["minSat", ["Minimal SAT bali", "Минимальный балл SAT"]],
  ["minIelts", ["Minimal IELTS bali", "Минимальный балл IELTS"]],
  ["acceptanceRate", ["Qabul ulushi", "Доля принятых заявок"]],
  ["minIeltsAvg", ["Minimal IELTS ballarining o‘rtachasi", "Среднее значение минимальных баллов IELTS"]],
  ["tuitionAvgUsd", ["O‘rtacha kontrakt narxi (USD)", "Средняя стоимость обучения (USD)"]],
  ["livingAvgUsd", ["O‘rtacha yashash xarajatlari (USD)", "Средние расходы на проживание (USD)"]],
  ["official (verified)", ["rasmiy, tasdiqlangan", "официальное, проверено"]],
  ["official (not verified)", ["rasmiy, tekshirilmagan", "официальное, не проверено"]],
  ["official minimum", ["rasmiy minimum", "официальный минимум"]],
  ["observed / historical", ["kuzatilgan yoki tarixiy qiymat", "наблюдаемое или историческое значение"]],
  ["third-party estimate", ["tashqi manba hisob-kitobi", "оценка стороннего источника"]],
  ["computed", ["hisoblangan", "расчётное значение"]],
  ["unknown", ["noma’lum", "неизвестно"]],
  ["legacy value (field-level evidence missing)", [
    "avvalgi qiymat, aynan shu ko‘rsatkichga oid dalil yo‘q",
    "ранее внесённое значение без подтверждения по этому показателю",
  ]],
  ["Legacy column value kept for display; no field-level official source/verification recorded.", [
    "Avval kiritilgan qiymat ko‘rsatilmoqda. Aynan shu ko‘rsatkich uchun rasmiy manba yoki tasdiq qayd etilmagan.",
    "Показано ранее внесённое значение. Для этого показателя нет записи об официальном источнике или проверке.",
  ]],
  ["No value recorded (unknown, not zero).", [
    "Qiymat kiritilmagan. Uni nolga teng deb bo‘lmaydi.",
    "Значение не указано. Считать его нулевым нельзя.",
  ]],
  ["No confirmed value in this scope — unknown, not zero.", [
    "Bu holat uchun tasdiqlangan qiymat yo‘q. Uni nolga teng deb bo‘lmaydi.",
    "Нет подтверждённого значения для этих условий. Считать его нулевым нельзя.",
  ]],
  ["Locally derived value without a field-level official source check.", [
    "Bu yerda hisoblangan qiymat. Aynan shu ko‘rsatkich rasmiy manbadan tekshirilmagan.",
    "Значение рассчитано на сайте. Этот показатель не сверяли с официальным источником.",
  ]],
  ["official_requirement", ["rasmiy talab", "официальное требование"]],
  ["official_minimum", ["rasmiy minimum", "официальный минимум"]],
  ["recommended", ["tavsiya etilgan", "рекомендация"]],
  ["observed_statistic", ["kuzatilgan statistika", "наблюдаемая статистика"]],
  ["not_published", ["e’lon qilinmagan", "не опубликовано"]],
  ["not_applicable", ["tatbiq etilmaydi", "не применяется"]],
  ["verified", ["tasdiqlangan", "проверено"]],
  ["unverified", ["tasdiqlanmagan", "не проверено"]],
  ["conflicting", ["ziddiyatli", "есть противоречия"]],
  ["stale", ["eskirgan", "данные устарели"]],
  ["estimated", ["taxminiy", "оценочное значение"]],
]);

export function evidenceText(value: string, locale: string): string {
  if (!value || (locale !== "uz" && locale !== "ru")) return value;
  const word = (key: string) => translations.get(key)?.[locale === "uz" ? 0 : 1] ?? key;
  const typed = /^Typed fact \(([a-z_]+), ([a-z_]+)\)\.$/.exec(value);
  if (typed) return `${locale === "uz" ? "Ko‘rsatkich turi" : "Тип данных"} — ${word(typed[1])} (${word(typed[2])}).`;
  const field = /^(.+?) \((.+)\)$/.exec(value);
  if (field && translations.has(field[2])) return `${word(field[1])} (${word(field[2])})`;
  return word(value);
}
