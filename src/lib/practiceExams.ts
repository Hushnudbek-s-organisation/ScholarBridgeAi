export type MockQuestion = { topic: string; prompt: string; choices: string[]; correct: number; section?:string; level?:number; seconds?:number; explanation?:string };
export type ReviewItem = MockQuestion & { answer:number };
export type Skill = { name:string; right:number; count:number };
export type MockPaper = { exam: string; title: string; questions: MockQuestion[] };
export type MockSummary = { id: number; exam: string; title: string; count: number; published: boolean };
export type MockResult = Pick<MockSummary, "exam" | "title"> & {
  id: number; examId: number; correct: number; total: number; missed: string[]; skills?:Skill[]; date: string;
};

function field(value: unknown, max: number) {
  return typeof value === "string" && value.trim().length <= max ? value.trim() : "";
}

/** A paper may have an admin label such as “IELTS Academic”. Keep the
 * original label on the paper, but route it to the matching study plan. */
export function practiceKind(label: string): string {
  const value = label.trim().toLowerCase().replace(/\./g, "");
  if (/^(?:digital sat|dsat)(?:\b|$)/.test(value)) return "sat";
  if (/^(?:det|duolingo)(?:\b|$)/.test(value)) return "duolingo";
  return /^(ielts|sat|toefl|gre|act|ap|topik)\b/.exec(value)?.[1] ?? "other";
}

export function practicePercent(row: Pick<MockResult, "correct" | "total">) {
  return Math.round(100 * row.correct / row.total);
}

export function parsePaper(body: Partial<MockPaper>): MockPaper | null {
  const exam = field(body.exam, 48);
  const title = field(body.title, 130);
  if (!exam || !title || !Array.isArray(body.questions) || !body.questions.length || body.questions.length > 150) return null;
  const questions: MockQuestion[] = [];
  for (const q of body.questions) {
    const topic = field(q?.topic, 80);
    const prompt = field(q?.prompt, 4000);
    if (!topic || !prompt || !Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6) return null;
    const choices = q.choices.map(value => field(value, 700));
    if (choices.includes("") || new Set(choices).size !== choices.length ||
        !Number.isInteger(q.correct) || q.correct < 0 || q.correct >= choices.length) return null;
    const section = field(q.section, 70), explanation = field(q.explanation, 1500);
    const level = q.level ?? 2, seconds = q.seconds ?? 90;
    if ((q.section && !section) || (q.explanation && !explanation) ||
        !Number.isInteger(level) || level<1 || level>3 || !Number.isInteger(seconds) || seconds<5 || seconds>3600) return null;
    questions.push({ topic, prompt, choices, correct: q.correct, section, explanation, level, seconds });
  }
  return { exam, title, questions };
}

export function publicQuestions(questions: MockQuestion[]) {
  return questions.map(({ topic, prompt, choices, section, seconds }) => ({ topic, prompt, choices, section, seconds }));
}

export function markPaper(questions: MockQuestion[], answers: unknown, timed = false) {
  if (!Array.isArray(answers) || answers.length !== questions.length || answers.some((v,i) =>
    !Number.isInteger(v) || v < (timed ? -1 : 0) || v >= questions[i].choices.length)) return null;
  const wrong = questions.filter((q, i) => answers[i] !== q.correct);
  const skills = new Map<string, Skill>();
  questions.forEach((q,i)=>{
    const name = q.section || q.topic;
    const skill = skills.get(name) ?? { name, right:0, count:0 };
    skill.count++;
    if (q.correct===answers[i]) skill.right++;
    skills.set(name,skill);
  });
  return { review:{ answers, skills:[...skills.values()] }, correct: questions.length - wrong.length, total: questions.length,
    missed: [...new Set(wrong.map(q => q.topic))] };
}
