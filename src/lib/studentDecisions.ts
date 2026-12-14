import type { School } from "@/components/tools/atlasData";
export function numberField(value: string) {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

// Local calendar dates, no UTC conversion around midnight. Keep milestones
// inside the student's window and move the last review ahead of submission.
export function milestoneDates(today: Date, deadline: string, count: number) {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!Number.isInteger(count) || count < 1 || count > 12) return [];
  if (!deadline) return Array.from({length:count},(_,i) => i === 0 ? start :
    new Date(start.getFullYear(), start.getMonth()+i, 1, 12));
  if (!/^\d{4}-\d\d-\d\d$/.test(deadline)) return [];
  const [year,month,day] = deadline.split("-").map(Number);
  const end = new Date(year, month-1, day, 12);
  if (end.getFullYear() !== year || end.getMonth() !== month-1 || end.getDate() !== day || end < start) return [];
  const days = Math.round((+end - +start) / 86400000);
  const available = Math.max(0, days - Math.min(7, Math.ceil(days/5)));
  return Array.from({length:count}, (_,i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + Math.floor(available*i/Math.max(1,count-1)));
    return d;
  });
}

export function costTotal(entries: string[]) {
  const amounts = entries.map(numberField);
  if (!amounts.length || amounts.some(n=>n===null)) return null;
  const cents = amounts.reduce<number>((total,n)=>total + Math.round(n!*100),0);
  return Number.isSafeInteger(cents) ? cents/100 : null;
}

// Only explicit grade equivalences. No proportional 5-to-4 conversion.
export function policyGpa(scale: string, courses: string) {
  const table = new Map<string, number>();
  for (const pair of scale.trim().split(/[;\n]+/)) {
    const m = /^\s*([^=\s]+)\s*=\s*(\d+(?:[.,]\d+)?)\s*$/.exec(pair);
    if (!m || table.has(m[1])) return null;
    const points = numberField(m[2].replace(",", "."));
    if (points == null) return null;
    table.set(m[1], points);
  }
  let weight = 0,
    total = 0;
  for (const course of courses.trim().split(/[;\n]+/)) {
    const values = course.trim().split(/\s+/);
    if (values.length !== 2) return null;
    const points = table.get(values[0]),
      credits = numberField(values[1].replace(",", "."));
    if (points == null || credits == null || credits === 0) return null;
    total += points * credits;
    weight += credits;
  }
  return weight > 0 && Number.isFinite(total / weight) ? total / weight : null;
}
export function documentSignals(body: string) {
  return [
    /(?:application|confirmation|reference|receipt)\s*(?:id|no\.?|number|#)\s*[:#-]?\s*[a-z0-9-]{3,}/i,
    /\b(?:submitted|received|complete|incomplete|pending|awaiting)\b|qabul qilindi|yuborildi|получен|отправлен/i,
    /\b\d{1,4}[-./]\d{1,2}[-./]\d{1,4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w* \d{1,2}/i,
  ].map((re) =>
    body
      .split(/\r?\n/)
      .find((l) => re.test(l))
      ?.slice(0, 200),
  );
}
export function fundingGap(
  tuition: number | null,
  living: number | null,
  award: number | null,
  other: number | null,
  budget: number | null,
) {
  if (
    [tuition, living, award, other, budget].some(
      (x) => x == null || !Number.isFinite(x) || x < 0,
    )
  )
    return null;
  const need = Math.max(0, tuition! + living! + other! - award!);
  return { need, gap: Math.max(0, need - budget!) };
}
export function options(
  rows: School[],
  budget: number,
  fees: number,
  major: string,
  full: boolean,
) {
  const labels = major.toLowerCase().split(/\s+/).filter(Boolean);
  return rows
    .filter(
      (s) =>
        s.tuition != null &&
        s.living != null &&
        s.fee != null &&
        s.fee <= fees &&
        (!labels.length ||
          s.subjects?.some((k) =>
            labels.every((l) => k.toLowerCase().includes(l)),
          )) &&
        (full ? (s.grants ?? 0) > 0 : s.tuition + s.living <= budget),
    )
    .sort(
      (a, b) =>
        a.fee! - b.fee! || a.tuition! + a.living! - b.tuition! - b.living!,
    );
}
export function schoolProgress(
  profile: {
    degreeLevel?: string | null;
    targetMajor?: string | null;
    ieltsScore?: number | null;
    toeflScore?: number | null;
    budgetAnnualUsd?: number | null;
    gpa?: number | null;
  },
  saved: number,
) {
  const missing = [
    !profile.degreeLevel || !profile.targetMajor,
    profile.budgetAnnualUsd == null,
    profile.gpa == null,
    !profile.ieltsScore && !profile.toeflScore,
    saved === 0,
  ];
  return { done: missing.filter((x) => !x).length, missing };
}
export function flags(value: string) {
  const input = value.toLowerCase();
  return [
    /guaranteed (admission|scholarship|visa)|100\s*%.*(?:grant|visa|qabul)|kafolat|гарантир/u,
    /gift card|crypto|bitcoin|usdt|shaxsiy karta|личн.{0,3} карт/u,
    /urgent|today only|hoziroq|faqat bugun|срочно/u,
    /password|sms.?kod|one.time code|parol|парол|код из смс/u,
  ].map((re) => re.test(input));
}
export function conflicts(body: string, student?: string | null) {
  const names = new Set(
    Array.from(
      body.matchAll(
        /^(?:full name|student name|fio|ism|фио)\s*[:=]\s*([^\n]{2,90})/gim,
      ),
      (m) => m[1].trim().toLowerCase().replace(/\s+/g," "),
    ),
  );
  if (student && names.size) names.add(student.trim().toLowerCase().replace(/\s+/g," "));
  const dates = new Set(
    Array.from(
      body.matchAll(
        /(?:birth|dob|tug.ilgan sana|дата рождения)\s*[:=]\s*(\d{1,4}[-./]\d\d?[-./]\d{1,4})/gi,
      ),
      (m) => m[1].split(/[-./]/).map(Number).join("-"),
    ),
  );
  const grades = new Set(
    Array.from(body.matchAll(/\bGPA\s*[:=]?\s*(\d+(?:[.,]\d+)?)/gi), (m) =>
      Number(m[1].replace(",", ".")),
    ),
  );
  return [names.size > 1, dates.size > 1, grades.size > 1];
}
// Compare explicitly labelled facts across documents, including when a
// profile has no recorded score. Never guess a grade scale or parse prose as a name.
export function draftDifferences(
  sources: string[],
  profile?: {name?:string|null; gpa?:number|null; ieltsScore?:number|null; satScore?:number|null},
) {
  const body = sources.join("\n");
  const [name,birth] = conflicts(body, profile?.name);
  const exams = ([
    ["GPA",profile?.gpa],["IELTS",profile?.ieltsScore],["SAT",profile?.satScore],
  ] as const).flatMap(([exam,score])=>{
    const pattern = new RegExp("\\b"+exam+"(?:\\s+(?:band|score))?[ \\t]*[:=–-]?[ \\t]*(\\d+(?:[.,]\\d+)?)","gi");
    const values = new Set<number>();
    for (const match of body.matchAll(pattern)) {
      const val = Number(match[1].replace(",","."));
      if (Number.isFinite(val)) values.add(val);
    }
    if (score != null && values.size) values.add(score);
    return values.size>1 ? [exam+" · "+[...values].join(" ↔ ")] : [];
  });
  return {name, birth, exams};
}

export function offerLines(text: string) {
  const checks = [
    /deadline|due (date|by)|by (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|muddat|срок/i,
    /require|must|condition|subject to|maintain|shart|услов/i,
    /tuition|deposit|fee|cost|kontrakt|оплат/i,
    /award|aid|funding|scholarship|grant|грант/i,
  ];
  return checks.map((re) =>
    text
      .split(/\r?\n|(?<=[.?!])\s+/)
      .filter((line) => re.test(line))
      .slice(0, 10),
  );
}
