import { searchUniversities } from "@/lib/catalogueQuery";
import { examRule, strictAcademicNumber, validExamNumber } from "@/lib/examRecords";
import { hasVerifiedProgramEvidence } from "@/lib/catalogEvidence";
import { NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  programRequirements,
  savedUniversities,
  studentProfiles,
  universityPrograms,
} from "@/db/schema";
import { requireProfileAccess } from "@/lib/auth";
import { applyMatchScenario, calculateUniversityMatch, CATALOGUE_FIT_VERSION, hasUniversityMatchEvidence, type MatchScenario } from "@/lib/matching";
import { localeFromRequest, translateReasons } from "@/lib/engineText";
import { toMatchProfileWithActivities, toUniversityData } from "@/lib/profileMapping";
import { memoizeMatch } from "@/lib/matchMemo";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { ADMISSION_PROBABILITY } from "@/lib/chancing";
import { matchQsUniversityBenchmark } from "@/lib/qsTop200Benchmarks";
import { verifiedQsRank } from "@/lib/universityRank";
import { countriesMatch } from "@/lib/countries";
import { getCachedUniversitiesBundleForAssessment } from "@/lib/catalogCache";
import { assessedUniversitiesCacheKey } from "@/lib/assessment/version";
import {
  assessCatalogueProgramme,
  requirementNodesFromRow,
} from "@/lib/assessment/adapters";
import type { ProgrammeAssessment } from "@/lib/assessment";
import { annualUsdAmount } from "@/lib/usdCosts";
import { compareDegreeLevels } from "@/lib/degreeLevels";

export const dynamic = "force-dynamic";

/**
 * GET /api/chancing?profileId=N&universityId=M&programId=P → one university / program
 * GET /api/chancing?profileId=N&all=1                      → saved + tracked universities
 *
 * ASSESSMENT SCREEN, NOT A CHANCE CALCULATOR (spec §8)
 * ---------------------------------------------------
 * Every programme row is scored by the ONE canonical service
 * (`src/lib/assessment`): preference fit (with an explicit interval), documented
 * eligibility, finance, academic comparison against published statistics, and
 * `admissionProbability: null` with an explicit reason.
 *
 * The retired composite "planning" index (`compositeProgramFitScore`), the
 * Safety/Likely/Target/Reach labels and the cohort-percentile tiers are NOT
 * returned any more. `probability: ADMISSION_PROBABILITY` stays, so a client
 * that still looks for the honest "unavailable" state keeps working.
 */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const access = await requireProfileAccess(req, searchParams.get("profileId"));
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }
    const profileId = access.targetId!;

    const [profile] = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, profileId));
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

    const locale = localeFromRequest(req);
    let matchProfile = await toMatchProfileWithActivities(profile);

    // Optional What-If overrides. They change the CANONICAL assessment inputs
    // only — nothing is written back to the profile row.
    let assessmentProfile: import("@/lib/assessment/adapters").AssessmentProfileRow = profile;

    const scenarioEnabled = searchParams.get("scenario") === "1";
    if (scenarioEnabled) {
      const scenario: MatchScenario = {};
      const parseScenarioNumber = (key: string, min: number, max: number): number | null | undefined => {
        const raw = searchParams.get(key);
        if (raw == null) return undefined;
        if (raw === "null") return null;
        try {
          const value = strictAcademicNumber(raw);
          return value != null && value >= min && value <= max ? value : undefined;
        } catch {
          return undefined;
        }

      };
      for (const [key, field, min, max] of [
        ["scenarioGpa4", "gpa4", 0, 4],
        ["scenarioIelts", "ieltsScore", 0, 9],
        ["scenarioSat", "satScore", 400, 1600],
        ["scenarioBudgetUsd", "budgetAnnualUsd", 0, 100_000_000],
      ] as const) {
        if (!searchParams.has(key)) continue;
        const raw = searchParams.get(key)!;
        if (raw.trim() === "") return NextResponse.json({ error: `Invalid ${key} scenario value` }, { status: 400 });
        const value = parseScenarioNumber(key, min, max);
        if (value === undefined || (value !== null && (
          (key === "scenarioSat" && !validExamNumber(value, examRule("sat"))) ||
          (key === "scenarioIelts" && !validExamNumber(value, examRule("ielts")))
        ))) {
          return NextResponse.json({ error: `Invalid ${key} scenario value` }, { status: 400 });
        }
        (scenario as Record<string, number | null>)[field] = value;

      }
      if (searchParams.has("scenarioMajor")) {
        const rawMajor = searchParams.get("scenarioMajor") ?? "";
        if (rawMajor !== "null" && rawMajor.length > 120) {
          return NextResponse.json({ error: "scenarioMajor must be at most 120 characters" }, { status: 400 });
        }
        scenario.targetMajor = rawMajor === "null" ? null : rawMajor.trim() || null;
      }
      // Keep programme rules, university fit and the cache fingerprint on
      // the same hypothetical profile. The authenticated record remains untouched.
      matchProfile = applyMatchScenario(matchProfile, scenario);
      if (searchParams.has("scenarioToefl")) {
        const value = parseScenarioNumber("scenarioToefl", 0, 120);
        if (value === undefined || (value !== null && !validExamNumber(value, examRule("toefl", "120")))) {
          return NextResponse.json({ error: "Invalid scenarioToefl scenario value" }, { status: 400 });
        }
        matchProfile = {
          ...matchProfile, toeflScore: value,
          applicantContext: {
            ...matchProfile.applicantContext,
            toefl: value === null ? undefined : { score: value, scale: "120" },
          },
        };
      }
      const level = searchParams.get("scenarioDegreeLevel")?.trim();
      if (level) matchProfile = { ...matchProfile, degreeLevel: level };
      assessmentProfile = {
        ...profile,
        ...(scenario.gpa4 !== undefined ? { gpa: matchProfile.gpa, gpaScale: matchProfile.gpaScale } : {}),
        applicantContext: matchProfile.applicantContext,
        targetMajor: matchProfile.targetMajor,
        budgetAnnualUsd: matchProfile.budgetAnnualUsd,
        degreeLevel: matchProfile.degreeLevel,
        ieltsScore: matchProfile.ieltsScore,
        satScore: matchProfile.satScore,
        ...(searchParams.has("scenarioToefl") ? { toeflScore: matchProfile.toeflScore } : {}),
      };

    }

    // Memo key for every university-fit score below. Taken from the FINAL match
    // profile, so a scenario override gets its own cache entry.
    const fingerprint = profileMatchFingerprint(matchProfile);

    const singleId = Number(searchParams.get("universityId"));
    const requestedProgramId = Number(searchParams.get("programId"));
    const filterCountry = (searchParams.get("country") ?? "").trim();
    const searchQuery = (searchParams.get("search") ?? "").trim().slice(0, 200);
    const includeCatalog = searchParams.get("includeCatalog") === "1";

    let universityIds: number[] = [];
    let isCatalogSample = false;

    if (Number.isFinite(singleId) && singleId > 0) {
      universityIds = [singleId];
    } else {
      const saved = await db
        .select({ universityId: savedUniversities.universityId })
        .from(savedUniversities)
        .where(eq(savedUniversities.profileId, profileId));
      universityIds = [
        ...new Set(
          saved
            .map((row) => row.universityId)
            .filter((id): id is number => typeof id === "number" && id > 0)
        ),
      ];
    }

    const catalogue = await getCachedUniversitiesBundleForAssessment();
    const allCatalogUnis = searchUniversities(catalogue.unis, searchQuery, catalogue)
      .filter(row => !filterCountry || countriesMatch(row.country, filterCountry));
    const fitUniversity = (row: (typeof allCatalogUnis)[number]) => {
      const input = toUniversityData(row, catalogue.facts.get(row.id), { degreeLevel: matchProfile.degreeLevel });
      return memoizeMatch("fit", fingerprint, row.id, input as unknown as Record<string, unknown>, () =>
        calculateUniversityMatch(matchProfile, input)
      );
    };

    let unis = universityIds.length
      ? allCatalogUnis.filter((u) => universityIds.includes(u.id))
      : [];

    // A missing saved school cannot be substituted by a different school
    // in a before/after comparison. Keep the discovery sample on browse only.
    const changesOnly = searchParams.get("view") === "changes";
    if (!changesOnly && ((!unis.length && allCatalogUnis.length > 0) || includeCatalog || filterCountry || searchQuery)) {
      const scoredPool = allCatalogUnis
        .map((uni) => {
          const fit = fitUniversity(uni);
          return { uni, score: hasUniversityMatchEvidence(fit.breakdown) ? fit.matchScore : -1 };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 12)
        .map((x) => x.uni);

      if (!unis.length) {
        unis = scoredPool;
        isCatalogSample = true;
      } else if (includeCatalog || filterCountry || searchQuery) {
        const existingIds = new Set(unis.map((u) => u.id));
        for (const extra of scoredPool) {
          if (!existingIds.has(extra.id)) {
            unis.push(extra);
            existingIds.add(extra.id);
          }
        }
      }
    }

    if (!unis.length) {
      return NextResponse.json({
        results: [],
        probability: ADMISSION_PROBABILITY,
        scenario: scenarioEnabled,
        isCatalogSample: false,
        catalogUniversities: [],
        scoringVersion: assessedUniversitiesCacheKey(),
      });
    }

    const activeUniIds = unis.map((u) => u.id);
    const rawPrograms = await db
      .select()
      .from(universityPrograms)
      .where(and(inArray(universityPrograms.universityId, activeUniIds), eq(universityPrograms.isActive, true)));

    const programIds = rawPrograms.map((p) => p.id);
    const rawProgramReqs =
      programIds.length > 0
        ? await db.select().from(programRequirements).where(inArray(programRequirements.programId, programIds))
        : [];
    const reqByProgramId = new Map<number, (typeof rawProgramReqs)[number]>();
    for (const row of rawProgramReqs) {
      // One requirement row per programme/cycle; keep the verified-evidence row
      // when several exist and never merge values across cycles.
      const existing = reqByProgramId.get(row.programId);
      if (!existing || (hasVerifiedProgramEvidence(row) && !hasVerifiedProgramEvidence(existing))) {
        reqByProgramId.set(row.programId, row);
      }
    }

    const programsByUniId = new Map<number, (typeof rawPrograms)[number][]>();
    for (const program of rawPrograms) {
      const list = programsByUniId.get(program.universityId) ?? [];
      list.push(program);
      programsByUniId.set(program.universityId, list);
    }

    /** One canonical assessment for a programme row (verified-evidence gated). */
    const assessRow = (
      uni: (typeof allCatalogUnis)[number],
      program: (typeof rawPrograms)[number]
    ): ProgrammeAssessment => {
      const verified = hasVerifiedProgramEvidence(program);
      return assessCatalogueProgramme({
        programme: {
          id: program.id,
          universityId: program.universityId,
          name: program.name,
          field: program.field,
          degree: program.degree,
          language: program.language,
          studyMode: program.studyMode,
          programUrl: program.programUrl ?? program.applicationUrl ?? null,
          sourceUrl: program.sourceUrl ?? null,
        },
        university: {
          id: uni.id,
          name: uni.name,
          country: uni.country,
          officialWebsiteUrl: uni.officialWebsiteUrl ?? null,
          websiteUrl: uni.websiteUrl ?? null,
        },
        profile: assessmentProfile,

        requirementRow: reqByProgramId.get(program.id) ?? null,
        // A quarantined price is not published as a cost: it stays null, so the
        // finance total is unknown rather than silently free.
        tuitionUsd: verified
          ? annualUsdAmount({ value: program.tuitionAmount, currency: program.tuitionCurrency, period: program.tuitionPeriod })
          : null,
        applicationFeeUsd: null,
        cycle: program.degree ? null : null,
        applicantCategory: null,
        degreeLevel: assessmentProfile.degreeLevel ?? null,
        assessedAt: new Date().toISOString(),
        asOfDate: new Date().toISOString().slice(0, 10),
      });
    };

    const results = unis.map((uni) => {
      const fit = fitUniversity(uni);
      const qsBenchmark = matchQsUniversityBenchmark(uni);
      const uniPrograms = programsByUniId.get(uni.id) ?? [];

      const assessments = uniPrograms.map((program) => assessRow(uni, program));

      // Selected programme: explicit ?programId=, else the programme whose
      // SUBJECT RELATION is strongest, then the assessment's own sort policy.
      let selected =
        Number.isFinite(requestedProgramId) && requestedProgramId !== 0
          ? assessments.find((item) => item.programme.id === requestedProgramId)
          : undefined;
      if (!selected && assessments.length) selected = assessments[0];
      if (!selected) {
        // No recorded programme: assess the university as an institution-level
        // scope. Requirements stay empty → eligibility `unknown`, never `met`.
        selected = assessCatalogueProgramme({
          programme: {
            id: -uni.id,
            universityId: uni.id,
            name: uni.name,
            field: uni.programMajor ?? null,
            degree: assessmentProfile.degreeLevel ?? null,
            language: null,
            studyMode: null,
            programUrl: uni.officialWebsiteUrl ?? null,
            sourceUrl: uni.sourceUrl ?? null,
          },
          university: {
            id: uni.id,
            name: uni.name,
            country: uni.country,
            officialWebsiteUrl: uni.officialWebsiteUrl ?? null,
            websiteUrl: uni.websiteUrl ?? null,
          },
          profile: assessmentProfile,
          requirementRow: null,
          tuitionUsd: null,
          degreeLevel: assessmentProfile.degreeLevel ?? null,
          assessedAt: new Date().toISOString(),
          asOfDate: new Date().toISOString().slice(0, 10),
        });
      }

      return {
        universityId: uni.id,
        universityName: uni.name,
        country: uni.country,
        city: uni.city,
        flagEmoji: uni.flagEmoji,
        // QS 2026 verified value from the catalogue first; the benchmark table
        // is a gated fallback (Phase AC) and is null for unranked institutions.
        worldRanking: verifiedQsRank(uni)?.rank ?? qsBenchmark.qsRank,
        officialWebsiteUrl: uni.officialWebsiteUrl || uni.websiteUrl || qsBenchmark.officialUrl,
        /** University-level profile fit — a comparison, never an admission chance. */
        fitScore: hasUniversityMatchEvidence(fit.breakdown) ? fit.matchScore : null,
        fitVersion: CATALOGUE_FIT_VERSION,
        fitReasons: translateReasons(locale, "university", fit.reasonDetails, fit.reasons),
        fitIssues: translateReasons(locale, "university", fit.issueDetails, fit.potentialIssues),
        comparedDimensions: fit.breakdown.comparedDimensions,
        totalDimensions: fit.breakdown.totalDimensions,
        evidenceCoveragePct: fit.breakdown.evidenceCoveragePct,
        evidenceLevel: fit.breakdown.evidenceLevel,
        matchBreakdown: fit.breakdown,
        probability: ADMISSION_PROBABILITY,
        qsBenchmark,
        programmes: assessments.map((item) => ({
          id: item.programme.id,
          name: item.programme.name,
          degreeLevel: item.programme.degreeLevel,
          field: item.programme.field,
          group: item.group,
          groupKey: item.groupKey,
          fit: item.preferenceFit,
          displayFit: item.preferenceFit,
          eligibilityStatus: item.eligibility.status,
        })),
        /** The ONE canonical assessment the screen renders. */
        assessment: selected,
        // Deprecated aliases kept for older clients during the migration; both
        // now point at the same canonical assessment, never at a chance score.
        selectedProgramAssessment: selected,
        programAssessment: selected,
        degreeLevelRelation: compareDegreeLevels(assessmentProfile.degreeLevel ?? null, selected.programme.degreeLevel),
      };
    });

    if (changesOnly) {
      return NextResponse.json({
        results: results.map((result) => ({
          universityId: result.universityId,
          universityName: result.universityName,
          fitScore: result.fitScore,
          fitIssues: result.fitIssues,
          comparedDimensions: result.comparedDimensions,
          totalDimensions: result.totalDimensions,
          contributions: result.matchBreakdown.components
            .filter(({ key }) => ["gpa", "english", "standardised_test", "cost"].includes(key))
            .map(({ key, compared, points }) => ({ key, points: compared ? points : null })),
          programmes: result.programmes.map(({ id, name, eligibilityStatus }) => ({ id, name, eligibilityStatus })),
        })),
      }, { headers: { "Cache-Control": "private, no-store" } });

    }
    const catalogUniversities = allCatalogUnis
      .map((u) => {
        const b = matchQsUniversityBenchmark(u);
        return {
          id: u.id,
          name: u.name,
          country: u.country,
          flagEmoji: u.flagEmoji,
          worldRanking: verifiedQsRank(u)?.rank ?? b.qsRank,
        };
      })
      .sort((a, b) => (a.worldRanking ?? 999) - (b.worldRanking ?? 999));

    return NextResponse.json({
      results,
      probability: ADMISSION_PROBABILITY,
      scenario: scenarioEnabled,
      isCatalogSample,
      catalogUniversities,
      scoringVersion: assessedUniversitiesCacheKey(),
    });
  } catch (error) {
    console.error("GET /api/chancing error:", error);
    return NextResponse.json({ error: "Failed to calculate profile fit" }, { status: 500 });
  }
}
