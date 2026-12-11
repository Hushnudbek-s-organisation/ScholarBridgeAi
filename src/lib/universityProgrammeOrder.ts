import { normalizeDegreeLevel, type DegreeLevel } from "@/lib/degreeLevels";
import { normalizeSubject, subjectAffinity } from "@/lib/subjectAffinity";

export type ProgrammeGroup = Exclude<DegreeLevel, "All"> | "other";

const groupOrder: ProgrammeGroup[] = ["Bachelor", "Master", "PhD", "Diploma", "other"];

export function orderUniversityProgrammes<T extends { name: string; field: string | null; degree: string | null; officialName?: string | null; officialField?: string | null }>(
  programs: readonly T[],
  preferences: { degreeLevel?: string | null; exactTerms: string[]; fieldTerms: string[] },
  locale: string,
) {
  const preferredLevel = normalizeDegreeLevel(preferences.degreeLevel);
  const exactTerms = new Set(preferences.exactTerms.map(normalizeSubject).filter(Boolean));
  const groups = new Map<ProgrammeGroup, { program: T; match: "exact" | "field" | "related" | null; score: number }[]>();
  for (const program of programs) {
    const level = normalizeDegreeLevel(program.degree);
    const group = level && level !== "All" ? level : "other";
    const name = program.officialName || program.name;
    const exact = exactTerms.has(normalizeSubject(name));
    const field = preferences.fieldTerms.length > 0
      ? subjectAffinity(preferences.fieldTerms, program.officialField || program.field || name)
      : null;
    const match = exact ? "exact" : field?.level === "exact" || field?.level === "synonym" ? "field" : field?.level === "partial" ? "related" : null;
    const row = { program, match, score: exact ? 2 : field?.score ?? 0 } as const;
    const bucket = groups.get(group);
    if (bucket) bucket.push(row);
    else groups.set(group, [row]);
  }
  const ordered = groupOrder.filter((level) => groups.has(level));
  if (preferredLevel && preferredLevel !== "All" && groups.has(preferredLevel)) {
    ordered.splice(ordered.indexOf(preferredLevel), 1);
    ordered.unshift(preferredLevel);
  }
  const collator = new Intl.Collator(locale);
  return ordered.map((level) => ({
    level,
    preferred: level === preferredLevel,
    rows: groups.get(level)!.sort((a, b) => b.score - a.score || collator.compare(a.program.name, b.program.name)),
  }));
}
