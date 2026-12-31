/**
 * Scholarship essay adapter (#18).
 *
 * One essay, many scholarships: deterministic per-scholarship fit scoring
 * plus a concrete adaptation plan.
 *
 * The lib stays pure — no DB, no network, no AI — so it is fully unit-testable
 * and every number it reports is reproducible:
 *   1. word-count limit parsed from the scholarship's published requirements
 *   2. theme overlap between the essay and what the scholarship emphasises
 *   3. major and country eligibility
 *   4. GPA and English minimums against the student's real scores
 *
 * What it refuses to do: invent a limit the scholarship never published,
 * guess eligibility when the profile field is empty (that is reported as a
 * gap, not a pass), or rewrite the essay — the AI rewrite lives in
 * /api/essay-adapter/adapt and degrades to this deterministic plan when the
 * model is unavailable.
 */

import type { Locale } from "../i18n/config";
import { essayFitMessages } from "./essayFitMessages";
import { spokenWords } from "./spokenWords";
import { majorSimilarity, normalizedGpa, parseListColumn } from "./chancing";
import { subjectSimilarity } from "./subjectAffinity";

export interface EssayInput {
  text: string;
  wordCount?: number;
}

export interface ScholarshipInput {
  id: number;
  title: string;
  description?: string | null;
  requirements?: string | null;
  eligibleMajors?: string | null; // JSON list column
  financialNeedBased?: boolean | null;
  minGpa?: number | null;
  minIelts?: number | null;
  eligibleCountries?: string | null; // JSON list column
}

export interface AdapterProfile {
  major?: string | null;
  country?: string | null;
  gpa?: number | null;
  gpaScale?: number | null;
  ieltsScore?: number | null;
  toeflScore?: number | null;
}

export interface WordLimit {
  min?: number;
  max?: number;
}

/**
 * Approximate TOEFL iBT total-score concordance. It supports comparison only;
 * scholarship policies can set their own accepted tests/equivalencies and must
 * be checked on the provider's official page.
 */
export function toeflToApproxIelts(score: number | null | undefined): number | null {
  if (score == null || !Number.isFinite(score) || !Number.isInteger(score) || score <= 0 || score > 120) return null;
  if (score <= 31) return 4;
  if (score <= 34) return 4.5;
  if (score <= 45) return 5;
  if (score <= 59) return 5.5;
  if (score <= 78) return 6;
  if (score <= 93) return 6.5;
  if (score <= 101) return 7;
  if (score <= 109) return 7.5;
  if (score <= 114) return 8;
  if (score <= 117) return 8.5;
  return 9;
}

export interface EssayFit {
  scholarshipId: number;
  title: string;
  /** 0–100, sum of the six weighted signals below. */
  fit: number;
  /** Human-readable signals that passed. */
  matched: string[];
  /** Human-readable signals that failed. */
  gaps: string[];
  /** Machine codes driving the adaptation plan. */
  codes: string[];
  wordCount: number;
}

const round = (n: number) => Math.round(n);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function wordCountOf(essay: EssayInput): number {
  if (typeof essay.wordCount === "number" && essay.wordCount > 0) return essay.wordCount;
  return spokenWords(essay.text).length;
}

/**
 * Parse a word-count limit out of free-form requirements text.
 * Handles "at least 500 words", "no more than / up to / at most / maximum N
 * words" and "500–800 words" ranges. Returns {} when nothing is stated — we
 * do not invent a limit the scholarship never published.
 */
export function parseWordLimit(text: string | null | undefined): WordLimit {
  const src = (text ?? "").toLowerCase()
    .replace(/(\d)[,\u00a0\u202f](\d{3})(?!\d)/g, "$1$2")
    .replace(/(?:ta\s+)?so['ʻ‘’ʼ]z(?:dan|gacha)?(?!\p{L})|слов(?:а|о)?(?!\p{L})/gu, "words");
  const limit: WordLimit = {};
  const range = src.match(/(\d{2,5})\s*(?:[-–—]|to|до)\s*(\d{2,5})\s*words?\b/);
  if (range && Number(range[1]) <= Number(range[2])) return { min: Number(range[1]), max: Number(range[2]) };
  const minM = src.match(/(?:\b(?:at least|min(?:imum)?(?: of)?|no fewer than|kamida|eng kamida)|не менее|минимум|не меньше)\s+(\d{2,5})\s*words?\b/) ??
    src.match(/(\d{2,5})\s*words?\s+kam bo[‘’ʻ'ʼ]lma/);
  if (minM) limit.min = Number(minM[1]);
  const maxM = src.match(/(?:\b(?:no more than|not more than|at most|up to|max(?:imum)?(?: of)?|ko[‘’ʻ'ʼ]pi bilan|eng ko[‘’ʻ'ʼ]pi)|не более|не больше|максимум|(?:^|\s)до)\s+(\d{2,5})\s*words?\b/) ??
    src.match(/(\d{2,5})\s*words?\s+(?:oshma|ko[‘’ʻ'ʼ]p bo[‘’ʻ'ʼ]lma)/);
  if (maxM) limit.max = Number(maxM[1]);
  return limit;
}

// ---------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------

export type ThemeKey =
  | "leadership"
  | "community"
  | "research"
  | "career"
  | "financialNeed"
  | "diversity"
  | "experience";

export const THEME_LABEL: Record<ThemeKey, string> = {
  leadership: "leadership",
  community: "community service",
  research: "research",
  career: "career goals",
  financialNeed: "financial need",
  diversity: "background and diversity",
  experience: "practical experience",
};

const THEME_KEYWORDS: Record<ThemeKey, string[]> = {
  leadership: ["leadership", "leader", "captain", "president", "chair", "organize", "organized", "initiat", "cofound", "co-founder", "managed", "head of"],
  community: ["community", "volunteer", "volunteering", "service", "nonprofit", "ngo", "charity", "mentor", "outreach"],
  research: ["research", "laboratory", "publication", "experiment", "scientific", "thesis", "independent study"],
  career: ["career", "profession", "become", "work in", "industry", "aspirations"],
  financialNeed: ["financial need", "financially", "afford", "economic hardship", "family income", "low income", "need-based", "funding"],
  diversity: ["diversity", "background", "culture", "immigrant", "refugee", "international", "multicultural"],
  experience: ["experience", "internship", "project", "practical", "hands-on"],
};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Compile once per family. Word boundaries in JS are ASCII-only, which used
// to discard Cyrillic. Only the curated stems may match inflected endings.
const THEME_STEMS: Record<ThemeKey, string> = {
  leadership: "yetakchi|rahbar|boshqar|tashkil qil|лидер|руковод|возглав|организова",
  community: "ko'ngilli|jamoat ish|volontyor|xayriya|волонт|добровол|благотвор|общественн[а-я]* работ",
  research: "tadqiqot|ilmiy|laboratoriya|исследова|научн|эксперимент|лаборатор",
  career: "kasbiy|kelajakdagi kasb|karyera|карьер|профессиональн[а-я]* цел",
  financialNeed: "moliyaviy ehtiyoj|kam ta'minlan|oila daromad|финансов[а-я]* (?:нуж|потребност)|доход семьи|малоимущ",
  diversity: "xilma-xillik|madaniyat|kelib chiqish|разнообраз|мультикультур|происхожден",
  experience: "tajriba|amaliyot|loyiha|стажиров|опыт|проект|практик",
};
const patterns = (Object.keys(THEME_KEYWORDS) as ThemeKey[]).map((key) => {
  const words = THEME_KEYWORDS[key].map(escapeRegExp).join("|");
  const stem = THEME_STEMS[key];
  return [key, new RegExp("(?<![\\p{L}\\p{N}])(?:" + words + "|(?:" + stem + ")[\\p{L}']*)(?![\\p{L}\\p{N}])", "gu")] as const;
});

export function themeCounts(text: string): Record<ThemeKey, number> {
  const src = text.toLowerCase().replace(/[ʻʼ‘’]/g, "'");
  const counts = {} as Record<ThemeKey, number>;
  for (const [key, pattern] of patterns) counts[key] = src.match(pattern)?.length ?? 0;
  return counts;
}

/** Which themes the scholarship text actually emphasises (order = presence). */
export function scholarshipThemes(sh: ScholarshipInput): ThemeKey[] {
  const text = `${sh.title ?? ""} ${sh.description ?? ""} ${sh.requirements ?? ""}`;
  const counts = themeCounts(text);
  const fams = (Object.keys(counts) as ThemeKey[]).filter((f) => counts[f] > 0);
  if (sh.financialNeedBased && !fams.includes("financialNeed")) fams.push("financialNeed");
  return fams;
}

// ---------------------------------------------------------------------------
// Fit scoring
// ---------------------------------------------------------------------------

/**
 * Score one essay against one scholarship for one profile.
 *
 * Signal weights (sum = 100): word count 20 · themes 30 · major 15 ·
 * country 10 · GPA 10 · English 15. Unpublished criteria give a neutral
 * partial credit, never a full pass and never a failure.
 */
export function scoreEssayFit(essay: EssayInput, sh: ScholarshipInput, profile: AdapterProfile, locale: Locale = "en"): EssayFit {
  return prepareEssayFit(essay, profile, locale)(sh);
}

/** Analyze a private draft once per request, even for a long saved list. */
export function prepareEssayFit(essay: EssayInput, profile: AdapterProfile, locale: Locale = "en") {
  const wc = wordCountOf(essay);
  const essayCounts = themeCounts(essay.text);
  return (sh: ScholarshipInput) => scorePrepared(wc, essayCounts, sh, profile, locale);
}

function scorePrepared(wc: number, essayCounts: Record<ThemeKey, number>, sh: ScholarshipInput, profile: AdapterProfile, locale: Locale): EssayFit {
  const m = essayFitMessages[locale];
  const matched: string[] = [];
  const gaps: string[] = [];
  const codes: string[] = [];
  let fit = 0;

  // 1. Word count (0–20).
  const limit = parseWordLimit(sh.requirements);
  if (limit.min == null && limit.max == null) {
    fit += 15;
    matched.push(m.noLimit(wc));
  } else {
    const under = limit.min != null && wc < limit.min;
    const over = limit.max != null && wc > limit.max;
    if (!under && !over) {
      fit += 20;
      const range = limit.min != null && limit.max != null ? `${limit.min}–${limit.max}`
        : limit.min != null ? `≥ ${limit.min}` : `≤ ${limit.max}`;
      matched.push(m.within(wc, range));
    } else if ((under && limit.min != null && wc >= limit.min * 0.9) || (over && limit.max != null && wc <= limit.max * 1.1)) {
      fit += 10;
      codes.push(under ? "word_limit_below" : "word_limit_over");
      gaps.push(under ? m.justBelow(wc, limit.min!) : m.justAbove(wc, limit.max!));
    } else {
      codes.push(under ? "word_limit_below" : "word_limit_over");
      gaps.push(under ? m.below(wc, limit.min!) : m.above(wc, limit.max!));
    }
  }

  // 2. Theme overlap (0–30). Each theme the scholarship names counts up to 2
  // mentions in the essay; themes it never names can never be a gap.
  const shThemes = scholarshipThemes(sh);
  if (shThemes.length === 0) {
    fit += 18;
    matched.push(m.noTheme);
  } else {
    const coverage = shThemes.reduce((n, fam) => n + Math.min(essayCounts[fam], 2), 0) / (2 * shThemes.length);
    fit += round(coverage * 30);
    const present = shThemes.filter((f) => essayCounts[f] > 0);
    const missing = shThemes.filter((f) => essayCounts[f] === 0);
    if (present.length) matched.push(m.covered(present.map(m.theme).join(", ")));
    for (const fam of missing) {
      codes.push(`theme_missing:${fam}`);
      gaps.push(m.missing(m.theme(fam)));
    }
  }

  // 3. Major (0–15).
  const majors = parseListColumn(sh.eligibleMajors);
  const openToAll = majors.length === 0 || majors.some((m) => m.trim().toLowerCase() === "all");
  if (openToAll) {
    fit += 12;
    matched.push(m.majors);
  } else if (!profile.major?.trim()) {
    fit += 5;
    codes.push("major_unknown");
    gaps.push(m.majorUnknown);
  } else {
    // Same relatedness rule as the recommender/opportunities: a synonym hit
    // ("Software Engineering" for "Computer Science") must not be reported as
    // "not in the eligible list".
    const best = Math.max(
      ...majors.map((m) => Math.max(majorSimilarity(profile.major, m), subjectSimilarity(profile.major, m)))
    );
    if (best >= 0.5) {
      fit += round(best * 15);
      matched.push(m.majorMatch(profile.major));
    } else {
      codes.push("major_mismatch");
      gaps.push(m.majorMismatch(profile.major));
    }
  }

  // 4. Country (0–10).
  //
  // `eligible_countries` has held prose as well as JSON ("All Countries",
  // "International (Non-UK)", "180+ Countries (varies)"). Read literally, none of
  // those equals the student's country, so every applicant — including an Uzbek
  // applicant for a worldwide award — was marked country_ineligible. Those
  // phrases mean "no restriction" and are normalised before the comparison; the
  // literal list is only used when it names actual countries.
  const unrestrictedRe =
    /\b(all|any|worldwide|international|global|developing|emerging|varies|countries)\b/i;
  const countries = parseListColumn(sh.eligibleCountries).filter(
    (entry) => !unrestrictedRe.test(entry)
  );
  if (countries.length === 0) {
    fit += 8;
    matched.push(m.countries);
  } else if (profile.country?.trim()) {
    const ok = countries.some((c) => c.trim().toLowerCase() === profile.country!.trim().toLowerCase());
    if (ok) {
      fit += 10;
      matched.push(m.countryMatch(profile.country));
    } else {
      codes.push("country_ineligible");
      gaps.push(m.countryMismatch(profile.country));
    }
  } else {
    fit += 4;
    codes.push("country_unknown");
    gaps.push(m.countryUnknown);
  }

  // 5. GPA (0–10).
  const gpa4 = normalizedGpa({ gpa: profile.gpa ?? null, gpaScale: profile.gpaScale ?? null });
  if (sh.minGpa == null) {
    fit += 8;
    matched.push(m.noGpa);
  } else if (gpa4 == null) {
    fit += 4;
    codes.push("gpa_unknown");
    gaps.push(m.gpaUnknown(sh.minGpa));
  } else if (gpa4 >= sh.minGpa) {
    fit += 10;
    matched.push(m.gpaMeets(gpa4.toFixed(2), sh.minGpa));
  } else {
    codes.push("gpa_below_min");
    gaps.push(m.gpaBelow(gpa4.toFixed(2), sh.minGpa));
  }

  // 6. English (0–15). TOEFL uses a published-range approximate concordance,
  // not a linear conversion. Any alternative-test policy still needs official
  // scholarship verification; this is never an eligibility decision.
  const ielts =
    profile.ieltsScore != null && Number.isFinite(profile.ieltsScore) && profile.ieltsScore > 0 && profile.ieltsScore <= 9
      ? profile.ieltsScore
      : null;
  const toeflEquivalent = ielts == null ? toeflToApproxIelts(profile.toeflScore) : null;
  const english = ielts ?? toeflEquivalent;
  const usingApproximateToefl = ielts == null && toeflEquivalent != null;
  const invalidToefl = ielts == null && Number(profile.toeflScore) > 0 && toeflToApproxIelts(profile.toeflScore) == null;
  if (sh.minIelts == null) {
    fit += 12;
    matched.push(m.noEnglish);
  } else if (english == null) {
    fit += 5;
    if (invalidToefl) {
      codes.push("english_unrecognized");
      gaps.push(m.invalidEnglish);
    } else {
      codes.push("english_missing");
      gaps.push(m.englishMissing(sh.minIelts));
    }
  } else if (english >= sh.minIelts) {
    fit += 15;
    matched.push(usingApproximateToefl
      ? m.toeflMeets(profile.toeflScore, english.toFixed(1), sh.minIelts)
      : m.ieltsMeets(english.toFixed(1), sh.minIelts));
  } else {
    codes.push("english_below_min");
    gaps.push(usingApproximateToefl
      ? m.toeflBelow(profile.toeflScore, english.toFixed(1), sh.minIelts)
      : m.ieltsBelow(english.toFixed(1), sh.minIelts));
  }

  return {
    scholarshipId: sh.id,
    title: sh.title,
    fit: clamp(round(fit), 0, 100),
    matched,
    gaps,
    codes,
    wordCount: wc,
  };
}

// ---------------------------------------------------------------------------
// Adaptation plan
// ---------------------------------------------------------------------------

/**
 * Concrete per-gap adaptation steps. Deterministic: it tells the student what
 * to change and why — it never rewrites the essay itself.
 */
export function adaptationPlan(fit: EssayFit, sh: ScholarshipInput, essay: EssayInput, locale: Locale = "en"): string[] {
  const m = essayFitMessages[locale];
  const plan: string[] = [];
  const limit = parseWordLimit(sh.requirements);

  for (const code of fit.codes) {
    switch (code) {
      case "word_limit_over":
        plan.push(m.trim(Math.max(0, fit.wordCount - limit.max!), limit.max!));
        break;
      case "word_limit_below":
        plan.push(m.expand(limit.min!));
        break;
      case "major_mismatch":
        plan.push(m.checkMajor);
        break;
      case "major_unknown":
        plan.push(m.addMajor);
        break;
      case "country_ineligible":
        plan.push(m.checkCountry);
        break;
      case "country_unknown":
        plan.push(m.addCountry);
        break;
      case "gpa_below_min":
        plan.push(m.checkGpa);
        break;
      case "gpa_unknown":
        plan.push(m.addGpa);
        break;
      case "english_below_min":
        plan.push(m.checkEnglish);
        break;
      case "english_missing":
        plan.push(m.addEnglish);
        break;
      case "english_unrecognized":
        plan.push(m.checkToefl);
        break;
      default:
        if (code.startsWith("theme_missing:")) {
          const fam = code.split(":")[1] as ThemeKey;
          if (Object.hasOwn(THEME_LABEL, fam)) plan.push(m[fam]);
        }
    }
  }

  if (!plan.length) {
    plan.push(m.review);
  }

  // Name the scholarship if the essay never does.
  const titleWords = (sh.title ?? "")
    .split(/\s+/)
    .filter((w) => w.length > 4)
    .map((w) => w.toLowerCase());
  const draft = essay.text.toLowerCase();
  if (titleWords.length && !titleWords.some((w) => draft.includes(w))) {
    plan.push(m.name(sh.title));
  }
  return plan;
}

/** Rank many scholarships for one essay; deterministic tie-break by id. */
export function rankScholarships(essay: EssayInput, profile: AdapterProfile, shs: ScholarshipInput[], locale: Locale = "en"): EssayFit[] {
  return shs
    .map(prepareEssayFit(essay, profile, locale))
    .sort((a, b) => b.fit - a.fit || a.scholarshipId - b.scholarshipId);
}
