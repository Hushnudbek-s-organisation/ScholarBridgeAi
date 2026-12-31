import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { db } from "@/db";
import { savedUniversities } from "@/db/schema";
import { eq } from "drizzle-orm";
import {observeSearch} from "@/lib/searchMetrics";
import { CATALOGUE_FIT_VERSION, hasUniversityMatchEvidence } from "@/lib/matching";
import { evaluateResolvedAcademicCriteria, originalAcademicRequirementInput } from "@/lib/academicDecision";
import { catalogueTuition } from "@/lib/catalogueTuition";
import { prioritizeInstitutionName } from "@/lib/catalogueSearch";
import { searchText } from "@/lib/searchText";
import { translatedSchoolProgrammes } from "@/lib/catalogueProgrammeSearch.server";
import { hasExactInstitution, searchUniversities, universitySuggestions } from "@/lib/catalogueQuery";
import { catalogueAcademics } from "@/lib/catalogueAcademics";
import type { UniversitiesBundle } from "@/lib/catalogCache";
import {reportReadFailure} from "@/lib/readFailure.server";
import {resolveAcademicRequirements,academicDecisionEnvelope,defaultDetailApplicantScope} from "@/lib/universityDetailRequirements";
import { presentedCatalogueFacts } from "@/lib/catalogueFacts.server";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { authenticate } from "@/lib/auth";
import { calculateUniversityMatch } from "@/lib/matching";
import { localeFromRequest, translateReasons } from "@/lib/engineText";
import { seedForRequest } from "@/db/requestSeed";
import { getCachedScholarshipsBundle, getUniversityAtlas, getUniversityNameRows, getCachedUniversitiesBundleForAssessment, getCachedProfileForMatching } from "@/lib/catalogCache";
import { paginatedPayload } from "@/lib/pagination";
import { countriesMatch } from "@/lib/countries";
import { localizeUniversityRow, localizeCity, localizeProgramName } from "@/lib/catalogLocalizer";
import { memoizeMatch, prepareMatchInput } from "@/lib/matchMemo";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { toUniversityDataFromRequirements } from "@/lib/profileMapping";
import { cataloguePreferences } from "@/lib/cataloguePreferences";
import { withPublishedQsBand } from "@/lib/universityProse";
import {computeScholarshipStatus} from "@/lib/scholarshipStatus";
import { safeAcademicLink, selectUniversityCardSummary } from "@/lib/universityCardSummary";
import { universityProgrammeDiscovery } from "@/lib/universityProgrammeDiscovery";
import { matchesUniversityType } from "@/lib/universityType";
import { withResolvedUsdCosts } from "@/lib/usdCosts";
import { rankSemanticTexts } from "@/lib/ai/semanticSearch";
import { parseUniversitySort, semanticRerankAllowed, sortUniversities, toAdmissionComparison } from "@/lib/universitySort";
import { legacyEvidence } from "@/lib/factPresentation";

/**
 * University discovery API (spec §16).
 * NULL values are never treated as zero — filters only match verified data.
 */
import {measuredPage} from "@/db/performance";

type School = UniversitiesBundle["unis"][number];
type Projection = ReturnType<typeof projectUniversity>;
type Requirements = ReturnType<typeof resolveAcademicRequirements>;
type FitInput = ReturnType<typeof toUniversityDataFromRequirements>;

function projectUniversity(uni: School, bundle: UniversitiesBundle) {
  const qsRanking = bundle.qsRankings.get(uni.id) ?? null;
  const ranking = {
    qsRanking,
    worldRanking: qsRanking?.rank ?? null,
    qsRankYear: qsRanking?.year ?? null,
  };
  if (uni.verificationStatus === "verified") {
    const resolved = withResolvedUsdCosts(uni);
    return { ...withPublishedQsBand(resolved, qsRanking), ...ranking };
  }
  return {
    ...uni,
    ...ranking,
    description: "",
    highlights: "[]",
    annualTuitionUsd: null,
    annualLivingEstUsd: null,
    accommodationCostUsd: null,
    annualTuition: null,
    annualLivingEst: null,
    accommodationCost: null,
    applicationFee: null,
    minGpa: null,
    minIelts: null,
    minSat: null,
    acceptanceRate: null,
    postStudyWorkVisaYears: null,
  };
}

// Snapshot identity covers corrections to rankings and evidence as well as
// university rows. These weak keys never reference a student's profile.
const projections = new WeakMap<UniversitiesBundle, Map<number, Projection>>();
const inputs = new WeakMap<Projection, WeakMap<Requirements, FitInput>>();

function fitInput(row: Projection, academic: Requirements) {
  let scoped = inputs.get(row);
  if (!scoped) {
    scoped = new WeakMap();
    inputs.set(row, scoped);
  }
  let data = scoped.get(academic);
  if (!data) {
    data = prepareMatchInput(toUniversityDataFromRequirements(row, academic));
    scoped.set(academic, data);
  }
  return data;
}

export async function GET(req: Request) {
  return measuredPage("universities",()=>readPage(req));
}
async function readPage(req: Request) {
  try {
    await seedForRequest("catalogue");
    // Match sentences are translated for the caller's language (cookie).
    const locale = localeFromRequest(req);
    const { searchParams } = new URL(req.url);
    // A public suggestion list has no profile context and no programme data.
    if (searchParams.get("view") === "suggest") {
      const term = searchParams.get("term")?.slice(0,120) || searchParams.get("search")?.trim().slice(0,200) || "";
      if (searchText(term).length < 2) return privateNoStoreJson({suggestions: []});
      return privateNoStoreJson({suggestions: universitySuggestions(await getUniversityNameRows(), term)});
    }
    // The public, unfiltered map also bypasses the full discovery pipeline.
    if (searchParams.size === 1 && searchParams.get("view") === "atlas") {
      return privateNoStoreJson({ schools: await getUniversityAtlas() });
    }
    const profileIdStr = searchParams.get("profileId");
    const search = searchParams.get("search")?.trim().slice(0, 200).toLowerCase();
    const country = searchParams.get("country")?.trim().slice(0, 100);
    const degreeLevel = (searchParams.get("degreeLevel") ?? searchParams.get("degree"))?.trim().slice(0, 50);
    const maxTuition = searchParams.get("maxTuition")?.slice(0, 24);
    const parsedSort = parseUniversitySort(searchParams.get("sort")?.slice(0, 24));
    const uniType = searchParams.get("type")?.trim().slice(0, 24); // Public | Private
    const contextText=(key:string,max:number)=>{const value=searchParams.get(key);if(value==null||value==="")return null;if(value.length>max||/[\u0000-\u001f]/.test(value))throw new Error("invalid_requirement_context");return value.trim()||null;};
    const academicContext={programName:null,degreeLevel:degreeLevel??null,admissionCycle:contextText("admissionCycle",100),applicantScope:contextText("applicantScope",200)};
    const ieltsFilter = searchParams.get("ielts")?.slice(0, 12); // e.g. "6.5" → only unis with minIelts <= 6.5
    const rank = (name: string) => {
      const raw = searchParams.get(name);
      if (!raw || raw.length > 12) return null;
      const value = Number(raw);
      return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000 ? value : null;
    };
    const qsYear = rank("qsYear");
    const minRank = rank("minRank");
    const maxRank = rank("maxRank");

    // One cached read of the base catalogue (all universities + program fields
    // + source links) instead of 3 full joins per filter change. Treat the
    // cached snapshot as read-only; map into response-local rows below.
    // Overlap independent reads. Personalised data never enters the shared catalogue.
    const mapDetails = searchParams.get("view") === "map-details";
    const [bundle, funding, owner] = await Promise.all([
      getCachedUniversitiesBundleForAssessment(),
      mapDetails ? getCachedScholarshipsBundle().catch(() => null) : null,
      (async () => {
        const pId = Number(profileIdStr);
        if (!Number.isSafeInteger(pId) || pId <= 0) return null;
        const auth = await authenticate(req);
        if (!auth.ok || (auth.session.profile.id !== pId && !auth.session.isAdmin)) return null;
        return getCachedProfileForMatching(pId);
      })(),
    ]);
    const profileData = owner?.profileData ?? null;
    const matchProfile = owner?.matchProfile ?? null;
    const chancingProfile = owner?.chancingProfile ?? null;
    // Values on an unverified university row are not suitable for filters,
    // ordering, or chancing inputs. Preserve the database row; sanitize only
    // this response-local copy. Institution type is handled separately and
    // remains unknown unless its own evidence says otherwise.
    const idsParam = searchParams.get("ids");
    const ids = new Set((idsParam ?? "").slice(0, 120).split(",").slice(0, 4).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0));
    // Filter the authenticated student's shortlist before scoring and pagination.
    let savedIds: Set<number> | undefined;
    if (searchParams.get("saved") === "1") {
      if (!owner) return privateNoStoreJson(paginatedPayload("universities", [], searchParams));
      const saved = await db.select({ id: savedUniversities.universityId }).from(savedUniversities)
        .where(eq(savedUniversities.profileId, Number(profileIdStr)));
      savedIds = new Set(saved.map(row => row.id));
    }
    // Resolve names against the full snapshot before pricing, scoring or pagination.
    const translatedProgrammes = search && locale !== "en" && !hasExactInstitution(bundle, search)
      ? await translatedSchoolProgrammes(locale, search) : undefined;
    const candidates = search ? searchUniversities(bundle.unis, search, bundle, translatedProgrammes) : bundle.unis;
    let eligible = candidates.filter((uni) => uni.isActive !== false && (!savedIds || savedIds.has(uni.id)) && (idsParam == null || ids.has(uni.id)));
    // These filters only use fields unchanged by cost and ranking enrichment.
    if (country && country !== "All") {
      eligible = eligible.filter((u) => countriesMatch(u.country, country));
    }

    // Type is a published catalogue filter; an unpublished type stays unknown
    // and is not silently treated as either Public or Private.
    if (uniType && ["Public", "Private"].includes(uniType)) {
      eligible = eligible.filter((u) => matchesUniversityType(u.universityType, uniType));
    }

    // Keep the owner's target degree authoritative and recognise equivalent
    // labels (e.g. Undergraduate/Bachelor, Graduate/Master, Doctoral/PhD).
    // Only explicit conflicting levels are excluded; unspecified levels stay
    // visible without claiming verified compatibility or rewriting NULL.
    // The request filter is retained for visitors with no profile.
    const lookups = cataloguePreferences();
    const requestedDegree = profileData?.degreeLevel || degreeLevel;
    if (requestedDegree && requestedDegree !== "All" && searchParams.get("view") !== "map-details") {
      eligible = eligible.filter((u) => lookups.accepts(u.degreeLevel, requestedDegree));
    }

    let sharedRows = projections.get(bundle);
    if (!sharedRows) {
      sharedRows = new Map();
      projections.set(bundle, sharedRows);
    }
    let allUnis = eligible.map((uni) => {
      const cached = sharedRows.get(uni.id);
      if (cached) return cached;
      const row = projectUniversity(uni, bundle);
      sharedRows.set(uni.id, row);
      return row;
    });

    // One fingerprint for the whole response: it changes the moment the student
    // edits a score-relevant field, which invalidates memoized fit.
    const profileFingerprint = profileData ? profileMatchFingerprint(matchProfile ?? profileData) : "anonymous";

    // ---------- Program fields per university (from the cached bundle) ----------
    // Needed for career/major filtering and for enriching the response so the
    // client can do synonym-aware matching without a second round-trip.
    const programFieldsByUni = bundle.programFieldsByUni;

    // ---------- Filtering (NULL values excluded from numeric filters) ----------
    // Reuse the same evidence calculation for the tuition cap and the
    // displayed card. Degree and major are constant only within this request.
    const major = searchParams.get("major")?.slice(0, 120);
    const tuitionById = new Map<number, ReturnType<typeof catalogueTuition>>();
    const tuitionFor = (row: (typeof allUnis)[number]) => {
      if (tuitionById.has(row.id)) return tuitionById.get(row.id) ?? null;
      const tuition = catalogueTuition(row, bundle.cardEvidence.programmes.get(row.id) ?? [], requestedDegree, major, lookups);
      tuitionById.set(row.id, tuition);
      return tuition;
    };

    // Limit the work of tuition and academic evidence resolution to the
    // requested rank range and exact programme, independent of profile score.
    if (qsYear) allUnis = allUnis.filter((university) => university.qsRankYear === qsYear);
    if (minRank) allUnis = allUnis.filter(u => u.worldRanking != null && (u.qsRanking?.upperRank ?? u.worldRanking) >= minRank);
    if (maxRank) allUnis = allUnis.filter(u => u.worldRanking != null && u.worldRanking <= maxRank);

    const programFilter = searchParams.get("program")?.trim().slice(0, 120);
    if (programFilter && programFilter !== "All") {
      allUnis = allUnis.filter(u => programFieldsByUni.get(u.id)?.includes(programFilter));
    }

    // Tuition filter: only universities with VERIFIED tuition (NULL excluded, spec §16).
    if (maxTuition != null && maxTuition !== "") {
      const requestedMax = Number(maxTuition);
      // Treat the UI's $150k ceiling as a server-side bound too. Out-of-range
      // or malformed client values must not silently disable the tuition filter.
      const maxT = Number.isFinite(requestedMax)
        ? Math.max(0, Math.min(requestedMax, 150_000))
        : 150_000;
      allUnis = allUnis.filter((university) => { const tuition = tuitionFor(university); return tuition != null && tuition.amount <= maxT; });
    }

    const compareAdmission = !mapDetails && chancingProfile !== null && (parsedSort.sort === "chance_desc" || parsedSort.sort === "best_desc");
    const academicProfile = compareAdmission ? originalAcademicRequirementInput(chancingProfile) : null;
    const asOfDate = new Date().toISOString().slice(0, 10);
    // Resolve scoped evidence once when filtering, sorting and rendering reuse it.
    academicContext.degreeLevel ??= profileData?.degreeLevel ?? null;
    const academicById = new Map<number, ReturnType<typeof resolveAcademicRequirements>>();
    const academicFor = (id: number) => {
      const cached = academicById.get(id);
      if (cached) return cached;
      const resolved = catalogueAcademics(bundle.facts.get(id), academicContext, asOfDate);
      academicById.set(id, resolved);
      return resolved;
    };

    if (ieltsFilter != null && ieltsFilter !== "") {
      const minI = Number(ieltsFilter);
      if (Number.isFinite(minI) && minI >= 0 && minI <= 9) {
        allUnis = allUnis.filter((u) => {
          const resolved = academicFor(u.id).summary.ielts?.single;
          if (resolved != null) return resolved <= minI;
          const facts = bundle.facts.get(u.id) ?? [];
          const applicantScope = defaultDetailApplicantScope(facts, { ...academicContext, degreeLevel: requestedDegree });
          if (!applicantScope) return false;
          const published = resolveAcademicRequirements(facts, { ...academicContext, applicantScope }).summary.ielts?.single;
          return published != null && published <= minI;
        });
      }
    }

    // Career & major explorer: filter by selected major using synonym-aware affinity.
    // Checks both the legacy `programMajor` summary and the detailed `programs` catalogue,
    // so universities added via either path are found. Uses subjectAffinity (same engine
    // as matching/recommender) so "Computer Science" also matches "Informatics", "IT", "Software Engineering", etc.
    const majorFilter = searchParams.get("major")?.trim().slice(0, 120);
    if (majorFilter && majorFilter !== "All" && majorFilter.trim()) {
      const major = majorFilter.trim();
      // Shared fields are common across programmes. Resolve each label once
      // per request and keep the sort comparator free of tokenization work.
      const scores = new Map<number, number>();
      const affinity = (field: string) => lookups.fit(major, field);
      allUnis = allUnis.filter((u) => {
        const fields = programFieldsByUni.get(u.id) ?? [];
        if (!fields.length && !u.programMajor) {
          const fit = affinity(u.name);
          return fit.level === "exact" || fit.level === "synonym";
        }
        const candidates = u.programMajor ? [u.programMajor, ...fields] : fields;
        let matches = false;
        let best = 0;
        for (const field of candidates) {
          const fit = affinity(field);
          if (fit.level === "exact" || fit.level === "synonym" || fit.level === "partial") matches = true;
          best = Math.max(best, fit.score);
        }
        if (matches) scores.set(u.id, best);
        return matches;
      });
      allUnis.sort((a, b) => {
        const difference = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
        if (difference) return difference;
        if (a.worldRanking == null && b.worldRanking == null) return a.name.localeCompare(b.name);
        if (a.worldRanking == null) return 1;
        if (b.worldRanking == null) return -1;
        return a.worldRanking - b.worldRanking;
      });
    }

    // ---------- Source signals (university_sources -> sources) ----------
    // Served from the cached bundle: the same "most recently accessed" pick,
    // with the university's own lastVerifiedAt only used as a date fallback.
    const sourceMap = bundle.sourceMap;

    // ---------- Map fit, scoped admission comparisons and source signals ----------
    function score(uni: Projection) {
      if (!matchProfile) return null;
      const data = fitInput(uni, academicFor(uni.id));
      const profile = matchProfile;
      return memoizeMatch("fit", profileFingerprint, uni.id, data as unknown as Record<string, unknown>, () =>
        calculateUniversityMatch(profile, data)
      );
    }

    // Rank, tuition and name never use the student's score as a tie-breaker.
    // Other orders (including the fallback when no admission rules exist)
    // need scores across the filtered set before pagination.
    const personalOrder = mapDetails || !["rank_asc", "tuition_asc", "tuition_desc", "name_asc"].includes(parsedSort.sort);
    const results = allUnis.map(uni => {
      const fit = personalOrder ? score(uni) : null;
      const academic = academicProfile && bundle.facts.get(uni.id)?.length ? academicFor(uni.id) : null;
      const admissionComparison = academicProfile && academic
        ? toAdmissionComparison(evaluateResolvedAcademicCriteria(academic, academicProfile, asOfDate))
        : null;
      return {
        uni, fit, admissionComparison,
        id: uni.id, name: uni.name, shortName: uni.shortName, country: uni.country,
        city: uni.city, programMajor: uni.programMajor, worldRanking: uni.qsRanking?.rank ?? null,
        annualTuitionUsd: uni.annualTuitionUsd,
        matchScore: fit && hasUniversityMatchEvidence(fit.breakdown) ? fit.matchScore : null,
      };
    });

    // The first atlas request is intentionally tiny. Enrich in the background using
    // the same evidence and permission-checked scores as discovery, without ranking.
    if(mapDetails){
      const grants=new Map<number,number>();
      const includeAwards=searchParams.get("funding")==="1";
      const awards = [];
      const now = new Date();
      for(const item of funding?.entries??[]){
        if(item.verificationStatus!=="verified") continue;
        const url = safeAcademicLink(funding?.sourceMap.get(item.id)?.sourceUrl) ?? safeAcademicLink(item.sourceUrl);
        if(!url) continue;
        const status=computeScholarshipStatus(item,now);
        if(status==="closed")continue;
        if(item.universityId) grants.set(item.universityId,(grants.get(item.universityId)??0)+1);
        if(!includeAwards || item.coverageType!=="Full Funding" || (status!=="open" && status!=="rolling"))continue;
        awards.push({ id:item.id, title:item.title, country:item.country, url,
          eligibility:item.eligibleCountries?.slice(0,550), degree:item.degreeLevels.slice(0,220),
          scope:item.tuitionCoverage?.slice(0,350), deadline:item.deadlineDate });
      }
      awards.sort((a,b)=>(a.deadline||"9999").localeCompare(b.deadline||"9999"));
      const localized = await catalogueLanguage(locale, { awardCard: awards });
      return privateNoStoreJson({awards:includeAwards&&funding?awards.map(a => ({...a, title: localized.text(a.title)})):undefined,schools:results.map(({ uni: u, matchScore })=>{
        const indicative=tuitionFor(u);
        const verified=u.verificationStatus==="verified";
        return {id:u.id,name:u.name,city:u.city,country:u.country,shortName:u.shortName,
          site:safeAcademicLink(u.officialWebsiteUrl)||safeAcademicLink(u.websiteUrl),address:u.address,
          image:safeAcademicLink(u.imageUrl),rank:u.worldRanking,year:u.qsRankYear,fit:matchScore,
          tuition:(verified?u.annualTuitionUsd:null)??indicative?.amount??null,
          priceExample:u.annualTuitionUsd==null&&indicative?indicative.programme:null,
          priceEstimated:u.annualTuitionUsd==null&&!!indicative?.estimated,
          living:verified?u.annualLivingEstUsd:null,
          fee:verified&&u.applicationFeeCurrency==="USD"?u.applicationFee:null,
          grants:funding?grants.get(u.id)??0:null,
          subjects:Array.from(new Set((bundle.cardEvidence.programmes.get(u.id)??[]).map(p=>p.field||p.name))).filter(Boolean)
        };
      })});
    }

    // ---------- Sorting (explicit, deterministic, profile-independent) -------
    // The UI always sends the selected order. An explicit choice is applied as
    // requested — a profile must NEVER turn "QS ranking" into "my match score".
    // `relevance` is the legacy default for API clients that send no `sort`;
    // it is also the only mode semantic search is allowed to nudge.
    const ordering = sortUniversities(results, parsedSort, Boolean(profileData));
    const ordered = ordering.rows;

    // Best-effort multilingual semantic rerank: only in relevance mode, never
    // over an explicitly requested ordering.
    if (search && search.trim().length >= 4 && ordered.length > 1 && semanticRerankAllowed(parsedSort)) {
      try {
        const candidates = ordered.slice(0, 63).map((uni) => [
          uni.name,
          uni.country,
          uni.city,
          uni.programMajor,
          ...(programFieldsByUni.get(uni.id) ?? []),
        ].filter(Boolean).join(". "));
        const ranked = await rankSemanticTexts(search, candidates, { timeoutMs: 3_500, limit: candidates.length });
        const semanticPosition = new Map(ranked.flatMap((item, position) => {
          const university = ordered[item.index];
          return university ? [[university.id, position] as const] : [];
        }));
        const lexicalPosition = new Map(ordered.map((item, position) => [item.id, position]));
        const count = Math.max(1, ordered.length - 1);
        ordered.sort((a, b) => {
          const posA = lexicalPosition.get(a.id) ?? count;
          const posB = lexicalPosition.get(b.id) ?? count;
          const semA = semanticPosition.get(a.id) ?? count;
          const semB = semanticPosition.get(b.id) ?? count;
          return (posA / count) * 0.7 + (semA / count) * 0.3 - ((posB / count) * 0.7 + (semB / count) * 0.3);
        });
      } catch {
        // Provider unavailable: preserve deterministic results and ordering.
      }
    }

    if(searchParams.get("view")==="atlas")return privateNoStoreJson({schools:ordered.map(({id,name,country,city})=>({id,name,country,city}))});
    if(search)observeSearch("school",search,ordered.length);
    // Paginate after filtering and sorting.
    // Rows are localized LAST — every filter/match above ran on canonical
    // English data, so canonical dropdown values never break (spec §3 STEP 3.1).
    //
    // Localize the PAGE, not the catalogue: this used to translate every row
    // and then throw all but 24 away.
    const payload = paginatedPayload("universities", search ? prioritizeInstitutionName(ordered, search) : ordered, searchParams);
    // Echo the order actually applied. The UI can show it and tests can prove
    // that a profile did not silently replace an explicit choice.
    // The signed-in explorer can use a single response for cards and the suggestion list.
    if(search&&searchParams.get("includeSuggestions")==="1")payload.suggestions=universitySuggestions(bundle.unis, search,new Set(ordered.map(u=>u.id)));
    payload.sortApplied = ordering.applied;
    payload.sortFellBackToRank = ordering.fellBackToRank;
    payload.admissionDataUnavailable = ordering.admissionDataUnavailable;
    const page = payload.universities as typeof results;
    const compact = !profileData && searchParams.get("view") !== "expanded";
    const language = await catalogueLanguage(locale, {
      ...(compact ? { schoolCard: page.map(({ uni }) => uni) } : { school: page.map(({ uni }) => uni) }),
      programmeCard: page.map(({ uni }) => ({ name: tuitionFor(uni)?.programme })),
    });
    const tuitionLabel = (university: (typeof page)[number]["uni"]) => {
      const fee = tuitionFor(university);
      return !fee?.programme ? fee : {
        ...fee, programme: language.programme(fee.programme, localizeProgramName(fee.programme, locale)),
      };
    };
    if (compact) {
      payload.universities = page.map(({ uni: university }) => ({
        id: university.id, name: university.name, country: university.country, city: university.city ? language.text(university.city, localizeCity(university.city, locale)) : null,
        degreeLevel: university.degreeLevel, worldRanking: university.worldRanking, qsRankYear: university.qsRankYear,
        verificationStatus: university.verificationStatus, officialWebsiteUrl: university.officialWebsiteUrl,
        annualTuitionUsd: university.annualTuitionUsd,
        annualLivingEstUsd: university.annualLivingEstUsd,
        postStudyWorkVisaYears: university.postStudyWorkVisaYears,
        catalogueTuition: tuitionLabel(university),
        matchScore: null,
        minIelts: academicFor(university.id).summary.ielts?.single ?? null,
      }));
      return privateNoStoreJson(payload);
    }
    // §4: every catalog row carries a field-level evidence envelope. Legacy
    // numbers are KEPT but never promoted to a verified official minimum by
    // the entity-level `verified` flag. Clients/UI/Telegram consume the same
    // shape instead of re-interpreting raw columns.
    // Text, programme fields, source labels and detailed evidence are only
    // needed on the visible page. No presentation fields enter a shared row.
    const rows = page.map(({ uni, fit, admissionComparison }) => {
      const matchInfo = fit ?? score(uni);
      const hasFitEvidence = !!matchInfo && hasUniversityMatchEvidence(matchInfo.breakdown);
      const src = sourceMap.get(uni.id) || null;
      const progFields = programFieldsByUni.get(uni.id) ?? [];
      return {
        ...uni,
        programFields: progFields,
        admissionComparison,
        estimatedChance: {
          percentage: null,
          reason: profileData ? "insufficient_validated_outcomes" : "profile_required",
        },
        fitVersion: CATALOGUE_FIT_VERSION,
        matchScore: hasFitEvidence ? matchInfo.matchScore : null,
        matchReasons: translateReasons(locale, "university", matchInfo?.reasonDetails, matchInfo?.reasons),
        matchIssues: translateReasons(locale, "university", matchInfo?.issueDetails, matchInfo?.potentialIssues),
        // The exact arithmetic behind the score (two-decimal points per
        // dimension) so the UI can show HOW the number was reached instead of
        // asking the student to trust it. Null when there is no profile.
        matchRawScore: hasFitEvidence ? matchInfo.rawScore ?? null : null,
        matchBreakdown: hasFitEvidence ? matchInfo.breakdown ?? null : null,
        sourceUrl: src?.sourceUrl ?? null,
        sourceTitle: src?.sourceTitle ?? null,
        sourceLastVerifiedAt: src?.lastVerifiedAt ?? null,
      };
    });
    payload.universities = rows.map(({ admissionComparison: _comparison, ...university }) => {
      const raw = university as unknown as Record<string, unknown>;
      const { programmeDiscovery } = universityProgrammeDiscovery(
        university, bundle.programsByUni?.get(university.id) ?? [], profileData, chancingProfile, false,
      );
      return {
        ...language.fields("school", university, localizeUniversityRow(university, locale)),
        programmeDiscovery,
        catalogueTuition: tuitionLabel(university),
        cardSummary: selectUniversityCardSummary(university, bundle.cardEvidence.programmes.get(university.id) ?? [], bundle.cardEvidence.deadlines.get(university.id) ?? [], {
          degreeLevel: degreeLevel && degreeLevel !== "All" ? degreeLevel : profileData?.degreeLevel,
          targetMajor: majorFilter && majorFilter !== "All" ? majorFilter : profileData?.targetMajor,
        }, asOfDate, lookups),
        academicRequirements: academicDecisionEnvelope(academicFor(university.id)),
        resolvedFacts: presentedCatalogueFacts(bundle.facts?.get(university.id) ?? []),
        evidence: legacyEvidence({
          entityVerified: raw.verificationStatus === "verified",
          sourceUrl: typeof raw.officialWebsiteUrl === "string" ? raw.officialWebsiteUrl : null,
          admissionCycle: null,
          fields: {
            minGpa: raw.minGpa as number | null,
            minIelts: raw.minIelts as number | null,
            minSat: raw.minSat as number | null,
            acceptanceRate: raw.acceptanceRate as number | null,
          },
        }),
      };
    });
    return privateNoStoreJson(payload);
  } catch (error) {
    if(error instanceof Error&&error.message==="invalid_requirement_context")return privateNoStoreJson({error:"Invalid requirement context"},{status:400});
    const diagnostic=reportReadFailure("universities GET",error);
    // Never substitute sample universities: during a database outage students
    // would be shown made-up data as if it were real. Clients show the error
    // (the website's explorer / detail views, and the Telegram bot's
    // \"temporarily unavailable\" message for 503).
    const response=privateNoStoreJson(
      { error: "University data is temporarily unavailable. Please try again shortly.", code: "data_unavailable" },
      { status: 503 },
    );
    // Keep the existing body/status contract. No raw exception, SQL or IDs.
    response.headers.set("X-Request-Id",diagnostic.requestId);
    response.headers.set("X-Failure-Class",diagnostic.category);
    return response;
  }
}
