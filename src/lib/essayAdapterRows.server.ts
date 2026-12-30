import { essayVersions, scholarships, studentProfiles } from "@/db/schema";
import type { Locale } from "@/i18n/config";

// Only the fields used by the deterministic checks. Never load contact data,
// private notes, or earlier AI feedback as context for an adaptation.
export const fitProfile = {
  major: studentProfiles.targetMajor,
  country: studentProfiles.country,
  gpa: studentProfiles.gpa,
  gpaScale: studentProfiles.gpaScale,
  ieltsScore: studentProfiles.ieltsScore,
  toeflScore: studentProfiles.toeflScore,
  preferredLocale: studentProfiles.preferredLocale,
};

export const fitAward = {
  id: scholarships.id,
  title: scholarships.title,
  description: scholarships.description,
  requirements: scholarships.requirements,
  eligibleMajors: scholarships.eligibleMajors,
  financialNeedBased: scholarships.financialNeedBased,
  minGpa: scholarships.minGpa,
  minIelts: scholarships.minIelts,
  eligibleCountries: scholarships.eligibleCountries,
};

export const fitVersion = {
  content: essayVersions.content,
  wordCount: essayVersions.wordCount,
  versionNumber: essayVersions.versionNumber,
};

export function fitLocale(requested: unknown, profile: unknown): Locale {
  const language = requested ?? profile;
  return language === "uz" || language === "ru" ? language : "en";
}
