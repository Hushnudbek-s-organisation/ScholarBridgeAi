const hints: Record<string, [uz: string, ru: string]> = {
  no_answers: ["Hozircha javob yo‘q. Birinchi savolga javob berib ko‘ring.", "Ответов пока нет. Попробуйте ответить на первый вопрос."],
  weak_purpose: ["Bir fan yoki loyihani ayting va u maqsadingizga qanday mos kelishini tushuntiring.", "Назовите курс или проект и объясните, как он связан с вашей целью."],
  funding_not_stated: ["O‘qish va yashash xarajatlarini qanday qoplashingizni tushuntiring. Faqat tasdiqlangan ma’lumotlarni ayting.", "Уточните, как вы собираетесь оплачивать учёбу и проживание. Используйте проверенные сведения."],
  no_home_ties: ["Agar o‘rinli bo‘lsa, yurtingiz bilan bog‘liq shaxsiy yoki kasbiy aloqangizni tushuntiring.", "Если это уместно, расскажите о реальной личной или профессиональной связи с родной страной."],
  immigrant_intent: ["O‘qishdan keyingi haqiqiy rejalaringizni tushuntiring. Aniq kelishuvlar va ehtimoliy variantlarni ajratib ayting.", "Честно расскажите о планах после учёбы. Отделите подтверждённые договорённости от возможных вариантов."],
  no_concrete_detail: ["O‘rinli bo‘lsa, aniq sana yoki tekshirilgan summani ayting.", "Если это уместно, добавьте проверенную дату или сумму."],
  hedging: ["Hali nimani bilmasligingizni va qanday aniqlashtirishingizni tushuntiring.", "Объясните, что пока неясно и как вы собираетесь это проверить."],
  answers_too_short: ["Qisqa javoblardan biriga aniq sabab yoki misol qo‘shing.", "Добавьте к короткому ответу конкретную причину или пример."],
  unanswered_questions: ["Javobsiz qolgan savollardan biriga javob berib ko‘ring.", "Попробуйте ответить на один из пропущенных вопросов."],
};

export function localizedHint(code: string, fallback: string, locale: string) {
  const item = Object.hasOwn(hints, code) ? hints[code] : undefined;
  if (!item || locale === "en") return fallback;
  return item[locale === "uz" ? 0 : 1];
}
