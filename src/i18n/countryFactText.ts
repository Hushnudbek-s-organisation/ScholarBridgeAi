/** Local captions for country reference data. Keep exact amounts and source URLs on the original record. */
const translations = new Map<string, readonly [uz: string, ru: string]>([
  ["Set on your Form I-20", ["I-20 shaklingizda ko‘rsatiladi", "Указано в вашей форме I-20"]],
  ["£1,171 / month × 9 = £10,539 (outside London)", [
    "Oyiga £1,171 × 9 = £10,539 (Londondan tashqarida)",
    "£1,171 в месяц × 9 = £10,539 (за пределами Лондона)",
  ]],
  ["€11,904 / year (€992 × 12)", ["Yiliga €11,904 (€992 × 12)", "€11,904 в год (€992 × 12)"]],
  ["CA$23,448 / year (single applicant, outside Quebec)", [
    "Yiliga CA$23,448 (bir kishi uchun, Kvebekdan tashqarida)",
    "CA$23,448 в год (на одного заявителя за пределами Квебека)",
  ]],
  ["A$29,710 / year (living costs only)", [
    "Yiliga A$29,710 (faqat yashash xarajatlari)",
    "A$29,710 в год (только расходы на проживание)",
  ]],
  ["₩20,000,000 (≈US$15,000) held 28 days", [
    "₩20,000,000 (≈US$15,000) hisobda 28 kun saqlanadi",
    "₩20,000,000 (≈US$15,000) на счёте в течение 28 дней",
  ]],
  ["¥2,000,000 (≈US$13,400) — school-set", [
    "¥2,000,000 (≈US$13,400) — ta’lim muassasasi belgilaydi",
    "¥2,000,000 (≈US$13,400) — устанавливает учебное заведение",
  ]],
  ["€1,130.77 / month → €13,569.24 for 12 months", [
    "Oyiga €1,130.77 → 12 oyga €13,569.24",
    "€1,130.77 в месяц → €13,569.24 за 12 месяцев",
  ]],
  ["Chinese mission sets the figure (typically ≈US$2,500 / year)", [
    "Summani Xitoy diplomatik vakolatxonasi belgilaydi (odatda yiliga ≈US$2,500)",
    "Сумму устанавливает представительство Китая (обычно ≈US$2,500 в год)",
  ]],
  ["≈US$500 / month (≈US$6,000 for a year)", ["Oyiga ≈US$500 (yiliga ≈US$6,000)", "≈US$500 в месяц (≈US$6,000 в год)"]],
  ["PLN 1,010 / month (PLN 12,120 for 12 months)", [
    "Oyiga PLN 1,010 (12 oyga PLN 12,120)",
    "PLN 1,010 в месяц (PLN 12,120 за 12 месяцев)",
  ]],
  ["No published national amount", [
    "Mamlakat bo‘yicha yagona summa e’lon qilinmagan",
    "Единая сумма для всей страны не опубликована",
  ]],
  ["RM 1,500–2,500 / month (≈RM 24,000 for a year)", [
    "Oyiga RM 1,500–2,500 (yiliga ≈RM 24,000)",
    "RM 1,500–2,500 в месяц (≈RM 24,000 в год)",
  ]],
  ["CHF 21,000 / year", ["Yiliga CHF 21,000", "CHF 21,000 в год"]],
  ["€10,179.85 / year (≈€848 / month)", ["Yiliga €10,179.85 (oyiga ≈€848)", "€10,179.85 в год (≈€848 в месяц)"]],
  ["U.S. Embassy Tashkent", ["AQSHning Toshkentdagi elchixonasi", "Посольство США в Ташкенте"]],
  ["British Embassy Tashkent", ["Buyuk Britaniyaning Toshkentdagi elchixonasi", "Посольство Великобритании в Ташкенте"]],
  ["Embassy of the Federal Republic of Germany", [
    "Germaniya Federativ Respublikasi elchixonasi",
    "Посольство Федеративной Республики Германия",
  ]],
  ["Honorary Consulate of Canada in Tashkent", [
    "Kanadaning Toshkentdagi faxriy konsulligi",
    "Почётное консульство Канады в Ташкенте",
  ]],
  ["Embassy of the Republic of Korea", ["Koreya Respublikasi elchixonasi", "Посольство Республики Корея"]],
  ["Embassy of Japan in Uzbekistan", ["Yaponiyaning O‘zbekistondagi elchixonasi", "Посольство Японии в Узбекистане"]],
  ["Honorary Consulate of the Netherlands in Tashkent", [
    "Niderlandiyaning Toshkentdagi faxriy konsulligi",
    "Почётное консульство Нидерландов в Ташкенте",
  ]],
  ["Embassy of the People's Republic of China", [
    "Xitoy Xalq Respublikasi elchixonasi",
    "Посольство Китайской Народной Республики",
  ]],
  ["Embassy of the Republic of Türkiye", ["Turkiya Respublikasi elchixonasi", "Посольство Турецкой Республики"]],
  ["Embassy of Hungary", ["Vengriya elchixonasi", "Посольство Венгрии"]],
  ["Embassy of Malaysia", ["Malayziya elchixonasi", "Посольство Малайзии"]],
  ["Embassy of Switzerland in Uzbekistan", [
    "Shveysariyaning O‘zbekistondagi elchixonasi",
    "Посольство Швейцарии в Узбекистане",
  ]],
  ["Embassy of Italy in Tashkent", ["Italiyaning Toshkentdagi elchixonasi", "Посольство Италии в Ташкенте"]],
  ["U.S. Embassy Tashkent — Visas; USCIS/ICE SEVIS practical training", [
    "AQSHning Toshkentdagi elchixonasi — vizalar va USCIS/ICE SEVIS bo‘yicha amaliyot",
    "Посольство США в Ташкенте — визы и практика по правилам USCIS/ICE SEVIS",
  ]],
  ["GOV.UK — Student visa: money you need", [
    "GOV.UK — talaba vizasi uchun zarur mablag‘",
    "GOV.UK — средства для получения студенческой визы",
  ]],
  ["DAAD / Study in Germany — proof of financing (Sperrkonto)", [
    "DAAD / Germaniyada ta’lim — moliyaviy ta’minotni tasdiqlash (Sperrkonto)",
    "DAAD / Учёба в Германии — подтверждение финансирования (Sperrkonto)",
  ]],
  ["IRCC — Proof of financial support for a study permit", [
    "IRCC — o‘qish uchun ruxsatnoma olishda moliyaviy ta’minotni tasdiqlash",
    "IRCC — подтверждение финансового обеспечения для разрешения на учёбу",
  ]],
  ["Australian Department of Home Affairs — Subclass 500", [
    "Avstraliya Ichki ishlar vazirligi — 500-toifali viza",
    "МВД Австралии — виза подкласса 500",
  ]],
  ["Study in Korea (NIIED) & Korean Immigration — D-2 student visa", [
    "Koreyada ta’lim (NIIED) va Koreya immigratsiya xizmati — D-2 talaba vizasi",
    "Обучение в Корее (NIIED) и иммиграционная служба Кореи — студенческая виза D-2",
  ]],
  ["Immigration Services Agency of Japan — student residence status", [
    "Yaponiya immigratsiya xizmati — talabaning yashash maqomi",
    "Иммиграционная служба Японии — статус пребывания студента",
  ]],
  ["IND — Income requirements for study", ["IND — o‘qish uchun daromad talablari", "IND — требования к доходу для учёбы"]],
  ["Chinese visa application service — X1 student visa document list", [
    "Xitoy viza xizmati — X1 talaba vizasi uchun hujjatlar ro‘yxati",
    "Визовая служба Китая — документы на студенческую визу X1",
  ]],
  ["Republic of Türkiye — Presidency of Migration Management", [
    "Turkiya Respublikasi Migratsiya boshqarmasi",
    "Управление по делам миграции Турецкой Республики",
  ]],
  ["European Commission — Student in Poland (residence permit requirements)", [
    "Yevropa komissiyasi — Polshada o‘qish uchun yashash ruxsatnomasi talablari",
    "Европейская комиссия — требования к виду на жительство для учёбы в Польше",
  ]],
  ["Study in Hungary — residence permit for study", [
    "Vengriyada ta’lim — o‘qish uchun yashash ruxsatnomasi",
    "Обучение в Венгрии — вид на жительство для учёбы",
  ]],
  ["EMGS / Education Malaysia — Student Pass and part-time work FAQ", [
    "EMGS / Malayziyada ta’lim — talaba ruxsatnomasi va yarim stavkada ishlashga oid savollar",
    "EMGS / Образование в Малайзии — вопросы о студенческом разрешении и работе с частичной занятостью",
  ]],
  ["Swiss SEM / cantonal migration offices — residence permit for study", [
    "Shveysariya SEM va kantonlar migratsiya idoralari — o‘qish uchun yashash ruxsatnomasi",
    "SEM Швейцарии и миграционные службы кантонов — вид на жительство для учёбы",
  ]],
  ["Italian Ministry of University and Research (MUR) / MAECI circular 2026/27", [
    "Italiya Universitetlar va ilmiy tadqiqotlar vazirligi (MUR) / MAECI — 2026/27-yilgi yo‘riqnoma",
    "Министерство университетов и исследований Италии (MUR) / MAECI — циркуляр 2026/27",
  ]],
]);

export function countryFactText(value: string, locale: string): string {
  if (locale !== "uz" && locale !== "ru") return value;
  return translations.get(value)?.[locale === "uz" ? 0 : 1] ?? value;
}
