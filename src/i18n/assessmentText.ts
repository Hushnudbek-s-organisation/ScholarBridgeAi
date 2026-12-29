import { localizeDegreeLevel } from "@/lib/catalogLocalizer";

/** Display-only wording for known assessment results. The report, numbers and authority links remain unchanged. */
const translations = new Map<string, readonly [uz: string, ru: string]>([
  ["No documented requirement is recorded for this programme, cycle and applicant group, so eligibility cannot be decided.", [
    "Bu dastur, qabul davri va abituriyentlar guruhi uchun rasmiy talablar qayd etilmagan. Hozircha talablarga muvofiqlikni aniqlab bo‘lmaydi.",
    "Для этой программы, приёмной кампании и группы абитуриентов требования не зафиксированы. Определить соответствие пока невозможно.",
  ]],
  ["This is not an admission probability and does not predict an outcome; only the programme can decide an application.", [
    "Bu tekshiruv qabul ehtimolini hisoblamaydi va natijani bashorat qilmaydi. Ariza bo‘yicha qarorni faqat dastur mas’ullari qabul qiladi.",
    "Эта проверка не оценивает вероятность поступления и не предсказывает результат. Решение принимает только комиссия программы.",
  ]],
  ["Confirmed funding only", ["Faqat tasdiqlangan moliyalashtirish", "Только подтверждённое финансирование"]],
  ["Counts only awards confirmed for this applicant. Loans and reimbursements are excluded because they do not reduce what must be paid.", [
    "Faqat shu talabaga berilishi tasdiqlangan grantlar hisobga olinadi. Kredit va keyinchalik qaytariladigan xarajatlar dastlabki to‘lovni kamaytirmagani uchun hisobga olinmaydi.",
    "Учитываются только стипендии, подтверждённые для этого абитуриента. Займы и возмещения исключены, поскольку они не уменьшают сумму, которую нужно внести.",
  ]],
  ["If the conditional awards are won", ["Shartli grantlar qo‘lga kiritilsa", "Если будут получены условные стипендии"]],
  ["A scenario, not a fact: a competitive grant counts only after it is awarded, and the result depends on an outcome nobody can promise.", [
    "Bu taxminiy ssenariy. Tanlov asosidagi grant faqat yutib olingandan keyin hisobga olinadi. Natijani hech kim kafolatlay olmaydi.",
    "Это возможный сценарий. Конкурсный грант учитывают только после его присуждения. Гарантировать такой результат нельзя.",
  ]],
  ["Tuition", ["Kontrakt to‘lovi", "Плата за обучение"]],
  ["Living costs", ["Yashash xarajatlari", "Расходы на проживание"]],
  ["Insurance", ["Sug‘urta", "Страховка"]],
  ["Application fee (one-off)", ["Ariza uchun bir martalik to‘lov", "Разовый сбор за подачу заявки"]],
  ["English language", ["Ingliz tili", "Английский язык"]],
  ["Minimum GPA", ["Eng kam GPA", "Минимальный GPA"]],
  ["Standardised test", ["Standartlashtirilgan imtihon", "Стандартизированный экзамен"]],
  ["Required subject", ["Majburiy fan", "Обязательный предмет"]],
  ["Required document", ["Zarur hujjat", "Обязательный документ"]],
  ["Other requirements", ["Boshqa talablar", "Другие требования"]],
  ["Programme requirements", ["Dastur talablari", "Требования программы"]],
  ["Personal statement", ["Shaxsiy esse", "Личное эссе"]],
  ["Recommendation letter", ["Tavsiyanoma", "Рекомендательное письмо"]],
  ["Interview", ["Suhbat", "Собеседование"]],
  ["Portfolio", ["Ishlar to‘plami", "Портфолио"]],
  ["Each listed language test is an accepted alternative route.", [
    "Ro‘yxatdagi til imtihonlaridan istalgan biri qabul qilinadi.",
    "Подойдёт любой из перечисленных языковых экзаменов.",
  ]],
  ["Every listed language test is required.", [
    "Ro‘yxatdagi barcha til imtihonlari talab qilinadi.",
    "Нужно сдать все перечисленные языковые экзамены.",
  ]],
  ["SAT and ACT are alternative routes unless the programme says otherwise.", [
    "Dasturda boshqacha ko‘rsatilmagan bo‘lsa, SAT yoki ACT natijasini topshirish mumkin.",
    "Можно представить результат SAT или ACT, если в требованиях программы не указано иное.",
  ]],
  ["The programme requires this document; whether the applicant holds a complete one is not recorded here.", [
    "Dastur bu hujjatni talab qiladi. Talabada uning to‘liq nusxasi borligi qayd etilmagan.",
    "Для программы необходим этот документ. Наличие полной версии у абитуриента пока не подтверждено.",
  ]],
  ["The programme lists this requirement without a verifiable value; it is not treated as met.", [
    "Dastur bu talabni ko‘rsatgan, lekin uning qiymatini tekshirib bo‘lmaydi. Talab bajarilgan deb hisoblanmaydi.",
    "В описании программы есть требование, но проверить его значение невозможно. Оно не засчитывается как выполненное.",
  ]],
  ["No documents are recorded.", ["Hujjatlar qayd etilmagan.", "Документы не указаны."]],
  ["No subjects are recorded.", ["Fanlar qayd etilmagan.", "Предметы не указаны."]],
  ["Recorded items exist, but this assessment has no verified rule match that turns them into a requirement outcome; check the requirement on the official page.", [
    "Ma’lumot kiritilgan, ammo shu asosda talab bajarilganini aniqlaydigan tasdiqlangan qoida yo‘q. Rasmiy sahifadagi talabni tekshiring.",
    "Данные есть, но подтверждённого правила для оценки соответствия по ним нет. Уточните требование на официальной странице.",
  ]],
  ["No documented minimum for this requirement; an empty requirement is not a satisfied one.", [
    "Bu talab uchun eng kam qiymat hujjatda ko‘rsatilmagan. Bo‘sh band bajarilgan deb hisoblanmaydi.",
    "Для этого требования не указан документально подтверждённый минимум. Пустой пункт не засчитывается как выполненный.",
  ]],
  ["The recorded minimum does not carry a verified official source for this programme, cycle and applicant group, so it cannot decide eligibility.", [
    "Ko‘rsatilgan eng kam ball aynan shu dastur, qabul davri va abituriyentlar guruhi uchun rasmiy manbada tasdiqlanmagan. Uning asosida muvofiqlikni aniqlab bo‘lmaydi.",
    "Для этой программы, приёмной кампании и группы абитуриентов минимальный балл не подтверждён официальным источником. Оценить по нему соответствие нельзя.",
  ]],
  ["The GPA scale is not comparable with the published minimum, and no published conversion rule applies.", [
    "GPA shkalasini e’lon qilingan eng kam ball shkalasi bilan taqqoslab bo‘lmaydi. Mos rasmiy o‘girish qoidasi yo‘q.",
    "Шкала GPA несопоставима со шкалой опубликованного минимума. Применимого официального правила пересчёта нет.",
  ]],
  ["The programme requires a test that is still valid, but the exam/validity date is not recorded.", [
    "Dastur amaldagi imtihon natijasini talab qiladi. Imtihon sanasi yoki amal qilish muddati kiritilmagan.",
    "Для программы нужен действительный результат экзамена. Дата сдачи или срок действия не указаны.",
  ]],
  ["Meets the published sub-score minimum.", [
    "Bo‘lim natijasi e’lon qilingan eng kam ballga yetadi.",
    "Балл за раздел соответствует опубликованному минимуму.",
  ]],
  ["Below the published sub-score minimum.", [
    "Bo‘lim natijasi e’lon qilingan eng kam balldan past.",
    "Балл за раздел ниже опубликованного минимума.",
  ]],
  ["The overall result clears the minimum, but a mandatory sub-score does not.", [
    "Umumiy ball yetarli, ammo majburiy bo‘limlardan birining bali yetmaydi.",
    "Общего балла достаточно, но балл за один из обязательных разделов ниже минимума.",
  ]],
  ["The overall result clears the minimum, but a mandatory sub-score is not recorded.", [
    "Umumiy ball yetarli, ammo majburiy bo‘limlardan birining natijasi kiritilmagan.",
    "Общего балла достаточно, но нет результата одного из обязательных разделов.",
  ]],
  ["An exception or waiver route is described, but it has not been confirmed for this applicant, so the route stays unverified rather than met.", [
    "Istisno yoki talabdan ozod etish tartibi bor. Bu talabaga tatbiq etilishi tasdiqlanmagani uchun talab bajarilgan deb hisoblanmaydi.",
    "Описано исключение или освобождение от требования. Его применимость к этому абитуриенту не подтверждена, поэтому требование пока не засчитано.",
  ]],
  ["A confirmed exception covers this requirement.", [
    "Bu talabga tasdiqlangan istisno amal qiladi.",
    "На это требование распространяется подтверждённое исключение.",
  ]],
  ["The record's status is not known.", ["Yozuv holati noma’lum.", "Статус записи неизвестен."]],
  ["The required record is present.", ["Zarur yozuv mavjud.", "Необходимая запись есть."]],
  ["The required record is missing.", ["Zarur yozuv yo‘q.", "Необходимой записи нет."]],
  ["This requirement route does not apply to the applicant.", [
    "Bu talabni bajarish usuli ushbu talabaga tegishli emas.",
    "Этот вариант выполнения требования к абитуриенту не относится.",
  ]],
  ["No requirement in this group applies to the applicant.", [
    "Bu guruhdagi talablarning hech biri ushbu talabaga tegishli emas.",
    "Ни одно требование этой группы к абитуриенту не относится.",
  ]],
  ["Every mandatory requirement in this group is met.", [
    "Ushbu guruhdagi barcha majburiy talablar bajarilgan.",
    "Все обязательные требования этой группы выполнены.",
  ]],
  ["At least one accepted route is met.", [
    "Qabul qilinadigan usullardan kamida bittasi bo‘yicha talab bajarilgan.",
    "Выполнены условия хотя бы одного допустимого варианта.",
  ]],
  ["Every route that could satisfy this group is unmet, but an unverified alternative remains.", [
    "Guruhdagi tasdiqlangan usullardan hech biri bo‘yicha talab bajarilmagan. Yana bir variant hali tekshirilmagan.",
    "Условия подтверждённых вариантов не выполнены. Остаётся ещё один непроверенный вариант.",
  ]],
  ["Every accepted route is unmet.", [
    "Qabul qilinadigan variantlardan hech biri bo‘yicha talab bajarilmagan.",
    "Условия ни одного допустимого варианта не выполнены.",
  ]],
  ["No recorded result for this measure, so no comparison is made.", [
    "Bu ko‘rsatkich uchun natija kiritilmagan. Taqqoslab bo‘lmaydi.",
    "Результат по этому показателю не указан. Сравнение невозможно.",
  ]],
  ["No verified published statistic for this measure exists for this programme and cycle, so it is not compared.", [
    "Bu dastur va qabul davri uchun ko‘rsatkichga oid tasdiqlangan statistika yo‘q. Taqqoslab bo‘lmaydi.",
    "Для этой программы и приёмной кампании нет подтверждённой статистики по показателю. Сравнение невозможно.",
  ]],
  ["Only a wider-scope statistic is published; a university-wide figure is not presented as a programme statistic.", [
    "Faqat umumiy statistika e’lon qilingan. Universitet bo‘yicha raqam alohida dasturga tatbiq etilmaydi.",
    "Опубликованы лишь общие данные. Показатель всего университета нельзя приписывать отдельной программе.",
  ]],
  ["The published statistic is on a different scale from the recorded result.", [
    "E’lon qilingan statistika va kiritilgan natija har xil shkalalarda berilgan.",
    "Опубликованная статистика и указанный результат используют разные шкалы.",
  ]],
  ["The published statistic does not include a middle-50% band, so a position cannot be stated.", [
    "E’lon qilingan statistikada o‘rtadagi 50 foizlik oraliq yo‘q. O‘rningizni aniqlab bo‘lmaydi.",
    "В опубликованной статистике нет диапазона средних 50% результатов. Определить позицию нельзя.",
  ]],
  ["matches_requirement", ["Talabga mos", "Соответствует требованию"]],
  ["partial_match_not_a_confirmed_match", [
    "Qisman mos, to‘liq muvofiqlik tasdiqlanmagan",
    "Частичное совпадение, полное соответствие не подтверждено",
  ]],
  ["does_not_match_requirement", ["Talabga mos emas", "Не соответствует требованию"]],
  ["requirement_value_not_established", ["Talab qiymati aniqlanmagan", "Значение требования не установлено"]],
  ["unknown_programme_value", ["Dastur bo‘yicha ma’lumot yetarli emas", "Недостаточно данных о программе"]],
  ["test_submitters", ["Imtihon natijasini taqdim etganlar", "Предоставившие результаты экзамена"]],
  ["enrolled", ["O‘qishga kirganlar", "Зачисленные студенты"]],
  ["admitted", ["Qabul qilinganlar", "Получившие предложение о зачислении"]],
  ["applicants", ["Ariza topshirganlar", "Подавшие заявку"]],
  ["university", ["Universitet", "Университет"]],
  ["programme", ["Dastur", "Программа"]],
  ["Princeton University (first-year enrolled score submitters)", [
    "Princeton University (imtihon natijasini taqdim etgan birinchi kurs talabalari)",
    "Princeton University (зачисленные первокурсники, предоставившие результаты экзамена)",
  ]],
  ["Requirement", ["Talab", "Требование"]],
  ["college", ["Kollej", "Колледж"]],
  ["department", ["Kafedra", "Кафедра"]],
  ["school", ["Maktab", "Школа"]],
  ["international", ["Xorijiy abituriyent", "Иностранный абитуриент"]],
  ["domestic", ["Mahalliy abituriyent", "Местный абитуриент"]],
  ["first_year", ["Birinchi kursga topshiruvchi", "Поступающий на первый курс"]],
  ["transfer", ["O‘qishini ko‘chiruvchi", "Поступающий переводом"]],
  ["listening", ["Tinglab tushunish", "Аудирование"]],
  ["reading", ["O‘qish", "Чтение"]],
  ["speaking", ["Og‘zaki nutq", "Устная речь"]],
  ["writing", ["Yozma nutq", "Письмо"]],
  ["math", ["Matematika", "Математика"]],
  ["maths", ["Matematika", "Математика"]],
  ["english", ["Ingliz tili", "Английский язык"]],
  ["science", ["Tabiiy fanlar", "Естественные науки"]],
  ["evidence-based reading and writing", ["Matnni o‘qish va yozish", "Чтение и письмо на основе текста"]],
  ["reading and writing", ["O‘qish va yozish", "Чтение и письмо"]],
  ["sat_total", ["Umumiy SAT bali", "Суммарный балл SAT"]],
  ["act_composite", ["Umumiy ACT bali", "Итоговый балл ACT"]],
  ["overall", ["Umumiy ball", "Общий балл"]],
  ["faculty", ["Fakultet", "Факультет"]],
  ["cohort", ["Qabul guruhi", "Группа набора"]],
  ["unknown", ["Noma’lum", "Неизвестно"]],
  ["enrolled_students", ["O‘qishga kirgan talabalar", "Зачисленные студенты"]],
  ["admitted_students", ["Qabul qilingan talabalar", "Принятые студенты"]],
  ["admitted_applicants", ["Qabul qilingan abituriyentlar", "Получившие предложение о зачислении"]],
  ["tuition", ["Kontrakt to‘lovi", "Плата за обучение"]],
  ["living", ["Yashash xarajatlari", "Расходы на проживание"]],
  ["insurance", ["Sug‘urta", "Страховка"]],
  ["application_fee", ["Ariza to‘lovi", "Сбор за подачу заявления"]],
  ["The minimum is recorded without a scale.", [
    "Minimal ball qayd etilgan, ammo baholash shkalasi ko‘rsatilmagan.",
    "Указан минимальный балл без шкалы оценивания.",
  ]],
  ["unknown_programme_teaching_language", ["Darslar qaysi tilda o‘tilishi ko‘rsatilmagan", "Язык обучения не указан"]],
  ["unknown_programme_country", ["Dastur mamlakati ko‘rsatilmagan", "Страна обучения не указана"]],
  ["unknown_programme_study_mode", ["O‘qish shakli ko‘rsatilmagan", "Форма обучения не указана"]],
  ["unknown_programme_attendance", ["Mashg‘ulotlarga qatnashish tartibi noma’lum", "Формат посещения занятий неизвестен"]],
  ["unknown_programme_intensity", ["O‘qish yuklamasi ko‘rsatilmagan", "Учебная нагрузка не указана"]],
  ["unknown_programme_degree_level", ["Ta’lim bosqichi ko‘rsatilmagan", "Уровень образования не указан"]],
  ["subject_relation_unknown", ["Fan mosligini aniqlab bo‘lmadi", "Соответствие предмета не установлено"]],
  ["subject_relation_needs_review", ["Fan mosligini tekshirish kerak", "Соответствие предмета нужно проверить"]],
  ["The recorded catalogue value is not a verified official requirement for this programme, cycle and applicant group.", [
    "Katalogdagi qiymat bu dastur, qabul davri va abituriyentlar guruhi uchun rasmiy talab sifatida tasdiqlanmagan.",
    "Для этой программы, приёмной кампании и группы абитуриентов значение из каталога не подтверждено как официальное требование.",
  ]],
]);

// Only known phrases from the assessment engine are formatted here. An unrecognised
// school requirement or identifier stays intact. No personal data leaves the browser.
export function assessmentText(value: string, locale: string): string {
  if (!value || (locale !== "uz" && locale !== "ru")) return value;
  const uz = locale === "uz";
  const word = (part: string) => translations.get(part)?.[uz ? 0 : 1] ?? part;
  const section = (part: string) => translations.get(part.toLowerCase())?.[uz ? 0 : 1] ?? part;
  const hit = translations.get(value);
  if (hit) return hit[uz ? 0 : 1];
  const count = /^(\d+) checks? could not be decided\. Unknown is neither met nor unmet\.$/.exec(value);
  if (count) return uz
    ? `${count[1]} ta tekshiruv bo‘yicha xulosa qilish uchun ma’lumot yetishmaydi. Bunday talablar bajarilgan yoki bajarilmagan deb hisoblanmaydi.`
    : `Недостаточно данных для проверки требований (${count[1]}). Они не считаются ни выполненными, ни невыполненными.`;
  const mandatory = /^(\d+) mandatory requirements? (not met|(?:is|are) not established yet)\.$/.exec(value);
  if (mandatory) return mandatory[2] === "not met"
    ? uz ? `${mandatory[1]} ta majburiy talab bajarilmagan.` : `Невыполненных обязательных требований — ${mandatory[1]}.`
    : uz ? `${mandatory[1]} ta majburiy talab bo‘yicha hali xulosa yo‘q.` : `Обязательных требований, по которым ещё нет ответа, — ${mandatory[1]}.`;
  const min = /^(Below|Meets) the documented minimum of (.+)\.$/.exec(value);
  if (min) return min[1] === "Below"
    ? uz ? `Natija belgilangan minimumdan (${min[2]}) past.` : `Результат ниже установленного минимума (${min[2]}).`
    : uz ? `Belgilangan minimal talab (${min[2]}) bajarilgan.` : `Результат соответствует установленному минимуму (${min[2]}).`;
  const missing = /^No (.+) result is recorded\.$/.exec(value);
  if (missing) return uz ? `${word(missing[1])} natijasi kiritilmagan.` : `Результат по показателю «${word(missing[1])}» не указан.`;
  const expired = /^The recorded (.+) result is not valid on ([\d-]+)\.$/.exec(value);
  if (expired) return uz
    ? `${expired[2]} sanasida ${word(expired[1])} natijasi amal qilmaydi.`
    : `На дату ${expired[2]} результат «${word(expired[1])}» недействителен.`;
  const sub = /^The programme sets a (.+) minimum, but no section score is recorded\.$/.exec(value);
  if (sub) return uz
    ? `Dastur «${section(sub[1])}» bo‘limi uchun minimal ball belgilagan. Bu bo‘lim bali kiritilmagan.`
    : `Программа устанавливает минимум для раздела «${section(sub[1])}». Балл за этот раздел не указан.`;
  const degree = /^This requirement is for (.+); the applicant is applying for (.+)\.$/.exec(value);
  if (degree) return uz
    ? `Talab «${localizeDegreeLevel(degree[1], locale)}» bosqichiga tegishli. Tanlangan bosqich — ${localizeDegreeLevel(degree[2], locale)}.`
    : `Требование относится к уровню «${localizeDegreeLevel(degree[1], locale)}». В заявке указан уровень «${localizeDegreeLevel(degree[2], locale)}».`;
  const scale = /^The recorded result is on the (.+) scale while the requirement is on the (.+) scale\.$/.exec(value);
  if (scale) return uz
    ? `Natija ${scale[1]} shkalasida, talab esa ${scale[2]} shkalasida ko‘rsatilgan.`
    : `Результат указан по шкале ${scale[1]}, а требование — по шкале ${scale[2]}.`;
  const cycle = /^The recorded requirement belongs to cycle (.+), but this assessment is for (.+)\.$/.exec(value);
  if (cycle) return uz
    ? `Talab ${cycle[1]} qabul davriga tegishli. Tekshiruv esa ${cycle[2]} davri uchun.`
    : `Требование относится к кампании ${cycle[1]}. Проверка проводится для кампании ${cycle[2]}.`;
  const comparison = /^The recorded result is (below the published 25th percentile|above the published 75th percentile|inside the published middle 50%) \(([^)]+)\)\.$/.exec(value);
  if (comparison) {
    const band = comparison[2];
    if (comparison[1].startsWith("below")) return uz
      ? `Natija e’lon qilingan 25-persentildan past (oraliq — ${band}).`
      : `Результат ниже опубликованного 25-го процентиля (диапазон ${band}).`;
    if (comparison[1].startsWith("above")) return uz
      ? `Natija e’lon qilingan 75-persentildan yuqori (oraliq — ${band}).`
      : `Результат выше опубликованного 75-го процентиля (диапазон ${band}).`;
    return uz ? `Natija e’lon qilingan ballarning o‘rta 50% oralig‘ida (${band}).`
      : `Результат входит в средние 50% опубликованных баллов (${band}).`;
  }
  const metric = /^(gpa|sat|act|ielts|toefl) \(([^)]+)\)$/.exec(value);
  if (metric) return `${metric[1].toUpperCase()} (${word(metric[2])})`;
  const examLabel = (label: string) => {
    const parts = /^(IELTS|TOEFL|Duolingo English Test|SAT|ACT) (.+)$/.exec(label);
    return parts ? `${parts[1]} · ${section(parts[2])}` : word(label);
  };
  const gap = /^([^:]+): (.{1,80}) vs (.{1,80}) \(([\d.]+) to close\)\.$/.exec(value);
  if (gap) return uz
    ? `${examLabel(gap[1])} — natija ${gap[2]}, talab ${gap[3]}. Yana ${gap[4]} ball kerak.`
    : `${examLabel(gap[1])} — результат ${gap[2]}, требуется ${gap[3]}. Не хватает ${gap[4]}.`;
  return examLabel(value);
}
