export type StudyPlan = {
  exam: "IELTS" | "SAT";
  date: string;
  time: string;
  days: number[];
  mins: number;
};
export const sessionMinutes = [15, 30, 45, 60, 90, 120];
const two = (n: number) => String(n).padStart(2, "0");
export const localDay = (date: Date) =>
  [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join("-");

function realDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && localDay(new Date(value + "T12:00")) === value;
}

export function initialStudyPlan(saved: Partial<StudyPlan> | null, today: Date, test?: {
  testType: string; nextTestDate?: string | null;
}): StudyPlan {
  const exam = test?.testType === "sat" ? "SAT" : test?.testType === "ielts" ? "IELTS" : undefined;
  // Use a confirmed exam date only. A student’s target for a score can be
  // completely different. Never carry a date from one exam to the other.
  const date = exam && realDate(test?.nextTestDate) && test.nextTestDate > localDay(today)
    ? test.nextTestDate : (!exam || saved?.exam === exam) && realDate(saved?.date) ? saved.date : "";
  return {
    exam: exam ?? (saved?.exam === "SAT" ? "SAT" : "IELTS"),
    date,
    days: Array.isArray(saved?.days)
      ? [...new Set(saved.days.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))] : [1, 3, 5],
    time: saved?.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(saved.time) ? saved.time : "18:00",
    mins: saved?.mins && sessionMinutes.includes(saved.mins) ? saved.mins : 45,
  };
}

export function studyDays(plan: StudyPlan, start: Date) {
  const result: Date[] = [];
  if (!plan.days.length || !realDate(plan.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(plan.time)) return result;
  const [hour, minute] = plan.time.split(":").map(Number);
  const end = new Date(plan.date + "T00:00");
  const nextYear = new Date(start);
  nextYear.setFullYear(start.getFullYear() + 1);
  for (let i = 0; i <= 366; i++) {
    // Move by calendar day, not by 24 hours, across clock changes.
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, hour, minute);
    if (date >= end || date >= nextYear) break;
    if (date > start && date.getHours() === hour && plan.days.includes(date.getDay()) &&
      date.getTime() + plan.mins * 60000 <= end.getTime()) result.push(date);
  }
  return result;
}

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

// RFC 5545 folds by UTF-8 octets, not characters. A Cyrillic label can
// otherwise make a valid-looking event fail on import.
function summaryLine(subject: string) {
  const encoder = new TextEncoder();
  const clean = subject.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\\;,]/g, ch => "\\" + ch);
  let line = "SUMMARY:", length = line.length;
  for (const char of clean) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      line += "\r\n ";
      length = 1;
    }
    line += char;
    length += bytes;
  }
  return line;
}

export function studyCalendarFile(plan: StudyPlan, days: Date[], topic: (i: number) => string, now = new Date()) {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ScholarBridge//Study//EN",
    ...days.flatMap((date, index) => [
      "BEGIN:VEVENT",
      // Stable across repeat exports and interface languages, with no profile ID.
      "UID:study-" + plan.exam.toLowerCase() + "-" + stamp(date) + "@scholarbridge",
      "DTSTAMP:" + stamp(now),
      "DTSTART:" + stamp(date),
      "DTEND:" + stamp(new Date(date.getTime() + plan.mins * 60000)),
      summaryLine(plan.exam + " " + topic(index)),
      "END:VEVENT",
    ]),
    "END:VCALENDAR", "",
  ].join("\r\n");
}
