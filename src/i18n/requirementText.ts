/** Built-in checklist labels in preview and saved applications share a single translation. */
const translations = new Map<string, readonly [uz: string, ru: string]>([
  ["Passport", ["Pasport", "Паспорт"]],
  ["Valid for at least 6 months beyond your study period.", [
    "O‘qish tugaganidan keyin ham kamida 6 oy amal qilishi kerak.",
    "Срок действия должен истекать как минимум через 6 месяцев после окончания учёбы.",
  ]],
  ["Official transcript", ["Baholar to‘g‘risidagi rasmiy ko‘chirma", "Официальная выписка оценок"]],
  ["Issued by your school or university, sealed where required.", [
    "Maktab yoki universitet beradi. Talab qilinsa, muhrlangan bo‘lishi kerak.",
    "Выдаётся школой или университетом. При необходимости подаётся в запечатанном виде.",
  ]],
  ["Academic CV", ["Akademik rezyume", "Академическое резюме"]],
  ["Use your Answer Vault and Activity Portfolio to build it.", [
    "Rezyumeni tuzishda saqlangan javoblaringiz va faoliyat portfelingizdan foydalaning.",
    "Используйте сохранённые ответы и портфолио достижений, чтобы составить резюме.",
  ]],
  ["Personal statement", ["Shaxsiy esse", "Личное эссе"]],
  ["Adapt your vault answers to this university — do not paste the same text everywhere.", [
    "Saqlangan javoblaringizni shu universitetga moslang. Hammasiga bir xil matn yubormang.",
    "Адаптируйте сохранённые ответы к этому университету. Избегайте одинакового текста во всех заявках.",
  ]],
  ["Recommendation letter", ["Tavsiyanoma", "Рекомендательное письмо"]],
  ["Request from a teacher or mentor who knows your work.", [
    "Ishingizni yaxshi biladigan o‘qituvchi yoki ustozdan so‘rang.",
    "Обратитесь к преподавателю или наставнику, который хорошо знает вашу работу.",
  ]],
  ["Proof of funds", ["Mablag‘ mavjudligini tasdiqlovchi hujjat", "Подтверждение наличия средств"]],
  ["Bank statement or sponsor letter covering the first year.", [
    "Birinchi yil xarajatlarini qoplay olishingizni ko‘rsatuvchi bank ko‘chirmasi yoki homiylik xati.",
    "Выписка из банка или письмо спонсора, подтверждающее покрытие расходов за первый год.",
  ]],
  ["Final review & submission", ["Yakuniy tekshiruv va yuborish", "Итоговая проверка и отправка"]],
  ["Check every item, then submit on the official portal.", [
    "Har bir bandni tekshirib, arizani rasmiy portal orqali yuboring.",
    "Проверьте каждый пункт и подайте заявку на официальном портале.",
  ]],
  ["Secondary-school diploma / graduation certificate", [
    "O‘rta ta’lim to‘g‘risidagi attestat yoki bitiruv guvohnomasi",
    "Аттестат о среднем образовании или свидетельство об окончании школы",
  ]],
  ["Transcript of grades (all years)", [
    "Barcha o‘quv yillari uchun baholar ko‘chirmasi",
    "Выписка оценок за все годы учёбы",
  ]],
  ["Certified translation + apostille where required", [
    "Zarur bo‘lsa, tasdiqlangan tarjima va apostil",
    "Заверенный перевод и апостиль, если требуются",
  ]],
  ["IELTS Academic / TOEFL iBT / Duolingo — one accepted test", [
    "Qabul qilinadigan imtihonlardan biri — IELTS Academic, TOEFL iBT yoki Duolingo",
    "Один из принимаемых экзаменов — IELTS Academic, TOEFL iBT или Duolingo",
  ]],
  ["Some programmes waive the test with an English-medium diploma", [
    "Ayrim dasturlar ingliz tilida o‘qiganlikni tasdiqlovchi diplom bo‘lsa, imtihondan ozod qiladi",
    "Некоторые программы освобождают от экзамена при наличии диплома об обучении на английском",
  ]],
  ["SAT / ACT for US undergraduate admission", [
    "AQSH bakalavriatiga kirish uchun SAT yoki ACT",
    "SAT или ACT для поступления на бакалавриат в США",
  ]],
  ["Subject or entrance exam where the programme lists one", [
    "Dasturda ko‘rsatilgan bo‘lsa, fan bo‘yicha yoki kirish imtihoni",
    "Предметный или вступительный экзамен, если он указан в требованиях программы",
  ]],
  ["Passport valid for the full study period", [
    "Butun o‘qish davrida amal qiladigan pasport",
    "Паспорт, действительный в течение всего срока обучения",
  ]],
  ["CV or activity list", ["Rezyume yoki faoliyat turlari ro‘yxati", "Резюме или перечень занятий и достижений"]],
  ["Portfolio for art, design or architecture", [
    "San’at, dizayn yoki arxitektura uchun portfolio",
    "Портфолио для искусства, дизайна или архитектуры",
  ]],
  ["Personal statement or motivation letter", ["Shaxsiy esse yoki motivatsion xat", "Личное эссе или мотивационное письмо"]],
  ["Programme-specific supplementary essays", [
    "Dasturga xos qo‘shimcha esselar",
    "Дополнительные эссе по требованиям программы",
  ]],
  ["1–3 academic reference letters", ["1–3 ta akademik tavsiyanoma", "1–3 академических рекомендательных письма"]],
  ["School counsellor report (US-style applications)", [
    "Maktab maslahatchisining hisoboti (AQSH shaklidagi arizalar uchun)",
    "Отчёт школьного консультанта для заявок американского образца",
  ]],
  ["Proof of funds or sponsorship declaration", [
    "Mablag‘ mavjudligini tasdiqlovchi hujjat yoki homiylik bayonoti",
    "Подтверждение наличия средств или спонсорское заявление",
  ]],
  ["Scholarship applications submitted separately", [
    "Stipendiya uchun arizalar alohida topshiriladi",
    "Заявки на стипендии подаются отдельно",
  ]],
  ["Online application form + fee", ["Onlayn ariza va ariza to‘lovi", "Электронная анкета и сбор за подачу заявки"]],
  ["Interview if the programme requires one", ["Dastur talab qilsa, suhbat", "Собеседование, если его требует программа"]],
  ["Bachelor's degree certificate", ["Bakalavr diplomi", "Диплом бакалавра"]],
  ["Full academic transcript", ["Baholarning to‘liq ko‘chirmasi", "Полная выписка оценок"]],
  ["IELTS Academic / TOEFL iBT / Duolingo", [
    "IELTS Academic, TOEFL iBT yoki Duolingo",
    "IELTS Academic, TOEFL iBT или Duolingo",
  ]],
  ["Medium-of-instruction certificate if the test is waived", [
    "Imtihondan ozod etilganda ta’lim tili to‘g‘risida ma’lumotnoma",
    "Справка о языке обучения при освобождении от экзамена",
  ]],
  ["GRE / GMAT where the programme requires it", [
    "Dastur talab qilsa, GRE yoki GMAT",
    "GRE или GMAT, если требуется программой",
  ]],
  ["Subject test for some quantitative programmes", [
    "Ayrim matematik yo‘nalishlar uchun fan bo‘yicha imtihon",
    "Предметный тест для некоторых программ с количественными методами",
  ]],
  ["CV focused on academic and professional work", [
    "Ta’lim va kasbiy tajribaga urg‘u berilgan rezyume",
    "Резюме с акцентом на академический и профессиональный опыт",
  ]],
  ["Research proposal (research-based programmes)", [
    "Tadqiqot taklifi (ilmiy tadqiqotga asoslangan dasturlar uchun)",
    "Исследовательское предложение для научных программ",
  ]],
  ["Statement of purpose", ["O‘qish maqsadi haqida bayonot", "Письмо о целях обучения"]],
  ["Writing sample for humanities and social sciences", [
    "Gumanitar va ijtimoiy fanlar uchun yozma ish namunasi",
    "Образец письменной работы для гуманитарных и общественных наук",
  ]],
  ["2–3 reference letters, at least one academic", [
    "2–3 ta tavsiyanoma, kamida bittasi akademik bo‘lishi kerak",
    "2–3 рекомендации, в том числе хотя бы одна академическая",
  ]],
  ["Referee emails confirmed before the deadline", [
    "Tavsiyachilarning elektron pochta manzillarini muddatdan oldin tasdiqlash",
    "Проверка адресов электронной почты рекомендателей до срока подачи",
  ]],
  ["Proof of funds or scholarship award letter", [
    "Mablag‘ mavjudligini tasdiqlovchi hujjat yoki stipendiya berilgani haqidagi xat",
    "Подтверждение наличия средств или письмо о назначении стипендии",
  ]],
  ["Assistantship or funding application", [
    "Assistentlik yoki moliyalashtirish uchun ariza",
    "Заявка на место ассистента или на финансирование",
  ]],
  ["Interview or admissions test where required", [
    "Talab qilinsa, suhbat yoki kirish imtihoni",
    "Собеседование или вступительное испытание, если требуется",
  ]],
  ["Master's degree certificate and transcript", [
    "Magistr diplomi va baholar ko‘chirmasi",
    "Диплом магистра и выписка оценок",
  ]],
  ["IELTS Academic / TOEFL iBT", ["IELTS Academic yoki TOEFL iBT", "IELTS Academic или TOEFL iBT"]],
  ["Institution-specific minimum band often higher than taught programmes", [
    "Universitet belgilagan eng kam ball ko‘pincha darslarga asoslangan dasturlardagidan yuqori bo‘ladi",
    "Вуз нередко устанавливает более высокий минимальный балл, чем для программ с упором на занятия",
  ]],
  ["GRE where the department requires it", ["Kafedra talab qilsa, GRE", "GRE, если требуется кафедрой"]],
  ["Departmental entrance examination in some countries", [
    "Ayrim mamlakatlarda kafedra kirish imtihoni",
    "Вступительный экзамен кафедры в некоторых странах",
  ]],
  ["Academic CV with publications and conference talks", [
    "Nashrlar va konferensiya ma’ruzalari ko‘rsatilgan akademik rezyume",
    "Академическое резюме с публикациями и выступлениями на конференциях",
  ]],
  ["Research proposal with a defined question and method", [
    "Savoli va usuli aniq belgilangan tadqiqot taklifi",
    "Проект исследования с конкретным вопросом и методом",
  ]],
  ["Statement of research interests", ["Ilmiy qiziqishlar haqida bayonot", "Описание научных интересов"]],
  ["Sample of academic writing", ["Akademik yozma ish namunasi", "Образец научной работы"]],
  ["2–3 academic references, ideally one from a potential supervisor", [
    "2–3 ta akademik tavsiyanoma. Bittasi bo‘lajak ilmiy rahbardan bo‘lsa yaxshi",
    "2–3 академические рекомендации, желательно одна от потенциального научного руководителя",
  ]],
  ["Confirm a supervisor's interest before applying where the system expects it", [
    "Talab qilinsa, ariza topshirishdan oldin ilmiy rahbarning roziligini oling",
    "Если это предусмотрено, до подачи заявки подтвердите заинтересованность научного руководителя",
  ]],
  ["Funding plan, studentship or scholarship application", [
    "Moliyalashtirish rejasi, tadqiqot granti yoki stipendiya uchun ariza",
    "План финансирования, заявка на исследовательский грант или стипендию",
  ]],
  ["Proof of funds if self-funded", [
    "O‘z hisobidan o‘qiydiganlar uchun mablag‘ni tasdiqlovchi hujjat",
    "Подтверждение наличия средств при самостоятельной оплате",
  ]],
  ["Panel or supervisor interview", [
    "Komissiya yoki ilmiy rahbar bilan suhbat",
    "Собеседование с комиссией или научным руководителем",
  ]],
  ["Published programme requirements", ["Dastur e’lon qilgan talablar", "Опубликованные требования программы"]],
  ["Pay on the university's official portal and keep the receipt.", [
    "Universitetning rasmiy portalida to‘lang va kvitansiyani saqlang.",
    "Оплатите сбор на официальном портале университета и сохраните квитанцию.",
  ]],
  ["Add your GPA in Profile", ["Profilingizga GPA ko‘rsatkichini kiriting", "Укажите средний балл (GPA) в профиле"]],
  ["Original GPA and published minimum need comparable native scales; no planning conversion is used.", [
    "GPA va e’lon qilingan eng kam ballning asl shkalalari taqqoslashga mos bo‘lishi kerak. Reja uchun hisoblangan taxminiy ball ishlatilmaydi.",
    "Исходная шкала GPA должна быть сопоставима со шкалой опубликованного минимума. Оценочный пересчёт из плана не используется.",
  ]],
  ["Published English alternatives/operator need review; separate tests are not cumulative blockers", [
    "Ingliz tili imtihonlari bir-birini almashtira olishini tekshiring. Har birini alohida topshirish shart deb hisoblanmaydi.",
    "Проверьте, какие экзамены по английскому могут заменять друг друга. Система не требует сдачи всех экзаменов одновременно.",
  ]],
  ["No IELTS score on your profile yet", ["Profilingizda hali IELTS natijasi yo‘q", "В профиле пока нет результата IELTS"]],
  ["No SAT score on your profile yet", ["Profilingizda hali SAT natijasi yo‘q", "В профиле пока нет результата SAT"]],
  ["No DET score on your profile yet", ["Profilingizda hali DET natijasi yo‘q", "В профиле пока нет результата DET"]],
  ["Record a comparable TOEFL scale, exam date and validity in Profile", [
    "Profilingizga TOEFL uchun mos baholash shkalasi, imtihon sanasi va amal qilish muddatini kiriting",
    "Укажите в профиле сопоставимую шкалу TOEFL, дату экзамена и срок действия результата",
  ]],
  ["Marked as paid", ["To‘langan deb belgilangan", "Отмечено как оплаченное"]],
  ["Not marked as paid yet", ["Hali to‘langan deb belgilanmagan", "Оплата пока не отмечена"]],
  ["In your vault", ["Saqlangan hujjatlaringizda bor", "Есть в вашем хранилище"]],
  ["Not in your vault yet", ["Hali saqlanmagan", "В вашем хранилище пока нет"]],
  ["No plan score yet", ["Hali maqsadli ball belgilanmagan", "Целевой балл пока не указан"]],
  ["Published allOf / anyOf requirements; checklist completion is not admission eligibility.", [
    "Barcha talablar yoki ulardan kamida bittasi bajarilishi kerakligi e’lon qilingan. Ro‘yxatni to‘ldirish qabul talablariga muvofiqlikni anglatmaydi.",
    "Опубликованные условия требуют выполнения всех или хотя бы одного пункта. Заполнение списка само по себе не подтверждает соответствие требованиям приёма.",
  ]],
]);


// Recognize only complete values emitted by the requirements engine. Institution
// text, student-provided notes, scores and currency amounts remain untouched.
export function requirementText(value: string, locale: string): string {
  if (locale !== "uz" && locale !== "ru") return value;
  const uz = locale === "uz";
  const known = translations.get(value);
  if (known) return known[uz ? 0 : 1];
  const test = /^(IELTS|TOEFL|SAT|Duolingo English Test) — (\d+(?:\.\d+)?) minimum(?: \(([^)]+)\))?$/.exec(value);
  if (test) {
    const scale = test[3] === "scale not recorded" ? (uz ? "shkala ko‘rsatilmagan" : "шкала не указана") : test[3];
    return `${test[1]} — ${uz ? "kamida" : "минимум"} ${test[2]}${scale ? ` (${scale})` : ""}`;
  }
  const gpa = /^Minimum GPA — ([\d.]+) \((?:published scale not recorded|([\d.]+) scale)\)$/.exec(value);
  if (gpa) {
    const scale = gpa[2]
      ? (uz ? `${gpa[2]} ballik tizim` : `шкала до ${gpa[2]}`)
      : (uz ? "rasmiy shkala ko‘rsatilmagan" : "официальная шкала не указана");
    return `${uz ? "Eng kam GPA" : "Минимальный GPA"} — ${gpa[1]} (${scale})`;
  }
  const fee = /^Application fee — (\$[\d.,]+)$/.exec(value);
  if (fee) return `${uz ? "Ariza to‘lovi" : "Сбор за подачу заявки"} — ${fee[1]}`;
  const score = /^Current ([\d.]+) · target ([\d.]+)$/.exec(value);
  if (score) return uz ? `Hozirgi ball ${score[1]} · maqsad ${score[2]}` : `Сейчас ${score[1]} · цель ${score[2]}`;
  const current = /^Your ([\d.]+) \(([\d.]+) scale\)$/.exec(value);
  if (current) return uz ? `Sizning natijangiz ${current[1]} (${current[2]} ballik tizim)` : `Ваш результат ${current[1]} (шкала до ${current[2]})`;
  const plan = /^Planned score ([\d.]+)$/.exec(value);
  if (plan) return uz ? `Rejadagi ball ${plan[1]}` : `Целевой балл ${plan[1]}`;
  const sent = /^(\d+) of (\d+) submitted$/.exec(value);
  if (sent) return uz ? `${sent[2]} tadan ${sent[1]} tasi yuborildi` : `Отправлено ${sent[1]} из ${sent[2]}`;
  return value;
}
