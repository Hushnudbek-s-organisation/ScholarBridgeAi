export type GuideTopic = { id: string; title: string; hint?: string; keywords: string };

const related: Record<string, string> = {
  universities: "university universities college program programme universitet dastur oliygoh университет вуз программ",
  scholarships: "scholarship scholarships funding grant stipendiya moliya стипенд грант",
  "study-plan": "plan roadmap ielts toefl sat reja test план тест",
  applications: "apply application tracker ariza topshir заявк поступлен",
  tasks: "deadline task calendar muddat vazifa taqvim дедлайн срок задач календар",
  materials: "documents essay sop materials hujjat insho xat документ эссе",
  "materials/documents": "upload document yukla fayl hujjat загрузи файл документ",
  "visa/speaking": "speaking conversation kundalik suhbat interview john rica suhbat gapirish интервью собеседован",
  "visa/daily-speaking": "daily speaking daily conversation kundalik suhbat har kuni разговор ежедневный",
  visa: "visa departure viza виза виз",
  "universities/search": "universitet universitetlar universitetni oliygoh university college program университет вуз",
  "scholarships/browse": "scholarship scholarships grant stipendiya стипенд грант",
  "materials/essays": "essay essays personal statement sop insho esse tavsiyanoma recommendation эссе мотивацион",
  "study-plan/tests": "ielts toefl sat gre imtihon exam mock sinov test экзамен пробный",
  profile: "profile profil профиль",
};

const normalize = (value: string) => value.toLowerCase().replace(/[ʻʼ’‘'`]/g, "").split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2);

export function indexGuide(topics: GuideTopic[]) {
  return topics.map(topic => ({
    topic,
    direct: normalize([topic.title.split("→").at(-1), related[topic.id]].join(" ")),
    details: new Set(normalize(topic.keywords)),
  }));
}

export function rankGuide(index: ReturnType<typeof indexGuide>, question: string, currentId: string) {
  const words = new Set(normalize(question));
  return index.map(({ topic, direct, details }) => {
    let score = 0;
    for (const word of words) {
      if (direct.includes(word)) score += 5;
      else if (direct.some(key => word.startsWith(key) || (word.length > 4 && key.startsWith(word)))) score += 4;
      else if (details.has(word)) score += 1;
    }
    // Prefer a directly relevant pane over the generic hub on ties.
    if (score && topic.id.includes("/") && related[topic.id]) score += 0.25;
    if (score && topic.id === currentId) score += 0.125;
    return { topic, score };
  }).sort((a, b) => b.score - a.score);
}
