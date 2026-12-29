/**
 * #20 Recommendation letter helper.
 *
 * A data-driven, editable brief for the student's recommender. It uses only
 * verified profile facts, labels student-provided notes for review, and leaves
 * the recommender in control of the final wording and claims.
 */

import type { Locale } from "../i18n/config";
import { recLetterText } from "./recLetterText";
import { normalizedGpa, parseListColumn, type ChancingProfile } from "./chancing";

export interface RecLetterProfile extends ChancingProfile {
  name?: string | null;
}

export interface RecLetterOpts {
  universityTitle?: string | null;
  deadline?: string | null;
  /** Optional student note, not a claim until the recommender verifies it. */
  relationshipContext?: string | null;
  /** One or two qualities the student hopes the letter will address. */
  requestedFocus?: string | null;
  /** A student-suggested anecdote or project to verify before using. */
  supportingExample?: string | null;
}

export type RecLetterAdviceKey =
  | "relationshipMissing"
  | "relationshipProvided"
  | "focusMissing"
  | "focusMissingNoMajor"
  | "focusProvided"
  | "exampleMissing"
  | "exampleProvided"
  | "targetMajorMissing"
  | "evidencePresent"
  | "evidenceMissing"
  | "academicContext";

export interface RecLetterAdvice {
  key: RecLetterAdviceKey;
  values?: Record<string, string | number>;
}

export interface RecLetterBrief {
  forUniversity: string | null;
  deadline: string | null;
  talkingPoints: string[];
  outline: { section: string; draft: string }[];
  dataMissing: string[];
  checklist: string[];
  personalizationAdvice: RecLetterAdvice[];
}

const cleanOptional = (value: string | null | undefined, maxLength: number): string | null => {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/gu, " ").trim().slice(0, maxLength).trim();
  return cleaned || null;
};

export function buildRecLetterBrief(profile: RecLetterProfile, opts: RecLetterOpts = {}, locale: Locale = "en"): RecLetterBrief {
  const t = recLetterText[locale];
  const name = profile.name?.trim() || t.student;
  const major = profile.targetMajor?.trim() || null;
  const universityTitle = cleanOptional(opts.universityTitle, 160);
  const deadline = cleanOptional(opts.deadline, 80);
  const relationshipContext = cleanOptional(opts.relationshipContext, 240);
  const requestedFocus = cleanOptional(opts.requestedFocus, 300);
  const supportingExample = cleanOptional(opts.supportingExample, 500);
  const talkingPoints: string[] = [];
  const dataMissing: string[] = [];

  // ---- academic facts -----------------------------------------------------
  const gpa4 = normalizedGpa({ gpa: profile.gpa ?? null, gpaScale: profile.gpaScale ?? null });
  let gpaPoint: string | null = null;
  if (profile.gpa != null && profile.gpa > 0 && profile.gpaScale != null && profile.gpaScale > 0) {
    const grade = t.gpa(String(profile.gpa), String(profile.gpaScale));
    gpaPoint = gpa4 != null ? `${grade} (${gpa4.toFixed(2)}/4.0)` : grade;
    talkingPoints.push(gpaPoint);
  } else {
    dataMissing.push(t.noGpa);
  }

  let englishPoint: string | null = null;
  if (profile.ieltsScore != null && profile.ieltsScore > 0) {
    englishPoint = `IELTS ${profile.ieltsScore}`;
    talkingPoints.push(englishPoint);
  } else if (profile.toeflScore != null && profile.toeflScore > 0) {
    englishPoint = `TOEFL ${profile.toeflScore}`;
    talkingPoints.push(englishPoint);
  } else {
    dataMissing.push(t.noTest);
  }

  // ---- achievements -------------------------------------------------------
  const olympiads = parseListColumn(profile.olympiads).slice(0, 2);
  for (const item of olympiads) talkingPoints.push(`${t.olympiad}: ${item}`);
  const awards = parseListColumn(profile.awards).slice(0, 3);
  for (const item of awards) talkingPoints.push(`${t.award}: ${item}`);
  const competitions = parseListColumn(profile.competitions).slice(0, 2);
  for (const item of competitions) talkingPoints.push(`${t.competition}: ${item}`);
  const recognitions = [...olympiads, ...awards, ...competitions];
  if (recognitions.length === 0) dataMissing.push(t.noAwards);

  // ---- activities ---------------------------------------------------------
  const leadership = parseListColumn(profile.leadership).slice(0, 3);
  for (const item of leadership) talkingPoints.push(`${t.leadership}: ${item}`);
  if (leadership.length === 0) dataMissing.push(t.noLeadership);

  const research = parseListColumn(profile.researchExperience).slice(0, 2);
  for (const item of research) talkingPoints.push(`${t.research}: ${item}`);
  const projects = parseListColumn(profile.projects).slice(0, 2);
  for (const item of projects) talkingPoints.push(`${t.project}: ${item}`);
  if (research.length === 0 && projects.length === 0) dataMissing.push(t.noResearch);

  if (profile.workExperienceYears != null && profile.workExperienceYears > 0) {
    talkingPoints.push(t.work(String(profile.workExperienceYears)));
  }
  const volunteering = parseListColumn(profile.volunteering).slice(0, 2);
  for (const item of volunteering) talkingPoints.push(`${t.community}: ${item}`);
  if (volunteering.length === 0) dataMissing.push(t.noVolunteer);
  if (!major) dataMissing.push(t.noMajor);

  // ---- outline: every section uses only real facts ------------------------
  const outline: { section: string; draft: string }[] = [];
  const program = universityTitle
    ? (major ? t.programme(universityTitle, major) : t.university(universityTitle))
    : major ? t.major(major) : t.intended;
  const relationshipPrompt = relationshipContext ? t.note(relationshipContext) : t.noNote;

  outline.push({
    section: t.opening,
    draft: t.introduction(name, program, relationshipPrompt),
  });

  if (gpaPoint || englishPoint) {
    const profileFacts = [gpaPoint, englishPoint].filter((item): item is string => Boolean(item));
    outline.push({
      section: t.academics,
      draft: t.grades(profileFacts.join("; "), name, major ?? t.target),
    });
  }

  if (recognitions.length > 0) {
    outline.push({
      section: t.achievements,
      draft: t.distinctions(recognitions.join("; ")),
    });
  }

  if (leadership.length > 0 || research.length > 0 || projects.length > 0) {
    const evidence = [...leadership, ...research, ...projects];
    outline.push({
      section: t.initiative,
      draft: t.examples(evidence.join("; ")),
    });
  }

  if (volunteering.length > 0) {
    outline.push({
      section: t.character,
      draft: t.service(volunteering.join("; "), name),
    });
  }

  if (profile.workExperienceYears != null && profile.workExperienceYears > 0) {
    outline.push({
      section: t.experience,
      draft: t.job(String(profile.workExperienceYears)),
    });
  }

  if (requestedFocus) {
    outline.push({
      section: t.focus,
      draft: t.requested(requestedFocus),
    });
  }

  if (supportingExample) {
    outline.push({
      section: t.suggestion,
      draft: t.suggested(supportingExample),
    });
  }

  outline.push({
    section: t.closing,
    draft: t.close(name, major ?? ""),
  });

  // ---- preparation guidance: personalized, but never presented as fact -----
  const evidenceCount = recognitions.length + leadership.length + research.length + projects.length + volunteering.length;
  const personalizationAdvice: RecLetterAdvice[] = [
    relationshipContext
      ? { key: "relationshipProvided", values: { relationship: relationshipContext } }
      : { key: "relationshipMissing" },
    requestedFocus
      ? { key: "focusProvided", values: { focus: requestedFocus } }
      : major
        ? { key: "focusMissing", values: { major } }
        : { key: "focusMissingNoMajor" },
    supportingExample
      ? { key: "exampleProvided", values: { example: supportingExample } }
      : { key: "exampleMissing" },
    ...(!major ? [{ key: "targetMajorMissing" as const }] : []),
    evidenceCount > 0
      ? { key: "evidencePresent", values: { count: evidenceCount } }
      : { key: "evidenceMissing" },
    ...(gpaPoint || englishPoint ? [{ key: "academicContext" as const }] : []),
  ];

  // ---- professional request checklist ------------------------------------
  const checklist = [
    deadline ? t.deadline(deadline) : t.timing,
    t.materials,
    t.qualities,
    t.submission,
    t.thank,
  ];

  return {
    forUniversity: universityTitle,
    deadline,
    talkingPoints,
    outline,
    dataMissing,
    checklist,
    personalizationAdvice,
  };
}
