// One search entry per task, with terms students actually type.
export const studentTools = [
  [
    "strategy",
    "Rejamni aniqlash",
    "My next step",
    "Моя стратегия",
    "roadmap consultant gap analysis reja strategiya maqsad tayyorlik weekly zaif",
  ],
  [
    "cost",
    "Budjetdan boshlash",
    "Start with my budget",
    "Поиск по бюджету",
    "affordable cheap zero budget funding family xarajat arzon ariza narx valyuta moliya",
  ],
  [
    "forms",
    "Ariza va hujjat tekshiruvi",
    "Forms and documents",
    "Анкеты и документы",
    "screenshot form application passport transcript tarjima letter offer scan skrinshot qabul xati",
  ],
  [
    "story",
    "Esse uchun voqea topish",
    "Explore my story",
    "История для эссе",
    "essay story interview voice profil faoliyat project loyiha achievement CV",
  ],
  [
    "local",
    "Mahalliy ta’lim va oila",
    "Local education and family",
    "Образование и семья",
    "11 yil GPA maktab parent ota ona local test center community Kyrgyz Kazakh Tajik",
  ],
  [
    "safety",
    "Shubhali taklifni tekshirish",
    "Check a suspicious offer",
    "Проверка предложения",
    "scam fraud payment aldov firibgarlik xavf мошенничество",
  ],
  [
    "arrival",
    "Jo‘nash va birinchi oy",
    "Departure and first month",
    "Отъезд и первый месяц",
    "arrival accommodation hostel dormitory housing turar joy visa offer departure",
  ],
] as const;
export type StudentTool = (typeof studentTools)[number][0];
export const forSection: Record<string, StudentTool> = {
  universities: "cost",
  scholarships: "cost",
  funding: "cost",
  materials: "forms",
  applications: "forms",
  profile: "story",
  "study-plan": "strategy",
  tasks: "strategy",
  guidance: "strategy",
  offers: "forms",
  visa: "arrival",
  parent: "local",
  community: "local",
  "post-admission-funding": "arrival",
};
