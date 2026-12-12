import { normalizeDegreeLevel, type DegreeLevel } from "@/lib/degreeLevels";
import { canonicalSubjectId, normalizeSubject, REVIEWED_SUBJECT_IDENTITIES, subjectAffinity } from "@/lib/subjectAffinity";

export type ProgrammeGroup = Exclude<DegreeLevel, "All"> | "other";

const groupOrder: ProgrammeGroup[] = ["Bachelor", "Master", "PhD", "Diploma", "other"];

// Compare subjects without degree wrappers like "BS in ..." or "... (MS)".
// Keep the full official title for display and for explicit programme picks.
function programmeSubject(name: string) {
  return name.trim()
    .replace(/^(?:BS|BA|BSc|MS|MA|MSc|PhD)\s+in\s+/i, "")
    .replace(/\s+(?:Major|\((?:BS|BA|BSc|MS|MA|MSc|PhD|Minor|PhD Minor)\))$/i, "");
}

export function programmeAliases(name: string) {
  const id = canonicalSubjectId(programmeSubject(name));
  return id ? REVIEWED_SUBJECT_IDENTITIES[id].aliases.join(" ") : "";
}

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
    const subject = programmeSubject(name);
    const exact = exactTerms.has(normalizeSubject(name)) || exactTerms.has(normalizeSubject(subject));
    const fieldName = programmeSubject(program.officialField || program.field || subject);
    const field = preferences.fieldTerms.length ? subjectAffinity(preferences.fieldTerms, fieldName) : null;
    // A word shared by "Earth Systems" and "Computer Systems" is insufficient
    // evidence for a match badge on a specific programme.
    const related = field?.level === "partial" && canonicalSubjectId(fieldName)
      && field.matchedInterests.some(term => canonicalSubjectId(term));
    const match = exact ? "exact" : field?.score === 1 ? "field" : related ? "related" : null;
    const row = { program, match, score: exact ? 2 : match ? field?.score ?? 0 : 0 } as const;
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
