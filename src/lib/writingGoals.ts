import type { EssayType } from "./essay";

type Lesson = [title: string, action: string, verbs: string];
type Goal = Record<"en" | "uz" | "ru", Lesson>;

const goals: Record<EssayType, Goal> = {
  sop: {
    en: ["Statement of purpose", "Connect one question you explored to a skill you want to develop in the programme.", "investigated · tested · refined"],
    uz: ["Maqsadlar bayoni", "Izlangan masalangizni dasturda rivojlantirmoqchi bo‘lgan ko‘nikmangiz bilan bog‘lang.", "o‘rgandim · sinadim · takomillashtirdim"],
    ru: ["Мотивационное письмо", "Свяжите вопрос, который вы изучали, с навыком, который хотите развить на программе.", "изучать · проверять · совершенствовать"],
  },
  personal_statement: {
    en: ["Personal statement", "Choose a moment when you made a decision. Show how it changed what you did next.", "noticed · reconsidered · chose"],
    uz: ["Shaxsiy esse", "Bir qaror qabul qilgan paytingizni tasvirlang. U keyingi ishingizga qanday ta’sir qildi?", "payqadim · qayta o‘yladim · tanladim"],
    ru: ["Личное эссе", "Опишите момент выбора. Покажите, как принятое решение повлияло на ваш следующий поступок.", "заметить · переосмыслить · выбрать"],
  },
  why_us: {
    en: ["Why this university?", "Name one opportunity you verified. Explain what you would do with it and what you could contribute.", "explore · collaborate · contribute"],
    uz: ["Nega aynan shu universitet?", "Tekshirgan imkoniyatingizni ayting. Undan qanday foydalanasiz va qanday hissa qo‘sha olasiz?", "izlanmoq · hamkorlik qilmoq · hissa qo‘shmoq"],
    ru: ["Почему этот университет?", "Назовите одну проверенную возможность. Как вы ею воспользуетесь и что сможете привнести?", "исследовать · сотрудничать · внести вклад"],
  },
  supplemental: {
    en: ["Supplemental essay", "Answer the exact question first. Keep one example that makes your answer more specific.", "proposed · adapted · solved"],
    uz: ["Qo‘shimcha esse", "Avval savolga bevosita javob bering. Fikringizni aniq ko‘rsatadigan bitta misol keltiring.", "taklif qildim · mosladim · yechdim"],
    ru: ["Дополнительное эссе", "Сначала прямо ответьте на вопрос. Подкрепите ответ одним конкретным примером.", "предложить · адаптировать · решить"],
  },
  scholarship: {
    en: ["Scholarship essay", "Pick an award criterion. Show what you did, who benefited and what the funding would enable.", "organised · mentored · expanded"],
    uz: ["Grant uchun esse", "Grant mezonlaridan birini tanlang. Nima qildingiz, kimga foyda tegdi va grant nimalarga yo‘l ochadi?", "tashkil qildim · yo‘l ko‘rsatdim · kengaytirdim"],
    ru: ["Эссе на стипендию", "Выберите критерий стипендии. Покажите, что вы сделали, кому это помогло и что даст финансирование.", "организовать · наставлять · расширить"],
  },
};

export function essayTypeFor(value: unknown): EssayType {
  return typeof value === "string" && Object.hasOwn(goals, value) ? value as EssayType : "sop";
}

export function writingGoal(type: unknown, locale: string) {
  return goals[essayTypeFor(type)][locale === "uz" || locale === "ru" ? locale : "en"];
}
