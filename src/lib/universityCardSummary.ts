import { cataloguePreferences } from "./cataloguePreferences";

export type VerifiedCardProgramme = {
  id: number;
  universityId: number;
  name: string;
  field: string | null;
  degreeLevel: string | null;
  sourceUrl: string;
  tuition: { amount: number; currency: string; sourceUrl: string; sourceTitle: string | null; period: "year" | "semester" | "total" } | null;
};

export type PublishedCardDeadline = {
  universityId: number;
  programmeId: number | null;
  programmeName: string | null;
  degreeLevel: string | null;
  date: string;
  category: string;
  sourceUrl: string;
};

export type UniversityCardSummary = {
  programme: VerifiedCardProgramme | null;
  deadline: PublishedCardDeadline | null;
  admissionsUrl: string | null;
};

export function safeAcademicLink(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function selectUniversityCardSummary(
  university: { internationalAdmissionsUrl?: string | null; admissionsUrl?: string | null; officialWebsiteUrl?: string | null; websiteUrl?: string | null },
  programmes: VerifiedCardProgramme[],
  deadlines: PublishedCardDeadline[],
  preferences: { degreeLevel?: string | null; targetMajor?: string | null } | null,
  today = new Date().toISOString().slice(0, 10),
  lookups = cataloguePreferences(),
): UniversityCardSummary {
  // Prefer a matching degree. Preserve the fallback to all programmes when
  // none matches, and break equal scores by the lowest programme ID.
  const degree = preferences?.degreeLevel;
  const major = preferences?.targetMajor;
  const matched = degree && degree !== "All"
    ? programmes.filter(item => lookups.accepts(item.degreeLevel, degree))
    : programmes;
  const eligible = matched.length ? matched : programmes;
  let programme: VerifiedCardProgramme | null = null;
  let bestScore = -1;
  for (const candidate of eligible) {
    // With no subject, every programme has the same score.
    const score = major && eligible.length > 1 ? lookups.fit(major, candidate.field ?? candidate.name).score : 0;
    if (!programme || score > bestScore || (score === bestScore && candidate.id < programme.id)) {
      programme = candidate;
      bestScore = score;
    }
  }
  const upcoming = deadlines.filter(item => item.date >= today);
  const deadline = upcoming.find(item => programme && item.programmeId === programme.id)
    ?? upcoming.find(item => item.programmeId == null)
    ?? upcoming.find(item => lookups.accepts(item.degreeLevel, degree))
    ?? null;
  return {
    programme,
    deadline,
    admissionsUrl: safeAcademicLink(university.internationalAdmissionsUrl) ?? safeAcademicLink(university.admissionsUrl)
      ?? programme?.sourceUrl ?? safeAcademicLink(university.officialWebsiteUrl) ?? safeAcademicLink(university.websiteUrl),
  };
}
