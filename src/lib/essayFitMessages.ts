import type { Locale } from "../i18n/config";
import type { ThemeKey } from "./essayAdapter";

const themes: Record<ThemeKey, Record<Locale, string>> = {
  leadership: { en: "leadership", uz: "yetakchilik", ru: "лидерство" },
  community: { en: "community service", uz: "jamoat ishlari", ru: "общественная работа" },
  research: { en: "research", uz: "tadqiqot", ru: "исследования" },
  career: { en: "career goals", uz: "kasbiy maqsadlar", ru: "карьерные цели" },
  financialNeed: { en: "financial need", uz: "moliyaviy ehtiyoj", ru: "потребность в финансировании" },
  diversity: { en: "background and diversity", uz: "hayotiy tajriba va xilma-xillik", ru: "личный опыт и культурное разнообразие" },
  experience: { en: "practical experience", uz: "amaliy tajriba", ru: "практический опыт" },
};

// Score codes are stable across locales. Only the explanation changes.
function messages(locale: Locale) {
  const say = (en: string, uz: string, ru: string) => locale === "uz" ? uz : locale === "ru" ? ru : en;
  return {
    theme: (key: ThemeKey) => themes[key][locale],
    noLimit: (wc: number) => say(
      `no word limit published (${wc} words)`,
      `Hajm chegarasi ko‘rsatilmagan. Esseda ${wc} ta so‘z bor.`,
      `Ограничение по объёму не указано. Слов в эссе — ${wc}.`,
    ),
    within: (wc: number, range: string) => say(
      `${wc} words is within the published limit (${range})`,
      `${wc} ta so‘z belgilangan me’yorga mos (${range}).`,
      `Объём подходит. Слов в эссе — ${wc}, требование — ${range}.`,
    ),
    justBelow: (wc: number, min: number) => say(
      `${wc} words is just under the ${min}-word minimum`,
      `Esseda ${wc} ta so‘z bor. Kamida ${min} ta bo‘lishi uchun yana ozgina qo‘shing.`,
      `Слов в эссе — ${wc}, чуть меньше минимума в ${min}.`,
    ),
    justAbove: (wc: number, max: number) => say(
      `${wc} words is just over the ${max}-word cap`,
      `Esseda ${wc} ta so‘z bor. Bu ${max} so‘zli chegaradan biroz ko‘p.`,
      `Слов в эссе — ${wc}, немного больше лимита в ${max}.`,
    ),
    below: (wc: number, min: number) => say(
      `${wc} words is below the ${min}-word minimum`,
      `Esseda ${wc} ta so‘z bor. Kamida ${min} ta kerak.`,
      `Слов в эссе — ${wc}, требуется не менее ${min}.`,
    ),
    above: (wc: number, max: number) => say(
      `${wc} words exceeds the ${max}-word cap`,
      `Esseda ${wc} ta so‘z bor. Ko‘pi bilan ${max} ta bo‘lishi mumkin.`,
      `Слов в эссе — ${wc}, допустимо не более ${max}.`,
    ),
    noTheme: say(
      "The listing gives no specific essay themes.",
      "E’londa esse uchun aniq mavzular ko‘rsatilmagan.",
      "В описании стипендии нет конкретных тем для эссе.",
    ),
    covered: (themes: string) => say(
      `Your essay covers ${themes}.`,
      `Esseda quyidagi mavzular yoritilgan — ${themes}.`,
      `В эссе раскрыты следующие темы — ${themes}.`,
    ),
    missing: (theme: string) => say(
      `Check whether the prompt asks about ${theme}. I couldn’t find it in the draft.`,
      `«${theme}» mavzusi esseda topilmadi. Savolda bu mavzu so‘ralganini tekshiring.`,
      `Тема «${theme}» в тексте не найдена. Проверьте, есть ли она в задании.`,
    ),
    majors: say(
      "No specific major is listed as a requirement.",
      "Muayyan yo‘nalish bo‘yicha talab ko‘rsatilmagan.",
      "Конкретная специальность не указана в требованиях.",
    ),
    majorUnknown: say(
      "Your profile needs a major to check this requirement.",
      "Bu talabni tekshirish uchun profilingizga yo‘nalish kiriting.",
      "Чтобы проверить это требование, укажите специальность в профиле.",
    ),
    majorMatch: (major: string) => say(
      `Your major “${major}” matches a listed field.`,
      `«${major}» yo‘nalishingiz ko‘rsatilgan sohalardan biriga mos.`,
      `Специальность «${major}» соответствует одному из направлений в списке.`,
    ),
    majorMismatch: (major: string) => say(
      `I couldn’t match “${major}” to a listed field.`,
      `«${major}» yo‘nalishiga mos soha ro‘yxatda topilmadi.`,
      `В списке нет направления, соответствующего специальности «${major}».`,
    ),
    countries: say(
      "No specific list of eligible countries was found.",
      "Qatnasha oladigan davlatlarning aniq ro‘yxati topilmadi.",
      "Точный список стран для участия не найден.",
    ),
    countryMatch: (country: string) => say(
      `${country} appears on the eligible list.`,
      `«${country}» qatnasha oladigan davlatlar ro‘yxatida bor.`,
      `Страна «${country}» есть в списке участников.`,
    ),
    countryMismatch: (country: string) => say(
      `${country} doesn’t appear on the eligible list.`,
      `«${country}» qatnasha oladigan davlatlar ro‘yxatida topilmadi.`,
      `Страны «${country}» нет в списке участников.`,
    ),
    countryUnknown: say(
      "Add your country to check this requirement.",
      "Bu talabni tekshirish uchun profilingizga davlatingizni kiriting.",
      "Чтобы проверить это требование, укажите страну в профиле.",
    ),
    noGpa: say(
      "No minimum GPA is listed.",
      "Minimal GPA ko‘rsatilmagan.",
      "Минимальный GPA не указан.",
    ),
    gpaUnknown: (min: number) => say(
      `The minimum GPA is ${min}. Your profile has no comparable GPA.`,
      `Minimal GPA — ${min}. Profilingizda solishtirish uchun GPA yo‘q.`,
      `Минимальный GPA — ${min}. В профиле нет данных для сравнения.`,
    ),
    gpaMeets: (gpa: string, min: number) => say(
      `GPA ${gpa}/4.0 meets the ${min} minimum.`,
      `GPA ${gpa}/4,0 minimal ${min} talabiga mos.`,
      `GPA ${gpa} из 4,0 соответствует минимуму ${min}.`,
    ),
    gpaBelow: (gpa: string, min: number) => say(
      `GPA ${gpa}/4.0 is below the ${min} minimum.`,
      `GPA ${gpa}/4,0 minimal ${min} talabidan past.`,
      `GPA ${gpa} из 4,0 ниже минимума ${min}.`,
    ),
    noEnglish: say(
      "No minimum English score is listed.",
      "Ingliz tili bo‘yicha minimal ball ko‘rsatilmagan.",
      "Минимальный балл по английскому языку не указан.",
    ),
    invalidEnglish: say(
      "The TOEFL result cannot be compared on the 0–120 scale. Check your score and the provider’s test policy.",
      "TOEFL natijasini 0–120 shkalasida solishtirib bo‘lmaydi. Ballingizni va tashkilotning imtihon bo‘yicha talablarini tekshiring.",
      "Балл TOEFL нельзя сравнить по шкале 0–120. Проверьте свой результат и требования организатора.",
    ),
    englishMissing: (min: number) => say(
      `The minimum is IELTS ${min}. Your profile has no comparable score.`,
      `Kamida IELTS ${min} talab qilinadi. Profilingizda solishtirish uchun ball yo‘q.`,
      `Требуется не менее IELTS ${min}. В профиле нет сопоставимого балла.`,
    ),
    toeflMeets: (toefl: number | null | undefined, band: string, min: number) => say(
      `Approximate concordance — TOEFL ${toefl} ≈ IELTS ${band} meets the ${min} figure. Verify that the provider accepts TOEFL.`,
      `Taxminiy taqqoslash bo‘yicha TOEFL ${toefl} ≈ IELTS ${band}. Bu ${min} talabiga mos. TOEFL qabul qilinishini tekshiring.`,
      `Примерное соответствие — TOEFL ${toefl} ≈ IELTS ${band}. Это соответствует порогу ${min}. Проверьте, принимают ли TOEFL.`,
    ),
    ieltsMeets: (band: string, min: number) => say(
      `IELTS ${band} meets the ${min} minimum.`,
      `IELTS ${band} minimal ${min} talabiga mos.`,
      `Результат IELTS ${band} соответствует минимуму ${min}.`,
    ),
    toeflBelow: (toefl: number | null | undefined, band: string, min: number) => say(
      `Approximate concordance — TOEFL ${toefl} ≈ IELTS ${band} is below ${min}. Verify accepted tests and their minimum scores.`,
      `Taxminiy taqqoslash bo‘yicha TOEFL ${toefl} ≈ IELTS ${band}. Bu ${min} talabidan past. Qabul qilinadigan imtihonlar va minimal ballarni tekshiring.`,
      `Примерное соответствие — TOEFL ${toefl} ≈ IELTS ${band}. Это ниже порога ${min}. Проверьте список экзаменов и требуемые баллы.`,
    ),
    ieltsBelow: (band: string, min: number) => say(
      `IELTS ${band} is below the ${min} minimum.`,
      `IELTS ${band} minimal ${min} talabidan past.`,
      `Результат IELTS ${band} ниже минимума ${min}.`,
    ),
    trim: (cut: number, max: number) => say(
      `Cut ${cut} words to meet the ${max}-word cap. Combine repeated examples and keep the strongest detail.`,
      `${max} so‘zli chegaraga sig‘ish uchun ${cut} ta so‘zni qisqartiring. Takroriy misollarni birlashtiring va eng muhim tafsilotni saqlang.`,
      `Сократите текст на ${cut} слов, чтобы уложиться в лимит ${max}. Объедините повторы и оставьте самый убедительный пример.`,
    ),
    expand: (min: number) => say(
      `Reach at least ${min} words by explaining one choice you made and what happened next.`,
      `Kamida ${min} so‘zga yetkazish uchun bitta qaroringiz va uning natijasini tushuntiring.`,
      `Чтобы набрать хотя бы ${min} слов, объясните одно своё решение и его последствия.`,
    ),
    checkMajor: say(
      "Check the eligible majors. If a related field qualifies, name the relevant coursework.",
      "Ruxsat etilgan yo‘nalishlarni tekshiring. Turdosh yo‘nalishlar qabul qilinsa, mos fanlaringizni ko‘rsating.",
      "Проверьте список специальностей. Если допускаются смежные направления, укажите профильные курсы.",
    ),
    addMajor: say(
      "Add your major to your profile to compare it with the eligible fields.",
      "Yo‘nalishingizni ro‘yxat bilan solishtirish uchun uni profilingizga kiriting.",
      "Укажите специальность в профиле для сравнения со списком направлений.",
    ),
    checkCountry: say(
      "Check the provider’s country and residence rules before you apply.",
      "Ariza topshirishdan oldin fuqarolik va yashash joyi bo‘yicha talablarni tekshiring.",
      "До подачи заявки проверьте требования к гражданству и месту проживания.",
    ),
    addCountry: say(
      "Add your country to your profile to check the list.",
      "Davlatlar ro‘yxatini tekshirish uchun profilingizga davlatingizni kiriting.",
      "Укажите страну в профиле, чтобы свериться со списком.",
    ),
    checkGpa: say(
      "Confirm how the provider converts grades and whether the minimum is mandatory.",
      "Baholar qanday hisoblanishini va eng past ball bo‘yicha talab majburiyligini tekshiring.",
      "Уточните, как организатор пересчитывает оценки и обязателен ли минимальный балл.",
    ),
    addGpa: say(
      "Enter both your GPA and grading scale in your profile.",
      "Profilga GPA va baholash shkalasini kiriting.",
      "Добавьте в профиль средний балл и шкалу оценивания.",
    ),
    checkEnglish: say(
      "Check the required score, accepted tests and any exemptions before booking a test.",
      "Imtihonga yozilishdan oldin minimal ball, qabul qilinadigan testlar va istisnolarni tekshiring.",
      "До записи на экзамен проверьте минимальный балл, список тестов и возможные исключения.",
    ),
    addEnglish: say(
      "Add an accepted English score or check whether you qualify for an exemption.",
      "Qabul qilinadigan til imtihoni natijasini kiriting yoki ushbu talabdan ozod etilishingiz mumkinligini tekshiring.",
      "Укажите результат подходящего экзамена или проверьте, могут ли вас освободить от него.",
    ),
    checkToefl: say(
      "Confirm the TOEFL scale on your report and check which tests the provider accepts.",
      "Sertifikatdagi TOEFL shkalasini va tashkilot qaysi imtihonlarni qabul qilishini tekshiring.",
      "Сверьте шкалу TOEFL в сертификате и уточните, какие экзамены принимает организатор.",
    ),
    financialNeed: say(
      "If asked about your financial situation, explain which expense the award would cover and what it would make possible.",
      "Moliyaviy holatingiz so‘ralsa, grant qaysi xarajatni qoplashi va nimaga imkon berishini tushuntiring.",
      "Если вас просят описать материальное положение, объясните, какой расход покроет стипендия и что это позволит сделать.",
    ),
    leadership: say(
      "If relevant, describe one decision you made for a team and its result.",
      "Mavzuga mos bo‘lsa, jamoa uchun qabul qilgan bir qaroringiz va natijasini yozing.",
      "Если это уместно, опишите одно решение, которое вы приняли для команды, и его результат.",
    ),
    community: say(
      "For a question on service, explain who benefited from your work and what you learned.",
      "Jamoat ishlari so‘ralsa, ishingiz kimga foyda bergani va nimani o‘rganganingizni tushuntiring.",
      "Если задание об общественной работе, объясните, кому вы помогли и чему научились.",
    ),
    research: say(
      "If the prompt asks about research, give the question, your method and what you found.",
      "Tadqiqot haqida so‘ralsa, savol, usul va topgan natijangizni yozing.",
      "Если задание об исследовании, укажите вопрос, свой метод и результат.",
    ),
    career: say(
      "If asked about your plans, connect a specific career goal to the award’s purpose.",
      "Rejalaringiz so‘ralsa, aniq kasbiy maqsadingizni grant maqsadi bilan bog‘lang.",
      "Если задание о планах, свяжите конкретную карьерную цель с назначением стипендии.",
    ),
    diversity: say(
      "Where relevant, use a real event to explain how your background shaped your perspective.",
      "O‘rinli bo‘lsa, hayotingizdagi bir voqea qarashlaringizga qanday ta’sir qilganini yozing.",
      "Если это уместно, покажите на примере из жизни, как ваш опыт повлиял на взгляды.",
    ),
    experience: say(
      "If the prompt asks for experience, name one project, your role and its outcome.",
      "Tajriba so‘ralsa, bitta loyiha, undagi vazifangiz va natijani ko‘rsating.",
      "Если задание об опыте, опишите один проект, свою роль и результат.",
    ),
    review: say(
      "Reread the official prompt and check that each part has a specific answer.",
      "Rasmiy savolni qayta o‘qing va har bir qismiga aniq javob berganingizni tekshiring.",
      "Перечитайте задание и проверьте, дали ли вы конкретный ответ на каждую его часть.",
    ),
    name: (title: string) => say(
      `Name the scholarship “${title}” if the prompt asks why you chose it.`,
      `Aynan shu grantni nega tanlaganingiz so‘ralsa, «${title}» nomini kiriting.`,
      `Если в задании спрашивают, почему вы выбрали эту стипендию, укажите её название «${title}».`,
    ),
  };
}

export const essayFitMessages = { en: messages("en"), uz: messages("uz"), ru: messages("ru") };
