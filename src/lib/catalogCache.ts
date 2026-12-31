import { parseUniversitySort, sortUniversities } from "./universitySort";
import { loadVerifiedQsRankings } from "./universityRankings.server";
import type { SourcedQsRanking } from "./universityRank";
import {revisionFencedCache} from "./revisionFencedCache";
import { loadCatalogueFacts } from "./catalogueFacts.server";
import type { CatalogueFact } from "./evidencePolicy";
import { readCacheRevision, readCacheRevisions, bumpCacheRevision, cacheRevisionKeyPart } from "./cacheRevision";
import { AsyncTtlCache } from "@/lib/asyncTtlCache";
import { assessedUniversitiesCacheKey } from "@/lib/assessment/version";
/**
 * In-memory catalogue cache (Priority 1 — 20×–50× faster catalogue reads).
 *
 * The university, scholarship and opportunity dictionaries are read-mostly:
 * catalogues and their source links change only when an administrator edits
 * them, yet every filter change, search keystroke and pagination click used to
 * re-run full catalogue reads against PostgreSQL before slicing the results.
 *
 * This module keeps the *unfiltered* base dataset in process memory for a
 * short TTL and hands out fresh copies, so the routes still perform every
 * filter, sort, match score and pagination step exactly as before — only the
 * base queries are reused. A warm read still checks the database revision
 * so changes made by another server are visible on the next request.
 *
 * Invalidation:
 *   • TTL (5 min by default, `CATALOG_CACHE_TTL_MS`) is the safety net;
 *   • `invalidateCatalogCache()` is called by admin writes to universities,
 *     programs, scholarships and opportunities, so an operator sees their own
 *     catalogue edit on the very next request;
 *   • profile-dependent match inputs use a shorter 15 s cache keyed by profile
 *     id and are dropped by `invalidateProfileMatchCache()` whenever the
 *     student edits their profile or activity portfolio.
 *
 * The TTL also bounds staleness when the shared revision is unavailable
 * or a direct database edit did not bump it.
 */
import { db } from "@/db";
import {
  studentProfiles,
  universities,
  universityPrograms,
  universitySources,
  sources,
  scholarships,
  scholarshipSources,
  opportunities,
} from "@/db/schema";
import { inArray, eq, and, sql } from "drizzle-orm";
import { selectUniversities } from "@/lib/universities";
import { loadUniversityCardEvidence } from "@/lib/universityCardSummary.server";
import { chancingProfileWithActivities, invalidateSavedActivities, toMatchProfileWithActivities } from "@/lib/profileMapping";
import {
  resolvedUsdUniversityCosts,
  resolvedUsdScholarshipAmount,
  type ResolvedUsdUniversityCosts,
} from "@/lib/usdCosts";
import type { StudentProfileData, UniversityData } from "@/lib/matching";
import { clearProgrammeAliases, preparedProgrammeRows } from "./catalogueProgrammeSearch.server";
import { invalidateLocalizeMemo, localizeMemoStats } from "@/lib/localizeMemo";
import { invalidateMatchMemo, matchMemoStats } from "@/lib/matchMemo";

/**
 * How long a base catalogue snapshot may be served (ms).
 *
 * Five minutes, not one: the snapshot is language-neutral (localisation happens
 * later, per response) and only changes through an admin write, which calls
 * `invalidateCatalogCache()` and therefore still appears immediately on the
 * instance that served the edit. `CATALOG_CACHE_TTL_MS` tunes it.
 */
function envTtl(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name] ?? fallback);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(raw)));
}

export const CATALOG_TTL_MS = envTtl("CATALOG_CACHE_TTL_MS", 300_000, 5_000, 900_000);
/** How long a profile's derived match inputs may be reused (ms). */
export const PROFILE_MATCH_TTL_MS = envTtl("PROFILE_MATCH_CACHE_TTL_MS", 15_000, 0, 120_000);

export type SourceSignal = {
  sourceUrl: string | null;
  lastVerifiedAt: string | null;
  sourceTitle: string | null;
};

type UniRow = typeof universities.$inferSelect;
type ScholarshipRow = typeof scholarships.$inferSelect;

export type UniversityProgrammeIdentity = {id:number;universityId:number;name:string;field:string|null;degreeLevel:string|null};

export type UniversitiesBundle = {
  programsByUni?: Map<number,UniversityProgrammeIdentity[]>;
  facts: Map<number,CatalogueFact[]>;
  qsRankings: Map<number, SourcedQsRanking>;
  cardEvidence: Awaited<ReturnType<typeof loadUniversityCardEvidence>>;
  /** Every university, with the compatibility USD cost mirrors resolved. */
  unis: (UniRow & ResolvedUsdUniversityCosts)[];
  /** universityId → list of program `field` labels (2,423 rows). */
  programFieldsByUni: Map<number, string[]>;
  /** universityId → best verified source link. */
  sourceMap: Map<number, SourceSignal>;
};

export type ScholarshipsBundle = {
  facts: Map<number,CatalogueFact[]>;
  /** Every ACTIVE scholarship, with the USD amount mirror resolved. */
  entries: (ScholarshipRow & { amountUsdValue: number | null })[];
  /** scholarshipId → best verified source link. */
  sourceMap: Map<number, SourceSignal>;
};

type OpportunityRow = typeof opportunities.$inferSelect;
export type OpportunitiesBundle = {
  /** Feed fields only; long descriptions are not needed for matching/cards. */
  entries: Pick<OpportunityRow,
    | "id"
    | "type"
    | "title"
    | "provider"
    | "country"
    | "fields"
    | "description"
    | "level"
    | "deadlineDate"
    | "url"
    | "isVerified"
  >[];
};

type CacheEntry<T> = { expiresAt: number; value: T };

type AtlasSchool = Pick<UniRow, "id" | "name" | "country" | "city">;
type SchoolNameRow = Pick<UniRow, "id" | "name" | "canonicalName" | "shortName" | "city" | "country" |
  "websiteUrl" | "officialWebsiteUrl" | "universityType" | "programMajor" | "isActive">;
const namesCache = new AsyncTtlCache<string, SchoolNameRow[]>(CATALOG_TTL_MS, 1);
const atlasCache = new AsyncTtlCache<string, AtlasSchool[]>(CATALOG_TTL_MS, 1);
const opportunitiesCache = new AsyncTtlCache<string, OpportunitiesBundle>(CATALOG_TTL_MS, 1);

// Next can load instrumentation, pages and route handlers as separate modules
// in the same Node process. Keep just the two public startup snapshots together.
// Profiles, scores, localised results and user data never enter this object.
function createPublicSnapshots() {
  return {
    revision: "",
    universitiesCache: new AsyncTtlCache<string, UniversitiesBundle>(CATALOG_TTL_MS, 1),
    scholarshipsCache: new AsyncTtlCache<string, ScholarshipsBundle>(CATALOG_TTL_MS, 1),
  };
}
const worker = globalThis as typeof globalThis & {
  __scholarBridgePublicSnapshots?: ReturnType<typeof createPublicSnapshots>;
};
const publicSnapshots = process.env.NODE_ENV === "production"
  ? (worker.__scholarBridgePublicSnapshots ??= createPublicSnapshots())
  : createPublicSnapshots();
const { universitiesCache, scholarshipsCache } = publicSnapshots;

type MatchProfile = Awaited<ReturnType<typeof toMatchProfileWithActivities>>;
type ChancingProfile = Awaited<ReturnType<typeof chancingProfileWithActivities>>;
/**
 * The DB row plus its derived match inputs. `chancingProfile` is the same
 * person read through the 5-layer positioning engine (chance scores) — the
 * two are computed together so a request can never mix a fresh fit score with
 * a stale cohort profile.
 */
type ProfileMatch = {
  profileData: StudentProfileData;
  matchProfile: MatchProfile;
  chancingProfile: ChancingProfile;
};

const profileMatchCache = new AsyncTtlCache<string, ProfileMatch | null>(Math.max(1, PROFILE_MATCH_TTL_MS), 500);
const universityDetailCache = new Map<number, CacheEntry<Record<string, unknown>>>();
// A read that began before an admin invalidation must not repopulate old data.
let universityDetailGeneration = 0;
export function universityDetailCacheGeneration(): number { return universityDetailGeneration; }
function clearUniversityDetails(clearLabels = true): void {
  universityDetailGeneration++;
  universityDetailCache.clear();
  if (clearLabels) clearProgrammeAliases();
}

export function getCachedUniversityDetailBase(uniId: number): Record<string, unknown> | null {
  return fresh(universityDetailCache.get(uniId) ?? null);
}

export function setCachedUniversityDetailBase(uniId: number, payload: Record<string, unknown>, generation: number): void {
  if (generation !== universityDetailGeneration) return;
  if (universityDetailCache.size >= 250 && !universityDetailCache.has(uniId)) {
    const oldest = universityDetailCache.keys().next().value;
    if (oldest !== undefined) universityDetailCache.delete(oldest);
  }
  universityDetailCache.set(uniId, { value: payload, expiresAt: Date.now() + CATALOG_TTL_MS });
}

function fresh<T>(entry: CacheEntry<T> | null): T | null {
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) return null;
  return entry.value;
}

/* ------------------------------------------------------------------ sources */

// The catalogue cards consume one source per entity. Match pickBestSource's
// newest-date / lowest-id rule here so only the winning links cross the wire.
async function loadSourceSignals(
  kind: "university" | "scholarship",
  rows: { id: number; lastVerifiedAt: Date | string | null }[],
) {
  const result = new Map<number, SourceSignal>();
  if (!rows.length) return result;
  const links = kind === "university" ? universitySources : scholarshipSources;
  const entityId = kind === "university" ? universitySources.universityId : scholarshipSources.scholarshipId;
  try {
    const best = await db
      .selectDistinctOn([entityId], { entityId, url: sources.url, title: sources.title, accessedAt: sources.accessedAt })
      .from(links)
      .innerJoin(sources, eq(links.sourceId, sources.id))
      .where(inArray(entityId, rows.map(row => row.id)))
      .orderBy(entityId, sql`${sources.accessedAt} desc nulls last`, sources.id);
    const fallbackDates = new Map(rows.map(row => [row.id, row.lastVerifiedAt]));
    for (const source of best) {
      if (!source.url || source.entityId == null) continue;
      // An entity's date can fill a missing date only on an existing link.
      const date = source.accessedAt ?? fallbackDates.get(source.entityId);
      result.set(source.entityId, {
        sourceUrl: source.url, sourceTitle: source.title,
        lastVerifiedAt: date ? new Date(date).toISOString() : null,
      });
    }
  } catch {
    // Legacy schemas without source links render pending verification.
  }
  return result;
}

/* ------------------------------------------------------------ universities */

async function loadUniversityProgrammes(universityIds: number[]) {
  const programFieldsByUni = new Map<number, string[]>();
  const programsByUni = new Map<number,UniversityProgrammeIdentity[]>();

  try {
    if (universityIds.length > 0) {
      const batches = await preparedProgrammeRows();
      if (batches) {
        for (const universityId of universityIds) {
          const batch = batches.get(universityId);
          if (!batch) continue;
          const records: UniversityProgrammeIdentity[] = [];
          const fields: string[] = [];
          for (const [id, name, field, degreeLevel] of batch.titles) {
            records.push({ id, universityId, name, degreeLevel, field });
            if (field) fields.push(field);
          }
          programsByUni.set(universityId, records);
          if (fields.length) programFieldsByUni.set(universityId, fields);
        }
        return { programsByUni, programFieldsByUni };
      }
      const progRows = await db
        .select({ id:universityPrograms.id,universityId: universityPrograms.universityId,name:universityPrograms.name,degreeLevel:universityPrograms.degree, field: universityPrograms.field })
        .from(universityPrograms)
        .where(and(inArray(universityPrograms.universityId, universityIds),eq(universityPrograms.isActive,true)));
      for (const r of progRows) {
        const recorded=programsByUni.get(r.universityId)??[];recorded.push(r);programsByUni.set(r.universityId,recorded);
        if (!r.field) continue;
        const arr = programFieldsByUni.get(r.universityId) ?? [];
        arr.push(r.field);
        programFieldsByUni.set(r.universityId, arr);
      }
    }
  } catch {
    // programs table missing — the major filter falls back to programMajor.
  }
  return { programsByUni, programFieldsByUni };
}

// Autocomplete needs names and aliases even on a cold server. Never block
// typing on programme evidence, scholarship loading or personalised scoring.
export async function getUniversityNameRows(): Promise<SchoolNameRow[]> {
  return revisionFencedCache(namesCache, ensureCatalogRevision, async () => {
    // Use a settled, revision-checked snapshot if startup has finished.
    // Do not wait for an in-flight programme load when someone starts typing.
    const ready = universitiesCache.settledSingleton();
    if (ready) {
      const { unis } = await ready;
      return unis.map(({ id, name, canonicalName, shortName, city, country, websiteUrl,
        officialWebsiteUrl, universityType, programMajor, isActive }) => ({
        id, name, canonicalName, shortName, city, country, websiteUrl,
        officialWebsiteUrl, universityType, programMajor, isActive,
      }));
    }
    const u = universities;
    return db.select({
      id: u.id, name: u.name, canonicalName: u.canonicalName, shortName: u.shortName,
      city: u.city, country: u.country, websiteUrl: u.websiteUrl,
      officialWebsiteUrl: u.officialWebsiteUrl, universityType: u.universityType,
      programMajor: u.programMajor, isActive: u.isActive,
    }).from(u).where(sql`${u.isActive} is not false`);
  });
}

// The public map has no applicant context. Keep the catalogue's verified
// ordering, but never load programmes, fees or admission evidence for pins.
export async function getUniversityAtlas(): Promise<AtlasSchool[]> {
  return revisionFencedCache(atlasCache, ensureCatalogRevision, async () => {
    const snapshot = universitiesCache.freshSize ? await getCachedUniversitiesBundle() : undefined;
    const rows = snapshot?.unis ?? await db.select({
      id: universities.id, name: universities.name, country: universities.country, city: universities.city,
    }).from(universities).where(sql`${universities.isActive} is not false`);
    const rankings = snapshot?.qsRankings ?? await loadVerifiedQsRankings(rows.map(row => row.id)).catch(error => {
      console.warn("Atlas QS rankings unavailable:", (error as Error)?.name);
      return new Map<number, SourcedQsRanking>();
    });
    const ranked = rows.map(({ id, name, country, city }) => ({
      id, name, country, city, worldRanking: rankings.get(id)?.rank ?? null,
    }));
    return sortUniversities(ranked, parseUniversitySort(null), false).rows.map(({ id, name, country, city }) => ({
      id, name, country, city,
    }));
  });
}

async function buildUniversitiesBundle(): Promise<UniversitiesBundle> {
  // `selectUniversities()` degrades to a core column subset on very old
  // schemas; the annotation keeps the full row shape for readers, exactly as
  // the routes assumed before this cache existed.
  const rows = ((await selectUniversities()) as UniRow[]).filter((uni) => uni.isActive !== false);
  const unis = rows.map((uni) => ({
    ...uni,
    // Compatibility USD fields are derived from the canonical currency and
    // period first; stale USD mirrors never drive filters or displays.
    ...resolvedUsdUniversityCosts(uni),
  }));

  const universityIds = unis.map((uni) => uni.id);
  const [{ programsByUni, programFieldsByUni }, sourceMap, facts, qsRankings, cardEvidence] = await Promise.all([
    loadUniversityProgrammes(universityIds),
    loadSourceSignals("university", unis),
    loadCatalogueFacts("university", universityIds),
    loadVerifiedQsRankings(universityIds).catch((error) => {
      console.warn("University QS rankings unavailable:", (error as Error)?.name);
      return new Map<number, SourcedQsRanking>();
    }),
    loadUniversityCardEvidence(universityIds).catch((error) => {
      console.warn("University card evidence unavailable:", (error as Error)?.name);
      return { programmes: new Map(), deadlines: new Map() };
    }),
  ]);
  return { unis, programsByUni, programFieldsByUni, sourceMap, facts, qsRankings, cardEvidence };
}

/**
 * Shared university snapshot. Startup warming, discovery and assessment use
 * the same key so they can share both the cached rows and an in-flight load.
 * Callers copy arrays before sorting or otherwise mutating them.
 */
export async function getCachedUniversitiesBundle(): Promise<UniversitiesBundle> {
  return revisionFencedCache(
    universitiesCache,
    async () => `${await ensureCatalogRevision()}|${assessedUniversitiesCacheKey()}`,
    buildUniversitiesBundle,
  );
}

export const getCachedUniversitiesBundleForAssessment = getCachedUniversitiesBundle;

/* ------------------------------------------------------------- scholarships */

async function buildScholarshipsBundle(): Promise<ScholarshipsBundle> {
  // The public catalogue and global search share one visibility boundary:
  // inactive records stay out of student-facing lists and search results.
  const rows = await db.select().from(scholarships).where(eq(scholarships.isActive, true));
  const entries = rows.map((s) => {
    const publicRow = s.verificationStatus === "verified" ? s : {
      ...s,
      coverageType: "Unspecified",
      amountUsdValue: null,
      awardAmount: null,
      awardCurrency: null,
      awardPeriod: null,
      awardBasis: null,
      deadline: null,
      openingDate: null,
      deadlineDate: null,
      deadlineType: "unknown",
      deadlineRangeStart: null,
      deadlineRangeEnd: null,
      recurrence: "none",
      expectedOpeningPeriod: null,
      expectedDeadlinePeriod: null,
      applicationStatus: "unknown",
      rounds: "[]",
      degreeLevels: "[]",
      eligibleMajors: "[]",
      eligibleCountries: "[]",
      minGpa: null,
      minIelts: null,
      financialNeedBased: null,
      meritBased: null,
      description: "Current award details are unverified.",
      requirements: "Confirm current eligibility, award coverage, required documents, and dates with the official provider.",
      fundingType: "",
      tuitionCoverage: "",
      livingAllowance: null,
      travelAllowance: null,
      accommodation: "",
      applicationFee: null,
      englishRequirements: "",
      requiredDocuments: "[]",
      applicationUrl: null,
      sourceUrl: null,
      lastVerifiedAt: null,
    };
    return {
      ...publicRow,
      // Keep canonical award fields intact only for verified rows; unverified
      // mirrors stay null instead of being inferred from legacy USD values.
      amountUsdValue: publicRow.verificationStatus === "verified"
        ? resolvedUsdScholarshipAmount(publicRow)
        : null,
    };
  });

  const [sourceMap, facts] = await Promise.all([
    loadSourceSignals("scholarship", entries.filter(s => s.verificationStatus === "verified")),
    loadCatalogueFacts("scholarship", entries.map(s => s.id)),
  ]);
  return { entries, sourceMap, facts };
}

/** Base active-scholarship dataset. Copies are handed out per call. */
export async function getCachedScholarshipsBundle(): Promise<ScholarshipsBundle> {
  return revisionFencedCache(scholarshipsCache,ensureCatalogRevision,buildScholarshipsBundle);
}

/* --------------------------------------------------------- opportunities */

async function buildOpportunitiesBundle(): Promise<OpportunitiesBundle> {
  const entries = await db
    .select({
      id: opportunities.id,
      type: opportunities.type,
      title: opportunities.title,
      provider: opportunities.provider,
      country: opportunities.country,
      fields: opportunities.fields,
      description: opportunities.description,
      level: opportunities.level,
      deadlineDate: opportunities.deadlineDate,
      url: opportunities.url,
      isVerified: opportunities.isVerified,
    })
    .from(opportunities)
    .orderBy(opportunities.title);
  return { entries };
}

/** Base opportunity feed dataset, cached with the same short TTL as catalogs. */
export async function getCachedOpportunitiesBundle(): Promise<OpportunitiesBundle> {
  return revisionFencedCache(opportunitiesCache,ensureCatalogRevision,buildOpportunitiesBundle);
}

/* --------------------------------------------------------- profile matching */

/**
 * The DB row plus its derived match/match-profile inputs for one student.
 * Private data: callers MUST authorise the request before reading this.
 */
export async function getCachedProfileForMatching(profileId: number): Promise<ProfileMatch | null> {
  if (PROFILE_MATCH_TTL_MS === 0) return loadProfileForMatching(profileId);
  const key = async () => {
    const revisions = await readCacheRevisions([`profile:${profileId}`,"catalogue","evidence"]);
    // The scoring version is part of the key: a preference/rule change that
    // bumps it must never be served from a snapshot built by the old formula.
    return `${profileId}:${revisions.map(value=>cacheRevisionKeyPart(value.revision,value.shared)).join(":")}|${assessedUniversitiesCacheKey()}`;};
  return revisionFencedCache(profileMatchCache,key,async()=>{invalidateSavedActivities(profileId);return loadProfileForMatching(profileId);});
}

async function loadProfileForMatching(profileId: number): Promise<ProfileMatch | null> {
  const [row] = await db.select().from(studentProfiles).where(eq(studentProfiles.id, profileId));
  if (!row) return null;
  const [matchProfile, chancingProfile] = await Promise.all([
    toMatchProfileWithActivities(row),
    chancingProfileWithActivities(row),
  ]);
  const value: ProfileMatch = {
    profileData: row as unknown as StudentProfileData,
    matchProfile,
    chancingProfile,
  };
  return value;
}

/* ------------------------------------------------------------ invalidation */

/** Drop the university and/or scholarship catalogue snapshots. */
export async function invalidateCatalogCache(kind: "universities" | "scholarships" | "opportunities" | "all" = "all") {
  if (kind === "universities" || kind === "all") {
    universitiesCache.clear();
    atlasCache.clear(); namesCache.clear();
    clearUniversityDetails();
  }
  if (kind === "scholarships" || kind === "all") {
    scholarshipsCache.clear();
    clearUniversityDetails();
  }
  if (kind === "opportunities" || kind === "all") {
    opportunitiesCache.clear();
  }
  // The localized strings and the scores are derived from these rows: an admin
  // edit must never be served from a memo after the row changed.
  invalidateLocalizeMemo();
  invalidateMatchMemo();
  // A catalogue edit is an evidence/row change, not just a local memo change.
  // Bump the shared revision so the OTHER instances' dashboard/profile keys
  // are recomputed too (the process-local clears above only fix this one).
  // Imported lazily to avoid a hard DB dependency at module load for guards.
  await bumpCacheRevision("catalogue", `catalogue cache invalidation (${kind})`);
}

/**
 * Drop cached match inputs — for one student, or for everybody when the
 * change (e.g. an administrator editing the catalogue) can affect all.
 */
export function invalidateProfileMatchCache(profileId?: number) {
  // The activity rows feed every score too — dropping one without the other
  // would serve a fresh profile with a stale portfolio.
  invalidateSavedActivities(profileId);
  if (profileId == null) {
    profileMatchCache.clear();
    return;
  }
  profileMatchCache.invalidateWhere(key=>key.startsWith(`${profileId}:`));
}

/** Test hook: clear everything. */
export function resetCatalogCacheForTests() {
  publicSnapshots.revision = "";
  lastSharedCatalogRevision = "";
  universitiesCache.clear();
  atlasCache.clear(); namesCache.clear();
  scholarshipsCache.clear();
  opportunitiesCache.clear();
  profileMatchCache.clear();
  clearUniversityDetails();
}

/** Diagnostics for the operations dashboard / tests. */
export function catalogCacheStats() {
  return {
    localization: localizeMemoStats(),
    matches: matchMemoStats(),
    universitiesCached: universitiesCache.freshSize > 0,
    scholarshipsCached: scholarshipsCache.freshSize > 0,
    opportunitiesCached: opportunitiesCache.freshSize > 0,
    profileMatchEntries: profileMatchCache.freshSize,
  };
}

export type { UniversityData };

let lastSharedCatalogRevision = "";
/** Checked on read, including detail reads, not just on the writer instance. */
export async function ensureCatalogRevision(): Promise<string> {
  const { revision, shared } = await readCacheRevision("catalogue");
  const key = cacheRevisionKeyPart(revision, shared);
  // A new module has no local revision yet. Its first read must not evict a
  // public snapshot which startup has already filled under the correct key.
  if (key !== publicSnapshots.revision) {
    universitiesCache.clear();
    scholarshipsCache.clear();
    clearProgrammeAliases();
    publicSnapshots.revision = key;
  }
  if (key !== lastSharedCatalogRevision) {
    atlasCache.clear();
    namesCache.clear();
    opportunitiesCache.clear();
    // A new route module has no local revision yet. Another route or
    // instrumentation may already have warmed the shared public labels.
    clearUniversityDetails(false);
    invalidateMatchMemo();
    invalidateLocalizeMemo();
    lastSharedCatalogRevision = key;
  }
  return key;
}
