import type { Activity } from "./speakingPractice";
import type { SpeakerStyle } from "./daily-speaking";

// Questions and sentence starters are intentionally in the exercise language.
// Translation of the surrounding instructions follows the student's UI language.
const situations: Record<string, [opening: string, stop: string, delay: string, alternative: string]> = {
  en: ["Hi! Are you waiting for the bus to campus too?", "Which stop do you need?", "How much time do we have before your class?", "What should we do if the next bus is full?"],
  de: ["Warten Sie auch auf den Bus zur Uni?", "Wo müssen Sie aussteigen?", "Wann beginnt Ihr Kurs?", "Was machen wir, wenn der Bus voll ist?"],
  nl: ["Wacht je ook op de bus naar de universiteit?", "Waar moet je uitstappen?", "Hoe laat begint je college?", "Wat doen we als de bus vol is?"],
  ja: ["大学行きのバスを待っていますか？", "どこで降りますか？", "授業は何時からですか？", "バスが満員だったら、どうしましょうか？"],
  fr: ["Vous attendez aussi le bus pour la fac ?", "À quel arrêt descendez-vous ?", "À quelle heure commence votre cours ?", "Que fera-t-on si le bus est plein ?"],
  sv: ["Väntar du också på bussen till universitetet?", "Var ska du gå av?", "När börjar din föreläsning?", "Vad gör vi om bussen är full?"],
  es: ["¿También esperas el autobús a la universidad?", "¿En qué parada te bajas?", "¿A qué hora empieza tu clase?", "¿Qué hacemos si el autobús está lleno?"],
  pt: ["Você também está esperando o ônibus para a universidade?", "Em que ponto você desce?", "A que horas começa a sua aula?", "O que fazemos se o ônibus estiver lotado?"],
  zh: ["你也在等去大学的公交车吗？", "你在哪一站下车？", "你几点上课？", "如果车满了，我们怎么办？"],
  "zh-TW": ["你也在等去大學的公車嗎？", "你在哪一站下車？", "你幾點上課？", "如果車滿了，我們怎麼辦？"],
  da: ["Venter du også på bussen til universitetet?", "Hvor skal du af?", "Hvornår begynder din undervisning?", "Hvad gør vi, hvis bussen er fuld?"],
  fi: ["Odotatko sinäkin bussia yliopistolle?", "Millä pysäkillä jäät pois?", "Milloin luentosi alkaa?", "Mitä teemme, jos bussi on täynnä?"],
  id: ["Kamu juga menunggu bus ke kampus?", "Kamu turun di halte mana?", "Kelasmu mulai jam berapa?", "Bagaimana kalau busnya penuh?"],
  it: ["Aspetti anche tu l’autobus per l’università?", "A quale fermata scendi?", "A che ora comincia la tua lezione?", "Cosa facciamo se l’autobus è pieno?"],
  ru: ["Вы тоже ждёте автобус до университета?", "На какой остановке вы выходите?", "Во сколько у вас начинается занятие?", "Что будем делать, если автобус будет полным?"],
  nb: ["Venter du også på bussen til universitetet?", "Hvor skal du gå av?", "Når begynner forelesningen din?", "Hva gjør vi hvis bussen er full?"],
  ar: ["هل تنتظر حافلة الجامعة أيضًا؟", "في أي محطة ستنزل؟", "متى تبدأ محاضرتك؟", "ماذا نفعل إذا كانت الحافلة ممتلئة؟"],
  ko: ["대학교에 가는 버스를 기다리세요?", "어느 정류장에서 내리세요?", "수업이 몇 시에 시작해요?", "버스에 자리가 없으면 어떻게 할까요?"],
};

const dailyStarts: Record<SpeakerStyle, string> = {
  normal: situations.en[0],
  calm: "Hi, take your time. Which bus are you looking for?",
  fast: "Quick, the bus is here! Does it stop at the campus library?",
  irritated: "This bus is late again. Is there a quicker way to campus?",
};
const dailyReplies: Record<SpeakerStyle, string> = {
  normal: "Does this bus stop at …?",
  calm: "Could you say that again, please?",
  fast: "Just to check, you mean …?",
  irritated: "I understand. How about we …?",
};

export function dailyQuestion(locale: string, style: SpeakerStyle, answers: number) {
  const bank = situations[locale] ?? situations[locale.split("-")[0]] ?? situations.en;
  if (!answers) return bank === situations.en ? dailyStarts[style] : bank[0];
  return bank[1 + (answers - 1) % (bank.length - 1)];
}

const examples: Record<string, [daily: string, admission: string, free: string, visa: string]> = {
  en: [dailyReplies.normal, "I became curious about … when …", "What surprised me most was …", "I chose this programme because …"],
  de: ["Hält der Bus auch an …?", "Mein Interesse an … begann, als …", "Mich hat überrascht, dass …", "Ich habe diesen Studiengang gewählt, weil …"],
  nl: ["Stopt deze bus bij …?", "Mijn interesse in … begon toen …", "Het verbaasde me dat …", "Ik heb deze opleiding gekozen omdat …"],
  ja: ["このバスは…に止まりますか？", "この分野に興味を持ったのは…", "驚いたのは…", "この専攻を選んだ理由は…"],
  fr: ["Ce bus s’arrête à … ?", "Je me suis intéressé à … quand …", "Ce qui m’a surpris, c’est …", "J’ai choisi ce programme parce que …"],
  sv: ["Stannar bussen vid …?", "Mitt intresse för … väcktes när …", "Det som förvånade mig var …", "Jag valde den här utbildningen för att …"],
  es: ["¿Este autobús para en …?", "Me interesé por … cuando …", "Lo que me sorprendió fue …", "Elegí este programa porque …"],
  pt: ["Este ônibus para em …?", "Comecei a me interessar por … quando …", "O que me surpreendeu foi …", "Escolhi este curso porque …"],
  zh: ["这辆车在…停吗？", "我对这个专业产生兴趣是因为…", "让我惊讶的是…", "我选择这个课程是因为…"],
  "zh-TW": ["這班車在…停嗎？", "我對這個科系產生興趣是因為…", "讓我驚訝的是…", "我選擇這個課程是因為…"],
  da: ["Stopper bussen ved …?", "Min interesse for … begyndte, da …", "Det overraskede mig, at …", "Jeg valgte uddannelsen, fordi …"],
  fi: ["Pysähtyykö tämä bussi …?", "Kiinnostuin alasta, kun …", "Minua yllätti, että …", "Valitsin tämän koulutuksen, koska …"],
  id: ["Apa bus ini berhenti di …?", "Saya tertarik pada … ketika …", "Yang mengejutkan saya adalah …", "Saya memilih program ini karena …"],
  it: ["Questo autobus ferma a …?", "Ho iniziato a interessarmi a … quando …", "Mi ha sorpreso che …", "Ho scelto questo corso perché …"],
  ru: ["Этот автобус останавливается у …?", "Мой интерес к … появился, когда …", "Больше всего меня удивило …", "Я выбираю эту программу, потому что …"],
  nb: ["Stopper bussen ved …?", "Jeg ble interessert i … da …", "Det som overrasket meg var …", "Jeg valgte dette studiet fordi …"],
  ar: ["هل تقف هذه الحافلة عند …؟", "بدأ اهتمامي بهذا المجال عندما …", "أكثر ما أدهشني هو …", "اخترت هذا البرنامج لأن …"],
  ko: ["이 버스는 …에 서나요?", "이 분야에 관심을 갖게 된 계기는 …", "가장 놀라웠던 점은 …", "이 과정을 선택한 이유는 …"],
};

export function sentenceStarter(mode: Activity | "visa", locale: string, style: SpeakerStyle) {
  const row = examples[locale] ?? examples[locale.split("-")[0]] ?? examples.en;
  switch (mode) {
    case "daily": return row === examples.en ? dailyReplies[style] : row[0];
    case "admission": return row[1];
    case "free": return row[2];
    case "visa": return row[3];
    case "part1": return "I particularly enjoy … because …";
    case "part2": return "At first, I struggled with … Then I noticed …";
    case "part3": return "That depends on … For instance, …";
    case "teacher": return "Yesterday I … so I decided to …";
  }
}


// Exact task headings shared by the coach and the review screen.
export const practiceReviewLabels = {
  uz: ["Uzbek", "Nima yaxshi chiqdi", "Nimani yaxshilash mumkin", "Keyingi mashq"],
  ru: ["Russian", "Что получилось", "Что улучшить", "Следующее упражнение"],
  en: ["English", "What worked", "What to improve", "Next exercise"],
} as const;
