/** Display names for the existing planning assumptions. Leave amounts, currency codes and source URLs intact. */
const translations = new Map<string, readonly [uz: string, ru: string]>([
  ["English", ["Ingliz tili", "Английский"]],
  ["German", ["Nemis tili", "Немецкий"]],
  ["German or English", ["Nemis yoki ingliz tili", "Немецкий или английский"]],
  ["Italian", ["Italyan tili", "Итальянский"]],
  ["GOV.UK — Student visa", ["GOV.UK — talaba vizasi", "GOV.UK — студенческая виза"]],
  ["U.S. Department of State — student visa", ["AQSH Davlat departamenti — talaba vizasi", "Госдепартамент США — студенческая виза"]],
  ["German Embassy Tashkent — visa & entry", [
    "Germaniyaning Toshkentdagi elchixonasi — viza va mamlakatga kirish",
    "Посольство Германии в Ташкенте — визы и въезд",
  ]],
  ["IRCC — Study permit", ["IRCC — o‘qish uchun ruxsatnoma", "IRCC — разрешение на учёбу"]],
  ["Universitaly — Italian Ministry of University and Research", [
    "Universitaly — Italiya Oliy ta’lim va tadqiqotlar vazirligi",
    "Universitaly — Министерство университетов и научных исследований Италии",
  ]],
  ["Embassy of Hungary in Tashkent", ["Vengriyaning Toshkentdagi elchixonasi", "Посольство Венгрии в Ташкенте"]],
  ["US Dollar (USD)", ["AQSH dollari (USD)", "Доллар США (USD)"]],
  ["Euro (EUR)", ["Yevro (EUR)", "Евро (EUR)"]],
  ["British Pound (GBP)", ["Britaniya funt sterlingi (GBP)", "Британский фунт (GBP)"]],
  ["Canadian Dollar (CAD)", ["Kanada dollari (CAD)", "Канадский доллар (CAD)"]],
  ["Australian Dollar (AUD)", ["Avstraliya dollari (AUD)", "Австралийский доллар (AUD)"]],
  ["Swiss Franc (CHF)", ["Shveytsariya franki (CHF)", "Швейцарский франк (CHF)"]],
  ["Singapore Dollar (SGD)", ["Singapur dollari (SGD)", "Сингапурский доллар (SGD)"]],
  ["South Korean Won (KRW)", ["Janubiy Koreya voni (KRW)", "Южнокорейская вона (KRW)"]],
  ["Japanese Yen (JPY)", ["Yaponiya iyenasi (JPY)", "Японская иена (JPY)"]],
  ["Chinese Yuan (CNY)", ["Xitoy yuani (CNY)", "Китайский юань (CNY)"]],
  ["Hong Kong Dollar (HKD)", ["Gonkong dollari (HKD)", "Гонконгский доллар (HKD)"]],
  ["Malaysian Ringgit (MYR)", ["Malayziya ringgiti (MYR)", "Малайзийский ринггит (MYR)"]],
  ["Turkish Lira (TRY)", ["Turkiya lirasi (TRY)", "Турецкая лира (TRY)"]],
  ["UAE Dirham (AED)", ["BAA dirhami (AED)", "Дирхам ОАЭ (AED)"]],
  ["Qatari Riyal (QAR)", ["Qatar riyoli (QAR)", "Катарский риал (QAR)"]],
  ["Hungarian Forint (HUF)", ["Vengriya forinti (HUF)", "Венгерский форинт (HUF)"]],
  ["Polish Zloty (PLN)", ["Polsha zlotiysi (PLN)", "Польский злотый (PLN)"]],
  ["Czech Koruna (CZK)", ["Chexiya kronasi (CZK)", "Чешская крона (CZK)"]],
  ["Swedish Krona (SEK)", ["Shvetsiya kronasi (SEK)", "Шведская крона (SEK)"]],
  ["Norwegian Krone (NOK)", ["Norvegiya kronasi (NOK)", "Норвежская крона (NOK)"]],
  ["Indian Rupee (INR)", ["Hindiston rupiyasi (INR)", "Индийская рупия (INR)"]],
  ["Kazakhstani Tenge (KZT)", ["Qozog‘iston tengesi (KZT)", "Казахстанский тенге (KZT)"]],
  ["Russian Ruble (RUB)", ["Rossiya rubli (RUB)", "Российский рубль (RUB)"]],
  ["Uzbekistani Som (UZS)", ["O‘zbekiston so‘mi (UZS)", "Узбекский сум (UZS)"]],
  ["U.S. Department of State & ICE SEVIS", ["AQSH Davlat departamenti va ICE SEVIS", "Госдепартамент США и ICE SEVIS"]],
  ["UK Home Office (GOV.UK Student Visa & IHS)", [
    "Buyuk Britaniya Ichki ishlar vazirligi (GOV.UK, talaba vizasi va IHS)",
    "Министерство внутренних дел Великобритании (GOV.UK, студенческая виза и IHS)",
  ]],
  ["DAAD / Study in Germany (Sperrkonto €11,904/yr)", [
    "DAAD / Germaniyada ta’lim (Sperrkonto uchun yiliga 11 904 EUR)",
    "DAAD / Обучение в Германии (Sperrkonto, 11 904 EUR в год)",
  ]],
  ["Study in Korea & NHIS International Student Guide", [
    "Koreyada ta’lim va NHIS xalqaro talabalar qo‘llanmasi",
    "Обучение в Корее и руководство NHIS для иностранных студентов",
  ]],
  ["Immigration, Refugees and Citizenship Canada (IRCC)", [
    "Kanada immigratsiya, qochqinlar va fuqarolik vazirligi (IRCC)",
    "Министерство иммиграции, беженцев и гражданства Канады (IRCC)",
  ]],
  ["Australian Department of Home Affairs (Subclass 500)", [
    "Avstraliya Ichki ishlar vazirligi (500-toifa)",
    "Департамент внутренних дел Австралии (подкласс 500)",
  ]],
  ["Swiss State Secretariat for Migration (SEM) & ETH Zurich", [
    "Shveytsariya Davlat migratsiya kotibiyati (SEM) va ETH Zurich",
    "Государственный секретариат Швейцарии по вопросам миграции (SEM) и ETH Zurich",
  ]],
  ["Singapore Immigration & Checkpoints Authority (ICA)", [
    "Singapur immigratsiya va chegara nazorati boshqarmasi (ICA)",
    "Управление иммиграции и пограничного контроля Сингапура (ICA)",
  ]],
  ["JASSO Study in Japan Official Guide", [
    "JASSO — Yaponiyada o‘qish bo‘yicha rasmiy qo‘llanma",
    "Официальное руководство JASSO по обучению в Японии",
  ]],
  ["Study in NL & Dutch Immigration (IND)", [
    "Niderlandiyada ta’lim va immigratsiya xizmati (IND)",
    "Обучение в Нидерландах и иммиграционная служба (IND)",
  ]],
  ["Study in Hungary & Stipendium Hungaricum", [
    "Vengriyada ta’lim va Stipendium Hungaricum",
    "Обучение в Венгрии и Stipendium Hungaricum",
  ]],
  ["NAWA — Study in Poland", ["NAWA — Polshada ta’lim", "NAWA — обучение в Польше"]],
  ["Universitaly — Italian Ministry of University and Research", [
    "Universitaly — Italiya universitetlar va tadqiqotlar vazirligi",
    "Universitaly — Министерство университетов и исследований Италии",
  ]],
  ["Study in Türkiye & Türkiye Bursları", ["Turkiyada ta’lim va Türkiye Bursları", "Обучение в Турции и Türkiye Bursları"]],
  ["Education Malaysia Global Services (EMGS)", [
    "Malayziya xalqaro ta’lim xizmatlari (EMGS)",
    "Служба международного образования Малайзии (EMGS)",
  ]],
  ["Campus China (CSC Scholarship Council)", [
    "Campus China (Xitoy stipendiyalar kengashi, CSC)",
    "Campus China (Китайский стипендиальный совет, CSC)",
  ]],
  ["UAE Ministry of Education / Study in UAE", [
    "BAA Ta’lim vazirligi / BAAda ta’lim",
    "Министерство образования ОАЭ / Обучение в ОАЭ",
  ]],
  ["Campus France Official Cost Guide", [
    "Campus France — xarajatlar bo‘yicha rasmiy qo‘llanma",
    "Официальное руководство Campus France по расходам",
  ]],
  ["OeAD — Study in Austria", ["OeAD — Avstriyada ta’lim", "OeAD — обучение в Австрии"]],
  ["Study in Sweden & Swedish Migration Agency", [
    "Shvetsiyada ta’lim va Shvetsiya migratsiya agentligi",
    "Обучение в Швеции и Миграционное агентство Швеции",
  ]],
  ["Study in Czechia (DZS)", ["Chexiyada ta’lim (DZS)", "Обучение в Чехии (DZS)"]],
  ["SEPIE — Study in Spain", ["SEPIE — Ispaniyada ta’lim", "SEPIE — обучение в Испании"]],
  ["Study in Hong Kong (HKSAR Government)", [
    "Gonkongda ta’lim (Gonkong hukumati)",
    "Обучение в Гонконге (правительство Гонконга)",
  ]],
  ["Education City / Qatar Foundation & Qatar University", [
    "Education City, Qatar jamg‘armasi va Qatar universiteti",
    "Education City, Фонд Катара и Катарский университет",
  ]],
  ["Nazarbayev University & Study in Kazakhstan", [
    "Nazarboyev universiteti va Qozog‘istonda ta’lim",
    "Назарбаев Университет и обучение в Казахстане",
  ]],
  ["OECD Education at a Glance & UNESCO International Student Cost Reference", [
    "OECD ta’lim sharhi va UNESCO xalqaro talabalar xarajatlari ma’lumotnomasi",
    "Обзор образования ОЭСР и справочник ЮНЕСКО по расходам иностранных студентов",
  ]],
  ["£1,529/month (London) × up to 9 months = £13,761; £1,171/month outside London × up to 9 = £10,539", [
    "Londonda oyiga 1 529 GBP × ko‘pi bilan 9 oy = 13 761 GBP. Londondan tashqarida oyiga 1 171 GBP × ko‘pi bilan 9 oy = 10 539 GBP",
    "В Лондоне 1 529 GBP в месяц × до 9 месяцев = 13 761 GBP. За пределами Лондона 1 171 GBP в месяц × до 9 месяцев = 10 539 GBP",
  ]],
  ["GOV.UK — Student visa: money you need", [
    "GOV.UK — talaba vizasi uchun zarur mablag‘",
    "GOV.UK — средства для студенческой визы",
  ]],
  ["Reviewed 2026-11-03: the personal-funds balance must remain sufficient for 28 consecutive days ending within 31 days before applying. Up to 9 months, not automatically 9 for every course. Exemptions and official sponsorship evidence rules apply. Suggested deposit dates leave a full 28-day interval as a planning buffer, not a legal determination of the latest deposit day. Earlier deposits remain valid; the earlier-window start is an example, not an earliest permitted deposit.", [
    "2026-yil 3-noyabrda tekshirilgan. Shaxsiy hisobdagi mablag‘ ketma-ket 28 kun davomida yetarli bo‘lishi kerak. Bu davr ariza berishdan oldingi 31 kun ichida tugashi lozim. Ko‘pi bilan 9 oy hisobga olinadi, aniq muddat kursga bog‘liq. Imtiyozlar va rasmiy homiylikni tasdiqlash qoidalari ham bor. Taklif etilgan sanalar rejalashda 28 kunlik zaxira qoldiradi. Ular pul qo‘yishning qonuniy oxirgi sanasini belgilamaydi. Oldinroq qo‘yilgan mablag‘ ham hisobga olinadi. Jadvaldagi boshlanish sanasi misol sifatida berilgan.",
    "Проверено 3 ноября 2026 года. Остаток личных средств должен быть достаточным в течение 28 дней подряд. Этот период должен закончиться в пределах 31 дня до подачи заявления. Расчёт охватывает до 9 месяцев в зависимости от курса. Действуют исключения и правила подтверждения официального спонсорства. Предложенные даты оставляют запас в 28 дней для планирования и не устанавливают последний допустимый законом день внесения средств. Более ранние пополнения сохраняют силу. Начало показанного периода приведено для примера.",
  ]],
  ["€992/month × 12 months = €11,904 blocked (Sperrkonto)", [
    "Oyiga 992 EUR × 12 oy = 11 904 EUR bloklangan hisobda (Sperrkonto)",
    "992 EUR в месяц × 12 месяцев = 11 904 EUR на заблокированном счёте (Sperrkonto)",
  ]],
  ["Study in Germany (DAAD) — proof of financing", [
    "Germaniyada ta’lim (DAAD) — mablag‘ni tasdiqlash",
    "Обучение в Германии (DAAD) — подтверждение финансирования",
  ]],
  ["Germany asks for a blocked account with a blocking confirmation (Sperrkonto), not a 28-day balance history. A full DAAD or El-yurt umidi award letter at or above the monthly rate replaces it.", [
    "Germaniyada bloklangan hisob va uni bloklash tasdig‘i (Sperrkonto) talab qilinadi. 28 kunlik qoldiq tarixi talab etilmaydi. DAAD yoki «El-yurt umidi» to‘liq stipendiyasining oylik miqdori belgilangan summaga yetsa yoki undan oshsa, stipendiya xati uning o‘rnini bosadi.",
    "В Германии требуется заблокированный счёт с подтверждением блокировки (Sperrkonto). История остатка за 28 дней не нужна. Вместо счёта можно предоставить письмо о полной стипендии DAAD или «Эл-юрт умиди», если сумма в месяц не ниже установленного минимума.",
  ]],
  ["USD 20,000 balance certificate (KVAC / embassy requirement)", [
    "Hisobda 20 000 USD borligi haqida ma’lumotnoma (KVAC yoki elchixona talabi)",
    "Справка об остатке 20 000 USD на счёте (требование KVAC или посольства)",
  ]],
  ["Embassy of the Republic of Korea in Uzbekistan", [
    "Koreya Respublikasining O‘zbekistondagi elchixonasi",
    "Посольство Республики Корея в Узбекистане",
  ]],
  ["Korean visa centres ask for a bank balance certificate rather than a day-count history; a full GKS award letter is accepted in place of it.", [
    "Koreya viza markazlari bankdagi qoldiq haqida ma’lumotnoma so‘raydi. Hisobdagi mablag‘ necha kun saqlangani bo‘yicha tarix talab etilmaydi. Uning o‘rniga GKS to‘liq stipendiyasi haqidagi xat qabul qilinadi.",
    "Визовые центры Кореи запрашивают банковскую справку об остатке. История по дням не требуется. Вместо справки принимается письмо о полной стипендии GKS.",
  ]],
  ["CA$20,635 per year of living costs, plus tuition and travel", [
    "Yashash uchun yiliga 20 635 CAD, qo‘shimcha ravishda ta’lim va safar xarajatlari",
    "20 635 CAD в год на проживание, дополнительно обучение и проезд",
  ]],
  ["IRCC — Study permit: proof of funds", [
    "IRCC — o‘qish ruxsatnomasi uchun mablag‘ni tasdiqlash",
    "IRCC — подтверждение средств для разрешения на учёбу",
  ]],
  ["IRCC accepts liquid funds, a Guaranteed Investment Certificate (GIC) through a participating bank, or a scholarship letter. Tuition and travel are shown separately from the living-cost figure.", [
    "IRCC foydalanish mumkin bo‘lgan mablag‘lar, dasturda ishtirok etuvchi bankning kafolatlangan investitsiya sertifikati (GIC) yoki stipendiya xatini qabul qiladi. Ta’lim va safar xarajatlari yashash summasidan alohida ko‘rsatiladi.",
    "IRCC принимает подтверждение доступных средств, гарантированный инвестиционный сертификат (GIC) от банка-участника или письмо о стипендии. Плата за обучение и проезд указывается отдельно от расходов на проживание.",
  ]],
  ["The amount is set by the school on Form I-20 (tuition + living for one academic year)", [
    "O‘quv muassasasi I-20 shaklida belgilaydigan summa (bir o‘quv yili uchun kontrakt va yashash xarajatlari)",
    "Сумму указывает учебное заведение в форме I-20 (обучение и проживание за один учебный год)",
  ]],
  ["U.S. Department of State — student visa", [
    "AQSH Davlat departamenti — talaba vizasi",
    "Госдепартамент США — студенческая виза",
  ]],
  ["There is no single national figure: the I-20 states exactly what must be documented, and a university or assistantship award reduces it line by line.", [
    "Mamlakat bo‘yicha yagona miqdor yo‘q. I-20 shaklida tasdiqlash zarur bo‘lgan summa aniq ko‘rsatiladi. Universitet yoki assistentlik granti tegishli xarajatlarni bandma-band kamaytiradi.",
    "Единой суммы для всей страны нет. В форме I-20 указано, какие средства нужно подтвердить. Стипендия университета или финансирование по программе ассистента уменьшают сумму по соответствующим статьям.",
  ]],
  ["£1,171/month (outside London) × up to 9 months = £10,539", [
    "Londondan tashqarida oyiga 1 171 GBP × ko‘pi bilan 9 oy = 10 539 GBP",
    "За пределами Лондона 1 171 GBP в месяц × до 9 месяцев = 10 539 GBP",
  ]],
  ["Country living-cost benchmark (no single published visa figure on file)", [
    "Mamlakatdagi yashash xarajatlari mo‘ljali (viza uchun yagona rasmiy miqdor qayd etilmagan)",
    "Ориентир расходов на проживание в стране (единая официальная сумма для визы не указана)",
  ]],
]);

export function fundingText(value: string, locale: string): string {
  if (locale !== "uz" && locale !== "ru") return value;
  return translations.get(value)?.[locale === "uz" ? 0 : 1] ?? value;
}
