import { dailyQuestion } from "./practicePhrases";
import { practicePrompt, type SpeakerStyle } from "./daily-speaking";
import type { VisaCountry, VisaMessage } from "./visa-interview";

export const activities = ["daily", "part1", "part2", "part3", "teacher", "admission", "free"] as const;
export type Activity = typeof activities[number];
export function allowsPersona(mode: Activity) { return mode === "daily" || mode === "free"; }
export function styleFor(mode: Activity, choice: unknown): SpeakerStyle {
  return allowsPersona(mode) && (choice === "irritated" || choice === "fast" || choice === "normal") ? choice : "calm";
}
export function languageFor(mode: Activity, country: VisaCountry) {
  return mode.startsWith("part") || mode === "teacher" ? { language: "English", locale: "en-GB" } : country;
}

const questions: Partial<Record<Activity, string[]>> = {
  part1: ["What do you enjoy most about your studies?", "How do you usually spend a free afternoon?", "Has that changed since you were younger?", "What do you like about your hometown?"],
  part2: ["Describe a skill you learned outside school. Say what it was, how you learned it, who helped you and why it matters. Take one minute to prepare, then speak for one to two minutes.", "Do you still use that skill?", "Would you teach it to someone else?"],
  part3: ["Why do some people find it easier to learn new skills than others?", "How might technology change the way people learn?", "Should schools give equal time to practical and academic skills?", "Who should pay for adults to learn new skills?"],
  teacher: ["Tell me about something you did yesterday.", "Try a second version using ‘because’ to explain why.", "Now describe how you would do it differently next time."],
  admission: ["What drew you to your chosen subject?", "Describe a project that prepared you for this programme.", "What would you contribute to your classmates?", "What did you change after a setback?"],
};
const admissionQuestions: Record<string, string[]> = {
  de: ["Warum haben Sie dieses Fach gewählt?", "Welches Projekt hat Sie auf das Studium vorbereitet?", "Was möchten Sie an unserer Universität lernen?"],
  nl: ["Waarom heb je voor deze opleiding gekozen?", "Welk project heeft je hierop voorbereid?", "Wat wil je hier leren?"],
  ja: ["この専攻を選んだ理由は何ですか？", "どのような活動が進学の準備に役立ちましたか？", "本学で何を学びたいですか？"],
  fr: ["Pourquoi avez-vous choisi cette discipline ?", "Quel projet vous a préparé à ces études ?", "Que souhaitez-vous apprendre ici ?"],
  sv: ["Varför valde du det här ämnet?", "Vilket projekt har förberett dig för studierna?", "Vad vill du lära dig här?"],
  es: ["¿Por qué elegiste esta carrera?", "¿Qué proyecto te preparó para estos estudios?", "¿Qué te gustaría aprender aquí?"],
  pt: ["Por que você escolheu este curso?", "Que projeto ajudou você a se preparar?", "O que gostaria de aprender aqui?"],
  "zh-TW": ["為什麼選擇這個科系？", "哪個專案幫助你為大學學習做好準備？", "你希望在這裡學到什麼？"],
  zh: ["为什么选择这个专业？", "哪个项目帮助你为大学学习做好准备？", "你希望在这里学到什么？"],
  da: ["Hvorfor valgte du dette fag?", "Hvilket projekt har forberedt dig på studiet?", "Hvad vil du gerne lære her?"],
  fi: ["Miksi valitsit tämän alan?", "Mikä projekti valmisti sinua opintoihin?", "Mitä haluat oppia täällä?"],
  id: ["Mengapa Anda memilih jurusan ini?", "Proyek apa yang membantu Anda mempersiapkan diri?", "Apa yang ingin Anda pelajari di sini?"],
  it: ["Perché hai scelto questa disciplina?", "Quale progetto ti ha preparato per questi studi?", "Cosa vorresti imparare qui?"],
  ru: ["Почему вы выбрали это направление?", "Какой проект подготовил вас к учёбе?", "Чему вы хотите научиться у нас?"],
  nb: ["Hvorfor valgte du dette faget?", "Hvilket prosjekt har forberedt deg på studiet?", "Hva vil du lære her?"],
  ar: ["لماذا اخترت هذا التخصص؟", "ما المشروع الذي أعدّك للدراسة؟", "ماذا تود أن تتعلم هنا؟"],
  ko: ["이 전공을 선택한 이유는 무엇인가요?", "어떤 프로젝트가 진학 준비에 도움이 되었나요?", "우리 대학에서 무엇을 배우고 싶나요?"],
};
export function scriptedPractice(mode: Activity, country: VisaCountry, persona: unknown, history: VisaMessage[]) {
  const answers = history.filter(m => m.role === "user");
  const bank = questions[mode];
  const locale = languageFor(mode, country).locale;
  const style = styleFor(mode, persona);
  if (mode === "part2" && bank && answers.length >= bank.length) {
    return "That completes the long turn. Finish the exercise to review your story.";
  }
  if (bank && locale.startsWith("en")) return bank[answers.length % bank.length];
  if (mode === "admission") {
    const prompts = admissionQuestions[locale] ?? admissionQuestions[locale.split("-")[0]] ?? questions.admission!;
    return prompts[answers.length % prompts.length];
  }
  if (mode === "daily") return dailyQuestion(locale, style, answers.length);
  if (!answers.length && mode === "free" && locale.startsWith("en")) {
    if (style === "calm") return "Take a moment. Is there something you’d like to talk about today?";
    if (style === "fast") return "I’ve got a minute! What’s the big news?";
  }
  return practicePrompt(locale, style, answers.length, answers.at(-1)?.text ?? "");
}
