import type { School } from "@/components/tools/atlasData";
export function numberField(value: string) {
  const n = Number(value);
  return value.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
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
      (m) => m[1].trim().toLowerCase(),
    ),
  );
  if (student && names.size) names.add(student.trim().toLowerCase());
  const dates = new Set(
    Array.from(
      body.matchAll(
        /(?:birth|dob|tug.ilgan sana|дата рождения)\s*[:=]\s*(\d{1,4}[-./]\d\d?[-./]\d{1,4})/gi,
      ),
      (m) => m[1],
    ),
  );
  const grades = new Set(
    Array.from(body.matchAll(/\bGPA\s*[:=]?\s*(\d+(?:[.,]\d+)?)/gi), (m) =>
      Number(m[1].replace(",", ".")),
    ),
  );
  return [names.size > 1, dates.size > 1, grades.size > 1];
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
export function checklist(start: Date) {
  return Array.from({ length: 4 }, (_, index) => {
    const date = new Date(start);
    date.setDate(1);
    date.setMonth(date.getMonth() + index);
    return date;
  });
}
