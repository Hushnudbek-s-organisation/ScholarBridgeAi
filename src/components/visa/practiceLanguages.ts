const VISA_LANGUAGE_NAMES: Record<string, { uz: string; ru: string }> = {
  English: { uz: "Ingliz tili", ru: "Английский" },
  Deutsch: { uz: "Nemis tili", ru: "Немецкий" },
  Français: { uz: "Fransuz tili", ru: "Французский" },
  Español: { uz: "Ispan tili", ru: "Испанский" },
  Italiano: { uz: "Italyan tili", ru: "Итальянский" },
  Nederlands: { uz: "Golland tili", ru: "Нидерландский" },
  Dansk: { uz: "Dat tili", ru: "Датский" },
  Norsk: { uz: "Norveg tili", ru: "Норвежский" },
  Svenska: { uz: "Shved tili", ru: "Шведский" },
  Suomi: { uz: "Fin tili", ru: "Финский" },
  Português: { uz: "Portugal tili", ru: "Португальский" },
  "Bahasa Indonesia": { uz: "Indonez tili", ru: "Индонезийский" },
  Русский: { uz: "Rus tili", ru: "Русский" },
  العربية: { uz: "Arab tili", ru: "Арабский" },
  日本語: { uz: "Yapon tili", ru: "Японский" },
  한국어: { uz: "Koreys tili", ru: "Корейский" },
  普通话: { uz: "Xitoy tili", ru: "Китайский" },
  國語: { uz: "Xitoy tili (mandarin)", ru: "Китайский (мандарин)" },
};

const ENGLISH_NAMES: Record<string, string> = {
  Deutsch: "German", Français: "French", Español: "Spanish", Italiano: "Italian",
  Nederlands: "Dutch", Dansk: "Danish", Norsk: "Norwegian", Svenska: "Swedish", Suomi: "Finnish",
  Português: "Portuguese", "Bahasa Indonesia": "Indonesian", Русский: "Russian", العربية: "Arabic",
  日本語: "Japanese", 한국어: "Korean", 普通话: "Chinese", 國語: "Mandarin Chinese",
};

export function practiceLanguage(lang: string, locale: string) {
  if (locale !== "uz" && locale !== "ru") return ENGLISH_NAMES[lang] ?? lang;
  return VISA_LANGUAGE_NAMES[lang]?.[locale] ?? lang;
}
