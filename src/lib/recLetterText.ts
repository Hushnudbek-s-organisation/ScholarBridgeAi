/** Application text only. Insert student-provided values verbatim, on the server. */
const en = {
  student: "the student",
  gpa: (gpa: string, scale: string) =>
    `GPA ${gpa} on a ${scale} scale`,
  noGpa: "GPA and scale",
  noTest: "English test score",
  olympiad: "Olympiad",
  award: "Award",
  competition: "Competition",
  noAwards: "Awards, olympiads or competitions",
  leadership: "Leadership",
  noLeadership: "Leadership roles",
  research: "Research",
  project: "Project",
  noResearch: "Research or projects",
  work: (years: string) =>
    `${years} year${Number(years) > 1 ? "s" : ""} of work experience`,
  community: "Community",
  noVolunteer: "Volunteering or community activity",
  noMajor: "Intended major or program",
  programme: (university: string, major: string) =>
    `the ${university} program in ${major}`,
  university: (title: string) =>
    `the ${title} program`,
  major: (major: string) =>
    `a ${major} program`,
  intended: "the student's intended program",
  target: "the intended program",
  note: (context: string) =>
    `Student-provided relationship note to verify: “${context}”. Rewrite it in your own voice, add the length of the relationship and the specific class, project, or setting, and remove anything you cannot confirm.`,
  noNote: "State your professional relationship to the applicant, how long you have known their work, and the specific class, project, or setting where you observed them. Explain the basis on which you can evaluate their work.",
  opening: "Opening and relationship",
  introduction: (name: string, program: string, relationship: string) =>
    `I am pleased to recommend ${name} for ${program}. ${relationship} Identify the applicant's intended degree or field precisely, and keep the opening direct and professional.`,
  academics: "Academic strengths",
  grades: (facts: string, name: string, major: string) =>
    `Profile facts to verify before mentioning: ${facts}. Use these only if they are accurate and relevant; a score is background context, not proof of something you personally observed. Describe one course assignment, question, or challenge you directly supervised: what ${name} did, how they approached it, and what specific evidence showed their reasoning, persistence, or growth. Connect that example to the demands of ${major} without relying on grades alone.`,
  achievements: "Recognition and achievement",
  distinctions: (items: string) =>
    `The profile records: ${items}. Select only distinctions you can verify or discuss from direct knowledge. Name the year, level, and the student's contribution where known; then explain what the achievement required and why it is relevant. Avoid presenting a list of awards without context or overstating the student's role.`,
  initiative: "Leadership, research, and initiative",
  examples: (items: string) =>
    `Profile examples to review: ${items}. Select examples that are relevant to the prompt and that you personally observed or can verify; there is no universal number. For each selected example, describe the student's responsibility, the challenge or question, their action, and the observable result. Add dates or scope only when accurate, and follow the letter's instructions and length limit.`,
  character: "Character and commitment",
  service: (items: string, name: string) =>
    `The profile also lists: ${items}. If you observed this work, describe one specific moment that demonstrates reliability, empathy, or initiative: the context, what ${name} did, who benefited, and what changed. Prefer a verifiable example over broad adjectives, and do not imply a result you did not see.`,
  experience: "Professional experience",
  job: (years: string) =>
    `The profile reports ${years} year${Number(years) > 1 ? "s" : ""} of work experience, but does not name a role here. Ask the student for the position, dates, responsibilities, and a result before mentioning it. Discuss only work you have directly observed or can independently verify.`,
  focus: "Student-requested emphasis — verify before use",
  requested: (note: string) =>
    `The student asked you to consider: “${note}”. Treat this as a request for focus, not as a verified claim. Keep it only if it matches your own observations and support it with a concrete example; you are free to revise or omit it.`,
  suggestion: "Student-suggested example — verify before use",
  suggested: (note: string) =>
    `The student suggested this possible example: “${note}”. Confirm the names, dates, setting, and the student's exact contribution. Use it only if you observed it directly or can verify it independently, then explain the context, action, and outcome in your own words.`,
  closing: "Closing endorsement",
  close: (name: string, major: string) =>
    `Close with a clear, calibrated recommendation for ${name}${major ? ` in ${major}` : ""}. Summarize the most relevant examples you personally support, as the letter's purpose and length allow. Use a comparative statement only if you can substantiate it; invite the committee to contact you with further questions.`,
  deadline: (date: string) =>
    `Confirm the ${date} deadline and submission process with the recommender. Agree on a request and delivery schedule that works for them, and verify the portal cutoff, time zone, and instructions.`,
  timing: "Ask the recommender what timing works for them, then confirm the programme deadline and submission process from official instructions; there is no universal lead time.",
  materials: "Share only the materials the recommender requests or needs, such as a current CV, transcript, statement, programme link, or verified deadlines. Check profile facts against official records.",
  qualities: "Discuss the qualities the programme asks the letter to address and relevant examples the recommender can personally verify. There is no universal example count; the writer should use their own voice.",
  submission: "Confirm the submission method, portal link, required forms, and time zone. Agree on any reminder timing with the recommender and follow their preference.",
  thank: "After submission, thank the recommender and let them know the outcome when appropriate; keep a record of each letter's university and deadline.",
};

const uz: typeof en = {
  student: "talaba",
  gpa: (gpa: string, scale: string) =>
    `GPA ${scale} ballik tizimda ${gpa}`,
  noGpa: "GPA va baholash tizimi",
  noTest: "Ingliz tili imtihoni natijasi",
  olympiad: "Olimpiada",
  award: "Mukofot",
  competition: "Tanlov",
  noAwards: "Mukofotlar, olimpiadalar yoki tanlovlar",
  leadership: "Yetakchilik",
  noLeadership: "Yetakchilik tajribasi",
  research: "Tadqiqot",
  project: "Loyiha",
  noResearch: "Tadqiqotlar yoki loyihalar",
  work: (years: string) =>
    `${years} yillik ish tajribasi`,
  community: "Jamoat ishlari",
  noVolunteer: "Ko‘ngillilik yoki jamoat ishlari",
  noMajor: "Tanlangan yo‘nalish yoki dastur",
  programme: (university: string, major: string) =>
    `${university} — «${major}» dasturi`,
  university: (title: string) =>
    `«${title}» dasturi`,
  major: (major: string) =>
    `«${major}» yo‘nalishi`,
  intended: "talaba tanlagan dastur",
  target: "tanlangan dastur",
  note: (context: string) =>
    `Talabaning tanishligingiz haqidagi «${context}» degan izohini tekshirib, o‘z so‘zlaringiz bilan ifodalang. Qachondan beri, qaysi darsda, loyihada yoki qanday vaziyatda tanishganingizni ko‘rsating. Tasdiqlay olmaydigan ma’lumotni olib tashlang.`,
  noNote: "Talabani qaysi kasbiy vazifada va qancha vaqtdan beri bilishingizni ayting. Uning ishini qaysi darsda, loyihada yoki vaziyatda kuzatganingizni va qanday asosda baholay olishingizni tushuntiring.",
  opening: "Kirish va tanishuv tarixi",
  introduction: (name: string, program: string, relationship: string) =>
    `${program} uchun quyidagi nomzodni mamnuniyat bilan tavsiya qilaman — ${name}. ${relationship} Talaba tanlagan daraja yoki yo‘nalishni aniq ko‘rsating. Kirish qismini qisqa va rasmiy uslubda yozing.`,
  academics: "O‘qishdagi kuchli tomonlar",
  grades: (facts: string, name: string, major: string) =>
    `Profil ma’lumotlarini keltirishdan oldin tekshiring — ${facts}. Faqat aniq va mavzuga mos ma’lumotni ishlating. Ballar umumiy tasavvur beradi, lekin shaxsiy kuzatuvingiz o‘rnini bosa olmaydi. O‘zingiz nazorat qilgan topshiriq, savol yoki muammoni tasvirlang. ${name} nima qildi va qanday yo‘l tutdi? Fikrlashi, qat’iyati yoki o‘sishi nimada ko‘rindi? Misolni «${major}» talablari bilan bog‘lang, faqat baholarga tayanmang.`,
  achievements: "E’tirof va yutuqlar",
  distinctions: (items: string) =>
    `Profilda quyidagi yutuqlar qayd etilgan — ${items}. Faqat o‘zingiz bilgan yoki tekshira oladigan yutuqlarni tanlang. Ma’lum bo‘lsa, yili, darajasi va talabaning hissasini ayting. Buning uchun nima talab etilganini va yutuqning ahamiyatini tushuntiring. Mukofotlarni shunchaki sanab o‘tmang, talabaning rolini oshirib ko‘rsatmang.`,
  initiative: "Yetakchilik, tadqiqot va tashabbus",
  examples: (items: string) =>
    `Profildagi misollarni ko‘rib chiqing — ${items}. Savolga mos, o‘zingiz kuzatgan yoki tekshira oladigan misollarni tanlang. Ularning soni uchun umumiy qoida yo‘q. Har birida talabaning mas’uliyati, muammo yoki savol, qilgan ishi va kuzatilgan natijani ko‘rsating. Sana va ko‘lamni faqat aniq bo‘lsa kiriting. Xat uchun berilgan ko‘rsatmalar va hajm chegarasiga rioya qiling.`,
  character: "Shaxsiy fazilatlar va mas’uliyat",
  service: (items: string, name: string) =>
    `Profilda jamoat ishlari ham keltirilgan — ${items}. Agar buni kuzatgan bo‘lsangiz, ishonchlilik, hamdardlik yoki tashabbuskorlikni ko‘rsatadigan bir vaziyatni tasvirlang. Vaziyat qanday edi, ${name} nima qildi, kimga foydasi tegdi va nima o‘zgardi? Umumiy ta’rif o‘rniga tekshiriladigan misol keltiring. O‘zingiz ko‘rmagan natijani tasdiqlamang.`,
  experience: "Kasbiy tajriba",
  job: (years: string) =>
    `Profilda ${years} yillik ish tajribasi ko‘rsatilgan, ammo lavozim yozilmagan. Buni xatga kiritishdan oldin talabadan lavozim, sanalar, vazifalar va natijani so‘rang. Faqat o‘zingiz kuzatgan yoki mustaqil tasdiqlay oladigan ishni tasvirlang.`,
  focus: "Talabaning iltimosi — ishlatishdan oldin tekshiring",
  requested: (note: string) =>
    `Talaba «${note}» degan jihatga e’tibor berishingizni so‘radi. Uni o‘z kuzatuvingizga mos kelsagina aniq misol bilan tasdiqlang. Matnni erkin o‘zgartirishingiz yoki bu qismni olib tashlashingiz mumkin.`,
  suggestion: "Talaba taklif qilgan misol — avval tekshiring",
  suggested: (note: string) =>
    `Talaba «${note}» misolini taklif qildi. Ismlar, sanalar, vaziyat va talabaning aniq hissasini tekshiring. Bu holatni o‘zingiz kuzatgan yoki mustaqil tekshira olsangizgina kiriting. Vaziyat, qilingan ish va natijani o‘z so‘zlaringiz bilan bayon qiling.`,
  closing: "Yakuniy tavsiya",
  close: (name: string, major: string) =>
    `Xatni nomzod (${name})${major ? ` va «${major}» yo‘nalishi` : ""} bo‘yicha aniq va asosli tavsiya bilan yakunlang. Xatning maqsadi va hajmiga mos ravishda o‘zingiz tasdiqlay oladigan eng muhim misollarni umumlashtiring. Taqqoslashni faqat asoslay olsangiz ishlating. Komissiyaga qo‘shimcha savollar bilan sizga murojaat qilishni taklif eting.`,
  deadline: (date: string) =>
    `Tavsiyachi bilan topshirish sanasini (${date}) va tartibini tekshiring. Unga qulay so‘rov va yuborish jadvalini kelishib oling. Portaldagi oxirgi vaqt, vaqt mintaqasi va ko‘rsatmalarni tekshiring.`,
  timing: "Tavsiyachidan qaysi muddat qulayligini so‘rang. Dasturning rasmiy ko‘rsatmalaridan oxirgi muddat va yuborish tartibini tekshiring. Qancha vaqt oldin so‘rash bo‘yicha umumiy qoida yo‘q.",
  materials: "Tavsiyachiga faqat so‘ragan yoki zarur bo‘lgan materiallarni bering. Masalan, yangilangan CV, baholar qaydnomasi, motivatsion xat, dastur havolasi yoki tasdiqlangan muddatlar. Profil ma’lumotlarini rasmiy hujjatlar bilan solishtiring.",
  qualities: "Dastur qaysi fazilatlarni yoritishni so‘raganini va tavsiyachi shaxsan tasdiqlay oladigan misollarni muhokama qiling. Misollar soni uchun umumiy qoida yo‘q. Muallif o‘z so‘zlari bilan yozishi kerak.",
  submission: "Yuborish usuli, portal havolasi, kerakli shakllar va vaqt mintaqasini tekshiring. Qachon eslatish qulayligini tavsiyachi bilan kelishib oling va uning istagini inobatga oling.",
  thank: "Xat yuborilgach, tavsiyachiga rahmat ayting. O‘rinli bo‘lsa, natijani ham bildiring. Har bir xat uchun universitet va oxirgi muddatni yozib boring.",
};

const ru: typeof en = {
  student: "кандидат",
  gpa: (gpa: string, scale: string) =>
    `Средний балл (GPA) по шкале до ${scale} — ${gpa}`,
  noGpa: "Средний балл (GPA) и шкала оценивания",
  noTest: "Результат экзамена по английскому",
  olympiad: "Олимпиада",
  award: "Награда",
  competition: "Конкурс",
  noAwards: "Награды, олимпиады или конкурсы",
  leadership: "Руководящая роль",
  noLeadership: "Опыт руководства",
  research: "Исследование",
  project: "Проект",
  noResearch: "Исследования или проекты",
  work: (years: string) =>
    `Стаж работы в годах — ${years}`,
  community: "Общественная работа",
  noVolunteer: "Волонтёрство или общественная работа",
  noMajor: "Желаемая специальность или программа",
  programme: (university: string, major: string) =>
    `программа «${major}» в ${university}`,
  university: (title: string) =>
    `программа «${title}»`,
  major: (major: string) =>
    `программа по направлению «${major}»`,
  intended: "выбранная кандидатом программа",
  target: "выбранная программа",
  note: (context: string) =>
    `Проверьте описание вашего знакомства со слов кандидата («${context}») и изложите их своими словами. Укажите, как давно вы знакомы и в рамках какого курса, проекта или события работали вместе. Уберите всё, что не можете подтвердить.`,
  noNote: "Расскажите о характере ваших профессиональных отношений с кандидатом и о том, как давно вы знакомы с его работой. Назовите курс, проект или обстоятельства, в которых наблюдали за этой работой, и объясните, на чём основана ваша оценка.",
  opening: "Вступление и история знакомства",
  introduction: (name: string, program: string, relationship: string) =>
    `С удовольствием рекомендую следующего кандидата — ${name}. Цель поступления — ${program}. ${relationship} Точно укажите интересующую кандидата степень или область обучения. Сделайте вступление кратким и деловым.`,
  academics: "Академические достижения",
  grades: (facts: string, name: string, major: string) =>
    `Проверьте данные анкеты, прежде чем ссылаться на них — ${facts}. Оставьте только точные и уместные сведения. Баллы дают контекст, но не заменяют личных наблюдений. Опишите задание, вопрос или трудность, с которыми кандидат работал под вашим руководством. Как действовал кандидат (${name})? Что показало ход мыслей, настойчивость или прогресс? Свяжите пример с требованиями направления «${major}», не ограничиваясь оценками.`,
  achievements: "Награды и достижения",
  distinctions: (items: string) =>
    `В анкете перечислены следующие достижения — ${items}. Выберите только те, которые можете подтвердить лично или проверить. Если известно, укажите год, уровень и вклад кандидата. Объясните, чего потребовало достижение и почему оно важно. Избегайте перечисления наград без пояснений и не преувеличивайте роль кандидата.`,
  initiative: "Лидерство, исследования и инициатива",
  examples: (items: string) =>
    `Изучите примеры из анкеты — ${items}. Выберите уместные случаи, которые наблюдали лично или можете подтвердить. Единого требования к количеству примеров нет. Опишите ответственность кандидата, задачу или вопрос, действия и видимый результат. Указывайте даты и масштаб только при наличии точных данных. Соблюдайте инструкции и ограничения по объёму письма.`,
  character: "Личные качества и ответственность",
  service: (items: string, name: string) =>
    `В анкете также указано следующее — ${items}. Если вы наблюдали эту работу, опишите конкретный случай, который показывает надёжность, отзывчивость или инициативу. Какова была ситуация, что сделал кандидат (${name}), кому это помогло и что изменилось? Подкрепляйте оценку проверяемым примером. Не приписывайте кандидату результаты, которых вы не видели.`,
  experience: "Профессиональный опыт",
  job: (years: string) =>
    `Указанный в анкете стаж в годах — ${years}. Должность здесь не указана. Прежде чем упоминать опыт, уточните должность, даты, обязанности и результат. Описывайте только ту работу, которую наблюдали сами или можете проверить независимо.`,
  focus: "Пожелание кандидата — проверьте перед использованием",
  requested: (note: string) =>
    `Кандидат просит сделать акцент на следующем пожелании — «${note}». Сначала проверьте его. Учитывайте его, только если оно согласуется с вашими наблюдениями, и подкрепите конкретным примером. Вы можете изменить формулировку или опустить этот пункт.`,
  suggestion: "Пример от кандидата — проверьте перед использованием",
  suggested: (note: string) =>
    `Кандидат предлагает пример «${note}». Проверьте имена, даты, обстоятельства и личный вклад кандидата. Используйте только случай, который наблюдали сами или можете подтвердить независимо. Своими словами опишите ситуацию, действия и результат.`,
  closing: "Заключительная рекомендация",
  close: (name: string, major: string) =>
    `Завершите письмо чёткой и взвешенной рекомендацией для кандидата (${name})${major ? ` по направлению «${major}»` : ""}. С учётом цели и объёма письма обобщите самые важные примеры, которые можете подтвердить лично. Используйте только обоснованные сравнения. Предложите комиссии связаться с вами, если возникнут дополнительные вопросы.`,
  deadline: (date: string) =>
    `Сверьте с автором рекомендации срок подачи (${date}) и порядок отправки. Согласуйте удобные для него сроки запроса и отправки, проверьте время закрытия портала, часовой пояс и инструкции.`,
  timing: "Уточните у автора рекомендации удобные сроки. Проверьте крайний срок и порядок отправки в официальных инструкциях программы. Единого правила о том, за сколько времени обращаться, нет.",
  materials: "Передайте только запрошенные или необходимые материалы, например актуальное резюме, выписку оценок, мотивационное письмо, ссылку на программу или подтверждённые сроки. Сверьте данные анкеты с официальными документами.",
  qualities: "Обсудите качества, о которых просит рассказать программа, и уместные примеры, которые автор рекомендации может подтвердить лично. Обязательного для всех числа примеров нет. Важно, чтобы автор писал своими словами.",
  submission: "Уточните способ отправки, ссылку на портал, необходимые формы и часовой пояс. Согласуйте с автором удобное время напоминаний и следуйте договорённости.",
  thank: "После отправки поблагодарите автора и при необходимости сообщите о результате. Для каждого письма записывайте университет и срок подачи.",
};

export const recLetterText = { en, uz, ru };
