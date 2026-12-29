import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import {observeSearch} from "@/lib/searchMetrics";
import { reportReadFailure } from "@/lib/readFailure.server";
import { catalogueAcademics } from "@/lib/catalogueAcademics";
import { toUniversityDataFromRequirements } from "@/lib/profileMapping";
import { scholarshipAssessment } from "@/lib/scholarshipAssessment";
import { todayYmd } from "@/lib/catalogueOrder";
import { compareScholarshipDeadlines, compareScholarshipStatus, publishedYearlyScholarshipUsd, scholarshipWindow } from "@/lib/scholarshipBrowsing";
import { safeAcademicLink } from "@/lib/universityCardSummary";
import { awardLabels } from "@/lib/catalogueAwardSearch.server";
import { searchAwards } from "@/lib/catalogueQuery";
import {prepareAwardCoverage} from "@/lib/awardCoverageContext.server";
import { presentedCatalogueFacts } from "@/lib/catalogueFacts.server";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { authenticate } from "@/lib/auth";
import {
  calculateScholarshipMatch, scholarshipMatchFields,
  calculateUniversityMatch,
  CATALOGUE_FIT_VERSION, hasUniversityMatchEvidence, type UniversityData,
} from "@/lib/matching";
import { memoizeMatch } from "@/lib/matchMemo";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { fitBucket, type ChanceBucket } from "@/lib/scholarshipGates";
import { combinedRelevance } from "@/lib/scholarshipRanking";
import { localeFromRequest, translateReasons } from "@/lib/engineText";
import { computeScholarshipStatus, expectedPeriodLabel, statusLabel } from "@/lib/scholarshipStatus";
import { seedForRequest } from "@/db/requestSeed";
import { db } from "@/db";
import { savedScholarships, savedUniversities, universities } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { getCachedScholarshipsBundle, getCachedProfileForMatching, getCachedUniversitiesBundle } from "@/lib/catalogCache";
import { legacyEvidence } from "@/lib/factPresentation";
import { paginatedPayload } from "@/lib/pagination";
import { countriesMatch } from "@/lib/countries";
import { resolvedUsdUniversityCosts } from "@/lib/usdCosts";
import {
  coverageTier,
  evaluateScholarshipForSavedUnis,
  type SavedUniRef,
} from "@/lib/savedUniCoverage";
import { localizeScholarshipRow, localizeCoverageType, localizeScholarshipProvider } from "@/lib/catalogLocalizer";
import { rankSemanticTexts } from "@/lib/ai/semanticSearch";
import {
  EMPTY_SCHOLARSHIP_FILTERS,
  SCHOLARSHIP_BASIS_OPTIONS,
  SCHOLARSHIP_CHANCE_OPTIONS,
  SCHOLARSHIP_FIT_OPTIONS,
  SCHOLARSHIP_COVERAGE_OPTIONS,
  SCHOLARSHIP_DEGREE_OPTIONS,
  SCHOLARSHIP_GROUP_OPTIONS,
  SCHOLARSHIP_SORT_OPTIONS,
  SCHOLARSHIP_STATUS_OPTIONS,
  parseFilterTokens,
  parseScholarshipDegreeLevels,
  scholarshipGroupKey,
  scholarshipMatchesFilters,
  type ScholarshipFacets,
  type ScholarshipFilterDimension,
  type ScholarshipFilters,
  type ScholarshipFilterRow,
  type ScholarshipGroupOption,
  type ScholarshipSortOption,
} from "@/lib/scholarshipFilters";

/** Multi-value query params, both `?degree=A&degree=B` and `?degree=A,B`. */
function listParam(searchParams: URLSearchParams, ...names: string[]): string[] {
  const values: string[] = [];
  for (const name of names) {
    for (const raw of searchParams.getAll(name)) {
      for (const part of raw.split(",")) {
        const value = part.trim().slice(0, 80);
        if (value) values.push(value);
      }
    }
  }
  return [...new Set(values)].slice(0, 24);
}

const requirementRank: Record<ChanceBucket, number> = { meets: 0, unknown: 1, below: 2 };

function compareScore(a: number | null, b: number | null): number {
  if (a == null) return b == null ? 0 : 1;
  return b == null ? -1 : b - a;
}

/** Counts per value, skipping empty buckets — the client renders what exists. */
function countValues(
  rows: ScholarshipFilterRow[],
  valuesOf: (row: ScholarshipFilterRow) => string[],
  allowed?: readonly string[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    for (const value of valuesOf(row)) {
      if (!value) continue;
      if (allowed && !allowed.includes(value)) continue;
      counts[value] = (counts[value] ?? 0) + 1;
    }
  }
  return counts;
}

import {measuredPage} from "@/db/performance";
export async function GET(req: Request) {
  return measuredPage("scholarships",()=>readPage(req));
}
async function readPage(req: Request) {
  try {
    await seedForRequest("catalogue");
    // Match sentences are translated for the caller's language (cookie).
    const locale = localeFromRequest(req);
    const { searchParams } = new URL(req.url);
    const profileIdStr = searchParams.get("profileId");
    const search = searchParams.get("search")?.trim().slice(0, 200).toLowerCase();
    const country = searchParams.get("country")?.trim().slice(0, 100);
    const rawFocusId = searchParams.get("focusId");
    const focusId = rawFocusId && rawFocusId.length <= 12 ? Number(rawFocusId) : Number.NaN;

    /**
     * Catalogue filters (host country, degree level, funding type, application
     * status, award basis) plus the grid's sort/group choice. Every value is
     * canonical — the same tokens the catalogue stores — so a Russian or Uzbek
     * UI never sends a translated label into a database-shaped filter.
     */
    const sortParam = (searchParams.get("sort") ?? "relevance").trim() as ScholarshipSortOption;
    const groupParam = (searchParams.get("groupBy") ?? "none").trim() as ScholarshipGroupOption;
    const filters: ScholarshipFilters = {
      country: country && country !== "All" ? country : EMPTY_SCHOLARSHIP_FILTERS.country,
      degrees: parseFilterTokens(listParam(searchParams, "degree", "degrees"), SCHOLARSHIP_DEGREE_OPTIONS),
      coverages: parseFilterTokens(
        listParam(searchParams, "coverageTypes", "coverageType"),
        SCHOLARSHIP_COVERAGE_OPTIONS,
      ),
      statuses: parseFilterTokens(listParam(searchParams, "status", "statuses"), SCHOLARSHIP_STATUS_OPTIONS),
      basis: parseFilterTokens(listParam(searchParams, "basis"), SCHOLARSHIP_BASIS_OPTIONS),
      // Personal dimensions: only a loaded profile can answer them, and the
      // server drops them for an anonymous caller further down.
      chance: parseFilterTokens(listParam(searchParams, "chance", "chances"), SCHOLARSHIP_CHANCE_OPTIONS),
      fit: parseFilterTokens(listParam(searchParams, "fit", "fits"), SCHOLARSHIP_FIT_OPTIONS),
    };
    const sortBy: ScholarshipSortOption = SCHOLARSHIP_SORT_OPTIONS.includes(sortParam) ? sortParam : "relevance";
    const groupBy: ScholarshipGroupOption = SCHOLARSHIP_GROUP_OPTIONS.includes(groupParam) ? groupParam : "none";
    const wantFacets = searchParams.get("facets") === "1";

    // The public catalogue is independent of the session. Resolve ownership
    // before any private matches or saved-university reads.
    const pId = Number(profileIdStr);
    const [bundle, owner] = await Promise.all([
      getCachedScholarshipsBundle(),
      (async () => {
        if (!Number.isSafeInteger(pId) || pId <= 0) return null;
        const auth = await authenticate(req);
        if (!auth.ok || (auth.session.profile.id !== pId && !auth.session.isAdmin)) return null;
        return getCachedProfileForMatching(pId);
      })(),
    ]);
    let allScholarships = bundle.entries;
    const profileData = owner?.profileData ?? null;
    const matchProfile = owner?.matchProfile ?? null;
    const originalProfile = owner?.chancingProfile ?? null;
    const personalisedProfileId = owner ? pId : null;

    if (searchParams.get("saved") === "1") {
      if (personalisedProfileId == null) {
        return privateNoStoreJson(paginatedPayload("scholarships", [], searchParams));
      }
      const saved = await db.select({ id: savedScholarships.scholarshipId })
        .from(savedScholarships).where(eq(savedScholarships.profileId, personalisedProfileId));
      const savedIds = new Set(saved.map(({ id }) => id));
      allScholarships = allScholarships.filter(({ id }) => savedIds.has(id));
    }

    // The two personal filters are unanswerable without a profile. Rather than
    // return a silently empty catalogue (a stale deep link, an expired
    // session), an anonymous caller simply gets the unfiltered list.
    if (!matchProfile) {
      filters.chance = [];
      filters.fit = [];
    }

    const now = new Date();
    const today = todayYmd(now);
    const fingerprint = profileMatchFingerprint(matchProfile);
    const computeFit: typeof calculateScholarshipMatch = (profile, award) =>
      memoizeMatch("scholarship-fit", fingerprint, award.id, scholarshipMatchFields(award), () => calculateScholarshipMatch(profile, award));
    const assessmentFor = (row: (typeof allScholarships)[number]) =>
      matchProfile && originalProfile && row.verificationStatus === "verified"
        ? scholarshipAssessment(
          matchProfile, originalProfile, row, bundle.facts.get(row.id) ?? [], today, computeFit,
          catalogueAcademics(bundle.facts.get(row.id), { degreeLevel: matchProfile.degreeLevel }, today),
        )
        : null;

    if (searchParams.get("summary") === "match-count") {
      const matchCount = bundle.entries.reduce((count, row) =>
        count + Number((assessmentFor(row)?.matchScore ?? 0) >= 60), 0);
      return privateNoStoreJson({ matchCount });
    }

    // Module 1 — awards that 100% cover a university the student SAVED lead
    // the personalised list. The saved rows are private data, so the refs
    // exist only on the owner/admin branch above; everything else keeps the
    // plain catalogue ordering.
    let savedUniRefs: SavedUniRef[] = [];
    if (personalisedProfileId != null) {
      const savedIds = db.select({ id: savedUniversities.universityId })
        .from(savedUniversities)
        .where(eq(savedUniversities.profileId, personalisedProfileId));
      const uniRows = await db.select({
        id: universities.id,
        name: universities.name,
        country: universities.country,
        annualTuition: universities.annualTuition,
        tuitionCurrency: universities.tuitionCurrency,
        tuitionPeriod: universities.tuitionPeriod,
        annualTuitionUsd: universities.annualTuitionUsd,
      }).from(universities).where(inArray(universities.id, savedIds));
      savedUniRefs = uniRows.map((u) => ({
        id: u.id,
        name: u.name,
        country: u.country,
        annualTuitionUsd: resolvedUsdUniversityCosts(u).annualTuitionUsd,
      }));
    }

    if (search) allScholarships = searchAwards(allScholarships, search, await awardLabels(bundle.entries, locale));

    // Country facet — snapshotted BEFORE the country selection is applied, so
    // the dropdown keeps listing every destination the SEARCH matches with the
    // number of awards each one holds (a country filter must not zero its own
    // options).
    const awardCoverage=await prepareAwardCoverage(req,profileData,savedUniRefs,allScholarships.map(s=>s.id),bundle.facts);
    savedUniRefs=awardCoverage.references;

    const countryFacetSource: string[] = wantFacets
      ? allScholarships.map((scholarship) => scholarship.country ?? "")
      : [];

    if (country && country !== "All") {
      allScholarships = allScholarships.filter((s) => countriesMatch(s.country, country));
    }

    // ---------- Source signals (scholarship_sources -> sources) ----------
    // Served from the cached bundle (identical "most recently accessed" pick,
    // with the scholarship's own lastVerifiedAt only as a date fallback).
    const sourceMap = bundle.sourceMap;

    /**
     * The universities these awards sit at, for the combined ordering.
     *
     * Only loaded when a profile is present (nothing personal to compute
     * otherwise) and at least one award actually links a university. The
     * university match is memoised per university id inside the request: many
     * awards share one university, and the score depends only on the profile
     * and the university.
     */
    let unisById: Map<number, UniversityData> | null = null;
    if (matchProfile && allScholarships.some((s) => s.universityId != null)) {
      const uniBundle = await getCachedUniversitiesBundle();
      const linked = new Set(allScholarships.map(s => s.universityId));
      unisById = new Map();
      for (const uni of uniBundle.unis) {
        if (!linked.has(uni.id)) continue;
        const requirements = catalogueAcademics(uniBundle.facts.get(uni.id), { degreeLevel: matchProfile.degreeLevel }, today);
        unisById.set(uni.id, toUniversityDataFromRequirements(uni, requirements));
      }
    }
    const uniMatchMemo = new Map<number, number | null>();
    const universityMatchFor = (universityId: number | null): number | null => {
      if (!matchProfile || universityId == null) return null;
      if (uniMatchMemo.has(universityId)) return uniMatchMemo.get(universityId) ?? null;
      const uni = unisById?.get(universityId);
      // An award linked to a university that is not in the catalogue has no
      // university part — it is not scored as a zero.
      const fit = uni ? memoizeMatch("fit", fingerprint, uni.id, uni as unknown as Record<string, unknown>,
        () => calculateUniversityMatch(matchProfile, uni)) : null;
      const score = fit && hasUniversityMatchEvidence(fit.breakdown) ? fit.matchScore : null;
      uniMatchMemo.set(universityId, score);
      return score;
    };

    const effectiveSort = !profileData && (sortBy === "fit" || sortBy === "requirements") ? "deadline" : sortBy;
    const byRelevance = effectiveSort === "relevance";
    const needAssessment = wantFacets || byRelevance || effectiveSort === "fit" || effectiveSort === "requirements" ||
      filters.fit.length > 0 || filters.chance.length > 0;
    type Award = (typeof allScholarships)[number];
    function assess(row: Award) {
      const assessment = assessmentFor(row);
      const matchScore = assessment?.matchScore ?? null;
      const chanceBucket: ChanceBucket | null = matchProfile ? assessment?.bucket ?? "unknown" : null;
      return { assessment, matchScore, chanceBucket };
    }
    function relevanceFor(s: Award, fit: ReturnType<typeof assess>) {
      const universityFit = s.verificationStatus === "verified" ? universityMatchFor(s.universityId) : null;
      const relevance = combinedRelevance({
        fit: fit.matchScore, university: universityFit, chance: fit.chanceBucket === "unknown" ? null : fit.chanceBucket,
      });
      const cov = savedUniRefs.length ? evaluateScholarshipForSavedUnis({
        ...s, catalogueFacts: bundle.facts.get(s.id) ?? [],
      }, savedUniRefs) : null;
      return { cov, universityFit, relevanceScore: relevance.score };
    }

    // Carry only what filtering and ordering need. On deadline, title and
    // amount views without personal facets, assessment can wait for the page.
    const mapped = allScholarships.map(award => {
      const computedStatus = computeScholarshipStatus(award, now);
      const dates = scholarshipWindow(award, computedStatus, today);
      const fit = needAssessment ? assess(award) : null;
      const relevant = byRelevance && fit ? relevanceFor(award, fit) : null;
      const matchScore = fit?.matchScore ?? null;
      return {
        award, fit, relevant, dates, computedStatus,
        id: award.id, title: award.title, country: award.country,
        degreeLevels: award.degreeLevels, coverageType: award.coverageType,
        meritBased: award.meritBased, financialNeedBased: award.financialNeedBased,
        opensOn: dates.opensOn, closesOn: dates.closesOn,
        checkedRequirements: fit?.assessment?.checked ?? 0,
        chanceBucket: fit?.chanceBucket ?? null,
        matchScore, fitBucket: fitBucket(matchScore),
        covTier: relevant?.cov ? coverageTier(relevant.cov) : 0,
        relevanceScore: relevant?.relevanceScore ?? null,
      };
    });

    /**
     * Faceted filtering. Runs on the PUBLIC projection (an unverified row has
     * its coverage/degree/eligibility stripped above), so a filter can never
     * surface a claim the catalogue is not allowed to publish.
     */
    const results = mapped.filter((row) => scholarshipMatchesFilters(row, filters));

    let facets: ScholarshipFacets | null = null;
    if (wantFacets) {
      const without = (dimension: ScholarshipFilterDimension) =>
        mapped.filter((row) => scholarshipMatchesFilters(row, filters, [dimension]));
      const countryCounts = new Map<string, number>();
      for (const name of countryFacetSource) {
        const key = name.trim();
        if (key) countryCounts.set(key, (countryCounts.get(key) ?? 0) + 1);
      }
      facets = {
        countries: [...countryCounts.entries()]
          .map(([value, count]) => ({ value, count }))
          .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
        degrees: countValues(without("degrees"), (row) => parseScholarshipDegreeLevels(row.degreeLevels), SCHOLARSHIP_DEGREE_OPTIONS),
        coverages: countValues(without("coverages"), (row) => [row.coverageType ?? ""], SCHOLARSHIP_COVERAGE_OPTIONS),
        statuses: countValues(without("statuses"), (row) => [row.computedStatus ?? "unknown"], SCHOLARSHIP_STATUS_OPTIONS),
        basis: countValues(
          without("basis"),
          (row) => [...(row.meritBased === true ? ["merit"] : []), ...(row.financialNeedBased === true ? ["need"] : [])],
          SCHOLARSHIP_BASIS_OPTIONS,
        ),
        // Personal dimensions. Empty for an anonymous caller (no buckets were
        // computed), which is exactly how the panel knows to hide them.
        chance: countValues(without("chance"), (row) => [row.chanceBucket ?? ""], SCHOLARSHIP_CHANCE_OPTIONS),
        fit: countValues(without("fit"), (row) => [row.fitBucket ?? ""], SCHOLARSHIP_FIT_OPTIONS),
      };
    }

    const semanticScores = new Map<number, number>();
    if (sortBy === "relevance" && search && search.length >= 4 && results.length > 1) {
      try {
        const candidates = results.slice(0, 63).map((row) => [row.title, row.award.provider, row.country, row.award.description].filter(Boolean).join(". "));
        for (const item of await rankSemanticTexts(search, candidates, { profileId: personalisedProfileId, timeoutMs: 3_500, limit: candidates.length })) {
          const row = results[item.index];
          if (row) semanticScores.set(row.id, item.similarity);
        }
      } catch {
        // Lexical matches are sufficient to serve the catalogue.
      }
    }

    const byRequirements = (a: (typeof results)[number], b: (typeof results)[number]) =>
      requirementRank[a.chanceBucket ?? "unknown"] - requirementRank[b.chanceBucket ?? "unknown"];
    results.sort((a, b) => {
      switch (effectiveSort) {
        case "deadline":
          return compareScholarshipDeadlines(a, b);
        case "fit":
          return compareScore(a.matchScore, b.matchScore) || compareScholarshipDeadlines(a, b);
        case "requirements":
          return byRequirements(a, b) || b.checkedRequirements - a.checkedRequirements ||
            compareScholarshipDeadlines(a, b);
        case "amount":
          return compareScore(publishedYearlyScholarshipUsd(a.award), publishedYearlyScholarshipUsd(b.award)) ||
            compareScholarshipDeadlines(a, b);
        case "title":
          return a.title.localeCompare(b.title) || a.id - b.id;
        default:
          return compareScholarshipStatus(a, b) || byRequirements(a, b) ||
            compareScore(a.matchScore, b.matchScore) || b.covTier - a.covTier ||
            compareScore(a.relevanceScore, b.relevanceScore) ||
            (semanticScores.get(b.id) ?? -1) - (semanticScores.get(a.id) ?? -1) ||
            compareScholarshipDeadlines(a, b);
      }
    });

    /**
     * Grouping is a stable re-sort on the group key, so the order chosen above
     * survives INSIDE each section. The client draws a heading whenever the
     * key changes, which keeps sections contiguous across pages.
     */
    if (groupBy !== "none") {
      results.sort(
        (a, b) => scholarshipGroupKey(a, groupBy).localeCompare(scholarshipGroupKey(b, groupBy)),
      );
    }

    // A command-search result may pass its record id with an exact-title
    // catalogue search. Promote only that already-filtered active row so it is
    // visible on the first page; normal catalogue ordering is unchanged.
    if (Number.isSafeInteger(focusId) && focusId > 0) {
      results.sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId));
    }

    // Paginate after filtering and sorting.
    // Rows are localized LAST — every filter above ran on canonical English
    // data, so canonical dropdown values like "Full Tuition" never break.
    if (search) observeSearch("scholarship", search, results.length);
    const paginated = paginatedPayload("scholarships", results, searchParams);
    const pageRows = (paginated.scholarships as typeof results).map(({ award: s, fit, relevant, dates, computedStatus }) => {
      const isVerified = s.verificationStatus === "verified";
      const evaluated = fit ?? assess(s);
      const { assessment, matchScore, chanceBucket } = evaluated;
      const academics = assessment?.academic;
      const matchInfo = assessment?.fit;
      const { universityFit, cov, relevanceScore } = relevant ?? relevanceFor(s, evaluated);
      const src = sourceMap.get(s.id) || null;
      return {
        ...s,
        ...dates,
        checkedRequirements: assessment?.checked ?? 0,
        eligibilityChecks: assessment?.checks ?? [],
        eligibilityBasis: assessment?.eligibilityBasis ?? null,
        requirementFacts: Object.entries(academics?.evidence ?? {}).flatMap(([fieldKey, fact]) =>
          fact.isOfficialMinimum ? [{ ...fact, fieldKey }] : []
        ),
        coverageAssessment:cov,
        coverageState:cov?.coverageState??"unknown",
        coveredUniversities: cov?.coveredUniNames ?? [],
        coversSavedUni: cov?.coversSavedUni ?? false,
        isFullForSavedUni: cov?.isFullForSavedUni ?? false,
        isFullCoverage: cov ? cov.isFullCoverage : false,
        matchScore,
        fitVersion: CATALOGUE_FIT_VERSION,
        isEligible: chanceBucket === "meets" ? true : chanceBucket === "below" ? false : null,
        matchReasons: translateReasons(locale, "scholarship", matchInfo?.reasonDetails, matchInfo?.reasons),
        matchIssues: translateReasons(locale, "scholarship", matchInfo?.issueDetails, matchInfo?.potentialIssues),
        matchBreakdown: matchInfo?.breakdown ?? null,
        // Personal filters read these two; the browser also shows them.
        chanceBucket,
        fitBucket: fitBucket(matchScore),
        universityMatchScore: universityFit,
        relevanceScore,
        computedStatus,
        statusLabel: statusLabel(computedStatus, locale),
        expectedLabel: expectedPeriodLabel(s, locale),
        sourceUrl: isVerified ? (safeAcademicLink(src?.sourceUrl) ?? safeAcademicLink(s.sourceUrl)) : null,
        sourceTitle: isVerified ? (src?.sourceTitle ?? null) : null,
        sourceLastVerifiedAt: isVerified ? (src?.lastVerifiedAt ?? null) : null,
      };
    });
    // §4: funding facts carry the same field-level evidence envelope. An
    // amount without a verified official source stays `legacy_unknown`; it is
    // never presented as a guaranteed stipend or an official minimum.
    const compact = !profileData && searchParams.get("view") !== "expanded";
    const language = await catalogueLanguage(locale, compact ? { awardCard: pageRows } : { award: pageRows });
    paginated.scholarships = compact ? pageRows.map((row) => ({
      id: row.id, title: language.text(row.title), country: row.country,
      provider: language.text(row.provider, localizeScholarshipProvider(row.provider, locale)), degreeLevels: row.degreeLevels,
      coverageType: language.text(row.coverageType, localizeCoverageType(row.coverageType, locale)),
      amountUsdValue: row.amountUsdValue, verificationStatus: row.verificationStatus,
      computedStatus: row.computedStatus, deadlineDate: row.deadlineDate, deadline: row.deadline,
      opensOn: row.opensOn, closesOn: row.closesOn,
      sourceUrl: row.sourceUrl, applicationUrl: row.applicationUrl,
    })) : pageRows.map((row) => {
      const r = row as unknown as Record<string, unknown>;
      return {
        ...language.fields("award", row, localizeScholarshipRow(row, locale)),
        resolvedFacts: presentedCatalogueFacts(bundle.facts?.get(row.id) ?? []),
        evidence: legacyEvidence({
          entityVerified: r.verificationStatus === "verified",
          sourceUrl: typeof r.officialSourceUrl === "string" ? r.officialSourceUrl
            : typeof r.sourceUrl === "string" ? r.sourceUrl : null,
          fields: {
            amountUsdValue: r.amountUsdValue as number | null,
            awardAmount: r.awardAmount as number | null,
            livingAllowance: r.livingAllowance as number | null,
            minIelts: r.minIelts as number | null,
          },
        }),
      };
    });
    return privateNoStoreJson({
      ...paginated,
      sortApplied: effectiveSort,
      // Facet counts describe the CANONICAL catalogue, so they are sent as-is
      // (country names are localized in the browser, like every other option).
      ...(facets ? { facets } : {}),
      ...(groupBy !== "none" ? { groupBy } : {}),
    });
  } catch (error) {
    const diagnostic = reportReadFailure("scholarships GET", error);
    const response = privateNoStoreJson(
      { error: "Scholarship data is temporarily unavailable. Please try again shortly.", code: "data_unavailable" },
      { status: 503 },
    );
    response.headers.set("X-Request-Id", diagnostic.requestId);
    response.headers.set("X-Failure-Class", diagnostic.category);
    return response;
  }
}
