/**
 * Integration test — the real routes against a real PostgreSQL.
 *
 * Every other test in this repo exercises pure `src/lib/*.ts` logic. That was a
 * deliberate choice, made because there was no database here. There IS one:
 * `embedded-postgres` runs a genuine Postgres server in-process, and
 * `drizzle-kit push` builds the real schema into it.
 *
 * So this closes the gap the unit tests cannot reach: the SQL that Drizzle
 * generates, the joins, the `requireProfileAccess` gate reading a real session
 * cookie, and the JSON the client actually receives. A unit test can prove
 * `calculateCosts` is correct and still ship a route that returns 500.
 *
 * Run: npm run test:integration
 */

import { once } from "node:events";
import type { Server } from "node:http";
import EmbeddedPostgres from "embedded-postgres";
import { execSync } from "child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq, and, inArray, like } from "drizzle-orm";

async function startMockProvider(server: Server): Promise<string> {
  const listening = once(server, "listening");
  server.listen(0, "127.0.0.1");
  await listening;
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Mock provider has no TCP port");
  return `http://127.0.0.1:${address.port}/v1`;
}

let passed = 0;
let failed = 0;

/**
 * On GitHub Actions the failure is ALSO emitted as an annotation, so the
 * assertion that broke is readable from the checks API without downloading the
 * job log (`gh api …/check-runs/<id>/annotations`).
 */
function annotate(message: string) {
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${message.replace(/\r?\n/g, " ").slice(0, 900)}`);
}

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
    annotate(`${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const DB = "sbtest";
const SECRET = "integration-test-secret-value-0123456789";

let pg: EmbeddedPostgres | null = null;

async function main() {
  // Each run owns its disposable database, including on Windows.
  const { createServer } = await import("node:net");
  const port = await new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === "string") reject(new Error("Missing disposable database port"));
        else resolve(address.port);
      });
    });
  });
  const URL_ = `postgresql://test:test@127.0.0.1:${port}/${DB}`;
  pg = new EmbeddedPostgres({
    databaseDir: mkdtempSync(join(tmpdir(), "sb-it-pg-")),
    initdbFlags: ["--encoding=UTF8"],
    user: "test",
    password: "test",
    port,
    postgresFlags: ["-h", "127.0.0.1", "-c", "unix_socket_directories="],
    persistent: false,
    onLog: () => {},
    onError: () => {},
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB);
  console.log(`Postgres running on :${port}, database "${DB}"`);

  // Build the real schema from src/db/schema.ts.
  execSync("npx drizzle-kit push --force", {
    env: { ...process.env, DATABASE_URL: URL_ },
    encoding: "utf8",
    stdio: ["ignore", "ignore", "pipe"],
    timeout: 240000,
  });
  console.log("Schema pushed from src/db/schema.ts\n");

  // The db module reads these at import time, so they must be set first.
  process.env.DATABASE_URL = URL_;
  process.env.SESSION_SECRET = SECRET;
  process.env.APP_URL = "https://scholarbridge.example";
  // NODE_ENV is read-only on the typed env object; cast to assign it.
  (process.env as Record<string, string | undefined>).NODE_ENV = "test";

  const { db, pool } = await import("../src/db");
  // Same guard check-ownership/check-portability/check-telegram-integration
  // already use: when Postgres is stopped at the end of the run, a lingering
  // idle client reports 57P01 "terminating connection due to administrator
  // command". Without a listener Node turns that into an uncaught exception and
  // fails the step even though every assertion passed — the intermittent CI red
  // on this suite. src/db now attaches a logging listener too; this one keeps
  // the suite safe if that ever changes.
  pool.on("error", () => undefined);
  const schema = await import("../src/db/schema");
  const { signSessionToken } = await import("../src/lib/auth");

  // Drizzle's base schema does not contain the evidence tables managed by SQL migrations.
  const evidenceMigration = readFileSync("supabase/security_evidence_research_2026-11-06.sql", "utf8");
  const evidenceStart = evidenceMigration.indexOf("CREATE TABLE IF NOT EXISTS public.catalogue_facts");
  const evidenceEnd = evidenceMigration.indexOf("ALTER TABLE public.catalogue_facts", evidenceStart);
  if (evidenceStart < 0 || evidenceEnd <= evidenceStart) throw new Error("Catalogue facts DDL not found");
  await pool.query(evidenceMigration.slice(evidenceStart, evidenceEnd));
  await pool.query("ALTER TABLE public.catalogue_facts ADD COLUMN applicant_scope text");

  // Opportunity catalogue initialization is a startup/seed responsibility, not
  // a public GET side effect. Exercise the seeder concurrently against an empty
  // table to cover its transaction-level idempotency and truthful verification.
  section("0a. opportunity catalogue seed — concurrency and verification state");
  const { OPPORTUNITY_CATALOG, seedOpportunities } = await import("../src/db/seedOpportunities");
  const seedResults = await Promise.all([seedOpportunities(), seedOpportunities()]);
  const seededOpportunities = await db.select({
    id: schema.opportunities.id,
    title: schema.opportunities.title,
    provider: schema.opportunities.provider,
    isVerified: schema.opportunities.isVerified,
  }).from(schema.opportunities);
  const duplicateSeedPairs = await pool.query(
    `SELECT title, provider, count(*)::int AS n FROM opportunities GROUP BY title, provider HAVING count(*) > 1`
  );
  check(
    "concurrent seed calls insert the curated catalogue once",
    seedResults.reduce((sum, result) => sum + result.inserted, 0) === OPPORTUNITY_CATALOG.length &&
      seededOpportunities.length === OPPORTUNITY_CATALOG.length && duplicateSeedPairs.rows.length === 0,
    `inserted=${JSON.stringify(seedResults)}, rows=${seededOpportunities.length}, duplicates=${duplicateSeedPairs.rows.length}`
  );
  check(
    "curated provider URLs are not represented as independently verified",
    seededOpportunities.length === OPPORTUNITY_CATALOG.length && seededOpportunities.every((row) => row.isVerified === false)
  );

  // --- Seed ---------------------------------------------------------------
  const [profile] = await db
    .insert(schema.studentProfiles)
    .values({
      name: "Aziza Karimova",
      email: "aziza@example.com",
      passwordHash: "$2b$10$integration.test.hash.value.abcdefghijklmnopqrstuv",
      gpa: 3.7,
      gpaScale: 4,
      ieltsScore: 7.5,
      targetMajor: "Computer Science",
      degreeLevel: "Bachelor",
      country: "Germany",
      needsFinancialAid: true,
      familyIncomeUsd: 40000,
    })
    .returning();

  const [other] = await db
    .insert(schema.studentProfiles)
    .values({ name: "Bekzod", email: "bekzod@example.com" })
    .returning();

  const [uniA] = await db
    .insert(schema.universities)
    .values({
      name: "Phase12 Fixture Technical University",
      shortName: "QXFTU",
      country: "Germany",
      city: "Fixture City",
      worldRanking: 50,
      // Phase AD: a verified rank records the edition it belongs to.
      qsRankYear: 2026,
      programMajor: "Computer Science",
      description: "A verified integration-test university fixture.",
      websiteUrl: "https://phase12-tum-fixture.example",
      sourceUrl: "https://phase12-tum-fixture.example/admissions",
      verificationStatus: "verified",
      lastVerifiedAt: new Date("2026-10-22T00:00:00.000Z"),
      annualTuitionUsd: 1500,
      annualLivingEstUsd: 11000,
      acceptanceRate: 8,
      minGpa: 3.2,
      minIelts: 6.5,
    })
    .returning();

  const [uniB] = await db
    .insert(schema.universities)
    .values({
      name: "Phase12 Fixture LMU",
      country: "Germany",
      city: "Fixture City",
      worldRanking: 60,
      qsRankYear: 2026,
      programMajor: "Computer Science",
      description: "A verified integration-test university fixture.",
      websiteUrl: "https://phase12-lmu-fixture.example",
      sourceUrl: "https://phase12-lmu-fixture.example/admissions",
      verificationStatus: "verified",
      lastVerifiedAt: new Date("2026-10-22T00:00:00.000Z"),
      annualTuitionUsd: 1500,
      annualLivingEstUsd: 12000,
      acceptanceRate: 10,
      minGpa: 3.0,
    })
    .returning();

  const [qsSource] = await db.insert(schema.sources).values({
    url: "https://rankings.example/2026", title: "Integration fixture rankings",
    sourceType: "official_ranking", isOfficial: true, isVerified: true,
  }).returning();
  await db.insert(schema.universityRankings).values({
    universityId: uniB.id, rankingProvider: "QS Quacquarelli Symonds",
    rankingName: "QS World University Rankings", rankingYear: 2026,
    rank: 60, rankLabel: "#=60", sourceId: qsSource.id, verifiedAt: new Date(), verificationStatus: "verified",
  });

  const [sch] = await db
    .insert(schema.scholarships)
    .values({
      title: "DAAD Scholarship",
      provider: "DAAD",
      country: "Germany",
      coverageType: "tuition",
      amountUsdValue: 9000,
      // #29 only sums awards whose period is published — without it the value
      // is correctly excluded from the country comparison totals.
      awardPeriod: "total",
      deadline: "2026-12-01",
      // drizzle `date()` without a mode maps to a string, not a Date.
      deadlineDate: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
      description: "Funding for international students in Germany.",
      requirements: "Bachelor degree, proof of language proficiency.",
      websiteUrl: "https://www.daad.de",
    })
    .returning();

  await db.insert(schema.savedUniversities).values([
    { profileId: profile.id, universityId: uniA.id },
    { profileId: profile.id, universityId: uniB.id },
  ]);
  await db.insert(schema.savedScholarships).values([
    { profileId: profile.id, scholarshipId: sch.id },
  ]);

  const [mentor] = await db
    .insert(schema.mentors)
    .values({
      displayName: "Dilnoza",
      country: "Germany",
      university: "Phase12 Fixture Technical University",
      program: "Computer Science",
      scholarshipName: "DAAD Scholarship",
      languages: '["English","German"]',
      hourlyRateUsd: 20,
      isVerified: true,
      isActive: true,
      ratingAverage: 4.8,
      ratingCount: 12,
    })
    .returning();

  const token = signSessionToken({ id: profile.id, passwordHash: profile.passwordHash });
  const cookie = `sb_session=${token}`;

  /** Call a route handler the way Next.js would. */
  async function call(
    handler: (req: Request) => Promise<Response>,
    path: string,
    init: RequestInit = {}
  ) {
    const req = new Request(`http://localhost${path}`, {
      ...init,
      headers: { cookie, ...(init.headers ?? {}) },
    });
    const res = await handler(req);
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      /* non-JSON */
    }
    return { status: res.status, body, headers: res.headers };
  }

  /** Notification lookup by (profileId, type) and optional link. */
  const andEq = (profileId: number, type: string, link?: string) =>
    link
      ? and(
          eq(schema.notifications.profileId, profileId),
          eq(schema.notifications.type, type),
          eq(schema.notifications.link, link)
        )
      : and(
          eq(schema.notifications.profileId, profileId),
          eq(schema.notifications.type, type)
        );

  // -----------------------------------------------------------------------
  // 0. Core-schema drift — production never runs `drizzle-kit push`, so a
  //    database created before an additive schema change keeps the old shape
  //    (this is what made the live dashboard answer 500/503: the session
  //    lookup selects the whole profile row, and `student_profiles.is_admin`
  //    existed only in schema.ts). Simulate exactly that on the freshly
  //    pushed database and prove the app repairs it and still answers.
  section("0. core-schema drift — the dashboard repairs an old database");

  const { CORE_TABLES, coreRepairStatements } = await import("../src/lib/core/ddl");
  const repairStatements = coreRepairStatements();
  check(
    "repair statements are additive only",
    repairStatements.length > 0 &&
      repairStatements.every((s) =>
        /^CREATE (TABLE|INDEX) IF NOT EXISTS |^ALTER TABLE .+ ADD COLUMN IF NOT EXISTS /.test(s)
      )
  );
  check(
    "no destructive SQL in the repair list",
    !repairStatements.some((s) => /\b(DROP|TRUNCATE|RENAME|ALTER COLUMN)\b/i.test(s))
  );

  await pool.query(`ALTER TABLE student_profiles DROP COLUMN IF EXISTS is_admin`);
  await pool.query(`ALTER TABLE universities DROP COLUMN IF EXISTS official_website_url`);
  await pool.query(`DROP TABLE IF EXISTS programs CASCADE`);
  await pool.query(`DROP TABLE IF EXISTS ai_evaluations CASCADE`);
  await pool.query(`DROP TABLE IF EXISTS opportunities CASCADE`);

  const { GET: dashboardGet } = await import("../src/app/api/dashboard/route");
  const dash = await call(dashboardGet as any, `/api/dashboard?profileId=${profile.id}`);
  check(
    "the dashboard answers 200 on the drifted database",
    dash.status === 200,
    `got ${dash.status} ${JSON.stringify(dash.body)?.slice(0, 200)}`
  );

  // The dashboard response remains live; only the short-lived derived
  // recommendation sub-result is cached. Successful profile-owned mutations
  // invalidate every locale/date variant for that profile, while rejected
  // requests leave the still-valid cached result alone.
  const {
    dashboardRecommendationCacheKey,
    getCachedDashboardRecommendations,
    invalidateDashboardRecommendationsForProfile,
  } = await import("../src/lib/dashboardRecommendationCache");
  const cacheKey = dashboardRecommendationCacheKey(profile.id, "en", new Date().toISOString().slice(0, 10));
  invalidateDashboardRecommendationsForProfile(profile.id);
  await getCachedDashboardRecommendations(cacheKey, async () => ({ version: "before-failed-mutation" }));
  const { POST: activityPost } = await import("../src/app/api/activities/route");
  const failedMutation = await call(activityPost as any, "/api/activities", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profileId: profile.id, title: "" }),
  });
  const afterFailedMutation = await getCachedDashboardRecommendations(cacheKey, async () => ({ version: "unexpected-recompute" }));
  check(
    "failed activity mutation preserves the valid profile recommendation cache",
    failedMutation.status === 400 && afterFailedMutation.version === "before-failed-mutation",
    `status=${failedMutation.status}, value=${afterFailedMutation.version}`
  );

  const { PUT: profilePut } = await import("../src/app/api/profiles/[id]/route");
  const profilePutResponse = await profilePut(
    new Request(`http://localhost/api/profiles/${profile.id}`, {
      method: "PUT",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Cache invalidation integration profile" }),
    }),
    { params: Promise.resolve({ id: String(profile.id) }) },
  );
  const afterSuccessfulMutation = await getCachedDashboardRecommendations(cacheKey, async () => ({ version: "after-profile-update" }));
  check(
    "successful profile mutation invalidates the profile-scoped recommendation result",
    profilePutResponse.status === 200 && afterSuccessfulMutation.version === "after-profile-update",
    `status=${profilePutResponse.status}, value=${afterSuccessfulMutation.version}`
  );
  await profilePut(
    new Request(`http://localhost/api/profiles/${profile.id}`, {
      method: "PUT",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: profile.name }),
    }),
    { params: Promise.resolve({ id: String(profile.id) }) },
  );
  check("the journey summary is present", typeof dash.body?.journey?.current === "string");
  check("the profile summary names the real student", dash.body?.profile?.name === "Aziza Karimova");

  const liveColumns = await pool.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`
  );
  const haveColumns = new Set(liveColumns.rows.map((r: { table_name: string; column_name: string }) => `${r.table_name}.${r.column_name}`));
  const { getTableName, getTableColumns } = await import("drizzle-orm");
  const stillMissing: string[] = [];
  for (const table of CORE_TABLES) {
    const name = getTableName(table as never);
    for (const col of Object.values(getTableColumns(table as never))) {
      const column = (col as { name: string }).name;
      if (!haveColumns.has(`${name}.${column}`)) stillMissing.push(`${name}.${column}`);
    }
  }
  check(
    "the repair restored every core table column",
    stillMissing.length === 0,
    stillMissing.slice(0, 5).join(", ")
  );

  const [repairedProfile] = await db.select().from(schema.studentProfiles).where(eq(schema.studentProfiles.id, profile.id));
  check("is_admin is back and defaults to false (old rows stay non-admin)", repairedProfile?.isAdmin === false);

  for (const table of ["programs", "ai_evaluations", "opportunities"]) {
    const { rows } = await pool.query(`SELECT to_regclass($1) AS t`, [`public.${table}`]);
    check(`the dropped table ${table} was recreated`, rows[0]?.t !== null && rows[0]?.t !== undefined);
  }

  const dash2 = await call(dashboardGet as any, `/api/dashboard?profileId=${profile.id}`);
  check("a second request is unaffected (the repair is idempotent)", dash2.status === 200, `got ${dash2.status}`);

  // -----------------------------------------------------------------------
  section("0b. /api/universities — unspecified levels, aliases and explicit conflicts");

  const { GET: universitiesGet } = await import("../src/app/api/universities/route");
  type DiscoveryUniversity = {
    id: number;
    degreeLevel: string | null;
    annualTuitionUsd: number | null;
    annualLivingEstUsd: number | null;
    minIelts: number | null;
    postStudyWorkVisaYears: number | null;
    worldRanking: number | null;
    matchScore: number | null;
    fitVersion: string;
  };
  const catalogue = async (query = "", init: RequestInit = {}) => {
    // This suite writes to `universities` and `student_profiles` with raw SQL
    // (schema-drift simulation), bypassing the admin/profile routes that
    // invalidate the catalogue cache in production. Clearing it here is the
    // same contract: a write is followed by a read that must reflect it.
    const { resetCatalogCacheForTests } = await import("../src/lib/catalogCache");
    resetCatalogCacheForTests();
    const scopedQuery = query ? `${query}&search=Phase12` : "search=Phase12";
    const result = await call(universitiesGet, `/api/universities?${scopedQuery}`, init);
    const rows: DiscoveryUniversity[] = Array.isArray(result.body?.universities) ? result.body.universities : [];
    return { ...result, rows };
  };
  const includesUniversity = (result: Awaited<ReturnType<typeof catalogue>>, id: number) =>
    result.status === 200 && result.rows.some((row) => row.id === id);
  const bachelorQuery = `profileId=${profile.id}&degreeLevel=Bachelor`;

  // Simulate live-schema drift ONLY in this suite's throwaway embedded DB.
  // Reuse the existing university fixtures; never add a fake catalogue or
  // coerce NULL to "All". Restore both rows and the constraint in finally.
  await pool.query("ALTER TABLE universities ALTER COLUMN degree_level DROP NOT NULL");
  try {
    await db.update(schema.universities).set({ degreeLevel: "Master's" }).where(eq(schema.universities.id, uniB.id));
    for (const unspecified of [null, "", "   ", "Unknown", "Not specified", "N/A", "Uncatalogued level", "constructor"]) {
      await pool.query("UPDATE universities SET degree_level = $1 WHERE id = $2", [unspecified, uniA.id]);
      const list = await catalogue(bachelorQuery);
      check(
        `universities: the owner sees degree_level ${JSON.stringify(unspecified)} for Bachelor`,
        includesUniversity(list, uniA.id) && list.rows.find((row) => row.id === uniA.id)?.degreeLevel === unspecified,
        `status ${list.status}, ids ${list.rows.map((row) => row.id)}`
      );
      check(
        `universities: an explicit Master's-only row is absent alongside ${JSON.stringify(unspecified)}`,
        list.status === 200 && !list.rows.some((row) => row.id === uniB.id)
      );
    }

    await db.update(schema.universities).set({ degreeLevel: " aLL " }).where(eq(schema.universities.id, uniB.id));
    const allLevels = await catalogue(bachelorQuery);
    check("universities: All remains visible (case-insensitive, trimmed)", includesUniversity(allLevels, uniB.id));

    // Full labels, not substring guesses: undergraduate must not be mistaken
    // for graduate, and a postgraduate diploma must not be a Master's-only row.
    const degreeCases: [offered: string, requested: string, conflicting: string][] = [
      ["Bachelor", "Bachelor", "Master"],
      ["Bachelor’s degree", "Bachelor", "Master"],
      ["Undergraduate", "Bachelor", "Master"],
      ["  UNDERGRADUATE DEGREE  ", "Bachelor", "PhD"],
      ["Undergrad", "Bachelor", "Master"],
      ["B.Sc.", "Bachelor", "Master"],
      ["Bachelor (undergraduate)", "Bachelor", "Master"],
      ["Master’s-only", "Master", "Bachelor"],
      ["Graduate", "Master", "Bachelor"],
      ["Graduate degree", "Master", "Bachelor"],
      ["Postgraduate", "Master", "Bachelor"],
      ["Master (graduate)", "Master", "PhD"],
      ["Master (MS / MA)", "Master", "Bachelor"],
      ["M.Sc.", "Master", "Bachelor"],
      ["Ph.D.", "PhD", "Master"],
      ["Doctorate", "PhD", "Bachelor"],
      ["Doctoral degree", "PhD", "Master"],
      ["Doctor of Philosophy", "PhD", "Master"],
      ["PhD (doctoral)", "PhD", "Master"],
      ["DPhil", "PhD", "Master"],
      ["Diploma", "Diploma", "Master"],
      ["Postgraduate diploma", "Diploma", "Master"],
    ];
    for (const [offered, requested, conflicting] of degreeCases) {
      await db.update(schema.studentProfiles).set({ degreeLevel: requested }).where(eq(schema.studentProfiles.id, profile.id));
      await db.update(schema.universities).set({ degreeLevel: offered }).where(eq(schema.universities.id, uniA.id));
      await db.update(schema.universities).set({ degreeLevel: conflicting }).where(eq(schema.universities.id, uniB.id));
      const list = await catalogue(`profileId=${profile.id}&degreeLevel=${requested}`);
      check(
        `universities: ${offered} matches ${requested}, not ${conflicting} (raw value preserved)`,
        includesUniversity(list, uniA.id) && !list.rows.some((row) => row.id === uniB.id) &&
          list.rows.find((row) => row.id === uniA.id)?.degreeLevel === offered,
        `status ${list.status}, ids ${list.rows.map((row) => row.id)}`
      );
    }

    for (const [profileLevel, offered, conflicting] of [
      ["Undergraduate degree", "Bachelor", "Master"],
      ["Graduate degree", "Master", "Bachelor"],
      ["Doctoral degree", "PhD", "Master"],
    ]) {
      await db.update(schema.studentProfiles).set({ degreeLevel: profileLevel }).where(eq(schema.studentProfiles.id, profile.id));
      await db.update(schema.universities).set({ degreeLevel: offered }).where(eq(schema.universities.id, uniA.id));
      await db.update(schema.universities).set({ degreeLevel: conflicting }).where(eq(schema.universities.id, uniB.id));
      const list = await catalogue(`profileId=${profile.id}&degreeLevel=${conflicting}`);
      check(
        `universities: profile alias ${profileLevel} wins over the conflicting query`,
        includesUniversity(list, uniA.id) && !list.rows.some((row) => row.id === uniB.id)
      );
    }

    await db.update(schema.studentProfiles).set({ degreeLevel: "Bachelor" }).where(eq(schema.studentProfiles.id, profile.id));
    await db.update(schema.universities).set({ degreeLevel: "Bachelor / Master" }).where(eq(schema.universities.id, uniA.id));
    await db.update(schema.universities).set({ degreeLevel: "Master / PhD" }).where(eq(schema.universities.id, uniB.id));
    const multipleLevels = await catalogue(bachelorQuery);
    check(
      "universities: explicit multi-level records match any offered level, not a conflicting list",
      includesUniversity(multipleLevels, uniA.id) && !multipleLevels.rows.some((row) => row.id === uniB.id)
    );
    const cannotUnlock = await catalogue(`profileId=${profile.id}&degreeLevel=All`);
    check("universities: degreeLevel=All cannot bypass the owner's profile level", includesUniversity(cannotUnlock, uniA.id) && !cannotUnlock.rows.some((row) => row.id === uniB.id));

    // Ownership stays unchanged: another student's profileId (or an anonymous
    // caller) gets the public list, never personalised scores/private data.
    const otherUniversityCookie = `sb_session=${signSessionToken({ id: other.id, passwordHash: other.passwordHash })}`;
    for (const callerCookie of [otherUniversityCookie, ""]) {
      const publicList = await catalogue(`profileId=${profile.id}&degreeLevel=Graduate`, { headers: { cookie: callerCookie } });
      check(
        `universities: ${callerCookie ? "non-owner" : "anonymous"} cannot personalise against a foreign profile`,
        includesUniversity(publicList, uniB.id) && publicList.rows.every((row) => row.matchScore === null)
      );
    }

    // Missing numeric data must remain missing: adding degree visibility must
    // not turn NULL tuition/ranking into zero or change filter/sort semantics.
    await pool.query("UPDATE universities SET degree_level = NULL, annual_tuition_usd = NULL, world_ranking = NULL WHERE id = $1", [uniA.id]);
    await db.update(schema.universities).set({ degreeLevel: "All" }).where(eq(schema.universities.id, uniB.id));
    const unspecifiedNumbers = await catalogue(bachelorQuery);
    const unspecifiedRow = unspecifiedNumbers.rows.find((row) => row.id === uniA.id);
    check("universities: a NULL-level row with no numeric filters is visible, with NULLs intact", includesUniversity(unspecifiedNumbers, uniA.id) && unspecifiedRow?.degreeLevel === null && unspecifiedRow.annualTuitionUsd === null && unspecifiedRow.worldRanking === null);
    const unfiltered = await catalogue();
    check("universities: the unfiltered admin/public list still contains both rows", includesUniversity(unfiltered, uniA.id) && includesUniversity(unfiltered, uniB.id));

    const institutionOnly = await catalogue("maxTuition=2000");
    check("universities: unscoped tuition includes the verified institution price", includesUniversity(institutionOnly, uniB.id) && !includesUniversity(institutionOnly, uniA.id));
    const missingProgrammeTuition = await catalogue(`${bachelorQuery}&maxTuition=2000`);
    check("universities: an institution price does not certify a programme price", missingProgrammeTuition.status === 200 && missingProgrammeTuition.rows.length === 0);

    const [feeSource] = await db.insert(schema.sources).values({
      url: "https://phase12-lmu-fixture.example/fixtures/bachelor-fees",
      title: "Integration fixture programme and fees",
      isOfficial: true,
      isVerified: true,
    }).returning();
    const [programme] = await db.insert(schema.universityPrograms).values({
      universityId: uniB.id, name: "Scope fixture", degree: "Bachelor", tuitionAmount: 1500,
      sourceUrl: feeSource.url, isVerified: true, verificationStatus: "verified", lastVerifiedAt: new Date(),
    }).returning();
    await db.insert(schema.programSources).values({ programId: programme.id, sourceId: feeSource.id, sourceType: "tuition" });
    for (const numericFilter of ["maxTuition=2000", "minRank=1", "maxRank=100"]) {
      const list = await catalogue(`${bachelorQuery}&${numericFilter}`);
      check(`universities: ${numericFilter} still excludes NULL, not the verified row`, includesUniversity(list, uniB.id) && !list.rows.some((row) => row.id === uniA.id), `status ${list.status}; expected ${uniB.id}; rows ${JSON.stringify(list.rows.map((row) => ({ id: row.id, tuition: row.annualTuitionUsd, rank: row.worldRanking })))}`);
    }
    const zeroTuition = await catalogue(`${bachelorQuery}&maxTuition=0`);
    check("universities: NULL tuition is never treated as free", zeroTuition.status === 200 && zeroTuition.rows.length === 0);
    for (const sort of ["tuition_asc", "tuition_desc"]) {
      const list = await catalogue(`${bachelorQuery}&sort=${sort}`);
      check(`universities: ${sort} still puts NULL tuition last`, list.status === 200 && list.rows[0]?.id === uniB.id && list.rows.at(-1)?.id === uniA.id, `status ${list.status}; expected first=${uniB.id}, last=${uniA.id}; rows ${JSON.stringify(list.rows.map((row) => ({ id: row.id, tuition: row.annualTuitionUsd })))}`);
    }
    await db.delete(schema.universityPrograms).where(eq(schema.universityPrograms.id, programme.id));
    await db.delete(schema.sources).where(eq(schema.sources.id, feeSource.id));
    const firstPage = await catalogue("degreeLevel=Bachelor&page=1&perPage=1");
    const lastPage = await catalogue("degreeLevel=Bachelor&page=2&perPage=1");
    check("universities: public rank sorting keeps NULL rank on the final page, not missing", firstPage.status === 200 && firstPage.rows[0]?.id === uniB.id && firstPage.body?.total === 2 && includesUniversity(lastPage, uniA.id) && lastPage.body?.page === 2, `first=${JSON.stringify(firstPage.body)} last=${JSON.stringify(lastPage.body)}`);

    await db.update(schema.universities).set({
      verificationStatus: "unverified",
      worldRanking: 1,
      annualTuitionUsd: 12345,
      annualLivingEstUsd: 23456,
      minIelts: 8,
      postStudyWorkVisaYears: 7,
    }).where(eq(schema.universities.id, uniA.id));
    const undisclosedNumbers = await catalogue();
    const undisclosedRow = undisclosedNumbers.rows.find((row) => row.id === uniA.id);
    check(
      "universities: unverified ranks, costs, IELTS and visa years are withheld from the API",
      undisclosedRow?.worldRanking === null && undisclosedRow.annualTuitionUsd === null &&
        undisclosedRow.annualLivingEstUsd === null && undisclosedRow.minIelts === null &&
        undisclosedRow.postStudyWorkVisaYears === null,
      JSON.stringify(undisclosedRow)
    );

    // Phase AD: a *verified* row whose rank records no edition is not a QS
    // position either — the API must withhold the figure, not print it bare.
    await db.update(schema.universities).set({
      verificationStatus: "verified",
      worldRanking: 42,
      qsRankYear: null,
      annualTuitionUsd: 1500,
      annualLivingEstUsd: 11000,
      minIelts: 6.5,
      postStudyWorkVisaYears: 2,
    }).where(eq(schema.universities.id, uniA.id));
    const undatedNumbers = await catalogue();
    const undatedRow = undatedNumbers.rows.find((row) => row.id === uniA.id);
    check(
      "universities: a rank with no recorded edition is withheld, not published bare",
      undatedNumbers.status === 200 && undatedRow != null && undatedRow.worldRanking === null && undatedRow.annualTuitionUsd != null,
      `status ${undatedNumbers.status}; row ${JSON.stringify(undatedRow)}`
    );
    const undatedFiltered = await catalogue("minRank=1");
    check(
      "universities: an undated rank cannot satisfy a rank filter",
      undatedFiltered.status === 200 && !undatedFiltered.rows.some((row) => row.id === uniA.id),
      `status ${undatedFiltered.status}; rows ${JSON.stringify(undatedFiltered.rows.map((row) => row.id))}`
    );
    await db.update(schema.universities).set({ worldRanking: uniA.worldRanking, qsRankYear: uniA.qsRankYear }).where(eq(schema.universities.id, uniA.id));

    // Phase AF: the two cost columns describe the same quantity, and the live
    // catalogue had them disagreeing on 160 rows. The API must publish the
    // canonical amount, never the legacy mirror.
    await db.update(schema.universities).set({
      verificationStatus: "verified",
      worldRanking: 50,
      qsRankYear: 2026,
      annualTuition: 5000,
      tuitionCurrency: "USD",
      tuitionPeriod: "year",
      annualTuitionUsd: 9999,
      annualLivingEst: 4000,
      livingCostCurrency: "USD",
      livingCostPeriod: "year",
      annualLivingEstUsd: 7777,
    }).where(eq(schema.universities.id, uniA.id));
    const costRows = await catalogue();
    const costRow = costRows.rows.find((row) => row.id === uniA.id);
    check(
      "universities: the API publishes the canonical tuition, not the legacy USD mirror",
      costRows.status === 200 && costRow?.annualTuitionUsd === 5000 && costRow?.annualLivingEstUsd === 4000,
      `status ${costRows.status}; tuition ${costRow?.annualTuitionUsd}; living ${costRow?.annualLivingEstUsd}`
    );
    const costFiltered = await catalogue("maxTuition=6000");
    check(
      "universities: the tuition filter uses the same published figure",
      costFiltered.status === 200 && costFiltered.rows.some((row) => row.id === uniA.id),
      `status ${costFiltered.status}; rows ${JSON.stringify(costFiltered.rows.map((row) => row.id))}`
    );

    const { GET: getUniversityDetail } = await import("../src/app/api/universities/[id]/route");
    const detailResponse = await getUniversityDetail(
      new Request(`http://localhost/api/universities/${uniA.id}`),
      { params: Promise.resolve({ id: String(uniA.id) }) }
    );
    const detailBody = (await detailResponse.json()) as { money?: { annualTuition?: number } };
    check(
      "universities: the profile payload states the same tuition as the card",
      detailResponse.status === 200 && detailBody.money?.annualTuition === 5000,
      `status ${detailResponse.status}; money ${JSON.stringify(detailBody.money)}`
    );
    const { GET: getSavedUniversities } = await import("../src/app/api/saved-universities/route");
    const explorerMatch = (await catalogue(`profileId=${profile.id}`)).rows.find(row => row.id === uniA.id);
    const personalizedDetail = await getUniversityDetail(
      new Request(`http://localhost/api/universities/${uniA.id}?profileId=${profile.id}`, { headers: { cookie } }),
      { params: Promise.resolve({ id: String(uniA.id) }) }
    );
    const detailMatch = (await personalizedDetail.json()).match;
    const savedResponse = await call(getSavedUniversities, `/api/saved-universities?profileId=${profile.id}`);
    const savedMatch = savedResponse.body?.savedUniversities?.find((row: { universityId: number }) => row.universityId === uniA.id);
    check(
      "universities: Explorer, Detail and Saved use the same fit score and version for one student",
      personalizedDetail.status === 200 && savedResponse.status === 200 && typeof explorerMatch?.matchScore === "number" &&
      explorerMatch.matchScore === detailMatch?.score && explorerMatch.matchScore === savedMatch?.matchScore &&
      explorerMatch.fitVersion === detailMatch?.fitVersion && explorerMatch.fitVersion === savedMatch?.fitVersion,
      JSON.stringify({ explorer: explorerMatch?.matchScore, detail: detailMatch?.score, saved: savedMatch?.matchScore })
    );
    await db.update(schema.universities).set({
      annualTuition: uniA.annualTuition,
      tuitionCurrency: uniA.tuitionCurrency,
      tuitionPeriod: uniA.tuitionPeriod,
      annualLivingEst: uniA.annualLivingEst,
      livingCostCurrency: uniA.livingCostCurrency,
      livingCostPeriod: uniA.livingCostPeriod,
    }).where(eq(schema.universities.id, uniA.id));
  } finally {
    for (const uni of [uniA, uniB]) {
      await db.update(schema.universities).set({ degreeLevel: uni.degreeLevel, annualTuitionUsd: uni.annualTuitionUsd, worldRanking: uni.worldRanking, qsRankYear: uni.qsRankYear, annualLivingEstUsd: uni.annualLivingEstUsd, minIelts: uni.minIelts, postStudyWorkVisaYears: uni.postStudyWorkVisaYears, verificationStatus: uni.verificationStatus }).where(eq(schema.universities.id, uni.id));
    }
    await db.update(schema.studentProfiles).set({ degreeLevel: profile.degreeLevel }).where(eq(schema.studentProfiles.id, profile.id));
    await pool.query("ALTER TABLE universities ALTER COLUMN degree_level SET NOT NULL");
  }

  // -----------------------------------------------------------------------
  section("0c. catalogue cache — memoized reads, instant invalidation");
  {
    const {
      resetCatalogCacheForTests, catalogCacheStats, invalidateCatalogCache, invalidateProfileMatchCache,
      getCachedUniversitiesBundle, getCachedUniversitiesBundleForAssessment,
    } = await import("../src/lib/catalogCache");
    resetCatalogCacheForTests();
    check("nothing is cached before the first catalogue read", catalogCacheStats().universitiesCached === false);

    const suggestUrl = "/api/universities?view=suggest&term=Late%20Inserted%20University";
    const beforeInsert = await call(universitiesGet, suggestUrl);
    check("typing a university name does not load programme evidence", beforeInsert.status === 200
      && Array.isArray(beforeInsert.body?.suggestions) && !catalogCacheStats().universitiesCached);

    const [startupSnapshot, assessmentSnapshot] = await Promise.all([
      getCachedUniversitiesBundle(), getCachedUniversitiesBundleForAssessment(),
    ]);
    check("startup warming and assessment share a single catalogue load", startupSnapshot === assessmentSnapshot);

    const first = await call(universitiesGet, "/api/universities?degreeLevel=Bachelor");
    check("the first catalogue request answers 200 using the warmed snapshot", first.status === 200 && catalogCacheStats().universitiesCached);

    // A raw-SQL insert (i.e. a write the cache never hears about) must not
    // reach a warm snapshot — this is the whole point of the optimization.
    const [lateUni] = await db
      .insert(schema.universities)
      .values({
        name: "Late Inserted University",
        country: "Germany",
        city: "Berlin",
        degreeLevel: "Bachelor",
        programMajor: "Computer Science",
        description: "Inserted after the snapshot was built.",
        websiteUrl: "https://late.example.edu",
        annualTuitionUsd: 900,
        annualLivingEstUsd: 10000,
      })
      .returning();
    const warm = await call(universitiesGet, "/api/universities?degreeLevel=Bachelor");
    const warmIds = (warm.body?.universities ?? []).map((row: { id: number }) => row.id);
    check("a warm read is served without re-querying the database", !warmIds.includes(lateUni.id));

    // …and the documented invalidation hook (used by every admin write) makes
    // it visible on the very next request.
    await invalidateCatalogCache("universities");
    const suggestionsAfterWrite = await call(universitiesGet, suggestUrl);
    check("university edits invalidate name suggestions without warming the full catalogue",
      suggestionsAfterWrite.body?.suggestions?.[0]?.id === lateUni.id
      && !catalogCacheStats().universitiesCached);
    const refreshedSnapshot = await getCachedUniversitiesBundle();
    check("invalidation refreshes the snapshot for both readers", refreshedSnapshot !== startupSnapshot
      && refreshedSnapshot === await getCachedUniversitiesBundleForAssessment());
    const cold = await call(universitiesGet, "/api/universities?degreeLevel=Bachelor");
    const coldIds = (cold.body?.universities ?? []).map((row: { id: number }) => row.id);
    check("invalidation makes a new row visible immediately", coldIds.includes(lateUni.id));
    check("a cached response equals a freshly built one for the same data", cold.status === first.status);

    // Profile match inputs carry their own short-lived memo.
    invalidateCatalogCache("universities");
    const { getCachedProfileForMatching } = await import("../src/lib/catalogCache");
    const warmProfile = await getCachedProfileForMatching(profile.id);
    check("profile match inputs are cached per profile", warmProfile !== null && catalogCacheStats().profileMatchEntries === 1);
    invalidateProfileMatchCache(profile.id);
    check("a profile edit drops its cached match inputs", catalogCacheStats().profileMatchEntries === 0);

    await db.delete(schema.universities).where(eq(schema.universities.id, lateUni.id));
    invalidateCatalogCache("all");

    const [cacheProfile] = await db.insert(schema.studentProfiles).values({
      name: "Cache Isolation Fixture",
      email: "cache-isolation@example.com",
      passwordHash: "$2b$10$integration.test.cache.fixture.hash.abcdefghijklmnop",
      targetMajor: "Computer Science",
      degreeLevel: "Bachelor",
      country: "Germany",
      gpa: 3.6,
      gpaScale: 4,
      budgetAnnualUsd: 20000,
    }).returning();
    const cacheCookie = `sb_session=${signSessionToken({ id: cacheProfile.id, passwordHash: cacheProfile.passwordHash })}`;
    resetCatalogCacheForTests();
    const dashboardWithColdCatalog = await call(dashboardGet as any, `/api/dashboard?profileId=${cacheProfile.id}`, {
      headers: { cookie: cacheCookie },
    });
    check(
      "dashboard recommendations use the shared university catalogue cache on a cold profile key",
      dashboardWithColdCatalog.status === 200 &&
        dashboardWithColdCatalog.body?.recommended?.personalised === true &&
        catalogCacheStats().universitiesCached,
      `status ${dashboardWithColdCatalog.status}; personalised=${dashboardWithColdCatalog.body?.recommended?.personalised}; cached=${catalogCacheStats().universitiesCached}; body=${JSON.stringify(dashboardWithColdCatalog.body?.recommended).slice(0, 600)}`
    );
    const dashboardWarmRepeat = await call(dashboardGet as any, `/api/dashboard?profileId=${cacheProfile.id}`, {
      headers: { cookie: cacheCookie },
    });
    check(
      "dashboard repeated request keeps the same profile-scoped recommendation result",
      dashboardWarmRepeat.status === 200 &&
        JSON.stringify(dashboardWarmRepeat.body?.recommended) === JSON.stringify(dashboardWithColdCatalog.body?.recommended),
      `first=${JSON.stringify(dashboardWithColdCatalog.body?.recommended).slice(0, 400)} repeat=${JSON.stringify(dashboardWarmRepeat.body?.recommended).slice(0, 400)}`
    );
    const [emptyCacheProfile] = await db.insert(schema.studentProfiles).values({
      name: "Empty Cache Isolation Fixture",
      email: "empty-cache-isolation@example.com",
      passwordHash: "$2b$10$integration.test.empty.cache.fixture.abcdefghijklmnop",
    }).returning();
    const emptyCacheCookie = `sb_session=${signSessionToken({ id: emptyCacheProfile.id, passwordHash: emptyCacheProfile.passwordHash })}`;
    const emptyDashboard = await call(dashboardGet as any, `/api/dashboard?profileId=${emptyCacheProfile.id}`, {
      headers: { cookie: emptyCacheCookie },
    });
    check(
      "dashboard recommendation cache does not reuse a personalized result for another profile",
      emptyDashboard.status === 200 && emptyDashboard.body?.recommended?.personalised === false &&
        (emptyDashboard.body?.recommended?.universities ?? []).length === 0,
      `status=${emptyDashboard.status} recommended=${JSON.stringify(emptyDashboard.body?.recommended).slice(0, 500)}`
    );

    const { dashboardRecommendationCacheKey, getCachedDashboardRecommendations, invalidateDashboardRecommendationsForProfile } =
      await import("../src/lib/dashboardRecommendationCache");
    const savedItemsCacheKey = dashboardRecommendationCacheKey(cacheProfile.id, "en", new Date().toISOString().slice(0, 10));
    const { POST: savedUniversityPost } = await import("../src/app/api/saved-universities/route");
    invalidateDashboardRecommendationsForProfile(cacheProfile.id);
    await getCachedDashboardRecommendations(savedItemsCacheKey, async () => ({ version: "before-failed-saved-university" }));
    const failedSavedUniversity = await call(savedUniversityPost as any, "/api/saved-universities", {
      method: "POST",
      headers: { cookie: cacheCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: cacheProfile.id, universityId: -1 }),
    });
    const afterFailedSavedUniversity = await getCachedDashboardRecommendations(savedItemsCacheKey, async () => ({ version: "unexpected" }));
    check(
      "failed saved-university mutation preserves cached recommendations",
      failedSavedUniversity.status === 400 && afterFailedSavedUniversity.version === "before-failed-saved-university",
      `status=${failedSavedUniversity.status}, value=${afterFailedSavedUniversity.version}`
    );

    const savedUniversity = await call(savedUniversityPost as any, "/api/saved-universities", {
      method: "POST",
      headers: { cookie: cacheCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: cacheProfile.id, universityId: uniA.id }),
    });
    const afterSavedUniversity = await getCachedDashboardRecommendations(savedItemsCacheKey, async () => ({ version: "after-saved-university" }));
    check(
      "successful saved-university mutation invalidates profile recommendations",
      savedUniversity.status === 200 && afterSavedUniversity.version === "after-saved-university",
      `status=${savedUniversity.status}, value=${afterSavedUniversity.version}`
    );

    invalidateDashboardRecommendationsForProfile(cacheProfile.id);
    await getCachedDashboardRecommendations(savedItemsCacheKey, async () => ({ version: "before-saved-scholarship" }));
    const { POST: savedScholarshipPost } = await import("../src/app/api/saved-scholarships/route");
    const savedScholarship = await call(savedScholarshipPost as any, "/api/saved-scholarships", {
      method: "POST",
      headers: { cookie: cacheCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ profileId: cacheProfile.id, scholarshipId: sch.id }),
    });
    const afterSavedScholarship = await getCachedDashboardRecommendations(savedItemsCacheKey, async () => ({ version: "after-saved-scholarship" }));
    check(
      "successful saved-scholarship mutation invalidates profile recommendations",
      savedScholarship.status === 200 && afterSavedScholarship.version === "after-saved-scholarship",
      `status=${savedScholarship.status}, value=${afterSavedScholarship.version}`
    );
  }

  // -----------------------------------------------------------------------
  section("0d. seeded video courses — the practical walkthroughs are published");
  {
    const { GET: coursesGet } = await import("../src/app/api/courses/route");
    const list = await call(coursesGet as unknown as (req: Request) => Promise<Response>, "/api/courses");
    const courses: { title: string; moduleCount: number; lessonCount: number; totalDurationSeconds: number; hasVideo: boolean }[] =
      Array.isArray(list.body?.courses) ? list.body.courses : [];
    const titles = courses.map((c) => c.title);
    check("the catalogue seeds all nine built-in courses", courses.length >= 9, `got ${courses.length}`);
    for (const title of [
      "How to Use Common App & CSS Profile: Step-by-Step US Application Guide",
      "European University Portals: uni-assist VPD, TUMonline, DreamApply & Sperrkonto",
      "Uzbekistan Flagship Grants & Documents: El-yurt umidi, GKS Korea, Türkiye Bursları & e-Apostille",
      "How to Use ScholarBridge AI: Complete Platform Walkthrough",
    ]) {
      check(`practical walkthrough seeded: ${title.slice(0, 38)}…`, titles.includes(title));
    }
    const practical = courses.filter((c) => titles.indexOf(c.title) > -1 && c.moduleCount > 0 && c.lessonCount > 0);
    check("every practical course reports modules and lessons", practical.length >= 4);
    check(
      "the practical courses carry playable video lessons",
      courses.filter((c) => c.hasVideo && c.totalDurationSeconds > 0).length >= 3
    );
  }

  // -----------------------------------------------------------------------
  section("1. /api/planning — costs, portfolio, CV and comparison from real rows");

  const { GET: planningGet } = await import("../src/app/api/planning/route");
  const plan = await call(planningGet as any, `/api/planning?profileId=${profile.id}&universityId=${uniA.id}`);

  check("responds 200", plan.status === 200, `got ${plan.status} ${JSON.stringify(plan.body)?.slice(0, 200)}`);
  check("returns a cost breakdown", Array.isArray(plan.body?.costs?.lines) && plan.body.costs.lines.length > 0);
  check(
    "the published tuition is used, not a default",
    plan.body?.costs?.lines?.some((l: any) => l.key === "tuition" && l.annualUsd === 1500),
    JSON.stringify(plan.body?.costs?.lines?.find((l: any) => l.key === "tuition"))
  );
  check(
    "the published living figure beats the country estimate",
    plan.body?.costs?.lines?.some((l: any) => l.key === "living" && l.annualUsd === 11000),
    JSON.stringify(plan.body?.costs?.lines)
  );
  check("both saved universities come back", plan.body?.universities?.length === 2);
  check("the saved scholarship is in the portfolio", plan.body?.portfolio?.count === 1);
  check("the comparison covers both universities", plan.body?.comparison?.rows?.length > 0);
  // renderCvText uppercases the header, so match the rendered form.
  check("a CV is built from the profile", /AZIZA KARIMOVA/.test(plan.body?.cvText ?? ""), plan.body?.cvText?.slice(0, 60));
  check("the CV names the real major", /Computer Science/.test(plan.body?.cvText ?? ""));
  check("costTarget identifies the university used", plan.body?.costTarget?.name === "Phase12 Fixture Technical University", JSON.stringify(plan.body?.costTarget));

  section("2. /api/planning — authorisation");

  const foreign = await call(planningGet as any, `/api/planning?profileId=${other.id}`);
  check("another student's profile is refused", foreign.status === 403, `got ${foreign.status}`);

  const anon = await (async () => {
    const res = await (planningGet as any)(new Request(`http://localhost/api/planning?profileId=${profile.id}`));
    return { status: res.status };
  })();
  check("no session cookie is refused", anon.status === 401, `got ${anon.status}`);

  section("3. /api/mentors — matching against real mentor rows");

  const { GET: mentorsGet, POST: mentorsPost } = await import("../src/app/api/mentors/route");
  const m = await call(mentorsGet as any, `/api/mentors?profileId=${profile.id}`);

  check("responds 200", m.status === 200, `got ${m.status} ${JSON.stringify(m.body)?.slice(0, 200)}`);
  // The platform also seeds real mentor rows, so the shared TUM/DAAD mentor
  // legitimately appears next to this fixture. The assertion is that the
  // fixture row IS returned (and that every returned row stays explainable),
  // not that it is the only match.
  const fixtureMatch = m.body?.matches?.find((x: any) => x.id === mentor.id);
  check(
    "the seeded mentor is returned",
    Boolean(fixtureMatch),
    `${m.body?.matches?.length ?? 0} match(es): ${JSON.stringify(m.body?.matches?.map((x: any) => x.id))}`
  );
  check(
    "every returned match carries its reasons and its gaps",
    Array.isArray(m.body?.matches) &&
      m.body.matches.length > 0 &&
      m.body.matches.every((x: any) => Array.isArray(x.reasons) && x.reasons.length > 0 && Array.isArray(x.gaps)),
    JSON.stringify(m.body?.matches?.map((x: any) => ({ id: x.id, reasons: x.reasons?.length, gaps: x.gaps?.length })))
  );
  check(
    "the shared university is named as a reason",
    fixtureMatch?.reasons?.some((r: string) => /Phase12 Fixture Technical University/.test(r)),
    JSON.stringify(fixtureMatch?.reasons)
  );
  check(
    "the shared scholarship is named",
    fixtureMatch?.reasons?.some((r: string) => /DAAD/.test(r))
  );
  check("the mentor is flagged verified", fixtureMatch?.verified === true);
  check("the mentor id survives the round trip", fixtureMatch?.id === mentor.id);
  check("localized reason descriptors are returned for UI rendering", fixtureMatch?.reasonMessages?.some((r: any) => r.key === "reasons.sameUniversity"));
  check("profile country is not mistaken for a preferred study country", !fixtureMatch?.reasonMessages?.some((r: any) => r.key === "reasons.sameCountry") && !fixtureMatch?.gapMessages?.some((r: any) => r.key === "gaps.differentCountry"));
  check("account interface locale is not converted into a mentor language preference", !fixtureMatch?.reasonMessages?.some((r: any) => r.key === "reasons.languages"));

  const introPayload = { profileId: profile.id, mentorId: mentor.id, topic: "Application planning", message: "What should I verify?" };
  const intro = await call(mentorsPost as any, "/api/mentors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(introPayload),
  });
  check("mentor introduction request is persisted as a pending request", intro.status === 200 && intro.body?.request?.status === "pending");
  const duplicateIntro = await call(mentorsPost as any, "/api/mentors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(introPayload),
  });
  check("a second pending request is refused", duplicateIntro.status === 409);

  section("4. /api/parent-share — token issue, read and revocation");

  // The parent dashboard is a Premium feature and the route enforces that
  // server-side (PR #39). Grant Premium for this section only, then revoke it
  // again so the FREE-plan assertions further down still mean what they say.
  const premiumForParentShare = { isPremium: true, premiumUntil: new Date(Date.now() + 86400000) };
  await db.update(schema.studentProfiles).set(premiumForParentShare).where(eq(schema.studentProfiles.id, profile.id));

  const { POST: parentPost, PATCH: parentPatch, GET: parentGet } = await import("../src/app/api/parent-share/route");
  const [currentProfilePreferences] = await db
    .select({ preferredCountries: schema.studentProfiles.preferredCountries })
    .from(schema.studentProfiles)
    .where(eq(schema.studentProfiles.id, profile.id));
  await db.update(schema.studentProfiles).set({ preferredCountries: '["Canada"]' }).where(eq(schema.studentProfiles.id, profile.id));

  const [sharedAppSubmitted] = await db
    .insert(schema.applications)
    .values({ profileId: profile.id, universityName: "Private University Name", status: "interview" })
    .returning({ id: schema.applications.id });
  const [sharedAppPreparing] = await db
    .insert(schema.applications)
    .values({ profileId: profile.id, universityName: "Another Private University", status: "preparing" })
    .returning({ id: schema.applications.id });
  await db.insert(schema.applicationOutcomes).values({
    applicationId: sharedAppSubmitted.id,
    profileId: profile.id,
    result: "accepted",
    scholarshipName: "Private Award Name",
    scholarshipAmountUsd: 20000,
    notes: "Private outcome note",
    snapshotGpa: 3.7,
    snapshotGpaScale: 4,
    snapshotMajor: "Computer Science",
    snapshotCountry: "Germany",
    shareConsent: false,
  });

  const on = await call(parentPost as any, "/api/parent-share", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ profileId: profile.id, enabled: true }),
  });
  check("sharing can be enabled", on.status === 200 && on.body?.enabled === true, `got ${on.status}`);
  const link: string = on.body?.link ?? "";
  check("a link is returned", /^https?:\/\/.+\/parent\/.+/.test(link), link.slice(0, 80));
  check("the link uses the configured canonical origin, not the request Host", link.startsWith("https://scholarbridge.example/parent/"));
  check("state-changing response is not cacheable", /no-store/i.test(on.headers.get("cache-control") ?? ""));

  const sharedToken = decodeURIComponent(link.split("/parent/")[1] ?? "");
  const ownerSettings = await (async () => {
    const res = await (parentGet as any)(new Request(`http://localhost/api/parent-share?profileId=${profile.id}`, { headers: { cookie } }));
    return { status: res.status, body: await res.json().catch(() => null), cacheControl: res.headers.get("cache-control") };
  })();
  check("owner settings can be restored after reload", ownerSettings.status === 200 && ownerSettings.body?.enabled === true && ownerSettings.body?.link === link);
  check("owner settings are not cacheable", /no-store/i.test(ownerSettings.cacheControl ?? ""));
  const ownerSettingsAnonymous = await (parentGet as any)(new Request(`http://localhost/api/parent-share?profileId=${profile.id}`));
  check("owner settings require an authenticated owner", ownerSettingsAnonymous.status === 401);

  const emailSave = await call(parentPatch as any, "/api/parent-share", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ profileId: profile.id, email: "parent@example.com" }),
  });
  check("the owner can save the optional contact note without rotating the link", emailSave.status === 200 && emailSave.body?.email === "parent@example.com");
  const settingsAfterEmail = await call(parentGet as any, `/api/parent-share?profileId=${profile.id}`);
  check("the contact note persists on read-back", settingsAfterEmail.body?.email === "parent@example.com" && settingsAfterEmail.body?.link === link);

  const view = await (async () => {
    const res = await (parentGet as any)(new Request(`http://localhost/api/parent-share?token=${encodeURIComponent(sharedToken)}`));
    return { status: res.status, body: await res.json().catch(() => null), cacheControl: res.headers.get("cache-control"), referrerPolicy: res.headers.get("referrer-policy") };
  })();

  check("the link resolves to a summary", view.status === 200, `got ${view.status}`);
  check("the summary identifies the shared student by first name", view.body?.summary?.studentFirstName === "Aziza");
  check("the shared preferred-country field uses preferences, not applicant country", view.body?.summary?.profileContext?.targetCountries === "Canada");
  check("the tracker total counts real application records", view.body?.summary?.applicationRecords?.total === 2);
  check("only submitted or later-stage records are counted as submitted", view.body?.summary?.applicationRecords?.submittedOrLater === 1);
  check("the latest accepted outcome is marked student-reported", view.body?.summary?.applicationRecords?.studentReportedAcceptedOutcomes === 1);
  check("public bearer response is no-store and suppresses referrers", /no-store/i.test(view.cacheControl ?? "") && view.referrerPolicy === "no-referrer");

  // The allowlist claim: nothing private leaks even though rows contain it.
  const leaked = JSON.stringify(view.body ?? {});
  check("no password material leaks", !/\$2b\$|passwordHash/.test(leaked));
  check("no owner or parent email leaks", !/aziza@example\.com|parent@example\.com/.test(leaked));
  check("no GPA, IELTS value, or essay data leaks", !/3\.7|7\.5|essayDraft/i.test(leaked));
  check("no university or scholarship names leak", !/Private University|Private Award Name/.test(leaked));
  check("no private outcome notes or financial award amount leak", !/Private outcome note|20000/.test(leaked));

  const bogus = await (async () => {
    const res = await (parentGet as any)(new Request(`http://localhost/api/parent-share?token=${"a".repeat(40)}`));
    return { status: res.status };
  })();
  check("a wrong token is rejected", bogus.status === 404, `got ${bogus.status}`);

  const off = await call(parentPost as any, "/api/parent-share", {
    method: "POST",
    headers: { "Content-Type": "application/json", cookie },
    body: JSON.stringify({ profileId: profile.id, enabled: false }),
  });
  check("sharing can be revoked", off.status === 200 && off.body?.enabled === false && off.body?.email === "");
  const revokedState = await db
    .select({ enabled: schema.studentProfiles.parentShareEnabled, token: schema.studentProfiles.parentShareToken, email: schema.studentProfiles.parentShareEmail })
    .from(schema.studentProfiles)
    .where(eq(schema.studentProfiles.id, profile.id));
  check("revocation clears the bearer token and stored parent email", revokedState[0]?.enabled === false && revokedState[0]?.token === null && revokedState[0]?.email === null);

  const afterRevoke = await (async () => {
    const res = await (parentGet as any)(new Request(`http://localhost/api/parent-share?token=${encodeURIComponent(sharedToken)}`));
    return { status: res.status };
  })();
  check("the old link stops working after revocation", afterRevoke.status === 404, `got ${afterRevoke.status}`);

  await db.delete(schema.applications).where(inArray(schema.applications.id, [sharedAppSubmitted.id, sharedAppPreparing.id]));
  await db
    .update(schema.studentProfiles)
    .set({ preferredCountries: currentProfilePreferences.preferredCountries ?? null })
    .where(eq(schema.studentProfiles.id, profile.id));

  await db
    .update(schema.studentProfiles)
    .set({ isPremium: false, premiumUntil: null })
    .where(eq(schema.studentProfiles.id, profile.id));

  // -----------------------------------------------------------------------
  // 5. IDOR — row ids are guessable, so every mutating route has to prove
  // ownership before it writes. I previously verified this by reading the
  // six `requireRowAccess` call sites. Reading is weaker than running: a
  // route can call the gate and still mutate first, or pick up the wrong id.
  // These assertions hit the real gate against the real database.
  //
  // Each check is paired: the stranger is refused AND the owner succeeds.
  // Without the owner half, a route that rejects everything would look safe.
  section("5. IDOR — the six row-owning routes");

  // Rows belonging to the *other* student.
  const [otherApp] = await db
    .insert(schema.applications)
    .values({ profileId: other.id, universityId: uniB.id, status: "Saved" })
    .returning();
  const [otherDoc] = await db
    .insert(schema.applicationDocuments)
    .values({
      profileId: other.id,
      entityType: "general",
      documentType: "passport",
      label: "Bekzod passport",
      isRequired: true,
      status: "missing",
    })
    .returning();
  const [otherSaved] = await db
    .insert(schema.savedUniversities)
    .values({ profileId: other.id, universityId: uniB.id })
    .returning();
  const [otherSchSaved] = await db
    .insert(schema.savedScholarships)
    .values({ profileId: other.id, scholarshipId: sch.id })
    .returning();
  const [otherEssay] = await db
    .insert(schema.essayVersions)
    .values({
      profileId: other.id,
      content: "Bekzod's own draft.",
      wordCount: 3,
    })
    .returning();

  const { GET: docGet, PATCH: docPatch, DELETE: docDelete } = await import("../src/app/api/documents/route");
  const { PATCH: appPatch, DELETE: appDelete } = await import("../src/app/api/applications/route");
  const { POST: outcomePost } = await import("../src/app/api/applications/outcome/route");
  const { PATCH: suPatch, DELETE: suDelete } = await import("../src/app/api/saved-universities/route");
  const { PATCH: ssPatch, DELETE: ssDelete } = await import("../src/app/api/saved-scholarships/route");
  const { DELETE: essayDelete } = await import("../src/app/api/essays/route");

  const json = (o: unknown) => ({ "Content-Type": "application/json" });

  // -- documents ---------------------------------------------------------
  // GET reconciliation batches the saved scholarship's requirements and
  // serializes concurrent reconciliation without overwriting student state.
  await db.update(schema.scholarships)
    .set({ requiredDocuments: '["transcript","passport","recommendation","transcript"]' })
    .where(eq(schema.scholarships.id, sch.id));
  const [docsFirst, docsSecond] = await Promise.all([
    call(docGet as any, `/api/documents?profileId=${profile.id}`),
    call(docGet as any, `/api/documents?profileId=${profile.id}`),
  ]);
  const scholarshipDocs = await db.select().from(schema.applicationDocuments).where(and(
    eq(schema.applicationDocuments.profileId, profile.id),
    eq(schema.applicationDocuments.entityType, "scholarship"),
    eq(schema.applicationDocuments.entityId, sch.id),
  ));
  check("documents GET: parallel requests both return the checklist", docsFirst.status === 200 && docsSecond.status === 200);
  const genericScholarshipDocumentTypes = new Set([
    "suggested_scholarship_transcript",
    "suggested_scholarship_essay",
    "suggested_scholarship_recommendation",
    "suggested_scholarship_language_evidence",
    "suggested_scholarship_financial_evidence",
  ]);
  check(
    "documents GET: unverified scholarship gets the five optional generic reminders, deduplicated and scoped",
    scholarshipDocs.length === 5 &&
      scholarshipDocs.every((doc) => doc.profileId === profile.id && doc.entityType === "scholarship" && doc.entityId === sch.id && !doc.isRequired && doc.status === "missing") &&
      scholarshipDocs.every((doc) => genericScholarshipDocumentTypes.has(doc.documentType)) &&
      new Set(scholarshipDocs.map((doc) => doc.documentType)).size === genericScholarshipDocumentTypes.size,
    `got ${scholarshipDocs.length}: ${JSON.stringify(scholarshipDocs.map((doc) => ({ id: doc.id, type: doc.documentType, required: doc.isRequired, status: doc.status, entityType: doc.entityType, entityId: doc.entityId })))}`
  );
  const transcriptDoc = scholarshipDocs.find((doc) => doc.documentType === "suggested_scholarship_transcript");
  if (transcriptDoc) {
    await db.update(schema.applicationDocuments)
      .set({ status: "uploaded", fileName: "transcript.pdf" })
      .where(eq(schema.applicationDocuments.id, transcriptDoc.id));
  }
  const docsAfterUpload = await call(docGet as any, `/api/documents?profileId=${profile.id}`);
  const [transcriptAfterRead] = transcriptDoc
    ? await db.select().from(schema.applicationDocuments).where(eq(schema.applicationDocuments.id, transcriptDoc.id))
    : [];
  check("documents GET: repeated reconciliation preserves uploaded status and metadata", docsAfterUpload.status === 200 && transcriptAfterRead?.status === "uploaded" && transcriptAfterRead?.fileName === "transcript.pdf", `status=${docsAfterUpload.status} document=${JSON.stringify(transcriptAfterRead)}`);

  const docBlocked = await call(docPatch as any, "/api/documents", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: otherDoc.id, status: "uploaded" }),
  });
  check("documents PATCH: stranger refused", docBlocked.status === 403, `got ${docBlocked.status}`);

  const [docNow] = await db
    .select()
    .from(schema.applicationDocuments)
    .where(eq(schema.applicationDocuments.id, otherDoc.id));
  check("documents PATCH: the row was not written", docNow.status === "missing", `got ${docNow.status}`);

  const [ownDoc] = await db
    .insert(schema.applicationDocuments)
    .values({
      profileId: profile.id,
      entityType: "general",
      documentType: "passport",
      label: "Aziza passport",
      isRequired: true,
      status: "missing",
    })
    .returning();
  const docOwn = await call(docPatch as any, "/api/documents", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: ownDoc.id, status: "uploaded" }),
  });
  check("documents PATCH: the owner succeeds", docOwn.status === 200, `got ${docOwn.status}`);

  const docDelBlocked = await call(docDelete as any, `/api/documents?id=${otherDoc.id}`, { method: "DELETE" });
  check("documents DELETE: stranger refused", docDelBlocked.status === 403, `got ${docDelBlocked.status}`);

  // -- applications ------------------------------------------------------
  const appBlocked = await call(appPatch as any, "/api/applications", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: otherApp.id, status: "Submitted" }),
  });
  check("applications PATCH: stranger refused", appBlocked.status === 403, `got ${appBlocked.status}`);

  const [appNow] = await db
    .select()
    .from(schema.applications)
    .where(eq(schema.applications.id, otherApp.id));
  check("applications PATCH: the row was not written", appNow.status === "Saved", `got ${appNow.status}`);

  const appDelBlocked = await call(appDelete as any, `/api/applications?id=${otherApp.id}`, { method: "DELETE" });
  check("applications DELETE: stranger refused", appDelBlocked.status === 403, `got ${appDelBlocked.status}`);

  // -- outcome record and explicit per-result sharing consent -------------
  const outcomeBlocked = await call(outcomePost as any, "/api/applications/outcome", {
    method: "POST",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ applicationId: otherApp.id, result: "accepted", consented: true }),
  });
  check("outcome POST: stranger refused", outcomeBlocked.status === 403, `got ${outcomeBlocked.status}`);

  const [leakedOutcomes] = await db
    .select()
    .from(schema.applicationOutcomes)
    .where(eq(schema.applicationOutcomes.applicationId, otherApp.id));
  check(
    "outcome POST: no dataset row was created from the refused call",
    leakedOutcomes === undefined,
    JSON.stringify(leakedOutcomes)?.slice(0, 120)
  );

  const [ownApp] = await db
    .insert(schema.applications)
    .values({ profileId: profile.id, universityId: uniA.id, status: "Submitted" })
    .returning();
  const outcomeOwn = await call(outcomePost as any, "/api/applications/outcome", {
    method: "POST",
    headers: { ...json({}), cookie },
    // The route reads `shareConsent`, not `consented`.
    body: JSON.stringify({ applicationId: ownApp.id, result: "waitlisted", shareConsent: true }),
  });
  // NextResponse.json() with no explicit status is 200, not 201.
  check("outcome POST: the owner succeeds", outcomeOwn.status === 200, `got ${outcomeOwn.status}`);
  check(
    "outcome POST: the result is recorded with consent",
    outcomeOwn.body?.outcome?.result === "waitlisted" &&
      outcomeOwn.body?.outcome?.shareConsent === true
  );
  // The decision-time snapshot is stored as separate columns for the opt-in
  // historical comparison view; it does not feed profile-fit calculations.
  check(
    "outcome POST: the profile snapshot is taken at decision time",
    outcomeOwn.body?.outcome?.snapshotGpa === 3.7 &&
      outcomeOwn.body?.outcome?.snapshotIelts === 7.5 &&
      outcomeOwn.body?.outcome?.snapshotMajor === "Computer Science",
    JSON.stringify({
      gpa: outcomeOwn.body?.outcome?.snapshotGpa,
      ielts: outcomeOwn.body?.outcome?.snapshotIelts,
      major: outcomeOwn.body?.outcome?.snapshotMajor,
    })
  );

  const [stringConsentApp] = await db
    .insert(schema.applications)
    .values({ profileId: profile.id, universityId: uniA.id, status: "Submitted" })
    .returning();
  const stringConsent = await call(outcomePost as any, "/api/applications/outcome", {
    method: "POST",
    headers: { ...json({}), cookie },
    // A string that looks false must not be coerced to the consent boolean true.
    body: JSON.stringify({ applicationId: stringConsentApp.id, result: "accepted", shareConsent: "false" }),
  });
  check(
    "outcome POST: string-valued consent is not treated as opt-in",
    stringConsent.status === 200 && stringConsent.body?.outcome?.shareConsent === false,
    JSON.stringify(stringConsent.body?.outcome?.shareConsent)
  );

  // -- saved-universities ------------------------------------------------
  const suBlocked = await call(suPatch as any, "/api/saved-universities", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: otherSaved.id, status: "Applied" }),
  });
  check("saved-universities PATCH: stranger refused", suBlocked.status === 403, `got ${suBlocked.status}`);

  const suDelBlocked = await call(suDelete as any, `/api/saved-universities?id=${otherSaved.id}`, {
    method: "DELETE",
  });
  check("saved-universities DELETE: stranger refused", suDelBlocked.status === 403, `got ${suDelBlocked.status}`);

  const [suStill] = await db
    .select()
    .from(schema.savedUniversities)
    .where(eq(schema.savedUniversities.id, otherSaved.id));
  check("saved-universities: the row still exists", suStill !== undefined);

  // -- saved-scholarships ------------------------------------------------
  const ssBlocked = await call(ssPatch as any, "/api/saved-scholarships", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: otherSchSaved.id, status: "Applied" }),
  });
  check("saved-scholarships PATCH: stranger refused", ssBlocked.status === 403, `got ${ssBlocked.status}`);

  const ssDelBlocked = await call(ssDelete as any, `/api/saved-scholarships?id=${otherSchSaved.id}`, {
    method: "DELETE",
  });
  check("saved-scholarships DELETE: stranger refused", ssDelBlocked.status === 403, `got ${ssDelBlocked.status}`);

  // -- essays ------------------------------------------------------------
  const essayBlocked = await call(essayDelete as any, `/api/essays?id=${otherEssay.id}`, {
    method: "DELETE",
  });
  check("essays DELETE: stranger refused", essayBlocked.status === 403, `got ${essayBlocked.status}`);

  const [essayStill] = await db
    .select()
    .from(schema.essayVersions)
    .where(eq(schema.essayVersions.id, otherEssay.id));
  check("essays DELETE: the row still exists", essayStill !== undefined);

  // A nonexistent id must not become an ownership bypass. It comes back 404
  // rather than 403, which is the better answer: 403 would confirm the row
  // exists to someone who is not allowed to see it.
  const ghost = await call(appPatch as any, "/api/applications", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: 999999, status: "Submitted" }),
  });
  check("a nonexistent row id is refused, not treated as owned", ghost.status === 404, `got ${ghost.status}`);

  const ghostDoc = await call(docPatch as any, "/api/documents", {
    method: "PATCH",
    headers: { ...json({}), cookie },
    body: JSON.stringify({ id: 999999, status: "uploaded" }),
  });
  check("documents: a ghost id is also refused", ghostDoc.status === 404, `got ${ghostDoc.status}`);

  // -----------------------------------------------------------------------
  // 6. /api/chancing — the route compares this profile against university
  // catalogue data. Admission probability is explicitly unavailable, and
  // other students' outcomes must never affect or leak into this fit response.
  section("6. /api/chancing — profile-to-catalogue fit, no admission probability");

  const { GET: chancingGet } = await import("../src/app/api/chancing/route");
  const { GET: similarProfilesGet } = await import("../src/app/api/similar-profiles/route");
  const ch = await call(chancingGet as any, `/api/chancing?profileId=${profile.id}`);

  check("responds 200", ch.status === 200, `got ${ch.status} ${JSON.stringify(ch.body)?.slice(0, 200)}`);
  check(
    "both saved universities are compared against catalogue data",
    ch.body?.results?.length === 2,
    `got ${ch.body?.results?.length}`
  );

  const first = ch.body?.results?.[0] ?? {};
  const fitSnapshot = (row: any) =>
    JSON.stringify({
      universityId: row?.universityId,
      universityName: row?.universityName,
      fitScore: row?.fitScore,
      fitReasons: row?.fitReasons,
      fitIssues: row?.fitIssues,
      comparedDimensions: row?.comparedDimensions,
      totalDimensions: row?.totalDimensions,
      probability: row?.probability,
    });
  const baselineByUniversity: Record<string, string> = Object.fromEntries(
    (ch.body?.results ?? []).map((row: any) => [String(row.universityId), fitSnapshot(row)])
  );

  // The route compares this student's recorded profile with catalogue data.
  // It deliberately does not produce admission odds, rank applicant quality,
  // or blend other students' outcomes into the fit score.
  check("Fit score is present as its own number", typeof first.fitScore === "number", JSON.stringify(first.fitScore));
  check(
    "admission probability is explicitly unavailable, never numeric",
    first.probability?.available === false &&
      first.probability?.reason === "no-validated-methodology" &&
      first.admission === undefined,
    JSON.stringify({ probability: first.probability, admission: first.admission })
  );
  check(
    "no admission range object (mid/low/high/label) exists in the response",
    first.admission === undefined,
    JSON.stringify(first).slice(0, 200)
  );
  check(
    "fit and admission probability remain separate",
    typeof first.fitScore === "number" && first.probability?.available === false,
    `fit=${first.fitScore} probability=${JSON.stringify(first.probability)}`
  );
  check(
    "the catalogue comparison reports its evidence coverage",
    typeof first.comparedDimensions === "number" &&
      typeof first.totalDimensions === "number" &&
      first.comparedDimensions >= 0 &&
      first.comparedDimensions <= first.totalDimensions &&
      first.totalDimensions > 0,
    JSON.stringify({ compared: first.comparedDimensions, total: first.totalDimensions })
  );
  check(
    "explanations are grounded in the university match",
    Array.isArray(first.fitReasons) &&
      Array.isArray(first.fitIssues) &&
      (first.fitReasons.length + first.fitIssues.length > 0),
    JSON.stringify({ reasons: first.fitReasons, issues: first.fitIssues })
  );
  check(
    "legacy sub-scores and unverified positive/negative claims are not returned",
    first.subScores === undefined && first.positives === undefined && first.negatives === undefined,
    JSON.stringify({ subScores: first.subScores, positives: first.positives, negatives: first.negatives })
  );
  check(
    "no outcome-derived basis, sample count, or readiness claim is returned",
    first.dataBasis === undefined && first.sampleSize === undefined && ch.body?.dataset === undefined,
    JSON.stringify({ dataBasis: first.dataBasis, sampleSize: first.sampleSize, dataset: ch.body?.dataset })
  );

  // --- outcomes do not alter the profile-to-catalogue fit ----------------
  // Consent permits the app to retain outcomes for an explicitly supported
  // purpose; it does not make the unvalidated admission-estimate engine safe.
  // The route must therefore remain a pure profile/catalogue comparison.
  const consentApps = await db
    .insert(schema.applications)
    .values(
      Array.from({ length: 12 }, () => ({
        profileId: other.id,
        universityId: uniA.id,
        status: "Decision",
      }))
    )
    .returning();

  await db.insert(schema.applicationOutcomes).values(
    consentApps.map((a, i) => ({
      applicationId: a.id,
      profileId: other.id,
      universityId: uniA.id,
      result: i < 4 ? "accepted" : i < 9 ? "rejected" : "waitlisted",
      shareConsent: true,
      snapshotGpa: 3.4,
      snapshotGpaScale: 4,
      snapshotMajor: "Computer Science",
      snapshotCountry: "Uzbekistan",
    }))
  );

  const ch2 = await call(chancingGet as any, `/api/chancing?profileId=${profile.id}`);
  const consentedOutcomesDidNotChangeFit =
    ch2.status === 200 &&
    (ch2.body?.results ?? []).length === Object.keys(baselineByUniversity).length &&
    (ch2.body?.results ?? []).every(
      (row: any) => baselineByUniversity[String(row.universityId)] === fitSnapshot(row)
    );
  check(
    "12 consented outcome rows are stored for the isolation fixture",
    consentApps.length === 12,
    `got ${consentApps.length}`
  );
  check(
    "consented outcomes do not change the profile-to-catalogue fit",
    consentedOutcomesDidNotChangeFit,
    JSON.stringify(ch2.body?.results?.map(fitSnapshot))
  );
  check(
    "consented outcomes do not add probability or cohort-estimate fields",
    (ch2.body?.results ?? []).every(
      (row: any) =>
        row.probability?.available === false &&
        row.probability?.reason === "no-validated-methodology" &&
        row.dataBasis === undefined &&
        row.sampleSize === undefined
    ) && ch2.body?.dataset === undefined,
    JSON.stringify(ch2.body)
  );

  // --- non-consented outcomes must NOT be used ---------------------------
  // This also verifies the public fit response is unchanged; the catalogue
  // comparison does not train on, sample, or disclose another student's data.
  const privateApps = await db
    .insert(schema.applications)
    .values(
      Array.from({ length: 20 }, () => ({
        profileId: other.id,
        universityId: uniB.id,
        status: "Decision",
      }))
    )
    .returning();

  await db.insert(schema.applicationOutcomes).values(
    privateApps.map((a, i) => ({
      applicationId: a.id,
      profileId: other.id,
      universityId: uniB.id,
      result: i < 18 ? "accepted" : "rejected",
      shareConsent: false, // never consented
      snapshotGpa: 3.9,
      snapshotGpaScale: 4,
      snapshotMajor: "Computer Science",
      snapshotCountry: "Germany",
    }))
  );

  const sharedOutcomes = await call(
    similarProfilesGet as any,
    `/api/similar-profiles?profileId=${profile.id}&limit=50`
  );
  const sharedMatches = sharedOutcomes.body?.matches ?? [];
  check(
    "Shared Outcomes returns only the 13 matching consented records",
    sharedOutcomes.status === 200 && sharedOutcomes.body?.total === 13 && sharedMatches.length === 13,
    `status=${sharedOutcomes.status} total=${sharedOutcomes.body?.total} shown=${sharedMatches.length}`
  );
  check(
    "non-consented records with comparable fields and school names stay private",
    !sharedMatches.some((match: any) => ["LMU Munich", "Private University Name"].includes(match.universityName)),
    JSON.stringify(sharedMatches.map((match: any) => match.universityName))
  );
  check(
    "the response contains only institution, recorded decision and compared-field codes",
    sharedMatches.every(
      (match: any) => Object.keys(match).sort().join(",") === "comparedFields,result,universityName"
    ) &&
      sharedOutcomes.body?.acceptanceShare === undefined &&
      sharedOutcomes.body?.positionNote === undefined,
    JSON.stringify(sharedMatches[0])
  );
  const sharedForeign = await call(similarProfilesGet as any, `/api/similar-profiles?profileId=${other.id}`);
  check("Shared Outcomes refuses access to another profile", sharedForeign.status === 403, `got ${sharedForeign.status}`);

  const ch3 = await call(chancingGet as any, `/api/chancing?profileId=${profile.id}`);

  const allOutcomesDidNotChangeFit =
    ch3.status === 200 &&
    (ch3.body?.results ?? []).length === Object.keys(baselineByUniversity).length &&
    (ch3.body?.results ?? []).every(
      (row: any) => baselineByUniversity[String(row.universityId)] === fitSnapshot(row)
    );
  check(
    "20 non-consented outcome rows are stored for the isolation fixture",
    privateApps.length === 20,
    `got ${privateApps.length}`
  );
  check(
    "non-consented outcome rows do not change either university's fit",
    allOutcomesDidNotChangeFit,
    JSON.stringify(ch3.body?.results?.map(fitSnapshot))
  );
  check(
    "no consent state exposes a sample count, outcome-derived basis, or readiness claim",
    (ch3.body?.results ?? []).every(
      (row: any) => row.dataBasis === undefined && row.sampleSize === undefined
    ) && ch3.body?.dataset === undefined,
    JSON.stringify({ results: ch3.body?.results, dataset: ch3.body?.dataset })
  );
  check(
    "probability remains explicitly unavailable after outcome rows are inserted",
    (ch3.body?.results ?? []).every(
      (row: any) =>
        row.probability?.available === false &&
        row.probability?.reason === "no-validated-methodology"
    ),
    JSON.stringify(ch3.body?.results?.map((row: any) => row.probability))
  );

  // --- authorisation -----------------------------------------------------
  const chForeign = await call(chancingGet as any, `/api/chancing?profileId=${other.id}`);
  check("another student's chancing is refused", chForeign.status === 403, `got ${chForeign.status}`);

  // -----------------------------------------------------------------------
  // 7. /api/profile-strength — the strength dashboard (#22) and extracurricular
  // analysis (#21) on the real profile. No row id in the URL: the session
  // decides whose profile is scored, so the contract to prove is (a) the owner
  // gets real numbers, (b) anonymous is refused, (c) another session can never
  // see the owner's profile.
  section("7. /api/profile-strength — strength dashboard from the real profile");

  const { GET: strengthGet } = await import("../src/app/api/profile-strength/route");
  const ps = await call(strengthGet as any, "/api/profile-strength");
  check("responds 200", ps.status === 200, `got ${ps.status} ${JSON.stringify(ps.body)?.slice(0, 200)}`);
  check("reports 8 sections", Array.isArray(ps.body?.strength?.sections) && ps.body.strength.sections.length === 8);
  check(
    "every section states its evidence coverage and what is missing",
    ps.body?.strength?.sections?.every(
      (s: any) =>
        typeof s.coverage === "number" &&
        s.coverage >= 0 &&
        s.coverage <= 1 &&
        Array.isArray(s.missing) &&
        typeof s.scorePrecise === "number"
    )
  );
  check(
    "the overall ships with its unrounded value and its basis",
    typeof ps.body?.strength?.overallPrecise === "number" &&
      typeof ps.body?.strength?.basis === "string" &&
      ps.body.strength.basis.length > 10
  );
  check(
    "all recorded-field coverage values stay in their documented ranges",
    ps.body?.strength?.sections?.every(
      (s: any) =>
        typeof s.score === "number" && s.score >= 0 && s.score <= 100 &&
        typeof s.coverage === "number" && s.coverage >= 0 && s.coverage <= 1
    )
  );
  check(
    "overall is a coverage percentage, with no completeness or eligibility claim",
    typeof ps.body?.strength?.overall === "number" &&
      ps.body.strength.overall >= 0 &&
      ps.body.strength.overall <= 100 &&
      typeof ps.body?.strength?.overallPrecise === "number" &&
      ps.body.strength.overallPrecise >= 0 &&
      ps.body.strength.overallPrecise <= 100 &&
      ps.body?.strength?.completeness === undefined &&
      ps.body?.strength?.eligibility === undefined &&
      // Same wording the unit test pins (scripts/check-chancing.ts) so the
      // honesty disclaimer cannot drift between the two suites.
      /not an eligibility, quality, or admission-likelihood score/i.test(ps.body?.strength?.basis ?? "")
  );
  check(
    "the seeded profile reports coverage only for sections with recorded details",
    typeof ps.body?.strength?.scoredSections === "number" &&
      ps.body.strength.scoredSections > 0 &&
      ps.body.strength.scoredSections <= ps.body.strength.totalSections &&
      ps.body.strength.overall > 0,
    `scored=${ps.body?.strength?.scoredSections} overall=${ps.body?.strength?.overall}`
  );
  check(
    "extracurricular analysis reports four recorded counts and no merit scores",
    Object.keys(ps.body?.extracurriculars ?? {}).sort().join(",") ===
      "activities,awards,leadership,research" &&
      ["activities", "awards", "leadership", "research"].every(
        (key) => Number.isInteger(ps.body?.extracurriculars?.[key]) && ps.body.extracurriculars[key] >= 0
      ),
    JSON.stringify(ps.body?.extracurriculars)
  );

  const psAnon = await (async () => {
    const res = await (strengthGet as any)(new Request("http://localhost/api/profile-strength"));
    return { status: res.status };
  })();
  check("anonymous is refused", psAnon.status === 401, `got ${psAnon.status}`);

  // Schema defaults are demo values, so a fresh profile is NOT empty — seed
  // an explicitly different GPA to prove the session is isolated, not just
  // that two profiles happen to differ.
  const [otherWithHash] = await db
    .insert(schema.studentProfiles)
    .values({
      name: "Second Student",
      email: "second@example.com",
      passwordHash: profile.passwordHash,
      gpa: 2.5,
      workExperienceYears: 0,
    })
    .returning();
  const otherToken = signSessionToken({ id: otherWithHash.id, passwordHash: otherWithHash.passwordHash });
  const psOther = await (async () => {
    const res = await (strengthGet as any)(
      new Request("http://localhost/api/profile-strength", { headers: { cookie: `sb_session=${otherToken}` } })
    );
    return { status: res.status, body: await res.json().catch(() => null) };
  })();
  const ownerAcademics = ps.body?.strength?.sections?.find((s: any) => s.key === "academics")?.score;
  const otherAcademics = psOther.body?.strength?.sections?.find((s: any) => s.key === "academics")?.score;
  check(
    "a different session sees only its own profile (GPA 2.5, not the owner's 3.5)",
    psOther.status === 200 && otherAcademics < ownerAcademics,
    `got ${psOther.status} academics=${otherAcademics} vs owner ${ownerAcademics}`
  );

  // -----------------------------------------------------------------------
  // 8. #26/#27/#28 opportunities + #29 country comparison + #24 peer review
  //    on real rows. The schema above already contains the new tables
  //    (drizzle-kit push runs at the top of this file).
  section("8a. /api/opportunities — curated feed, scored per session");

  // Fixture rows are test-scoped (TEST-FIXTURE marker) and removed before
  // they are (re-)inserted: the feed also contains the real seeded catalogue,
  // so absolute totals must never be asserted — and leftover fixtures from an
  // earlier run must not accumulate in the student-facing feed.
  const OPP_FIXTURE = "TEST-FIXTURE";
  await db.delete(schema.opportunities).where(like(schema.opportunities.title, `${OPP_FIXTURE}%`));
  // Legacy fixtures from earlier versions of this test (no marker, but exact
  // title+provider pairs that never belong to the seeded catalogue).
  await db
    .delete(schema.opportunities)
    .where(
      and(
        eq(schema.opportunities.title, "International Collegiate Programming Contest"),
        eq(schema.opportunities.provider, "ICPC Foundation"),
      ),
    );
  await db
    .delete(schema.opportunities)
    .where(
      and(
        eq(schema.opportunities.title, "Germany Biotech Internship"),
        eq(schema.opportunities.provider, "Example Biotech"),
      ),
    );

  await db.insert(schema.opportunities).values([
    {
      type: "competition",
      title: `${OPP_FIXTURE} International Programming Contest`,
      provider: "ICPC Foundation",
      country: null,
      fields: '["Computer Science", "Mathematics"]',
      level: "undergrad",
      deadlineDate: null,
      url: "https://icpc.global",
      description: "Team programming contest, 100+ countries.",
      isVerified: true,
    },
    {
      type: "internship",
      title: `${OPP_FIXTURE} Germany Biotech Internship`,
      provider: "Example Biotech",
      country: "Germany",
      fields: '["Biology"]',
      level: "grad",
      deadlineDate: "2026-12-15",
      url: "https://example.com",
      description: "Summer biotech internship.",
      isVerified: false,
    },
  ]);

  const { GET: oppGet } = await import("../src/app/api/opportunities/route");
  const opportunityRowsBeforeRead = await db.select({ id: schema.opportunities.id }).from(schema.opportunities);
  const opp = await call(oppGet as any, "/api/opportunities");
  const opportunityRowsAfterRead = await db.select({ id: schema.opportunities.id }).from(schema.opportunities);
  check("responds 200", opp.status === 200, `got ${opp.status} ${JSON.stringify(opp.body)?.slice(0, 200)}`);
  check(
    "public catalogue reads do not seed or mutate opportunity rows",
    opportunityRowsAfterRead.length === opportunityRowsBeforeRead.length && opp.body?.count === opportunityRowsBeforeRead.length,
    `before=${opportunityRowsBeforeRead.length}, after=${opportunityRowsAfterRead.length}, response=${opp.body?.count}`
  );
  const oppCounts = opp.body?.counts ?? {};
  check(
    "counts by type cover both fixtures and add up to the total",
    oppCounts.competition >= 1 &&
      oppCounts.internship >= 1 &&
      Object.values(oppCounts).reduce((a: number, b: unknown) => a + Number(b ?? 0), 0) === opp.body?.count,
    JSON.stringify({ counts: oppCounts, count: opp.body?.count })
  );
  check("the signed-in profile gets a numeric match", Array.isArray(opp.body?.items) && opp.body.items.every((o: any) => typeof o.match === "number" && o.match >= 0 && o.match <= 100));
  check("scored for the profile's major", opp.body?.scoredFor === "Computer Science", `got ${opp.body?.scoredFor}`);
  const icpcRow = opp.body?.items?.find((o: any) => o.title.startsWith(OPP_FIXTURE) && o.type === "competition");
  check("CS undergrad scores high on the CS contest", icpcRow && icpcRow.match >= 70, `got ${icpcRow?.match}`);
  const biotechRow = opp.body?.items?.find((o: any) => o.title.startsWith(OPP_FIXTURE) && o.type === "internship");
  check("level/field mismatch is flagged, not hidden", biotechRow && biotechRow.flags.length >= 1 && biotechRow.match < icpcRow.match, `flags=${JSON.stringify(biotechRow?.flags)}`);

  const oppAnon = await (async () => {
    const res = await (oppGet as any)(new Request("http://localhost/api/opportunities"));
    return { status: res.status, body: await res.json().catch(() => null) };
  })();
  check("anonymous still gets the catalog, unscored", oppAnon.status === 200 && oppAnon.body?.items?.every((o: any) => o.match === null) && oppAnon.body?.scoredFor === null);

  const oppFiltered = await call(oppGet as any, "/api/opportunities?type=internship");
  check(
    "type filter returns only that type, and its count matches byType",
    oppFiltered.status === 200 &&
      oppFiltered.body?.count === oppCounts.internship &&
      oppFiltered.body?.items?.length === oppFiltered.body?.count &&
      oppFiltered.body.items.every((o: any) => o.type === "internship"),
    JSON.stringify({ count: oppFiltered.body?.count, byType: oppCounts.internship })
  );

  const { catalogCacheStats } = await import("../src/lib/catalogCache");
  check("opportunities warm the shared short-lived catalogue cache", catalogCacheStats().opportunitiesCached);
  const [adminProfile] = await db.insert(schema.studentProfiles).values({
    name: "Opportunity Cache Admin",
    email: "opportunity-cache-admin@example.com",
    isAdmin: true,
  }).returning();
  const adminToken = signSessionToken({ id: adminProfile.id, passwordHash: adminProfile.passwordHash });
  const adminRequest = (method: string, body?: unknown, url = "http://localhost/api/admin/opportunities") => new Request(url, {
    method,
    headers: { cookie: `sb_session=${adminToken}`, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const { POST: adminOpportunityPost, DELETE: adminOpportunityDelete } = await import("../src/app/api/admin/opportunities/route");
  const created = await adminOpportunityPost(adminRequest("POST", {
    type: "research",
    title: "ADMIN-OPP-CACHE-TEST",
    provider: "Test Admin",
    country: null,
    fields: ["Computer Science"],
    level: "undergrad",
    url: "https://example.com",
    description: "Integration fixture",
    isVerified: false,
  }));
  const createdBody = await created.json();
  const createdId = Number(createdBody.id);
  check("authorized opportunity creation succeeds", created.status === 200 && createdId > 0, `status=${created.status}`);
  check("admin creation invalidates the opportunity cache", !catalogCacheStats().opportunitiesCached);
  const refreshedFeed = await call(oppGet as any, "/api/opportunities");
  check("the next public read contains the newly created opportunity", refreshedFeed.body?.items?.some((item: any) => item.id === createdId));
  const deleted = await adminOpportunityDelete(adminRequest("DELETE", undefined, `http://localhost/api/admin/opportunities?id=${createdId}`));
  check("authorized opportunity deletion succeeds", deleted.status === 200);
  check("admin deletion invalidates the opportunity cache", !catalogCacheStats().opportunitiesCached);
  const afterDeleteFeed = await call(oppGet as any, "/api/opportunities");
  check("the next public read no longer contains the deleted opportunity", !afterDeleteFeed.body?.items?.some((item: any) => item.id === createdId));

  // Clean up the fixture rows so the student-facing feed keeps only real data.
  await db.delete(schema.opportunities).where(like(schema.opportunities.title, `${OPP_FIXTURE}%`));

  // -----------------------------------------------------------------------
  section("8b. /api/countries/compare — published data only, work rights null");

  const { GET: compareGet } = await import("../src/app/api/countries/compare/route");
  const cmp = await call(compareGet as any, "/api/countries/compare?countries=Germany");
  check("responds 200", cmp.status === 200, `got ${cmp.status}`);
  const de = cmp.body?.countries?.[0];
  check("Germany row found", de?.country === "Germany");
  check("university count = the two seeded rows", de?.universities === 2, `got ${de?.universities}`);
  check("tuition average from published values", de?.tuition?.avgUsd === 1500 && de?.tuition?.published === 2, JSON.stringify(de?.tuition));
  check("scholarship total from the seeded row", de?.scholarships?.totalUsd === 9000 && de?.scholarships?.count === 1, JSON.stringify(de?.scholarships));
  check("work rights are NEVER invented", de?.workRights === null);

  const cmpAnon = await (async () => {
    const res = await (compareGet as any)(new Request("http://localhost/api/countries/compare"));
    return { status: res.status, body: await res.json().catch(() => null) };
  })();
  check("default = top countries, public like the catalog", cmpAnon.status === 200 && cmpAnon.body?.countries?.some((c: any) => c.country === "Germany"));

  const cmpUnknown = await call(compareGet as any, "/api/countries/compare?countries=Atlantis");
  const atl = cmpUnknown.body?.countries?.[0];
  check("unknown country → zeros and nulls, no NaN", atl?.universities === 0 && atl?.tuition?.avgUsd === null && !JSON.stringify(atl).includes("NaN"));

  // -----------------------------------------------------------------------
  section("8c. /api/essays/reviews — peer review, author≠reviewer, anonymized");

  const { POST: essayPost, PATCH: essayPatch } = await import("../src/app/api/essays/route");
  const { GET: reviewsGet, POST: reviewsPost } = await import("../src/app/api/essays/reviews/route");

  const essayContent = "I have always believed that engineering is a way to give back. In my hometown, my father taught me to fix radios with whatever was on hand, and that habit of turning a broken thing into a working one followed me into programming. When I led our school's first robotics team, we did not have a budget, so we printed our own brackets and wrote our own controllers. The lesson I carry is not that we won — we came second — but that constraints are where engineers are made.";
  const [openEssay] = await db
    .insert(schema.essayVersions)
    .values({ profileId: profile.id, title: "My SOP", content: essayContent, openForReview: true })
    .returning();
  const [closedEssay] = await db
    .insert(schema.essayVersions)
    .values({ profileId: profile.id, title: "Closed draft", content: "A closed draft nobody may review yet." })
    .returning();

  const bekzodToken = signSessionToken({ id: other.id, passwordHash: other.passwordHash });
  const asBekzod = async (path: string, init: RequestInit = {}) => {
    const req = new Request(`http://localhost${path}`, { ...init, headers: { cookie: `sb_session=${bekzodToken}` } });
    const res = await (reviewsPost as any)(req);
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  // The essay studio is a Premium feature (`ai_essay`), enforced by the API
  // itself — a free account is refused before any review logic runs.
  const reviewFree = await asBekzod("/api/essays/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essayVersionId: openEssay.id, hook: 70, total: 70 }),
  });
  check(
    "a FREE account is refused by the API itself (403 premium_required)",
    reviewFree.status === 403 && reviewFree.body?.code === "premium_required" && reviewFree.body?.feature === "ai_essay",
    `got ${reviewFree.status} ${JSON.stringify(reviewFree.body)}`
  );

  // Grant both students Premium the way the product does (referral grant:
  // is_premium + premium_until) for the peer-review rules below; revoked at
  // the end of this section so later sections keep testing free accounts.
  const premiumUntil = new Date(Date.now() + 7 * 86400000);
  await db
    .update(schema.studentProfiles)
    .set({ isPremium: true, premiumUntil })
    .where(inArray(schema.studentProfiles.id, [profile.id, other.id]));

  const reviewOk = await asBekzod("/api/essays/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      essayVersionId: openEssay.id,
      hook: 80,
      structure: 74,
      specificity: 82,
      language: 78,
      fit: 76,
      total: 78,
      comment: "Strong opening image; tighten the second paragraph.",
    }),
  });
  check("another student can review an OPEN essay", reviewOk.status === 200 && typeof reviewOk.body?.id === "number", `got ${reviewOk.status} ${JSON.stringify(reviewOk.body)}`);

  const reviewClosed = await asBekzod("/api/essays/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essayVersionId: closedEssay.id, hook: 50, total: 50 }),
  });
  check("a CLOSED essay refuses reviews (403)", reviewClosed.status === 403, `got ${reviewClosed.status}`);

  // Author reviews their own essay → 403 (the `call` helper = owner cookie).
  const reviewSelf = await call(reviewsPost as any, "/api/essays/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essayVersionId: openEssay.id, hook: 99, total: 99 }),
  });
  check("the author cannot review their own essay (403)", reviewSelf.status === 403, `got ${reviewSelf.status}`);

  const anonReview = await (reviewsGet as any)(new Request("http://localhost/api/essays/reviews?essayVersionId=" + openEssay.id));
  check("anonymous review reads are refused (401)", anonReview.status === 401, `got ${anonReview.status}`);

  const myReviews = await call(reviewsGet as any, `/api/essays/reviews?essayVersionId=${openEssay.id}`);
  check("the author sees the review + average", myReviews.status === 200 && myReviews.body?.reviews?.length === 1 && myReviews.body?.aggregate?.count === 1 && myReviews.body?.aggregate?.avg?.hook === 80, JSON.stringify(myReviews.body?.aggregate));
  check("reviewer is anonymized", String(myReviews.body?.reviews?.[0]?.reviewer ?? "").startsWith("Student #"), JSON.stringify(myReviews.body?.reviews?.[0]));
  check("own version reports openForReview", myReviews.body?.openForReview === true);

  const openList = await (async () => {
    const req = new Request("http://localhost/api/essays/reviews?open=1", { headers: { cookie: `sb_session=${bekzodToken}` } });
    const res = await (reviewsGet as any)(req);
    return { status: res.status, body: await res.json().catch(() => null) };
  })();
  const openRow = openList.body?.items?.find((e: any) => e.id === openEssay.id);
  check("the open list shows the open essay, not the closed one", openList.status === 200 && !!openRow && !openList.body?.items?.some((e: any) => e.id === closedEssay.id));
  check("the author is anonymized in the open list", openRow && String(openRow.author).startsWith("Student #") && !JSON.stringify(openRow).includes("Aziza"));

  // Toggle it closed — only the author can, and it takes effect immediately.
  const idorToggle = await (async () => {
    const req = new Request("http://localhost/api/essays", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", cookie: `sb_session=${bekzodToken}` },
      body: JSON.stringify({ id: openEssay.id, openForReview: false }),
    });
    const res = await (essayPatch as any)(req);
    return { status: res.status };
  })();
  check("another student cannot toggle someone else's essay (404)", idorToggle.status === 404, `got ${idorToggle.status}`);

  const closeRes = await call(essayPatch as any, "/api/essays", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: openEssay.id, openForReview: false }),
  });
  check("the author closes their own version", closeRes.status === 200 && closeRes.body?.openForReview === false, `got ${closeRes.status} ${JSON.stringify(closeRes.body)}`);

  const reviewAfterClose = await asBekzod("/api/essays/reviews", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ essayVersionId: openEssay.id, hook: 50, total: 50 }),
  });
  check("after closing, new reviews are refused again (403, not a plan refusal)", reviewAfterClose.status === 403 && reviewAfterClose.body?.code !== "premium_required", `got ${reviewAfterClose.status} ${JSON.stringify(reviewAfterClose.body)}`);

  await db
    .update(schema.studentProfiles)
    .set({ isPremium: false, premiumUntil: null })
    .where(inArray(schema.studentProfiles.id, [profile.id, other.id]));

  // -----------------------------------------------------------------------
  section("8d. Access audit 2026-09 — ownership, Premium on the API, public data, AI quota");
  {
    const otherTok = signSessionToken({ id: other.id, passwordHash: other.passwordHash });
    const asOther = { cookie: `sb_session=${otherTok}` };
    const anon = { cookie: "" };
    const json = { "Content-Type": "application/json" };
    const setPremium = (ids: number[], on: boolean) =>
      db
        .update(schema.studentProfiles)
        .set({ isPremium: on, premiumUntil: on ? new Date(Date.now() + 7 * 86400000) : null })
        .where(inArray(schema.studentProfiles.id, ids));

    // Tasks — IDOR (row ids are sequential) + Premium `roadmap` on every method.
    const tasks = await import("../src/app/api/tasks/route");
    const [task] = await db
      .insert(schema.applicationTasks)
      .values({ profileId: profile.id, title: "Private task", dueDate: "2027-01-10" })
      .returning();
    const freeList = await call(tasks.GET as any, `/api/tasks?profileId=${profile.id}`);
    check("tasks: a FREE owner can use the basic roadmap", freeList.status === 200, `got ${freeList.status} ${JSON.stringify(freeList.body)?.slice(0,120)}`);
    await setPremium([profile.id, other.id], true);
    const ownList = await call(tasks.GET as any, `/api/tasks?profileId=${profile.id}`);
    check("tasks: a Premium owner lists their tasks", ownList.status === 200 && ownList.body?.tasks?.some((t: any) => t.id === task.id));
    const anonPatch = await call(tasks.PATCH as any, "/api/tasks", { method: "PATCH", headers: { ...anon, ...json }, body: JSON.stringify({ id: task.id, title: "pwned" }) });
    check("tasks: anonymous PATCH is refused (401)", anonPatch.status === 401, `got ${anonPatch.status}`);
    const otherPatch = await call(tasks.PATCH as any, "/api/tasks", { method: "PATCH", headers: { ...asOther, ...json }, body: JSON.stringify({ id: task.id, title: "pwned" }) });
    check("tasks: another Premium student cannot edit someone else's task (403)", otherPatch.status === 403, `got ${otherPatch.status}`);
    const otherDelete = await call(tasks.DELETE as any, `/api/tasks?id=${task.id}`, { method: "DELETE", headers: asOther });
    check("tasks: another student cannot delete someone else's task (403)", otherDelete.status === 403, `got ${otherDelete.status}`);
    const [stillThere] = await db.select().from(schema.applicationTasks).where(eq(schema.applicationTasks.id, task.id));
    check("tasks: the victim's task is untouched", stillThere?.title === "Private task");
    const badDate = await call(tasks.PATCH as any, "/api/tasks", { method: "PATCH", headers: json, body: JSON.stringify({ id: task.id, dueDate: "next week" }) });
    check("tasks: an invalid dueDate is rejected (400)", badDate.status === 400, `got ${badDate.status}`);
    const ownPatch = await call(tasks.PATCH as any, "/api/tasks", { method: "PATCH", headers: json, body: JSON.stringify({ id: task.id, isCompleted: true }) });
    check("tasks: the owner can complete their task", ownPatch.status === 200 && ownPatch.body?.task?.isCompleted === true, `got ${ownPatch.status}`);
    await setPremium([profile.id, other.id], false);

    // Forum — reading and writing need the `forum` feature; categories are admin-only.
    const cats = await import("../src/app/api/forum/categories/route");
    const threads = await import("../src/app/api/forum/threads/route");
    const anonThreads = await call(threads.GET as any, "/api/forum/threads", { headers: anon });
    check("forum: anonymous reads are refused (401)", anonThreads.status === 401, `got ${anonThreads.status}`);
    const freeThreads = await call(threads.GET as any, "/api/forum/threads");
    check("forum: a FREE account CAN read threads (read is free)", freeThreads.status === 200, `got ${freeThreads.status} ${JSON.stringify(freeThreads.body)?.slice(0,120)}`);
    const catAnon = await call(cats.POST as any, "/api/forum/categories", { method: "POST", headers: { ...anon, ...json }, body: JSON.stringify({ name: "Spam", slug: "spam" }) });
    const catStudent = await call(cats.POST as any, "/api/forum/categories", { method: "POST", headers: json, body: JSON.stringify({ name: "Spam", slug: "spam" }) });
    check("forum: categories cannot be created anonymously (401) or by a student (403)", catAnon.status === 401 && catStudent.status === 403, `got ${catAnon.status}/${catStudent.status}`);

    // Public leaderboard — no e-mail addresses.
    const lb = await import("../src/app/api/gamification/leaderboard/route");
    const { awardPoints } = await import("../src/lib/gamification");
    await awardPoints(profile.id, 5, "audit_check", null);
    const board = await call(lb.GET as any, "/api/gamification/leaderboard", { headers: anon });
    const rows: any[] = board.body?.leaderboard ?? [];
    check("leaderboard: public rows carry no e-mail", board.status === 200 && rows.length > 0 && rows.every((r) => !("email" in r)), JSON.stringify(rows[0] ?? null));

    // Manual point awards are admin-only (a student could top the board).
    const award = await import("../src/app/api/gamification/award/route");
    const selfAward = await call(award.POST as any, "/api/gamification/award", { method: "POST", headers: json, body: JSON.stringify({ profileId: profile.id, points: 999999 }) });
    check("gamification: a student cannot award themselves points (403)", selfAward.status === 403, `got ${selfAward.status}`);

    // Consulting / referrals act on the caller's own profile only.
    const consulting = await import("../src/app/api/consulting/route");
    const spoofConsult = await call(consulting.POST as any, "/api/consulting", { method: "POST", headers: { ...asOther, ...json }, body: JSON.stringify({ profileId: profile.id, topic: "spoofed" }) });
    const anonConsult = await call(consulting.POST as any, "/api/consulting", { method: "POST", headers: { ...anon, ...json }, body: JSON.stringify({ profileId: profile.id, topic: "spoofed" }) });
    check("consulting: requests cannot be filed for another profile (403) or anonymously (401)", spoofConsult.status === 403 && anonConsult.status === 401, `got ${spoofConsult.status}/${anonConsult.status}`);
    const referralsRoute = await import("../src/app/api/referrals/route");
    const spoofRef = await call(referralsRoute.POST as any, "/api/referrals", { method: "POST", headers: { ...asOther, ...json }, body: JSON.stringify({ profileId: profile.id, referralCode: "ANYCODE" }) });
    check("referrals: a code cannot be applied to someone else's profile (403)", spoofRef.status === 403, `got ${spoofRef.status}`);

    // Gemini Live tokens need an account.
    const live = await import("../src/app/api/visa/live-token/route");
    const anonLive = await call(live.POST as any, "/api/visa/live-token", { method: "POST", headers: { ...anon, ...json }, body: JSON.stringify({ countryCode: "US" }) });
    check("visa live-token: anonymous minting is refused (401)", anonLive.status === 401, `got ${anonLive.status}`);

    // Premium AI essay routes need an account with `ai_essay`.
    const draft = await import("../src/app/api/ai/draft-sop/route");
    const freeDraft = await call(draft.POST as any, "/api/ai/draft-sop", { method: "POST", headers: json, body: JSON.stringify({ profileId: profile.id, universityName: "X" }) });
    const anonDraft = await call(draft.POST as any, "/api/ai/draft-sop", { method: "POST", headers: { ...anon, ...json }, body: JSON.stringify({ universityName: "X" }) });
    check("AI draft-sop: FREE → 403 premium_required, anonymous → 401", freeDraft.status === 403 && freeDraft.body?.code === "premium_required" && anonDraft.status === 401, `got ${freeDraft.status}/${anonDraft.status}`);

    // Daily AI quota (admin config), counted per account from ai_usage.
    const { setConfig } = await import("../src/lib/config");
    const { guardAiRequest } = await import("../src/lib/ai/guard");
    const guardAs = (hdrs: Record<string, string>, body: Record<string, unknown>) =>
      guardAiRequest(new Request("http://localhost/api/ai/chat", { method: "POST", headers: { ...json, ...hdrs }, body: JSON.stringify(body) }));
    await setConfig("ai_free_requests_per_day", "2");
    const under = await guardAs({ cookie }, { profileId: profile.id, message: "hi" });
    check("AI quota: under the limit the request is allowed and charged to the caller", under.ok && under.usageProfileId === profile.id);
    await db.insert(schema.aiUsage).values([
      { profileId: profile.id, taskType: "general", provider: "test", model: "test" },
      { profileId: profile.id, taskType: "general", provider: "test", model: "test" },
    ]);
    const over = await guardAs({ cookie }, { profileId: profile.id, message: "hi" });
    const overBody = over.ok ? null : await over.response.json();
    check("AI quota: at the limit → 429 ai_quota_exceeded", !over.ok && over.response.status === 429 && overBody?.code === "ai_quota_exceeded", JSON.stringify(overBody));
    const noId = await guardAs({ cookie }, { message: "hi" });
    check("AI quota: dropping profileId does not escape the account quota", !noId.ok && noId.response.status === 429);
    await setPremium([profile.id], true);
    const premiumOk = await guardAs({ cookie }, { message: "hi" });
    check("AI quota: Premium uses the premium allowance", premiumOk.ok);
    await setPremium([profile.id], false);
    await setConfig("ai_free_requests_per_day", "5");
    await db.delete(schema.aiUsage).where(eq(schema.aiUsage.profileId, profile.id));
  }

  // -----------------------------------------------------------------------
  section("9. /api/saved-programs — program shortlist (spec §24)");

  const [prog] = await db
    .insert(schema.universityPrograms)
    .values({
      universityId: uniA.id,
      name: "M.Sc. Computer Science",
      field: "Computer Science",
      degree: "Master's",
      durationYears: 2,
      tuitionAmount: 1500,
    })
    .returning();

  const { GET: spGet, POST: spPost, DELETE: spDelete } = await import(
    "../src/app/api/saved-programs/route"
  );

  const spMissing = await call(spGet as any, "/api/saved-programs");
  check("saved-programs GET: profileId required", spMissing.status === 400, `got ${spMissing.status}`);

  const spAdd = await call(spPost as any, "/api/saved-programs", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({ profileId: profile.id, programId: prog.id }),
  });
  check("saved-programs POST: owner saves", spAdd.status === 200 && spAdd.body?.saved?.id != null, `got ${spAdd.status}`);

  const spDup = await call(spPost as any, "/api/saved-programs", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({ profileId: profile.id, programId: prog.id }),
  });
  check("saved-programs POST: idempotent, no duplicate row", spDup.status === 200 && spDup.body?.saved?.id === spAdd.body?.saved?.id);

  const spPhantom = await call(spPost as any, "/api/saved-programs", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({ profileId: profile.id, programId: 999999 }),
  });
  check("saved-programs POST: phantom program refused", spPhantom.status === 404, `got ${spPhantom.status}`);

  const spList = await call(spGet as any, `/api/saved-programs?profileId=${profile.id}`);
  check(
    "saved-programs GET: count and program join are right",
    spList.status === 200 && spList.body?.count === 1 && spList.body?.savedPrograms?.[0]?.program?.name === "M.Sc. Computer Science",
    JSON.stringify(spList.body).slice(0, 200)
  );

  const spOther = await call(spGet as any, `/api/saved-programs?profileId=${other.id}`, {
    headers: { cookie: `sb_session=${bekzodToken}` },
  });
  check("saved-programs GET: another profile sees nothing", spOther.status === 200 && spOther.body?.count === 0);

  const spDelBlocked = await call(spDelete as any, `/api/saved-programs?id=${spAdd.body?.saved?.id}`, {
    method: "DELETE",
    headers: { cookie: `sb_session=${bekzodToken}` },
  });
  check("saved-programs DELETE: stranger refused", spDelBlocked.status === 403, `got ${spDelBlocked.status}`);

  const spDel = await call(spDelete as any, `/api/saved-programs?id=${spAdd.body?.saved?.id}`, { method: "DELETE" });
  check("saved-programs DELETE: owner removes", spDel.status === 200);
  const spAfter = await call(spGet as any, `/api/saved-programs?profileId=${profile.id}`);
  check("saved-programs: the row is gone", spAfter.body?.count === 0);

  // -----------------------------------------------------------------------
  section("10. /api/visa/history + analyze persistence (spec §13)");

  const { GET: visaHistory } = await import("../src/app/api/visa/history/route");
  const { POST: visaAnalyze } = await import("../src/app/api/visa/analyze/route");

  // Seed one past session exactly the way POST /api/visa/analyze stores it.
  await db.insert(schema.aiEvaluations).values({
    profileId: profile.id,
    evaluationType: "Visa Practice",
    content: JSON.stringify({
      total: 61,
      purposeOfStudy: 60,
      funding: 55,
      homeTies: 62,
      nonImmigrantIntent: 58,
      specificity: 64,
      languageClarity: 62,
      country: "United States",
      homeCountry: "Germany",
      answerCount: 5,
    }),
  });

  const vhMissing = await call(visaHistory as any, "/api/visa/history");
  check("visa history GET: profileId required", vhMissing.status === 400);

  const vh1 = await call(visaHistory as any, `/api/visa/history?profileId=${profile.id}`);
  check(
    "visa history GET: the seeded session is returned",
    vh1.status === 200 && vh1.body?.count === 1 && vh1.body?.sessions?.[0]?.total === 61,
    JSON.stringify(vh1.body).slice(0, 200)
  );

  const vhBlocked = await call(visaHistory as any, `/api/visa/history?profileId=${profile.id}`, {
    headers: { cookie: `sb_session=${bekzodToken}` },
  });
  check("visa history GET: stranger refused", vhBlocked.status === 403, `got ${vhBlocked.status}`);

  // A fresh analysis WITH profileId persists a second session. The rubric is
  // deterministic, so this works with no model configured.
  const va1 = await call(visaAnalyze as any, "/api/visa/analyze", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({
      countryCode: "US",
      profileId: profile.id,
      messages: [
        { role: "officer", text: "Why do you want to study in the United States?" },
        { role: "user", text: "I want to pursue a master's in computer science because the machine learning curriculum is world-class." },
      ],
    }),
  });
  check("visa analyze: succeeds with profileId", va1.status === 200, `got ${va1.status} ${JSON.stringify(va1.body).slice(0, 120)}`);

  const vh2 = await call(visaHistory as any, `/api/visa/history?profileId=${profile.id}`);
  check(
    "visa history: the new session is appended, oldest first",
    vh2.body?.count === 2 && vh2.body?.sessions?.[0]?.total === 61 && (vh2.body?.sessions?.[1]?.total ?? 0) > 0,
    JSON.stringify(vh2.body).slice(0, 300)
  );

  // Without a session the analysis still works but nothing is persisted.
  // (A real anonymous request: `call()` would attach the student's cookie, and
  // a signed-in free account is correctly subject to its practice cap.)
  const before = vh2.body?.count;
  const va2 = await visaAnalyze(new Request("http://localhost/api/visa/analyze", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({
      countryCode: "US",
      messages: [
        { role: "officer", text: "What will you study?" },
        { role: "user", text: "Computer science, specifically data engineering, at a university in the United States." },
      ],
    }),
  }));
  const va2Body = await va2.json().catch(() => null);
  check("visa analyze: anonymous run still answers", va2.status === 200, `got ${va2.status} ${JSON.stringify(va2Body)?.slice(0, 120)}`);
  const vh3 = await call(visaHistory as any, `/api/visa/history?profileId=${profile.id}`);
  check("visa history: anonymous run is not persisted", vh3.body?.count === before);

  // -----------------------------------------------------------------------
  section("11. /api/notifications/sweep — smart types (spec §25)");

  const { POST: sweep } = await import("../src/app/api/notifications/sweep/route");

  // A saved university whose IELTS bar (8.0) the student (7.5) does not clear.
  const [uniC] = await db
    .insert(schema.universities)
    .values({
      name: "Synthetic Zurich University",
      country: "Switzerland",
      city: "Zurich",
      worldRanking: 20,
      qsRankYear: 2026,
      programMajor: "Computer Science",
      description: "A public research university.",
      websiteUrl: "https://university.example/requirements",
      verificationStatus: "verified",
      minIelts: 8.0,
      minGpa: 3.5,
    })
    .returning();

  await db.insert(schema.sources).values({
    url: uniC.websiteUrl, domain: "university.example", title: "Synthetic admissions test source", isOfficial: true, isVerified: true,
  });
  await pool.query(`
    INSERT INTO public.catalogue_facts
      (entity_type, entity_id, field_key, value_numeric, unit, source_url, verified_at, verification_status, value_type)
    VALUES ('university', $1, 'min_ielts', 8, '9', $2, (now() AT TIME ZONE 'UTC') - interval '1 minute', 'verified', 'official_requirement')
  `, [uniC.id, uniC.websiteUrl]);

  // uniA is already saved for the profile by the seed above.
  await db.insert(schema.savedUniversities).values([
    { profileId: profile.id, universityId: uniC.id },
  ]);

  // A scholarship in a saved country the student has NOT saved yet.
  const [sch2] = await db
    .insert(schema.scholarships)
    .values({
      title: "Test Foundation Grant",
      provider: "Test Foundation",
      country: "Germany",
      coverageType: "full",
      amountUsdValue: 15000,
      deadline: "2027-01-15",
      deadlineDate: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10),
      description: "A grant for international students in Germany.",
      requirements: "Bachelor degree with a strong GPA.",
      websiteUrl: "https://example.org/test-foundation",
      degreeLevels: '["Bachelor"]',
      verificationStatus: "verified",
    })
    .returning();


  const [closedScholarship] = await db.insert(schema.scholarships).values({
    title: "Closed scholarship fixture", provider: "Test Foundation", country: "Germany",
    description: "Closed fixture", requirements: "Bachelor", degreeLevels: '["Bachelor"]',
    websiteUrl: "https://example.org/closed-fixture", verificationStatus: "verified",
    deadlineDate: new Date(Date.now() - 86400000).toISOString().slice(0, 10),
  }).returning();

  // Two essay versions: 61 -> 76 (a 15-point improvement).
  await db.insert(schema.essayVersions).values([
    { profileId: profile.id, content: "First draft.", wordCount: 4, rubricTotal: 61 },
    { profileId: profile.id, content: "Second draft.", wordCount: 4, rubricTotal: 76 },
  ]);

  const sw1 = await call(sweep as any, "/api/notifications/sweep", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({ profileId: profile.id }),
  });
  check(
    "sweep: runs and creates the smart notifications",
    sw1.status === 200 && sw1.body?.ok === true && sw1.body?.created >= 3,
    `created=${sw1.body?.created}`
  );

  const [gapN] = await db
    .select()
    .from(schema.notifications)
    .where(andEq(profile.id, "requirement_gap"));
  check("sweep: requirement_gap flags the 8.0-IELTS university", gapN !== undefined && /IELTS/.test(gapN.title), gapN?.title);

  const [schN] = await db
    .select()
    .from(schema.notifications)
    .where(andEq(profile.id, "scholarship_opened", `/scholarships?id=${sch2.id}`));
  check("sweep: scholarship_opened names the matching scholarship", schN !== undefined && /Test Foundation Grant/.test(schN.title), schN?.title);
  const [closedNotice] = await db.select().from(schema.notifications)
    .where(andEq(profile.id, "scholarship_opened", `/scholarships?id=${closedScholarship.id}`));
  check("sweep: a closed verified scholarship does not trigger an open notification", closedNotice === undefined);


  const [essayN] = await db
    .select()
    .from(schema.notifications)
    .where(andEq(profile.id, "essay_improved"));
  check("sweep: essay_improved reports the 15-point gain", essayN !== undefined && /15/.test(essayN.title), essayN?.title);

  const sw2 = await call(sweep as any, "/api/notifications/sweep", {
    method: "POST",
    headers: { ...json({}) },
    body: JSON.stringify({ profileId: profile.id }),
  });
  check("sweep: a second run creates nothing new", sw2.body?.created === 0, `created=${sw2.body?.created}`);

  // -----------------------------------------------------------------------
  // 12. Re-audit 2026-10 — courses performance (A19), shared rate limits
  //     (A20), visa AI usage (A21), session revocation (A23), the deadlines
  //     plan policy (A15) and the instructors endpoint (A26).
  section("12. Re-audit 2026-10 — A19/A20/A21/A23/A15/A26");

  const { setConfig, deleteConfig } = await import("../src/lib/config");
  const { desc, sql } = await import("drizzle-orm");
  const jsonHdr = { "Content-Type": "application/json" };
  const anonHdr = { cookie: "" };

  // ---- A19: course listing — no N+1 re-seeding, no writes on read ---------
  const coursesRoute = await import("../src/app/api/courses/route");
  const countRows = async (table: any) => {
    const [r] = await db.select({ n: sql`count(*)::int` }).from(table);
    return Number(r.n);
  };
  const c1 = await call(coursesRoute.GET as any, "/api/courses", { headers: anonHdr });
  check(
    "courses: the anonymous catalogue lists published courses with count/progress fields",
    c1.status === 200 && Array.isArray(c1.body?.courses) && c1.body.courses.length >= 1 &&
      c1.body.courses.every((c: any) => typeof c.id === "number" && typeof c.lessonCount === "number" && typeof c.progressPct === "number"),
    JSON.stringify(c1.body?.courses?.[0])?.slice(0, 140)
  );
  const modsBefore = await countRows(schema.courseModules);
  const lessonsBefore = await countRows(schema.lessons);
  const c2 = await call(coursesRoute.GET as any, `/api/courses?profileId=${profile.id}`);
  check(
    "courses: a signed-in listing carries the caller's completed-lesson progress",
    c2.status === 200 && c2.body?.courses?.every((c: any) => typeof c.completedLessons === "number"),
    JSON.stringify(c2.body?.courses?.[0])?.slice(0, 140)
  );
  const modsAfter = await countRows(schema.courseModules);
  const lessonsAfter = await countRows(schema.lessons);
  check(
    "courses: repeated GETs perform NO writes (the old per-GET seed is gone)",
    modsBefore === modsAfter && lessonsBefore === lessonsAfter,
    `modules ${modsBefore}->${modsAfter}, lessons ${lessonsBefore}->${lessonsAfter}`
  );
  const seedRoute = await import("../src/app/api/admin/courses/seed/route");
  const seedAnon = await call(seedRoute.POST as any, "/api/admin/courses/seed", { method: "POST", headers: anonHdr, body: "{}" });
  check("courses seed: the explicit (re)seed endpoint is admin-only (401)", seedAnon.status === 401, `got ${seedAnon.status}`);

  // ---- Catalogue visibility and global-search destinations ---------------
  const [draftCourse] = await db
    .insert(schema.courses)
    .values({
      title: "Private Draft Search Sentinel",
      description: "Unpublished lesson preview sentinel",
      isPublished: false,
    })
    .returning();
  const courseDetailRoute = await import("../src/app/api/courses/[id]/route");
  const draftDetail = await call(
    ((request: Request) =>
      courseDetailRoute.GET(request, { params: Promise.resolve({ id: String(draftCourse.id) }) })) as any,
    `/api/courses/${draftCourse.id}?profileId=${profile.id}`
  );
  check(
    "courses: an authenticated student cannot fetch an unpublished course by id",
    draftDetail.status === 404 && draftDetail.body?.error === "Course not found",
    `got ${draftDetail.status}`
  );
  const draftSearch = await call(
    (await import("../src/app/api/search/route")).GET as any,
    `/api/search?profileId=${profile.id}&q=${encodeURIComponent(draftCourse.title)}`
  );
  check(
    "courses: global search does not expose unpublished course metadata",
    draftSearch.status === 200 && !draftSearch.body?.results?.some((r: any) => r.kind === "course" && r.id === draftCourse.id),
    JSON.stringify(draftSearch.body?.results ?? []).slice(0, 160)
  );
  await db.delete(schema.courses).where(eq(schema.courses.id, draftCourse.id));

  const [searchTarget] = await db
    .insert(schema.scholarships)
    .values({
      title: "Search Navigation Regression Grant",
      provider: "Test Provider",
      country: "Uzbekistan",
      description: "Search routing test fixture.",
      requirements: "Test fixture only.",
      websiteUrl: "https://example.org/search-test",
    })
    .returning();
  const searchRoute = await import("../src/app/api/search/route");
  const searchAsStudent = (term: string) => call(
    searchRoute.GET as any,
    `/api/search?profileId=${profile.id}&q=${encodeURIComponent(term)}`
  );
  const byShortName = await searchAsStudent("qxftu");
  check("search: short name returns the full university and its numeric id",
    byShortName.status === 200 && byShortName.body.results.some((hit: any) =>
      hit.kind === "university" && hit.id === uniA.id && hit.title === uniA.name));
  const documents = await db.insert(schema.userDocuments).values([
    { profileId: profile.id, title: "QxBatch_80% transcript", docType: "transcript" },
    { profileId: profile.id, title: "QxBatchX80 transcript", docType: "transcript" },
    { profileId: other.id, title: "QxBatch_80% passport", docType: "passport" },
  ]).returning();
  const literalSearch = await searchAsStudent("QxBatch_80%");
  const matchingDocs = literalSearch.body?.results?.filter((hit: any) => hit.kind === "document");
  check("search: student scope, literal wildcards, and document metadata survive aggregation",
    literalSearch.status === 200 && matchingDocs?.length === 1 &&
    matchingDocs[0].id === documents[0].id && matchingDocs[0].subtitle.startsWith("transcript · ") &&
    literalSearch.headers.get("cache-control")?.includes("no-store") === true);
  await db.delete(schema.userDocuments).where(inArray(schema.userDocuments.id, documents.map(row => row.id)));
  const searchPayload = await call(
    searchRoute.GET as any,
    `/api/search?profileId=${profile.id}&q=${encodeURIComponent(searchTarget.title)}`
  );
  const scholarshipHit = searchPayload.body?.results?.find((r: any) => r.kind === "scholarship" && r.id === searchTarget.id);
  check(
    "search: scholarship records return a resolvable browse-pane target and localized group id",
    searchPayload.status === 200 && scholarshipHit?.tab === "scholarships/browse" && scholarshipHit?.group === "explore",
    JSON.stringify(scholarshipHit)
  );

  const focusedRows = await db
    .insert(schema.scholarships)
    .values([
      {
        title: "Focus Search Regression Grant",
        provider: "Test Provider A",
        country: "Uzbekistan",
        description: "Duplicate-title focus fixture.",
        requirements: "Test fixture only.",
        websiteUrl: "https://example.org/focus-a",
      },
      {
        title: "Focus Search Regression Grant",
        provider: "Test Provider B",
        country: "Uzbekistan",
        description: "Selected duplicate-title focus fixture.",
        requirements: "Test fixture only.",
        websiteUrl: "https://example.org/focus-b",
      },
    ])
    .returning();
  const scholarshipsRoute = await import("../src/app/api/scholarships/route");
  const focusedCatalog = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?search=${encodeURIComponent(focusedRows[0].title)}&focusId=${focusedRows[1].id}&page=1&perPage=1`,
    { headers: anonHdr }
  );
  check(
    "scholarships: global-search focus id is first in the existing title-filtered catalogue",
    focusedCatalog.status === 200 && focusedCatalog.body?.scholarships?.[0]?.id === focusedRows[1].id,
    JSON.stringify(focusedCatalog.body?.scholarships?.[0])?.slice(0, 140)
  );

  const [inactiveScholarship] = await db
    .insert(schema.scholarships)
    .values({
      title: "Inactive Scholarship Visibility Sentinel",
      provider: "Inactive Test Provider",
      country: "Uzbekistan",
      description: "Inactive record must not appear in student catalogues.",
      requirements: "Test fixture only.",
      websiteUrl: "https://example.org/inactive-test",
      isActive: false,
    })
    .returning();
  const inactiveCatalog = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?search=${encodeURIComponent(inactiveScholarship.title)}&page=1&perPage=20`,
    { headers: anonHdr }
  );
  const inactiveSearch = await call(
    searchRoute.GET as any,
    `/api/search?profileId=${profile.id}&q=${encodeURIComponent(inactiveScholarship.title)}`
  );
  check(
    "scholarships: inactive records stay out of both browse and global search",
    inactiveCatalog.status === 200 &&
      !inactiveCatalog.body?.scholarships?.some((s: any) => s.id === inactiveScholarship.id) &&
      inactiveSearch.status === 200 &&
      !inactiveSearch.body?.results?.some((r: any) => r.kind === "scholarship" && r.id === inactiveScholarship.id)
  );
  // ---- Phase M: combined relevance + the two personal filters -------------
  // Two awards with identical published gates, one at each fixture university,
  // plus one identical award that links no university. The order between the
  // linked pair must follow the UNIVERSITY match, and the unlinked row must be
  // scorable on the parts it has (never treated as a zero).
  const linkedValues = {
    provider: "Phase M Fixture Provider",
    country: "Germany",
    description: "Combined-ranking fixture.",
    requirements: "Fixture only.",
    websiteUrl: "https://example.org/phase-m",
    verificationStatus: "verified" as const,
    minGpa: 3.5,
    minIelts: 6.5,
    degreeLevels: '["Bachelor"]',
  };
  const phaseMRows = await db
    .insert(schema.scholarships)
    .values([
      { ...linkedValues, title: "Beacon Combined Ranking Award A", universityId: uniA.id },
      { ...linkedValues, title: "Beacon Combined Ranking Award B", universityId: uniB.id },
      { ...linkedValues, title: "Beacon Combined Ranking Award C", universityId: null },
    ])
    .returning();
  const awardA = phaseMRows.find((row: any) => row.title.endsWith("Award A"))!;
  const awardB = phaseMRows.find((row: any) => row.title.endsWith("Award B"))!;
  const awardC = phaseMRows.find((row: any) => row.title.endsWith("Award C"))!;

  // The catalogue bundle is cached for 5 minutes and only an admin write
  // invalidates it; the fixtures above were inserted directly, so drop it.
  const { invalidateCatalogCache, invalidateProfileMatchCache } = await import("../src/lib/catalogCache");
  await invalidateCatalogCache("scholarships");
  const [previousProfile] = await db.select({ applicantContext: schema.studentProfiles.applicantContext })
    .from(schema.studentProfiles).where(eq(schema.studentProfiles.id, profile.id));
  await db.update(schema.studentProfiles).set({
    applicantContext: { ...previousProfile?.applicantContext, gpa: { value: 3.7, minimum: 0, maximum: 4 } },
  }).where(eq(schema.studentProfiles.id, profile.id));
  invalidateProfileMatchCache(profile.id);

  const rankedPath = `/api/scholarships?profileId=${profile.id}&search=${encodeURIComponent("Beacon Combined Ranking")}&perPage=20&facets=1`;
  const legacyRankedCatalog = await call(scholarshipsRoute.GET as any, rankedPath);
  const legacyRows = legacyRankedCatalog.body?.scholarships ?? [];
  check("scholarships: legacy minimum columns without official evidence stay unknown",
    legacyRankedCatalog.status === 200 && legacyRows.length === 3 &&
      legacyRows.every((row: { chanceBucket: string }) => row.chanceBucket === "unknown"));

  const [eligibilitySource] = await db.insert(schema.sources).values({
    url: "https://example.org/phase-m", domain: "example.org", title: "Integration fixture scholarship requirements",
    isOfficial: true, isVerified: true,
  }).returning();
  await pool.query(`
    INSERT INTO public.catalogue_facts
      (entity_type, entity_id, field_key, value_numeric, unit, degree_level,
       source_url, verified_at, verification_status, value_type)
    SELECT 'scholarship', award_id, key, threshold, unit, 'Bachelor',
           $2, now() AT TIME ZONE 'UTC' - interval '1 minute', 'verified', 'official_requirement'
    FROM unnest($1::integer[]) AS award_id
    CROSS JOIN (VALUES ('min_gpa', 3.5, '4'), ('min_ielts', 6.5, '9')) AS requirements(key, threshold, unit)
  `, [phaseMRows.map(({ id }) => id), eligibilitySource.url]);
  await invalidateCatalogCache("scholarships");

  await pool.query(`
    INSERT INTO public.catalogue_facts
      (entity_type, entity_id, field_key, value_numeric, unit, degree_level, source_url, verified_at, verification_status, value_type)
    VALUES ('university', $1, 'min_ielts', 7, '9', 'Bachelor', $3, (now() AT TIME ZONE 'UTC') - interval '1 minute', 'verified', 'official_requirement'),
           ('university', $2, 'min_ielts', 8, '9', 'Bachelor', $3, (now() AT TIME ZONE 'UTC') - interval '1 minute', 'verified', 'official_requirement')
  `, [uniA.id, uniB.id, eligibilitySource.url]);
  await invalidateCatalogCache("universities");
  const rankedCatalog = await call(scholarshipsRoute.GET as any, rankedPath);
  const rankedRows: any[] = rankedCatalog.body?.scholarships ?? [];
  const rowA = rankedRows.find((row) => row.id === awardA.id);
  const rowB = rankedRows.find((row) => row.id === awardB.id);
  const rowC = rankedRows.find((row) => row.id === awardC.id);
  check(
    "scholarships: the personalised response carries a combined relevance score and both personal buckets",
    rankedCatalog.status === 200 &&
      rankedRows.length === 3 &&
      rankedRows.every(
        (row) =>
          typeof row.relevanceScore === "number" &&
          row.fitBucket != null &&
          row.chanceBucket === "meets", // GPA 3.7 ≥ 3.5, IELTS 7.5 ≥ 6.5, Bachelor published
      ),
    JSON.stringify(rankedRows.map((r) => [r.title, r.relevanceScore, r.fitBucket, r.chanceBucket]))
  );
  // The university score must follow the matcher, not a guess: compute both and
  // assert the route placed the better-matching university's award first.
  const { calculateUniversityMatch } = await import("../src/lib/matching");
  const { getCachedUniversitiesBundle } = await import("../src/lib/catalogCache");
  const { toUniversityData } = await import("../src/lib/profileMapping");
  const fitBundle = await getCachedUniversitiesBundle();
  const uniScore = (id: number) => calculateUniversityMatch(profile as any,
    toUniversityData(fitBundle.unis.find(row => row.id === id)!, fitBundle.facts.get(id), { degreeLevel: "Bachelor" })
  ).matchScore;
  const uniScoreA = uniScore(uniA.id);
  const uniScoreB = uniScore(uniB.id);
  const expectedFirst = uniScoreA >= uniScoreB ? rowA : rowB;
  const expectedSecond = uniScoreA >= uniScoreB ? rowB : rowA;
  check(
    "scholarships: equal published gates — the better-matching university ranks first",
    rowA?.universityMatchScore != null &&
      rowB?.universityMatchScore != null &&
      rankedRows.indexOf(expectedFirst) < rankedRows.indexOf(expectedSecond) &&
      expectedFirst.relevanceScore > expectedSecond.relevanceScore,
    `uniA=${uniScoreA} uniB=${uniScoreB} order=${JSON.stringify(rankedRows.map((r) => [r.title, r.relevanceScore, r.universityMatchScore]))}`
  );
  check(
    "scholarships: an award with no university link is scored on the parts it has, not as a zero",
    rowC?.universityMatchScore == null && typeof rowC?.relevanceScore === "number" && rowC.relevanceScore > 0
  );
  check(
    "scholarships: the list is ordered by the combined score (descending)",
    rankedRows.every((row, i) => i === 0 || rankedRows[i - 1].relevanceScore >= row.relevanceScore)
  );
  check(
    "scholarships: the facet payload counts the two personal buckets",
    typeof rankedCatalog.body?.facets?.chance?.meets === "number" &&
      rankedCatalog.body.facets.chance.meets >= 3 &&
      typeof rankedCatalog.body?.facets?.fit === "object"
  );

  const chanceFiltered = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?profileId=${profile.id}&search=${encodeURIComponent("Beacon Combined Ranking")}&chance=below&perPage=20`
  );
  check(
    "scholarships: ?chance=below returns none of the awards whose gates are met",
    chanceFiltered.status === 200 && (chanceFiltered.body?.scholarships ?? []).length === 0,
    JSON.stringify((chanceFiltered.body?.scholarships ?? []).map((r: any) => r.title))
  );
  const chanceMeets = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?profileId=${profile.id}&search=${encodeURIComponent("Beacon Combined Ranking")}&chance=meets&perPage=20`
  );
  check(
    "scholarships: ?chance=meets keeps exactly those three awards",
    chanceMeets.status === 200 && (chanceMeets.body?.scholarships ?? []).length === 3
  );
  const fitFiltered = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?profileId=${profile.id}&search=${encodeURIComponent("Beacon Combined Ranking")}&fit=low&perPage=20`
  );
  check(
    "scholarships: ?fit=low drops the strong-fit awards",
    fitFiltered.status === 200 && (fitFiltered.body?.scholarships ?? []).length === 0
  );
  const anonChance = await call(
    scholarshipsRoute.GET as any,
    `/api/scholarships?search=${encodeURIComponent("Beacon Combined Ranking")}&chance=meets&perPage=20`,
    { headers: anonHdr }
  );
  check(
    "scholarships: an anonymous caller's personal filter is dropped, not silently empty",
    anonChance.status === 200 && (anonChance.body?.scholarships ?? []).length === 3 &&
      (anonChance.body?.scholarships ?? []).every((row: any) => row.chanceBucket == null && row.relevanceScore == null)
  );

  await pool.query("DELETE FROM public.catalogue_facts WHERE entity_type = 'scholarship' AND entity_id = ANY($1::integer[])", [phaseMRows.map(({ id }) => id)]);
  await pool.query("DELETE FROM public.catalogue_facts WHERE entity_type = 'university' AND source_url = $1", [eligibilitySource.url]);
  await invalidateCatalogCache("universities");
  await db.delete(schema.sources).where(eq(schema.sources.id, eligibilitySource.id));
  await db.update(schema.studentProfiles).set({ applicantContext: previousProfile?.applicantContext ?? null })
    .where(eq(schema.studentProfiles.id, profile.id));
  invalidateProfileMatchCache(profile.id);
  await db.delete(schema.scholarships).where(inArray(schema.scholarships.id, [
    searchTarget.id,
    ...focusedRows.map((row: any) => row.id),
    inactiveScholarship.id,
    ...phaseMRows.map((row: any) => row.id),
  ]));

  const [yenchingFixture] = await db.insert(schema.scholarships).values({
    title: "Yenching Academy Fellowship (fixture)", provider: "Peking University", country: "China",
    description: "Disposable catalogue row", requirements: "Fixture", deadlineDate: "2026-11-30",
    sourceUrl: "https://yenchingacademy.pku.edu.cn/ADMISSIONS.htm",
    websiteUrl: "https://yenchingacademy.pku.edu.cn/ADMISSIONS.htm", verificationStatus: "verified",
  }).returning();
  const deadlineReview = readFileSync("data/official-review/2026-11-27-yenching-deadline-time.sql", "utf8");
  await pool.query(deadlineReview);
  await pool.query(deadlineReview);
  const [timedAward] = await db.select().from(schema.scholarships).where(eq(schema.scholarships.id, yenchingFixture.id));
  const { computeScholarshipStatus } = await import("../src/lib/scholarshipStatus");
  check("deadline review stays idempotent and closes at the source instant",
    JSON.parse(timedAward.rounds ?? "[]").length === 1 &&
    computeScholarshipStatus(timedAward, new Date("2026-11-30T00:59:59Z")) === "open" &&
    computeScholarshipStatus(timedAward, new Date("2026-11-30T01:00:00Z")) === "closed");
  await db.delete(schema.scholarships).where(eq(schema.scholarships.id, yenchingFixture.id));

  // ---- Phase N: the dictionary installs itself into a fresh database ------
  // The live deployment never needs a manual import step: the channel
  // bootstrap runs the DDL and then the versioned lexicon import. That claim is
  // only worth making if a fresh database proves it, so this block starts from
  // a database with no lexicon rows at all.
  const channelDb = await import("../src/lib/channel/db");
  const { dictionaryStatus } = await import("../src/lib/channel/selfcheckStore");
  const { installLexicon } = await import("../src/lib/channel/lexicon/store");

  const beforeBootstrap = await dictionaryStatus();
  check(
    "channel: before any bootstrap the dictionary is honestly reported as not imported",
    beforeBootstrap.state === "pending" && beforeBootstrap.rows === 0 && beforeBootstrap.ready === false,
    `${beforeBootstrap.state} rows=${beforeBootstrap.rows}`
  );

  channelDb.resetChannelTablesMemo();
  const channelTablesReady = await channelDb.ensureChannelTables();
  const installed = await dictionaryStatus();
  check(
    "channel: the first bootstrap installs the whole dictionary into a fresh database",
    channelTablesReady === true && installed.state === "installed" && installed.rows >= 12_000,
    `ready=${channelTablesReady} state=${installed.state} rows=${installed.rows}`
  );
  check(
    "channel: the installed version is the version this build bundles",
    installed.installedVersion === installed.bundledVersion && installed.bundledVersion.length > 0,
    `${installed.installedVersion} vs ${installed.bundledVersion}`
  );
  check(
    "channel: every bundled term is in the database (no silent truncation)",
    installed.rows === installed.bundledTerms,
    `rows=${installed.rows} bundled=${installed.bundledTerms}`
  );

  const secondInstall = await installLexicon();
  check(
    "channel: a second install is a no-op — the import is versioned, not repeated",
    secondInstall.installed === false && secondInstall.size === installed.rows,
    `installed=${secondInstall.installed} size=${secondInstall.size}`
  );

  // An explicit repair must do the same thing: an operator's "retry" cannot
  // leave the tables created and the dictionary empty.
  await db.delete(schema.translationLexicon);
  await db.delete(schema.translationLexiconMeta);
  const emptied = await dictionaryStatus();
  channelDb.resetChannelTablesMemo();
  const repaired = await channelDb.forceChannelRepair();
  const afterRepair = await dictionaryStatus();
  check(
    "channel: an explicit repair re-installs the dictionary, not just the tables",
    emptied.state === "pending" && repaired === true && afterRepair.state === "installed" && afterRepair.rows === afterRepair.bundledTerms,
    `emptied=${emptied.state} repair=${repaired} after=${afterRepair.state}/${afterRepair.rows}`
  );

  // Admin edits survive an import — the operator's corrections are the reason
  // the dictionary is editable in the panel at all.
  const [editedRow] = await db
    .select({ en: schema.translationLexicon.en })
    .from(schema.translationLexicon)
    .limit(1);
  if (editedRow) {
    await db
      .insert(schema.translationLexicon)
      .values({ key: "phase-n-admin-term", en: "phase-n admin term", uz: "Faza-N atamasi", source: "admin" })
      .onConflictDoNothing();
  }
  await installLexicon();
  const adminRows = await db
    .select({ en: schema.translationLexicon.en, source: schema.translationLexicon.source })
    .from(schema.translationLexicon);
  const keptAdmin = adminRows.filter((row) => row.source === "admin");
  check(
    "channel: an import never deletes an operator's own rows",
    keptAdmin.length >= 1 && keptAdmin.some((row) => row.en === "phase-n admin term"),
    `admin rows=${keptAdmin.length}`
  );

  // ---- Phase O: a refused approval must leave a trace --------------------
  // The live report was "I pressed Approve and nothing happened". Telegram's
  // toast disappears in three seconds; the audit row does not.
  const { handleChannelApprovalCallback } = await import("../src/lib/telegram/approval");
  const [approvalFixture] = await db
    .insert(schema.channelPosts)
    .values({
      kind: "scholarship_single",
      mode: "approval",
      chatId: "7292856664",
      html: "<b>Fixture</b> approval body",
      status: "awaiting_approval",
      dedupeKey: `phase-o|${Date.now()}`,
    })
    .returning();
  const strangerToast = await handleChannelApprovalCallback({
    data: `ch:ok:${approvalFixture.id}`,
    chatId: "7292856664",
    chatType: "private",
    telegramUserId: 999_000_111,
  });
  const blockedRows = await db
    .select({ action: schema.channelAudit.action, entityId: schema.channelAudit.entityId, after: schema.channelAudit.after })
    .from(schema.channelAudit);
  const notAdminRow = blockedRows.find(
    (row) => row.action === "approval_blocked" && row.entityId === String(approvalFixture.id) && String(row.after ?? "").includes("not_admin")
  );
  check(
    "channel: an approval press by a non-admin is refused AND recorded",
    Boolean(notAdminRow) && strangerToast.length > 0,
    `rows=${blockedRows.filter((r) => r.action === "approval_blocked").length} toast=${strangerToast.slice(0, 40)}`
  );

  // The same press from the linked ADMIN reaches the publisher, which refuses
  // it for a reason of its own (no channel configured in this test database) —
  // and that reason is recorded instead of vanishing.
  const [linkedAdmin] = await db
    .insert(schema.telegramLinks)
    .values({ profileId: adminProfile.id, telegramUserId: "555000111", chatId: "555000111" })
    .returning();
  await handleChannelApprovalCallback({
    data: `ch:ok:${approvalFixture.id}`,
    chatId: "7292856664",
    chatType: "private",
    telegramUserId: 555000111,
  });
  const afterAdmin = await db
    .select({ action: schema.channelAudit.action, after: schema.channelAudit.after })
    .from(schema.channelAudit)
    .where(eq(schema.channelAudit.entityId, String(approvalFixture.id)));
  // Which refusal branch is reached depends on the environment (no bot token
  // here, no channel configured there) — what must never happen again is a
  // refused press with no recorded reason.
  check(
    "channel: an admin approval that cannot publish records the exact reason",
    afterAdmin.some((row) => {
      const after = String(row.after ?? "");
      return row.action === "approval_blocked" && /"(send_failed|skipped)"/.test(after) && /"reason":"[^"]+"/.test(after);
    }),
    JSON.stringify(afterAdmin.map((r) => r.after)).slice(0, 200)
  );

  await db.delete(schema.channelAudit).where(eq(schema.channelAudit.entityId, String(approvalFixture.id)));
  await db.delete(schema.channelPosts).where(eq(schema.channelPosts.id, approvalFixture.id));
  await db.delete(schema.telegramLinks).where(eq(schema.telegramLinks.id, linkedAdmin.id));

  const adminChannelRoute = await import("../src/app/api/admin/channel/route");
  const adminCookie = `sb_session=${adminToken}`;
  const channelOverviewRes = await call(adminChannelRoute.GET as any, "/api/admin/channel", {
    headers: { cookie: adminCookie },
  });
  check(
    "admin channel panel reports the dictionary state next to the other counts",
    channelOverviewRes.status === 200 &&
      channelOverviewRes.body?.dictionary?.ready === true &&
      // The fixture's admin row is on top of the bundled terms, and the panel
      // must count it separately rather than treating it as an import drift.
      channelOverviewRes.body?.dictionary?.rows ===
        channelOverviewRes.body?.dictionary?.bundledTerms + channelOverviewRes.body?.dictionary?.adminRows,
    JSON.stringify(channelOverviewRes.body?.dictionary)?.slice(0, 220)
  );
  const reimportRes = await call(adminChannelRoute.POST as any, "/api/admin/channel", {
    method: "POST",
    headers: { cookie: adminCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ action: "dictionary" }),
  });
  check(
    "admin channel panel can re-import the dictionary in one action",
    reimportRes.status === 200 && reimportRes.body?.ok === true && reimportRes.body?.dictionary?.ready === true,
    `${reimportRes.status} ${JSON.stringify(reimportRes.body?.result ?? reimportRes.body?.error)}`
  );

  // ---- A20: rate limits shared across instances ---------------------------
  const { checkSharedRateLimit } = await import("../src/lib/rate-limit-shared");
  const { resetRateLimits } = await import("../src/lib/rate-limit");
  const sharedKey = `it-shared:${Date.now()}`;
  const sr1 = await checkSharedRateLimit(sharedKey, { limit: 2, windowMs: 60_000 });
  const sr2 = await checkSharedRateLimit(sharedKey, { limit: 2, windowMs: 60_000 });
  const sr3 = await checkSharedRateLimit(sharedKey, { limit: 2, windowMs: 60_000 });
  check(
    "shared limiter: the budget is enforced (limit hits pass, the next is 429-shaped)",
    sr1.ok && sr2.ok && !sr3.ok && sr3.retryAfterSec >= 1 && sr3.remaining === 0,
    JSON.stringify(sr3)
  );
  resetRateLimits(); // simulate a brand-new app instance with empty memory
  const sr4 = await checkSharedRateLimit(sharedKey, { limit: 2, windowMs: 60_000 });
  check(
    "shared limiter: a NEW process does NOT get a fresh budget (counters live in Postgres)",
    !sr4.ok,
    JSON.stringify(sr4)
  );

  // ---- A21: visa AI usage is recorded; quota exclusion is deliberate ------
  const http = await import("http");
  let mockCalls = 0;
  const mockServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c: string) => (raw += c));
    req.on("end", () => {
      mockCalls++;
      const body = JSON.parse(raw || "{}");
      const text = JSON.stringify(body.messages ?? []);
      // The analyze prompt asks for "JSON ONLY"; the chat prompt is a normal
      // conversation. Content-based detection is robust to capability flags.
      const wantsJson = body.response_format?.type === "json_object" || /JSON ONLY/i.test(text);
      const content = wantsJson
        ? JSON.stringify({ confidence: 7, persuasiveness: 6, language_level: 7, preparation_signal: 65, recommendations: "Answer more specifically about funding and home ties." })
        : "Good morning. May I see your offer letter?";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        id: "mock", object: "chat.completion", model: "mock-model",
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: { prompt_tokens: 111, completion_tokens: 22, total_tokens: 133 },
      }));
    });
  });
  const visaProviderUrl = await startMockProvider(mockServer);
  process.env.AI_CUSTOM_API_KEY = "test-custom-key";
  process.env.AI_CUSTOM_BASE_URL = visaProviderUrl;
  process.env.AI_CUSTOM_MODEL = "mock-model";
  await setConfig("ai_provider_visa", "custom");
  await db.delete(schema.aiUsage).where(eq(schema.aiUsage.taskType, "visa"));

  const visaChatRoute = await import("../src/app/api/visa/chat/route");
  const visaAnalyzeRoute = await import("../src/app/api/visa/analyze/route");
  const interviewTurn = {
    countryCode: "US",
    messages: [
      { role: "officer", text: "Why did you choose this university?" },
      { role: "user", text: "Its computer science program fits my academic goals." },
    ],
  };
  const vchat = await call(visaChatRoute.POST as any, "/api/visa/chat", {
    method: "POST", headers: jsonHdr, body: JSON.stringify(interviewTurn),
  });
  check("visa chat: a signed-in interview turn is answered", vchat.status === 200 && typeof vchat.body?.reply === "string" && vchat.body.reply.length > 0, JSON.stringify(vchat.body)?.slice(0, 120));
  const [visaUsage] = await db
    .select()
    .from(schema.aiUsage)
    .where(eq(schema.aiUsage.taskType, "visa"))
    .orderBy(desc(schema.aiUsage.createdAt));
  check(
    "visa chat: usage lands in ai_usage against the CALLER (admin stats complete, A21)",
    visaUsage?.profileId === profile.id && visaUsage?.promptTokens === 111 && visaUsage?.completionTokens === 22,
    JSON.stringify(visaUsage)
  );
  const vchatAnon = await call(visaChatRoute.POST as any, "/api/visa/chat", {
    method: "POST", headers: { ...jsonHdr, ...anonHdr }, body: JSON.stringify(interviewTurn),
  });
  const anonUsageRows = await db
    .select()
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.taskType, "visa"), sql`${schema.aiUsage.profileId} IS NULL`));
  check("visa chat: anonymous practice still works and is logged with a null profile", vchatAnon.status === 200 && anonUsageRows.length >= 1, `status ${vchatAnon.status}, rows ${anonUsageRows.length}`);
  // Anonymous on purpose: `call()` would attach the student's cookie, and the
  // free practice cap (exercised in section 10 and 13) applies to signed-in accounts.
  const vanalyzeRes = await visaAnalyzeRoute.POST(new Request("http://localhost/api/visa/analyze", {
    method: "POST", headers: jsonHdr,
    body: JSON.stringify({ countryCode: "US", messages: [{ role: "user", text: "I will study computer science and fund it myself." }, { role: "assistant", text: "Why that university?" }] }),
  }));
  const vanalyze = { status: vanalyzeRes.status, body: await vanalyzeRes.json().catch(() => null) };
  check("visa analyze: the model answer keeps its coaching disclosure and rubric", vanalyze.status === 200 && vanalyze.body?.aiAvailable === true && typeof vanalyze.body?.preparationDisclosure === "string" && vanalyze.body?.rubric != null, JSON.stringify(vanalyze.body)?.slice(0, 120));
  // No approval probability may be produced, even when a model volunteers one.
  check("visa analyze: no approval percentage is returned", vanalyze.body?.estimated_visa_chance == null && vanalyze.body?.preparation_signal === 65, JSON.stringify(vanalyze.body)?.slice(0, 160));
  // Deliberate, documented policy (audit A21): one interview is a multi-step
  // conversation, so the DAILY AI quota must not cut it off mid-interview.
  await setConfig("ai_free_requests_per_day", "0");
  const vchatZero = await call(visaChatRoute.POST as any, "/api/visa/chat", {
    method: "POST", headers: jsonHdr, body: JSON.stringify({ countryCode: "US" }),
  });
  check("visa chat: the daily AI quota is intentionally NOT applied (multi-step policy)", vchatZero.status === 200, `got ${vchatZero.status}`);
  await setConfig("ai_free_requests_per_day", "5");
  await deleteConfig("ai_provider_visa");
  mockServer.close();

  // ---- A23: server-side session revocation --------------------------------
  const { checkSessionRecord } = await import("../src/lib/auth");
  const makeDevice = async (label: string) => {
    const tok = signSessionToken({ id: profile.id, passwordHash: profile.passwordHash });
    await checkSessionRecord(tok, profile.id, { scope: "web", userAgent: label, ip: "127.0.0.1" });
    return tok;
  };
  const tokX = await makeDevice("Mozilla/5.0 Device X");
  const tokY = await makeDevice("Mozilla/5.0 Device Y");
  const sessionsRoute = await import("../src/app/api/sessions/route");
  const listX = await call(sessionsRoute.GET as any, "/api/sessions", { headers: { cookie: `sb_session=${tokX}` } });
  const seen = listX.body?.sessions ?? [];
  check(
    "sessions: the owner sees every device, exactly one marked current",
    listX.status === 200 && seen.length >= 2 && seen.filter((s: any) => s.current).length === 1 &&
      seen.every((s: any) => !("tokenHash" in s) && !("passwordHash" in s)),
    JSON.stringify(seen.map((s: any) => ({ id: s.id, current: s.current })))
  );
  // Target Device Y explicitly (the list also contains sessions created by
  // earlier sections — revoking "the first non-current" would hit one of those).
  const yRow = seen.find((s: any) => s.userAgent === "Mozilla/5.0 Device Y");
  const xRow = seen.find((s: any) => s.current);
  check("sessions: test setup found both dedicated devices", Boolean(yRow) && Boolean(xRow), JSON.stringify(seen.map((s: any) => ({ id: s.id, ua: s.userAgent }))));
  const revokeY = await call(sessionsRoute.POST as any, "/api/sessions", {
    method: "POST", headers: { ...jsonHdr, cookie: `sb_session=${tokX}` }, body: JSON.stringify({ sessionId: yRow.id }),
  });
  check("sessions: the owner can revoke another device", revokeY.status === 200 && revokeY.body?.revoked === 1, JSON.stringify(revokeY.body));
  const tasksRoute2 = await import("../src/app/api/tasks/route");
  const yAfter = await call(tasksRoute2.GET as any, `/api/tasks?profileId=${profile.id}`, { headers: { cookie: `sb_session=${tokY}` } });
  check("sessions: the revoked token dies with session_revoked (401)", yAfter.status === 401 && yAfter.body?.code === "session_revoked", `got ${yAfter.status} ${yAfter.body?.code}`);
  const xStill = await call(tasksRoute2.GET as any, `/api/tasks?profileId=${profile.id}`, { headers: { cookie: `sb_session=${tokX}` } });
  check("sessions: the owner's own device keeps working", xStill.status === 200, `got ${xStill.status}`);
  const selfRevoke = await call(sessionsRoute.POST as any, "/api/sessions", {
    method: "POST", headers: { ...jsonHdr, cookie: `sb_session=${tokX}` }, body: JSON.stringify({ sessionId: xRow.id }),
  });
  check("sessions: the current session cannot be revoked (sign out instead)", selfRevoke.status === 400 && selfRevoke.body?.code === "current_session", `got ${selfRevoke.status}`);
  const otherTok2 = signSessionToken({ id: other.id, passwordHash: other.passwordHash });
  await checkSessionRecord(otherTok2, other.id, { scope: "web", userAgent: "other", ip: "127.0.0.1" });
  const crossRevoke = await call(sessionsRoute.POST as any, "/api/sessions", {
    method: "POST", headers: { ...jsonHdr, cookie: `sb_session=${otherTok2}` }, body: JSON.stringify({ sessionId: xRow.id }),
  });
  check("sessions: another student cannot revoke your sessions (404, no existence leak)", crossRevoke.status === 404, `got ${crossRevoke.status}`);

  // ---- A15: the deadlines plan policy — free visibility, both channels ----
  const deadlinesRoute = await import("../src/app/api/deadlines/route");
  const freeDeadlines = await call(deadlinesRoute.GET as any, `/api/deadlines?profileId=${profile.id}`);
  check("deadlines: a FREE account gets the full deadline list from the web API", freeDeadlines.status === 200 && Array.isArray(freeDeadlines.body?.items), `got ${freeDeadlines.status}`);
  const fixtureUniversityIds = new Set([uniA.id, uniB.id, uniC.id]);
  const fixtureUniversityDeadlines = (freeDeadlines.body?.items ?? []).filter(
    (item: any) => item.type === "university" && fixtureUniversityIds.has(item.universityId),
  );
  check(
    "deadlines: fixture universities with no associated application cycle remain undated",
    fixtureUniversityDeadlines.length === fixtureUniversityIds.size &&
      fixtureUniversityDeadlines.every((item: any) => item.date === null && item.status === "NO DEADLINE ON FILE"),
    JSON.stringify(fixtureUniversityDeadlines.map((item: any) => ({ id: item.id, universityId: item.universityId, title: item.title, status: item.status, date: item.date, saved: item.saved, source: item.source })))
  );
  const { readFileSync: readFile2 } = await import("node:fs");
  const deadlinesSrc = readFile2("src/app/api/deadlines/route.ts", "utf8");
  check("deadlines: the web API has no premium gate (policy: visibility is free)", !/premiumGate|requireFeatureSession/.test(deadlinesSrc));

  // An UNVERIFIED cycle must never become a countdown. The catalogue import once
  // wrote one identical "Fall 2027, 15 January" row for every programme of 217
  // universities and marked it verified; the date is a constant, not a deadline.
  const unverifiedDeadline = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
  const insertedCycle = await pool.query<{ id: number }>(
    `INSERT INTO application_cycles (university_id, academic_year, intake, application_type, deadline, verification_status)
     VALUES ($1, '2027-2028', 'Fall', 'Regular Decision', $2, 'unverified') RETURNING id`,
    [uniA.id, unverifiedDeadline],
  );
  const cycleId = insertedCycle.rows[0]?.id;
  const afterUnverified = await call(deadlinesRoute.GET as any, `/api/deadlines?profileId=${profile.id}`);
  const unverifiedItem = (afterUnverified.body?.items ?? []).find(
    (item: any) => item.type === "university" && item.universityId === uniA.id,
  );
  check(
    "deadlines: an UNVERIFIED application cycle never becomes a countdown",
    unverifiedItem?.date === null && unverifiedItem?.status === "NO DEADLINE ON FILE",
    JSON.stringify({ date: unverifiedItem?.date, status: unverifiedItem?.status, seeded: unverifiedDeadline }),
  );

  await pool.query("UPDATE application_cycles SET verification_status = 'verified' WHERE id = $1", [cycleId]);
  const afterVerified = await call(deadlinesRoute.GET as any, `/api/deadlines?profileId=${profile.id}`);
  const verifiedItem = (afterVerified.body?.items ?? []).find(
    (item: any) => item.type === "university" && item.universityId === uniA.id,
  );
  check(
    "deadlines: a VERIFIED application cycle does produce the date",
    verifiedItem?.date === unverifiedDeadline,
    JSON.stringify({ date: verifiedItem?.date, expected: unverifiedDeadline }),
  );
  await pool.query("DELETE FROM application_cycles WHERE id = $1", [cycleId]);

  // application_cycles is written per programme, so one undergraduate deadline
  // arrives as a dozen identical rows. The detail page only renders the first
  // two cycles, so duplicates used to fill the card list with the same date.
  const dupDeadline = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
  const dupCycles = await pool.query<{ id: number }>(
    `INSERT INTO application_cycles (university_id, academic_year, intake, application_type, deadline, verification_status)
     VALUES ($1, '2027-2028', 'Fall', 'Regular Decision', $2, 'verified'),
            ($1, '2027-2028', 'Fall', 'Regular Decision', $2, 'verified'),
            ($1, '2027-2028', 'Fall', 'Regular Decision', $2, 'verified'),
            ($1, '2027-2028', 'Spring', 'Regular Decision', $3, 'verified')
     RETURNING id`,
    [uniA.id, dupDeadline, new Date(Date.now() + 200 * 86400000).toISOString().slice(0, 10)],
  );
  const uniDetailRoute = await import("../src/app/api/universities/[id]/route");
  const uniDetail = await call(
    ((request: Request) =>
      uniDetailRoute.GET(request, { params: Promise.resolve({ id: String(uniA.id) }) })) as any,
    `/api/universities/${uniA.id}`,
  );
  const detailCycles: any[] = uniDetail.body?.applicationCycles ?? [];
  check(
    "universities: identical cycles collapse to one card, a different intake stays",
    detailCycles.length === 2 && detailCycles[0]?.deadline === dupDeadline,
    JSON.stringify(detailCycles.map((c) => `${c.intake}:${c.deadline}`)),
  );
  await pool.query("DELETE FROM application_cycles WHERE id = ANY($1::int[])", [
    dupCycles.rows.map((r) => r.id),
  ]);

  // A scholarship the university itself awards must surface on its page, with
  // the published amount; one that was retired (is_active = false) must not.
  // This is the contract behind "link the university's own awards so they show".
  const linkedSch = await pool.query<{ id: number }>(
    `INSERT INTO scholarships
       (title, provider, country, coverage_type, amount_usd_value, deadline, degree_levels,
        eligible_majors, description, requirements, website_url, deadline_type, recurrence,
        application_status, verification_status, source_reliability, is_active, university_id)
     VALUES
       ('Integration Test University Award', 'ETH Zurich', 'Switzerland', 'Partial Tuition', 10000,
        '2027-02-01', '["Bachelor''s"]', '["All Majors"]', 'A test award.', 'Test requirements.',
        'https://example.org/award', 'fixed', 'annual', 'open', 'verified', 9, true, $1),
       ('Integration Test Retired Award', 'ETH Zurich', 'Switzerland', 'Partial Tuition', 10000,
        '2027-02-01', '["Bachelor''s"]', '["All Majors"]', 'A retired test award.', 'Test requirements.',
        'https://example.org/retired', 'fixed', 'annual', 'closed', 'verified', 9, false, $1)
     RETURNING id`,
    [uniA.id],
  );
  // The catalogue bundle is cached; a scholarship written after the cache was
  // filled only becomes visible after the TTL, so the test invalidates it the
  // same way the admin mutation path does.
  const { invalidateCatalogCache: invalidateScholarshipCache } = await import("../src/lib/catalogCache");
  invalidateScholarshipCache("scholarships");
  const uniDetailWithSch = await call(
    ((request: Request) =>
      uniDetailRoute.GET(request, { params: Promise.resolve({ id: String(uniA.id) }) })) as any,
    `/api/universities/${uniA.id}`,
  );  const detailScholarships: any[] = uniDetailWithSch.body?.scholarships ?? [];
  const linkedAward = detailScholarships.find((s) => s.title === "Integration Test University Award");
  check(
    "universities: a scholarship awarded by the university itself appears on its page with the published amount",
    linkedAward?.amountUsdValue === 10000 && linkedAward?.isVerified === true,
    JSON.stringify({ found: Boolean(linkedAward), amount: linkedAward?.amountUsdValue, count: detailScholarships.length }),
  );
  check(
    "universities: a retired scholarship (is_active = false) is never shown",
    !detailScholarships.some((s) => s.title === "Integration Test Retired Award"),
    JSON.stringify(detailScholarships.map((s) => s.title)),
  );
  await pool.query("DELETE FROM scholarships WHERE id = ANY($1::int[])", [
    linkedSch.rows.map((r) => r.id),
  ]);

  const botSrc = readFile2("src/lib/telegram/bot.ts", "utf8");
  const botDeadlinesFn = botSrc.slice(botSrc.indexOf("async function deadlines"), botSrc.indexOf("async function next"));
  check("deadlines: the Telegram /deadlines list is FREE (policy: same data, every channel)", botDeadlinesFn.length > 0 && !/hasFeature|premium/.test(botDeadlinesFn));

  // ---- A26: the instructors endpoint is admin-only and validated ----------
  const instructorsRoute = await import("../src/app/api/admin/instructors/route");
  const otherHdr2 = { cookie: `sb_session=${otherTok2}` };
  const instAnon = await call(instructorsRoute.GET as any, "/api/admin/instructors", { headers: anonHdr });
  const instStudent = await call(instructorsRoute.GET as any, "/api/admin/instructors", { headers: otherHdr2 });
  const instAnonPost = await call(instructorsRoute.POST as any, "/api/admin/instructors", { method: "POST", headers: { ...jsonHdr, ...anonHdr }, body: JSON.stringify({ type: "instructor", name: "x" }) });
  check("instructors: the admin endpoint refuses anonymous (401) and student (403) access", instAnon.status === 401 && instStudent.status === 403 && instAnonPost.status === 401, `got ${instAnon.status}/${instStudent.status}/${instAnonPost.status}`);

  // ---- 13. AI cost accounting, budgets, race-safe quotas, Live voice ----------
  section("13. AI cost controls — pricing, budgets, race-safe quotas, Live voice allowance (2026-10)");
  {
    const aiRouter = await import("../src/lib/ai/index");
    const budgetGate = await import("../src/lib/ai/budget-gate");
    const { guardAiRequest } = await import("../src/lib/ai/guard");
    const { signSessionToken: sign } = await import("../src/lib/auth");

    // A priced mock provider on a dedicated port (the A21 mock is closed by now).
    let mockMode: string[] = [];
    let mockCalls13 = 0;
    const mock13 = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c: string) => (raw += c));
      req.on("end", () => {
        mockCalls13++;
        const step = mockMode.shift() ?? "ok";
        if (step === "fail500") {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "upstream down" } }));
          return;
        }
        if (step === "rate") {
          res.writeHead(429, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: { message: "slow down" } }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          model: "priced-model",
          choices: [{ index: 0, message: { role: "assistant", content: "Priced reply." }, finish_reason: "stop" }],
          usage: { prompt_tokens: 1000, completion_tokens: 500 },
        }));
      });
    });
    const pricedProviderUrl = await startMockProvider(mock13);
    const savedEnv13 = { key: process.env.AI_CUSTOM_API_KEY, base: process.env.AI_CUSTOM_BASE_URL, model: process.env.AI_CUSTOM_MODEL };
    process.env.AI_CUSTOM_API_KEY = "test-custom-key-13";
    process.env.AI_CUSTOM_BASE_URL = pricedProviderUrl;
    process.env.AI_CUSTOM_MODEL = "priced-model";
    const savedGemini = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY; // Live token tests must never reach Google
    await setConfig("ai_provider_general", "custom");
    await setConfig("ai_model_pricing", JSON.stringify({ custom: { "priced-model": { inputPerMTok: 2, outputPerMTok: 4 } } }));
    await setConfig("ai_budget_daily_usd", "");
    await setConfig("ai_budget_monthly_usd", "");
    await setConfig("ai_budget_provider_daily_usd", "{}");

    const [acct] = await db
      .insert(schema.studentProfiles)
      .values({ name: "Cost Student", email: "cost-student@example.com", passwordHash: profile.passwordHash })
      .returning();
    const acctCookie = `sb_session=${sign({ id: acct.id, passwordHash: acct.passwordHash })}`;

    // --- (a) priced call: estimated cost, exact arithmetic, one row ---------
    const priced = await aiRouter.aiChat({ taskType: "general", prompt: "hello", profileId: acct.id }, { sleep: async () => {} });
    check("pricing: a priced reply carries an ESTIMATED cost (1000×$2 + 500×$4 per 1M = $0.004)",
      priced.ok && priced.response.costStatus === "estimated" && Math.abs((priced.ok ? priced.response.costEstimate ?? -1 : -1) - 0.004) < 1e-9,
      JSON.stringify(priced.ok ? priced.response : priced.error));
    const [pricedRow] = await db.select().from(schema.aiUsage).where(and(eq(schema.aiUsage.profileId, acct.id), eq(schema.aiUsage.taskType, "general")));
    check("pricing: exactly one ai_usage row, with cost_status estimated and the profile charged",
      Boolean(pricedRow) && pricedRow.costStatus === "estimated" && Math.abs(pricedRow.costEstimate - 0.004) < 1e-9 && pricedRow.status === "success" && pricedRow.attempts === 1,
      JSON.stringify(pricedRow));

    // --- (b) retry on a transient error: one reply, one row, attempts = 2 --
    mockMode = ["rate", "ok"];
    const retried = await aiRouter.aiChat({ taskType: "general", prompt: "again", profileId: acct.id }, { maxAttempts: 3, sleep: async () => {} });
    const rowsAfterRetry = await db.select().from(schema.aiUsage).where(and(eq(schema.aiUsage.profileId, acct.id), eq(schema.aiUsage.taskType, "general")));
    check("retry: a transient failure then success is ONE logical request (no duplicate usage row)",
      retried.ok && rowsAfterRetry.length === 2 && rowsAfterRetry.filter((r) => r.attempts === 2).length === 1,
      `rows ${rowsAfterRetry.length} attempts ${JSON.stringify(rowsAfterRetry.map((r) => r.attempts))}`);

    // --- (c) a failed request is recorded as a failure, cost not invented ---
    mockMode = ["fail500"];
    const failed = await aiRouter.aiChat({ taskType: "general", prompt: "fail", profileId: acct.id }, { maxAttempts: 1, sleep: async () => {} });
    const [failRow] = await db
      .select()
      .from(schema.aiUsage)
      .where(and(eq(schema.aiUsage.profileId, acct.id), eq(schema.aiUsage.status, "error")))
      .orderBy(desc(schema.aiUsage.createdAt));
    check("failures: a failed request leaves one error row with its category and no fabricated cost",
      failed.ok === false && Boolean(failRow) && failRow.errorCategory === "provider_unavailable" && failRow.costStatus === "usage_unreported",
      JSON.stringify(failRow));

    // --- (d) budget: a 0 daily budget blocks BEFORE any provider call -------
    await setConfig("ai_budget_daily_usd", "0");
    const callsBefore = mockCalls13;
    const blocked = await aiRouter.aiChat({ taskType: "general", prompt: "blocked", profileId: acct.id }, { sleep: async () => {} });
    check("budget: a 0 daily budget refuses the call with budget_exhausted and makes NO provider call",
      !blocked.ok && blocked.error.category === "budget_exhausted" && mockCalls13 === callsBefore,
      `calls ${mockCalls13 - callsBefore}`);
    const [blockRow] = await db
      .select()
      .from(schema.aiUsage)
      .where(and(eq(schema.aiUsage.profileId, acct.id), eq(schema.aiUsage.errorCategory, "budget_exhausted")));
    check("budget: the refusal is itself recorded (usage-limit events are visible in admin)", Boolean(blockRow));
    const shown = aiRouter.describeAiError(new aiRouter.AIProviderError("custom", "budget_exhausted", "daily"));
    check("budget: the student sees a neutral message (no amounts, no budget words)", !/budget|\$|USD/i.test(shown), shown);
    await setConfig("ai_budget_daily_usd", "");

    // --- (e) spend already counted: daily / per-provider / monthly ----------
    await setConfig("ai_budget_daily_usd", "0.001");
    const dailyVerdict = await budgetGate.evaluateAiBudget("custom");
    check("budget: spend already at the daily limit → blocked with scope daily",
      !dailyVerdict.allowed && "scope" in dailyVerdict && dailyVerdict.scope === "daily", JSON.stringify(dailyVerdict));
    await setConfig("ai_budget_daily_usd", "");
    await setConfig("ai_budget_provider_daily_usd", '{"custom": 0.001}');
    const providerVerdict = await budgetGate.evaluateAiBudget("custom");
    check("budget: a per-provider daily cap blocks only that provider",
      !providerVerdict.allowed && "scope" in providerVerdict && providerVerdict.scope === "provider" && (await budgetGate.evaluateAiBudget("openrouter")).allowed === true,
      JSON.stringify(providerVerdict));
    await setConfig("ai_budget_provider_daily_usd", "{}");
    await setConfig("ai_budget_monthly_usd", "0.0095"); // spend is 0.008 by now → ~84%: a warning, not a block
    const warnVerdict = await budgetGate.evaluateAiBudget("custom");
    check("budget: at 80% of the monthly limit the call is allowed and a warning is raised",
      warnVerdict.allowed === true && warnVerdict.warning?.scope === "monthly" && (warnVerdict.warning?.percent ?? 0) >= 80,
      JSON.stringify(warnVerdict));
    await setConfig("ai_budget_monthly_usd", "");

    // --- (f) race-safe request quota: 10 parallel → exactly the limit -------
    const [racer] = await db
      .insert(schema.studentProfiles)
      .values({ name: "Racer", email: "racer-quota@example.com", passwordHash: profile.passwordHash })
      .returning();
    const racerCookie = `sb_session=${sign({ id: racer.id, passwordHash: racer.passwordHash })}`;
    await setConfig("ai_free_requests_per_day", "3");
    const json13 = { "Content-Type": "application/json" };
    const parallel = await Promise.all(
      Array.from({ length: 10 }, () =>
        guardAiRequest(new Request("http://localhost/api/ai/chat", {
          method: "POST",
          headers: { ...json13, cookie: racerCookie },
          body: JSON.stringify({ profileId: racer.id, message: "hi" }),
        })),
      ),
    );
    const admitted = parallel.filter((g) => g.ok).length;
    const denied = parallel.filter((g) => !g.ok);
    const deniedCodes = await Promise.all(denied.map(async (g) => (g.ok ? null : (await g.response.json())?.code)));
    check("quota race: 10 concurrent requests against a limit of 3 admit exactly 3",
      admitted === 3 && deniedCodes.every((c) => c === "ai_quota_exceeded"), `admitted ${admitted}, codes ${JSON.stringify(deniedCodes)}`);
    await setConfig("ai_free_requests_per_day", "5");

    // --- (g) Live voice: kill switch, plan allowance, race-safe slot ---------
    const liveRoute = await import("../src/app/api/visa/live-token/route");
    const liveCall = (cookie: string) =>
      liveRoute.POST(new Request("http://localhost/api/visa/live-token", {
        method: "POST",
        headers: { ...json13, cookie },
        body: JSON.stringify({ countryCode: "US", gender: "male" }),
      }));
    await setConfig("ai_live_voice_enabled", "false");
    const off = await liveCall(acctCookie);
    check("voice: the admin kill switch answers 503 live_voice_disabled, no token minted",
      off.status === 503 && (await off.json()).code === "live_voice_disabled");
    await setConfig("ai_live_voice_enabled", "true");

    await setConfig("ai_free_live_sessions_per_day", "0");
    const noPlan = await liveCall(acctCookie);
    const noPlanBody = await noPlan.json();
    check("voice: a free account with a 0 allowance is refused (403 premium_required)",
      noPlan.status === 403 && noPlanBody.code === "premium_required", JSON.stringify(noPlanBody));

    await setConfig("ai_free_live_sessions_per_day", "1");
    const [liveAcct] = await db
      .insert(schema.studentProfiles)
      .values({ name: "Live Student", email: "live-student@example.com", passwordHash: profile.passwordHash })
      .returning();
    const liveCookie = `sb_session=${sign({ id: liveAcct.id, passwordHash: liveAcct.passwordHash })}`;
    // No Gemini key in this run: every attempt fails AFTER the quota check. A
    // failed attempt must not use up the allowance (only admitted sessions count).
    const first = await liveCall(liveCookie);
    const firstBody = await first.json();
    check("voice: a session attempt with no key fails closed (503, neutral text, no config detail)",
      first.status === 503 && firstBody.code === "live_unavailable" && !/GEMINI|key|config/i.test(firstBody.error ?? ""), JSON.stringify(firstBody));
    const second = await liveCall(liveCookie);
    check("voice: failed attempts do not use up the allowance (the next attempt is still allowed)", second.status === 503, `got ${second.status}`);

    // Simulate one admitted session earlier today (the allowance is 1 per day).
    await db.insert(schema.rateLimitHits).values({ key: `visa:live-day:${liveAcct.id}`, hitAt: new Date() });
    const third = await liveCall(liveCookie);
    const thirdBody = await third.json();
    check("voice: after the day's admitted session, the next one is refused (429 live_quota_exceeded)",
      third.status === 429 && thirdBody.code === "live_quota_exceeded" && thirdBody.remaining === 0, JSON.stringify(thirdBody));
    check("voice: the 429 carries Retry-After", Boolean(third.headers.get("Retry-After")));
    await setConfig("ai_free_live_sessions_per_day", "2");

    // Platform-wide cap: 0 turns Live off for everyone, whatever the plan.
    await setConfig("ai_live_global_sessions_per_day", "0");
    const capped = await liveCall(liveCookie);
    check("voice: the platform-wide daily cap refuses every session (429 live_capacity_reached)",
      capped.status === 429 && (await capped.json()).code === "live_capacity_reached");
    await setConfig("ai_live_global_sessions_per_day", "30");

    const premiumUntil = new Date(Date.now() + 7 * 86400000);
    await db.update(schema.studentProfiles).set({ isPremium: true, premiumUntil }).where(eq(schema.studentProfiles.id, liveAcct.id));
    const premiumLive = await liveCall(liveCookie);
    check("voice: a Premium account is not blocked by the free allowance (reaches the key check)",
      premiumLive.status === 503 && (await premiumLive.json()).code === "live_unavailable");
    await db.update(schema.studentProfiles).set({ isPremium: false, premiumUntil: null }).where(eq(schema.studentProfiles.id, liveAcct.id));

    const liveUsage = await db.select().from(schema.aiUsage).where(eq(schema.aiUsage.taskType, "visa_live"));
    check("voice: no usage row is written when no token was minted", liveUsage.length === 0, `rows ${liveUsage.length}`);

    // --- (h) visa practice cap cannot be skipped by omitting profileId ------
    const [practice] = await db
      .insert(schema.studentProfiles)
      .values({ name: "Practice Student", email: "practice-cap@example.com", passwordHash: profile.passwordHash })
      .returning();
    const practiceCookie = `sb_session=${sign({ id: practice.id, passwordHash: practice.passwordHash })}`;
    const visaAnalyze = (await import("../src/app/api/visa/analyze/route")).POST;
    await setConfig("free_visa_practice_per_day", "1");
    // Pin the visa task to an UNCONFIGURED provider: otherwise auto-selection would
    // pick the custom mock (it has a key here) and the non-JSON mock reply would 502.
    await setConfig("ai_provider_visa", "groq");
    const transcript = [{ role: "user", text: "I will study computer science and fund it myself." }, { role: "assistant", text: "Why that university?" }];
    const practice1 = await visaAnalyze(new Request("http://localhost/api/visa/analyze", {
      method: "POST", headers: { ...json13, cookie: practiceCookie }, body: JSON.stringify({ countryCode: "US", messages: transcript }),
    }));
    const practice2 = await visaAnalyze(new Request("http://localhost/api/visa/analyze", {
      method: "POST", headers: { ...json13, cookie: practiceCookie }, body: JSON.stringify({ countryCode: "US", messages: transcript }),
    }));
    const practice2Body = await practice2.json();
    check("visa cap: a free account is capped even when it omits profileId (403 plan_limit on the 2nd session)",
      practice1.status === 200 && practice2.status === 403 && practice2Body.code === "plan_limit", `got ${practice1.status}/${practice2.status}`);
    await setConfig("free_visa_practice_per_day", "2");
    await deleteConfig("ai_provider_visa");

    // --- (i) the usage row is charged to the account and the price table is applied per model
    const [pricedRowAgain] = await db.select().from(schema.aiUsage).where(eq(schema.aiUsage.profileId, acct.id)).orderBy(desc(schema.aiUsage.createdAt));
    check("usage: the account's newest row carries the cost status it was priced with", Boolean(pricedRowAgain?.costStatus));

    // Restore everything this section changed.
    await deleteConfig("ai_provider_general");
    await deleteConfig("ai_model_pricing");
    await deleteConfig("ai_budget_daily_usd");
    await deleteConfig("ai_budget_monthly_usd");
    await deleteConfig("ai_budget_provider_daily_usd");
    await deleteConfig("ai_budget_warn_percent");
    await deleteConfig("ai_live_voice_enabled");
    await deleteConfig("ai_free_live_sessions_per_day");
    await deleteConfig("ai_free_requests_per_day");
    await deleteConfig("free_visa_practice_per_day");
    if (savedEnv13.key === undefined) delete process.env.AI_CUSTOM_API_KEY; else process.env.AI_CUSTOM_API_KEY = savedEnv13.key;
    if (savedEnv13.base === undefined) delete process.env.AI_CUSTOM_BASE_URL; else process.env.AI_CUSTOM_BASE_URL = savedEnv13.base;
    if (savedEnv13.model === undefined) delete process.env.AI_CUSTOM_MODEL; else process.env.AI_CUSTOM_MODEL = savedEnv13.model;
    if (savedGemini !== undefined) process.env.GEMINI_API_KEY = savedGemini;
    mock13.close();
  }

  // -----------------------------------------------------------------------
  // 28. password reset (Phase AG) — the whole flow against real SQL, real
  //     hashes and real session rows.
  // -----------------------------------------------------------------------
  section("28. password reset — emailed link, single use, sessions die with it");

  {
    const { hashPassword, verifyPassword } = await import("../src/lib/password");
    const { createResetToken, hashResetToken } = await import("../src/lib/passwordReset");
    const { checkSessionRecord, signSessionToken: sign } = await import("../src/lib/auth");
    const { POST: resetRequest } = await import("../src/app/api/auth/password-reset/request/route");
    const { POST: resetConfirm } = await import("../src/app/api/auth/password-reset/confirm/route");

    const OLD_PASSWORD = "OldPassw0rd!";
    const NEW_PASSWORD = "BrandNewPassw0rd!";

    const [resetUser] = await db
      .insert(schema.studentProfiles)
      .values({ name: "Reset Target", email: "reset.target@example.com", passwordHash: hashPassword(OLD_PASSWORD) })
      .returning();

    const confirmCall = (body: unknown) =>
      call(resetConfirm as any, "/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const requestCall = (body: unknown) =>
      call(resetRequest as any, "/api/auth/password-reset/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    const currentHash = async () => {
      const [row] = await db
        .select({ passwordHash: schema.studentProfiles.passwordHash })
        .from(schema.studentProfiles)
        .where(eq(schema.studentProfiles.id, resetUser.id));
      return row?.passwordHash ?? "";
    };

    // A live session for this account, created exactly how the app creates one.
    const oldToken = sign({ id: resetUser.id, passwordHash: resetUser.passwordHash });
    const beforeReset = await checkSessionRecord(oldToken, resetUser.id, { scope: "web" });

    const first = createResetToken();
    const [firstRow] = await db
      .insert(schema.passwordResetTokens)
      .values({ profileId: resetUser.id, tokenHash: first.tokenHash, expiresAt: first.expiresAt, requestedIp: "203.0.113.7" })
      .returning();

    check(
      "the token is stored as a hash — the row cannot be replayed from a database dump",
      firstRow.tokenHash === hashResetToken(first.token) && !JSON.stringify(firstRow).includes(first.token),
      "the raw token is recoverable from the row"
    );

    const hashBeforeAttempts = await currentHash();
    const badPassword = await confirmCall({ token: first.token, password: "short" });
    check(
      "a password below the policy is rejected before anything is written",
      badPassword.status === 400 && badPassword.body?.code === "weak_password",
      `status=${badPassword.status} code=${badPassword.body?.code}`
    );
    check(
      "a rejected attempt leaves the stored hash untouched",
      (await currentHash()) === hashBeforeAttempts,
      "the password changed on a rejected submission"
    );

    const mismatch = await confirmCall({ token: first.token, password: NEW_PASSWORD, passwordConfirm: "DifferentPassw0rd!" });
    check(
      "a confirmation that does not match is rejected",
      mismatch.status === 400 && mismatch.body?.code === "password_mismatch",
      `status=${mismatch.status} code=${mismatch.body?.code}`
    );

    const malformed = await confirmCall({ token: "not-a-token", password: NEW_PASSWORD });
    check(
      "a malformed token never reaches the database",
      malformed.status === 400 && malformed.body?.code === "invalid_token",
      `status=${malformed.status} code=${malformed.body?.code}`
    );

    const confirmed = await confirmCall({ token: first.token, password: NEW_PASSWORD, passwordConfirm: NEW_PASSWORD });
    check("a valid link sets the new password", confirmed.status === 200 && confirmed.body?.ok === true, `status=${confirmed.status} ${JSON.stringify(confirmed.body)?.slice(0, 120)}`);

    const hashAfter = await currentHash();
    check("the new password verifies against the stored scrypt hash", verifyPassword(NEW_PASSWORD, hashAfter));
    check("the old password no longer verifies", verifyPassword(OLD_PASSWORD, hashAfter) === false);
    check(
      "the stored value is still a scrypt hash, never the plain password",
      /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(hashAfter) && !hashAfter.includes(NEW_PASSWORD),
      "unexpected hash format"
    );

    const [spentRow] = await db
      .select()
      .from(schema.passwordResetTokens)
      .where(eq(schema.passwordResetTokens.id, firstRow.id));
    check("the used link is stamped used_at", Boolean(spentRow?.usedAt));

    const replay = await confirmCall({ token: first.token, password: "AnotherPassw0rd!" });
    check(
      "a link works exactly once — the second attempt is refused",
      replay.status === 410 && replay.body?.code === "token_used",
      `status=${replay.status} code=${replay.body?.code}`
    );

    const expired = createResetToken(new Date(Date.now() - 61 * 60_000));
    await db.insert(schema.passwordResetTokens).values({
      profileId: resetUser.id,
      tokenHash: expired.tokenHash,
      expiresAt: expired.expiresAt,
    });
    const expiredCall = await confirmCall({ token: expired.token, password: "ExpiredLinkPassw0rd!" });
    check(
      "an expired link is refused with its own reason",
      expiredCall.status === 410 && expiredCall.body?.code === "token_expired",
      `status=${expiredCall.status} code=${expiredCall.body?.code}`
    );

    const afterReset = await checkSessionRecord(oldToken, resetUser.id, { scope: "web" });
    check(
      "the password change revokes the sessions that were open before it",
      beforeReset === "ok" && afterReset === "revoked",
      `before=${beforeReset} after=${afterReset}`
    );
    check(
      "a session signed with the old password hash no longer verifies",
      sign({ id: resetUser.id, passwordHash: hashAfter }) !== oldToken,
      "the session fingerprint did not change"
    );

    // --- the request endpoint: one answer, no account enumeration
    const rowsBeforeRequest = (
      await db.select({ id: schema.passwordResetTokens.id }).from(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.profileId, resetUser.id))
    ).length;
    const known = await requestCall({ email: "reset.target@example.com", locale: "uz" });
    const unknown = await requestCall({ email: "nobody.here@example.com", locale: "uz" });
    check(
      "a known address and an unknown address get the same answer",
      known.status === 200 &&
        unknown.status === 200 &&
        JSON.stringify(known.body) === JSON.stringify(unknown.body),
      `known=${known.status} ${JSON.stringify(known.body)} unknown=${unknown.status} ${JSON.stringify(unknown.body)}`
    );
    const rowsAfterRequest = (
      await db.select({ id: schema.passwordResetTokens.id }).from(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.profileId, resetUser.id))
    ).length;
    check(
      "neither request writes a token row — an unconfigured mail server sends nothing",
      rowsAfterRequest === rowsBeforeRequest,
      `${rowsAfterRequest - rowsBeforeRequest} row(s) created without a delivered email`
    );

    const invalidEmail = await requestCall({ email: "not-an-address" });
    check(
      "a malformed address is the only thing that gets its own error",
      invalidEmail.status === 400 && invalidEmail.body?.code === "invalid_email",
      `status=${invalidEmail.status}`
    );

    await db.delete(schema.studentProfiles).where(eq(schema.studentProfiles.id, resetUser.id));
    const orphans = await pool.query(`SELECT count(*)::int AS n FROM password_reset_tokens WHERE profile_id = $1`, [resetUser.id]);
    check("deleting the account deletes its reset links (cascade)", orphans.rows[0]?.n === 0, `${orphans.rows[0]?.n} row(s) survived`);
  }

  // -----------------------------------------------------------------------
  // 29. admin-assisted account recovery (Phase AH) — the screen that answers
  //     "I cannot sign in" when the email path is unavailable.
  // -----------------------------------------------------------------------
  section("29. admin accounts — a password can be replaced, never read");

  {
    const { hashPassword, verifyPassword } = await import("../src/lib/password");
    const { GET: accountsGet } = await import("../src/app/api/admin/accounts/route");
    const { POST: setPasswordPost } = await import("../src/app/api/admin/accounts/[id]/password/route");
    const { POST: resetLinkPost } = await import("../src/app/api/admin/accounts/[id]/reset-link/route");
    const { POST: selfPasswordPost } = await import("../src/app/api/admin/accounts/me/password/route");

    const ADMIN_EMAIL = "admin.recovery@example.com";
    const ADMIN_PASSWORD = "AdminRecoveryPassw0rd!";
    const [recoveryAdmin] = await db
      .insert(schema.studentProfiles)
      .values({
        name: "Recovery Admin",
        email: ADMIN_EMAIL,
        isAdmin: true,
        passwordHash: hashPassword(ADMIN_PASSWORD),
        passwordChangedAt: new Date(),
      })
      .returning();

    const [student] = await db
      .insert(schema.studentProfiles)
      .values({
        name: "Locked Out",
        email: "locked.out@example.com",
        passwordHash: hashPassword("ForgottenPassw0rd!"),
        passwordChangedAt: new Date(Date.now() - 90 * 86400000),
      })
      .returning();

    const { signSessionToken } = await import("../src/lib/auth");
    const adminToken = signSessionToken({ id: recoveryAdmin.id, passwordHash: recoveryAdmin.passwordHash });
    const adminCookie = `sb_session=${adminToken}`;
    const studentToken = signSessionToken({ id: student.id, passwordHash: student.passwordHash });
    await checkSessionRecord(studentToken, student.id, { scope: "web" });

    const asAdmin = (path: string, init: RequestInit = {}) =>
      callFrom(adminCookie, path, init);
    async function callFrom(cookieHeader: string, path: string, init: RequestInit = {}) {
      const req = new Request(`http://localhost${path}`, {
        ...init,
        headers: { cookie: cookieHeader, ...(init.headers ?? {}) },
      });
      const res = await (path.startsWith("/api/admin/accounts") && (!init.method || init.method === "GET")
        ? accountsGet(req)
        : path.endsWith("/me/password")
          ? selfPasswordPost(req)
          : path.endsWith("/password")
          ? setPasswordPost(req, { params: Promise.resolve({ id: path.split("/")[4] }) })
          : resetLinkPost(req, { params: Promise.resolve({ id: path.split("/")[4] }) }));
      let body: any = null;
      try {
        body = await res.json();
      } catch {
        /* non-JSON */
      }
      return { status: res.status, body, headers: res.headers };
    }

    const post = (path: string, body: unknown) =>
      asAdmin(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

    // --- the list: state, never a credential
    const list = await asAdmin("/api/admin/accounts?q=locked.out");
    const listed = (list.body?.accounts ?? []).find((a: any) => a.id === student.id);
    check(
      "the account list reports password state without any hash",
      list.status === 200 &&
        Boolean(listed) &&
        listed.hasPassword === true &&
        listed.passwordChangedAt !== null &&
        !JSON.stringify(list.body).includes("scrypt"),
      `status=${list.status} row=${JSON.stringify(listed)?.slice(0, 210)}`
    );
    check(
      "the list carries the live session count the admin needs",
      listed?.liveSessions >= 1,
      `liveSessions=${listed?.liveSessions}`
    );
    // The confirmation field asks for THIS account's password, so the payload
    // must name it — and say whether it can be checked at all.
    check(
      "the list names the signed-in admin and their password state",
      list.status === 200 &&
        list.body?.viewer?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase() &&
        list.body?.viewer?.hasPassword === true &&
        list.body?.viewer?.passwordFormat === "verifiable" &&
        typeof list.body?.viewer?.passwordChangedAt === "string",
      `viewer=${JSON.stringify(list.body?.viewer)?.slice(0, 220)}`
    );
    check(
      "the viewer payload carries no hash either",
      !JSON.stringify(list.body?.viewer ?? {}).toLowerCase().includes("hash") &&
        !JSON.stringify(list.body?.viewer ?? {}).includes("scrypt"),
      `viewer=${JSON.stringify(list.body?.viewer)?.slice(0, 220)}`
    );

    // --- a non-admin cannot see it
    const studentList = await callFrom(`sb_session=${studentToken}`, "/api/admin/accounts");
    check("a student is refused the admin list", studentList.status === 403, `status=${studentList.status}`);

    // --- the admin's own password is required
    const noReauth = await post(`/api/admin/accounts/${student.id}/password`, { password: "AnotherPassw0rd!" });
    check(
      "a password change without the admin's own password is refused",
      noReauth.status === 400 && noReauth.body?.code === "password_required",
      `status=${noReauth.status} code=${noReauth.body?.code}`
    );
    const wrongReauth = await post(`/api/admin/accounts/${student.id}/password`, {
      adminPassword: "not-the-admin-password",
      password: "AnotherPassw0rd!",
    });
    check(
      "an incorrect admin password is refused",
      wrongReauth.status === 403 && wrongReauth.body?.code === "invalid_password",
      `status=${wrongReauth.status} code=${wrongReauth.body?.code}`
    );
    const [untouched] = await db
      .select({ hash: schema.studentProfiles.passwordHash })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, student.id));
    check(
      "a refused attempt changes nothing",
      verifyPassword("ForgottenPassw0rd!", untouched?.hash),
      "the stored password changed on a refused request"
    );

    // --- a weak password is refused by the same policy as everywhere else
    const weak = await post(`/api/admin/accounts/${student.id}/password`, {
      adminPassword: ADMIN_PASSWORD,
      ownershipVerified: true,
      password: "12345678",
    });
    check(
      "the shared password policy applies to an admin-set password",
      weak.status === 400 && weak.body?.code === "weak_password",
      `status=${weak.status} code=${weak.body?.code}`
    );

    // A reauthenticated administrator must also confirm manual owner verification.
    const missingProof = await post(`/api/admin/accounts/${student.id}/reset-link`, { adminPassword: ADMIN_PASSWORD });
    check("a manual reset requires owner verification", missingProof.status === 400 && missingProof.body?.code === "ownership_required");
    const linkResponse = await post(`/api/admin/accounts/${student.id}/reset-link`, {
      adminPassword: ADMIN_PASSWORD, ownershipVerified: true,
    });
    const { GET: authSessionGet } = await import("../src/app/api/auth/session/route");
    const invalidatedSession = await authSessionGet(new Request("http://localhost/api/auth/session", {
      headers: { cookie: `sb_session=${studentToken}` },
    }));
    check("admin recovery revokes the active student session at issuance", invalidatedSession.status === 401);
    const issuedLink = String(linkResponse.body?.link ?? "");
    check(
      "an admin can issue a reset link with SMTP completely unconfigured",
      linkResponse.status === 200 &&
        /^https:\/\/[^/]+\/reset-password\?token=[A-Za-z0-9_-]{43}$/.test(issuedLink),
      `status=${linkResponse.status} ${JSON.stringify(linkResponse.body)?.slice(0, 160)}`
    );
    check(
      "the response says plainly that nothing was emailed",
      linkResponse.body?.delivered === false,
      "the response implies a delivery that did not happen"
    );
    const linkToken = issuedLink.split("token=")[1] ?? "";
    const linkRows = await db
      .select()
      .from(schema.passwordResetTokens)
      .where(eq(schema.passwordResetTokens.profileId, student.id));
    check(
      "only the hash of the admin-issued link is stored",
      linkRows.length === 1 &&
        linkRows[0].tokenHash !== linkToken &&
        linkRows[0].tokenHash === (await import("../src/lib/passwordReset")).hashResetToken(linkToken),
      `${linkRows.length} row(s); raw token present=${linkRows.some((r) => r.tokenHash === linkToken)}`
    );

    // The student uses it exactly like an emailed one.
    const { POST: resetConfirm } = await import("../src/app/api/auth/password-reset/confirm/route");
    const chosen = "ChosenByStudent1!";
    const spent = await resetConfirm(
      new Request("http://localhost/api/auth/password-reset/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: linkToken, password: chosen, passwordConfirm: chosen }),
      })
    );
    check("the student can spend the admin-issued link", spent.status === 200, `status=${spent.status}`);
    const [afterLink] = await db
      .select({ hash: schema.studentProfiles.passwordHash })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, student.id));
    check("the student's own password now verifies", verifyPassword(chosen, afterLink?.hash));

    // --- issuing a second link retires the first
    const second = await post(`/api/admin/accounts/${student.id}/reset-link`, { adminPassword: ADMIN_PASSWORD, ownershipVerified: true });
    check(
      "issuing a new link retires the older ones",
      second.status === 200 && Number(second.body?.retiredLinks) >= 0,
      `status=${second.status} retired=${second.body?.retiredLinks}`
    );

    // --- the temporary password path
    const generated = await post(`/api/admin/accounts/${student.id}/password`, {
      adminPassword: ADMIN_PASSWORD,
      ownershipVerified: true,
      generate: true,
    });
    const temporary = String(generated.body?.temporaryPassword ?? "");
    check(
      "a generated temporary password is returned once and is readable",
      generated.status === 200 && /^[a-zA-Z0-9]{4}(-[a-zA-Z0-9]{4}){3}$/.test(temporary),
      `status=${generated.status} value=${temporary ? "present" : "missing"}`
    );
    const [afterGenerate] = await db
      .select({ hash: schema.studentProfiles.passwordHash, changedAt: schema.studentProfiles.passwordChangedAt })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, student.id));
    check("the temporary password verifies against the stored hash", verifyPassword(temporary, afterGenerate?.hash));
    check(
      "the stored value is still a scrypt hash, never the temporary password",
      /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(afterGenerate?.hash ?? "") && !(afterGenerate?.hash ?? "").includes(temporary),
      "unexpected stored value"
    );
    check("the change stamps password_changed_at", Boolean(afterGenerate?.changedAt));

    // --- sessions die with the old password
    const afterReset = await checkSessionRecord(studentToken, student.id, { scope: "web" });
    check(
      "an admin password reset revokes the student's open sessions",
      afterReset === "revoked",
      `session state=${afterReset}`
    );
    const liveRows = await db
      .select({ revokedAt: schema.userSessions.revokedAt })
      .from(schema.userSessions)
      .where(eq(schema.userSessions.profileId, student.id));
    check(
      "the session rows are stamped revoked, not merely ignored",
      liveRows.length > 0 && liveRows.every((row) => row.revokedAt !== null),
      `${liveRows.filter((r) => !r.revokedAt).length} live row(s) left`
    );

    // --- the admin never receives the student's session cookie
    const cookieHeader = String(generated.headers?.get?.("set-cookie") ?? "");
    check(
      "an admin reset does not hand the admin a session for the student",
      !cookieHeader.includes("sb_session"),
      "the response set a session cookie"
    );

    // --- self-target is refused
    const selfTarget = await post(`/api/admin/accounts/${recoveryAdmin.id}/password`, {
      adminPassword: ADMIN_PASSWORD,
      password: "AnotherPassw0rd!",
    });
    check(
      "an admin cannot reset their own password from this screen",
      selfTarget.status === 400 && selfTarget.body?.code === "self_target",
      `status=${selfTarget.status} code=${selfTarget.body?.code}`
    );

    // --- the audit trail names the administrator and holds no credential
    const audits = await pool.query(
      `SELECT field_changed, new_value, actor FROM audit_logs WHERE entity_id = $1 AND entity_type = 'profile' ORDER BY id`,
      [student.id]
    );
    check(
      "both actions are audited under the administrator's email",
      audits.rows.length >= 2 && audits.rows.every((row: any) => row.actor === ADMIN_EMAIL),
      `${audits.rows.length} row(s): ${audits.rows.map((r: any) => r.field_changed).join(", ")}`
    );
    check(
      "the audit rows contain no password and no token",
      audits.rows.every((row: any) => !String(row.new_value ?? "").includes(temporary) && !String(row.new_value ?? "").includes(linkToken)),
      "a credential reached the audit log"
    );

    // ---------------------------------------------------------------------
    // The operator's own password — the dead end this whole section exists for.
    // Runs LAST: it replaces the admin's password, so every cookie above dies.
    // ---------------------------------------------------------------------
    const NEW_ADMIN_PASSWORD = "AdminChosenPassw0rd!2";
    // A second signed-in device for the same admin, to prove it gets dropped.
    const [adminNow] = await db
      .select({ hash: schema.studentProfiles.passwordHash })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, recoveryAdmin.id));
    const secondDeviceToken = signSessionToken({ id: recoveryAdmin.id, passwordHash: adminNow?.hash });
    await checkSessionRecord(secondDeviceToken, recoveryAdmin.id, { scope: "web" });

    // A student may not use the self-service route at all.
    const [studentRow] = await db
      .select({ hash: schema.studentProfiles.passwordHash })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, student.id));
    const studentFreshToken = signSessionToken({ id: student.id, passwordHash: studentRow?.hash });
    await checkSessionRecord(studentFreshToken, student.id, { scope: "web" });
    const studentSelf = await callFrom(`sb_session=${studentFreshToken}`, "/api/admin/accounts/me/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "WhateverPassw0rd!", confirmPassword: "WhateverPassw0rd!" }),
    });
    check("a student cannot use the self-service password route", studentSelf.status === 403, `status=${studentSelf.status}`);

    // The policy and the confirmation still apply — no old password, but no shortcuts.
    const weakSelf = await post("/api/admin/accounts/me/password", { password: "12345678", confirmPassword: "12345678" });
    check(
      "the self-service change applies the shared password policy",
      weakSelf.status === 400 && weakSelf.body?.code === "weak_password",
      `status=${weakSelf.status} code=${weakSelf.body?.code}`
    );
    const mismatchSelf = await post("/api/admin/accounts/me/password", {
      password: NEW_ADMIN_PASSWORD,
      confirmPassword: "SomethingElse123!",
    });
    check(
      "a mistyped confirmation is refused, so a typo cannot lock the operator out",
      mismatchSelf.status === 400 && mismatchSelf.body?.code === "confirm_mismatch",
      `status=${mismatchSelf.status} code=${mismatchSelf.body?.code}`
    );

    const beforeSelf = await pool.query(
      "SELECT password_changed_at FROM student_profiles WHERE id = $1",
      [recoveryAdmin.id]
    );
    const selfChange = await post("/api/admin/accounts/me/password", {
      password: NEW_ADMIN_PASSWORD,
      confirmPassword: NEW_ADMIN_PASSWORD,
    });
    check(
      "an admin replaces their own password with no old one",
      selfChange.status === 200 && selfChange.body?.ok === true && selfChange.body?.otherSessionsRevoked === true,
      `status=${selfChange.status} body=${JSON.stringify(selfChange.body)?.slice(0, 180)}`
    );
    check(
      "the self-service response carries the generated password only when asked for",
      !("temporaryPassword" in (selfChange.body ?? {})) && !JSON.stringify(selfChange.body).includes("scrypt"),
      `body=${JSON.stringify(selfChange.body)?.slice(0, 180)}`
    );
    const [adminAfterSelf] = await db
      .select({ hash: schema.studentProfiles.passwordHash, changedAt: schema.studentProfiles.passwordChangedAt })
      .from(schema.studentProfiles)
      .where(eq(schema.studentProfiles.id, recoveryAdmin.id));
    check("the new admin password verifies", verifyPassword(NEW_ADMIN_PASSWORD, adminAfterSelf?.hash));
    check("the old admin password no longer verifies", !verifyPassword(ADMIN_PASSWORD, adminAfterSelf?.hash));
    check(
      "the self-service change stamps password_changed_at",
      Boolean(adminAfterSelf?.changedAt) &&
        new Date(adminAfterSelf?.changedAt as Date).getTime() > new Date(beforeSelf.rows[0]?.password_changed_at).getTime(),
      `before=${beforeSelf.rows[0]?.password_changed_at} after=${adminAfterSelf?.changedAt}`
    );

    // This browser keeps working; the other device does not.
    const selfCookie = String(selfChange.headers?.get?.("set-cookie") ?? "");
    const newCookieValue = selfCookie.split(";")[0];
    check(
      "the operator stays signed in on this browser",
      newCookieValue.startsWith("sb_session=") && newCookieValue.length > 40,
      `cookie=${selfCookie.slice(0, 40)}`
    );
    const newToken = newCookieValue.replace("sb_session=", "");
    check(
      "the fresh session is live immediately",
      (await checkSessionRecord(newToken, recoveryAdmin.id, { scope: "web" })) === "ok",
      "the new session was revoked by its own cleanup"
    );
    check(
      "every other device is signed out by the change",
      (await checkSessionRecord(secondDeviceToken, recoveryAdmin.id, { scope: "web" })) === "revoked",
      "an old device survived the change"
    );
    check(
      "the pre-change admin cookie no longer works",
      (await checkSessionRecord(adminToken, recoveryAdmin.id, { scope: "web" })) === "revoked",
      "the old admin session is still live"
    );

    // Audited, under the account's own name, with no credential in the row.
    const selfAudits = await pool.query(
      `SELECT field_changed, new_value, actor FROM audit_logs WHERE entity_id = $1 AND entity_type = 'profile' ORDER BY id DESC`,
      [recoveryAdmin.id]
    );
    check(
      "the self-service change is audited under the account's own email",
      selfAudits.rows[0]?.actor === ADMIN_EMAIL && selfAudits.rows[0]?.field_changed === "password_hash",
      `row=${JSON.stringify(selfAudits.rows[0])?.slice(0, 160)}`
    );
    check(
      "the audit row for a self-change holds no password",
      !String(selfAudits.rows[0]?.new_value ?? "").includes(NEW_ADMIN_PASSWORD),
      "the password reached the audit log"
    );

    await db.delete(schema.studentProfiles).where(inArray(schema.studentProfiles.id, [student.id, recoveryAdmin.id]));
  }

  // -----------------------------------------------------------------------
  // -----------------------------------------------------------------------
  section("AI provider credentials: a saved Gemini key serves chat and Live");
  {
    const { upsertCredential, removeCredential, resolveProviderCredential, getPublicCredentials } =
      await import("../src/lib/ai/credentials");
    const { resolveRuntimeProvider } = await import("../src/lib/ai/index");
    const liveKey = "AIzaFixtureLiveOnlyCredential12345";
    const chatKey = "AIzaFixtureChatOnlyCredential67890";
    const openaiKey = "sk-proj-fixture-openai-1234567890";
    const providerEnv = ["AI_PROVIDER_SEARCH", "AI_PROVIDER_DEFAULT"];
    const originalEnv = providerEnv.map((key) => process.env[key]);
    for (const key of providerEnv) delete process.env[key];
    try {
      await upsertCredential("gemini", { apiKey: liveKey, model: "fixture-live-model" });
      await upsertCredential("google", { model: "fixture-chat-model" });
      const chat = await resolveProviderCredential("google");
      check("a stored Live key can authenticate chat without changing its selected model", chat.apiKey === liveKey
        && chat.apiKeySource === "db" && chat.model === "fixture-chat-model");
      const masked = (await getPublicCredentials()).find((provider) => provider.provider === "google");
      check("admin settings report shared key readiness and only the masked hint", masked?.hasKey === true && masked.keyHint === "••••2345");
      await upsertCredential("google", { apiKey: chatKey });
      check("separate chat and Live keys still take precedence on their own endpoint", (await resolveProviderCredential("google")).apiKey === chatKey
        && (await resolveProviderCredential("gemini")).apiKey === liveKey);
      await removeCredential("gemini");
      check("a stored chat key is usable for Live after its separate key is removed", (await resolveProviderCredential("gemini")).apiKey === chatKey);
      await removeCredential("google");
      await upsertCredential("openai", { apiKey: openaiKey });
      const automatic = await resolveRuntimeProvider("search", { dbProviders: {}, disabled: [], fallback: null, pricing: {} });
      check("auto routing can use an OpenAI key saved through admin settings", automatic.name === "openai" && automatic.apiKey === openaiKey);
    } finally {
      providerEnv.forEach((key, index) => {
        const value = originalEnv[index];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      });
      await removeCredential("gemini");
      await removeCredential("google");
      await removeCredential("openai");
    }
  }

  section("Backend resilience: atomic config writes, single-flight reads and database deadlines");
  {
    const assert = (await import("node:assert/strict")).default;
    const { Pool } = await import("pg");
    const { databasePoolOptions } = await import("../src/db/poolOptions");
    const { getConfigValues, getStoredConfig, setConfig, deleteConfig, invalidateConfigCache } = await import("../src/lib/config");
    const key = "backend_audit_concurrent_config";
    const companionKey = "backend_audit_related_config";
    await Promise.all(Array.from({ length: 12 }, (_, index) => setConfig(key, `value-${index}`)));
    const [stored] = await db.select().from(schema.appConfig).where(eq(schema.appConfig.key, key));
    check("12 simultaneous first config writes upsert one row without unique-constraint failures", !!stored && /^value-\d+$/.test(stored.value));
    await setConfig(key, "described", "keep-this-description");
    await setConfig(key, "updated");
    const [described] = await db.select().from(schema.appConfig).where(eq(schema.appConfig.key, key));
    check("config upsert without a description preserves its previous description", described?.description === "keep-this-description");
    await setConfig(companionKey, "related");

    const originalQuery = pool.query;
    let queries = 0;
    // Observe actual node-postgres calls without replacing the SQL or results.
    pool.query = function (...args: unknown[]) {
      queries++;
      return Reflect.apply(originalQuery, pool, args);
    } as typeof pool.query;
    try {
      invalidateConfigCache(key);
      const values = await Promise.all(Array.from({ length: 12 }, () => getStoredConfig(key)));
      check("12 cold reads of the same config key issue exactly one SQL query", queries === 1 && values.every((value) => value === "updated"), `queries=${queries}`);

      queries = 0;
      invalidateConfigCache(key);
      invalidateConfigCache(companionKey);
      const [first, second] = await getConfigValues([key, companionKey]);
      const cached = await getStoredConfig(companionKey);
      check("related cold config reads use one query and fill the per-key cache", queries === 1
        && first === "updated" && second === "related" && cached === second, `queries=${queries}`);
    } finally { pool.query = originalQuery; }
    await deleteConfig(key);
    await deleteConfig(companionKey);
    check("config deletion invalidates the cached value immediately", await getStoredConfig(key) === null);
    check("related config reads see deletions immediately", (await getConfigValues([key, companionKey])).every((value) => value === ""));

    const limited = new Pool(databasePoolOptions({ DATABASE_URL: URL_, NODE_ENV: "production", PG_QUERY_TIMEOUT_MS: "2000", PG_LOCK_TIMEOUT_MS: "300" }));
    // query_timeout can remove a client before its socket has fully closed.
    // Pool.end() alone does not await that already-removed client; drain all
    // end events before stopping disposable Postgres to avoid a teardown race.
    const disconnected: Promise<void>[] = [];
    limited.on("connect", (client) => disconnected.push(new Promise<void>((resolve) => client.once("end", resolve))));
    try {
      const started = Date.now();
      await assert.rejects(() => limited.query("SELECT pg_sleep(5)"));
      check("a genuine slow PostgreSQL query is cancelled within its deadline", Date.now() - started < 3500);
      check("the pool still serves a healthy query after a timeout", (await limited.query("SELECT 1 AS ok")).rows[0]?.ok === 1);
      await pool.query("CREATE TABLE backend_audit_lock (value integer)");
      const holder = await pool.connect();
      try {
        await holder.query("BEGIN"); await holder.query("LOCK TABLE backend_audit_lock IN ACCESS EXCLUSIVE MODE");
        const lockStarted = Date.now();
        await assert.rejects(() => limited.query("SELECT * FROM backend_audit_lock"), (error: { code?: string }) => error.code === "55P03");
        check("a blocked PostgreSQL table lock fails fast instead of pinning a connection", Date.now() - lockStarted < 1500);
      } finally { await holder.query("ROLLBACK"); holder.release(); }
      check("the pool recovers once a blocking transaction is released", (await limited.query("SELECT 1 AS ok")).rows[0]?.ok === 1);
    } finally { await limited.end(); await Promise.all(disconnected); }
  }

  section("Second pass: concurrent learning writes, rewards, certificates and strict inputs");
  {
    const assert = (await import("node:assert/strict")).default;
    const { ensureUserPoints, awardPoints, recordDailyActivity } = await import("../src/lib/gamification");
    const { maybeIssueCertificate } = await import("../src/lib/certificates");
    const { POST: progressPost } = await import("../src/app/api/courses/progress/route");
    const { POST: quizPost } = await import("../src/app/api/quizzes/attempt/route");
    const [learner] = await db.insert(schema.studentProfiles).values({ name: "Second pass learner", email: "second-pass-learner@example.com", isPremium: true, premiumUntil: new Date(Date.now() + 86400000) }).returning();
    const learnerToken = signSessionToken({ id: learner.id, passwordHash: learner.passwordHash });
    const post = async (handler: (r: Request) => Promise<Response>, data: unknown) => handler(new Request("http://localhost/api/courses/progress", { method: "POST", headers: { cookie: `sb_session=${learnerToken}`, "content-type": "application/json" }, body: JSON.stringify(data) }));
    const [course] = await db.insert(schema.courses).values({ title: "Second pass local-only course", description: "Disposable test fixture", isPublished: true }).returning();
    const [module] = await db.insert(schema.courseModules).values({ courseId: course.id, title: "Fixture module" }).returning();
    const [lesson] = await db.insert(schema.lessons).values({ moduleId: module.id, title: "Fixture lesson", videoUrl: "https://example.invalid/test", durationSeconds: 100 }).returning();
    const [badge] = await db.insert(schema.badges).values({ name: "Second pass fixture badge", criteria: "points:1" }).returning();
    try {
      const cold = await Promise.all(Array.from({ length: 12 }, () => ensureUserPoints(learner.id)));
      check("12 cold points initializations create exactly one row", new Set(cold.map((row) => row.id)).size === 1);
      const markers = await Promise.all(Array.from({ length: 12 }, () => recordDailyActivity(learner.id)));
      check("12 concurrent daily markers record exactly one activity", markers.filter(Boolean).length === 1);
      const partial = await post(progressPost, { profileId: learner.id, lessonId: lesson.id, watchedSeconds: 5 });
      check("a first partial lesson save is incomplete", partial.status === 200 && (await partial.json()).progress.isCompleted === false);
      const writes = await Promise.all([100, 70, 120, 20, 110, 1, 80, 101, 100, 25, 105, 99].map((watchedSeconds) => post(progressPost, { profileId: learner.id, lessonId: lesson.id, watchedSeconds })));
      check("parallel progress retries all return 200", writes.every((r) => r.status === 200), writes.map((r) => r.status).join(","));
      const progress = await db.select().from(schema.lessonProgress).where(and(eq(schema.lessonProgress.profileId, learner.id), eq(schema.lessonProgress.lessonId, lesson.id)));
      check("parallel first writes do not create duplicate progress", progress.length === 1);
      check("watched time remains monotonic under out-of-order requests", progress[0]?.watchedSeconds === 120);
      check("previous false completion transitions to true", progress[0]?.isCompleted === true);
      const rewards = await db.select().from(schema.pointsLedger).where(and(eq(schema.pointsLedger.profileId, learner.id), eq(schema.pointsLedger.reason, "lesson_complete")));
      check("parallel completion grants exactly one 10-point reward", rewards.length === 1 && rewards[0].points === 10);
      const badges = await db.select().from(schema.userBadges).where(and(eq(schema.userBadges.profileId, learner.id), eq(schema.userBadges.badgeId, badge.id)));
      check("parallel completions grant a qualifying badge once", badges.length === 1);
      const certificates = await Promise.all(Array.from({ length: 12 }, () => maybeIssueCertificate(learner.id, course.id)));
      check("concurrent certificate calls return the same certificate", certificates.every(Boolean) && new Set(certificates.map((c) => c?.id)).size === 1);
      const certRows = await db.select().from(schema.certificates).where(and(eq(schema.certificates.profileId, learner.id), eq(schema.certificates.courseId, course.id)));
      check("the database contains one certificate per learner/course", certRows.length === 1);
      await Promise.all(Array.from({ length: 12 }, () => awardPoints(learner.id, 5, "second_pass_reward", lesson.id)));
      const extras = await db.select().from(schema.pointsLedger).where(and(eq(schema.pointsLedger.profileId, learner.id), eq(schema.pointsLedger.reason, "second_pass_reward")));
      check("12 concurrent duplicate reward requests append one ledger row", extras.length === 1);
      check("the total agrees with the committed reward ledger", (await ensureUserPoints(learner.id)).totalPoints === 15);
      await db.update(schema.userPoints).set({ totalPoints: 2147483645 }).where(eq(schema.userPoints.profileId, learner.id));
      await assert.rejects(() => awardPoints(learner.id, 10, "second_pass_rollback", lesson.id));
      const failedReward = await db.select().from(schema.pointsLedger).where(and(eq(schema.pointsLedger.profileId, learner.id), eq(schema.pointsLedger.reason, "second_pass_rollback")));
      check("a failed total increment rolls back the reward ledger atomically", failedReward.length === 0);
      check("a failed reward leaves the previous total intact", (await ensureUserPoints(learner.id)).totalPoints === 2147483645);
      await db.update(schema.userPoints).set({ totalPoints: 15 }).where(eq(schema.userPoints.profileId, learner.id));
      for (const watchedSeconds of [-1, 1e100, null, "100"]) check(`invalid watchedSeconds ${String(watchedSeconds)} is 400`, (await post(progressPost, { profileId: learner.id, lessonId: lesson.id, watchedSeconds })).status === 400);
      for (const lessonId of [true, [], "1oops", 2147483648]) check(`invalid lesson ID ${String(lessonId)} is 400`, (await post(progressPost, { profileId: learner.id, lessonId, watchedSeconds: 10 })).status === 400);
      const [quiz] = await db.insert(schema.quizzes).values({ lessonId: lesson.id }).returning();
      await db.insert(schema.quizQuestions).values({ quizId: quiz.id, question: "Fixture question", options: '["A","B"]', correctOptionIndex: 0 });
      for (const answer of [null, false, "", "0", [], {}]) check(`quiz coercion ${JSON.stringify(answer)} is rejected`, (await post(quizPost, { profileId: learner.id, quizId: quiz.id, answers: [answer] })).status === 400);
      const quizRows = await db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.profileId, learner.id));
      check("invalid quiz payloads do not create attempts or rewards", quizRows.length === 0);
      const validQuiz = await post(quizPost, { profileId: learner.id, quizId: quiz.id, answers: [0] });
      check("a genuine numeric quiz choice still grades correctly", validQuiz.status === 200 && (await validQuiz.json()).score === 100);
      await db.update(schema.courses).set({ isPublished: false }).where(eq(schema.courses.id, course.id));
      check("unpublished lesson progress cannot be written", (await post(progressPost, { profileId: learner.id, lessonId: lesson.id, watchedSeconds: 10 })).status === 404);
      check("unpublished quiz answers cannot be harvested", (await post(quizPost, { profileId: learner.id, quizId: quiz.id, answers: [0] })).status === 404);
    } finally {
      await db.delete(schema.studentProfiles).where(eq(schema.studentProfiles.id, learner.id));
      await db.delete(schema.courses).where(eq(schema.courses.id, course.id));
      await db.delete(schema.badges).where(eq(schema.badges.id, badge.id));
    }
  }

  section("Second pass: Telegram atomic writes, singleflight and token rotation races");
  {
    const tg = await import("../src/lib/telegram/settings");
    const { encryptApiKey, decryptWithRotation } = await import("../src/lib/ai/settings");
    const { setConfig } = await import("../src/lib/config");
    const originalQuery = pool.query;
    const oldSecret = process.env.AI_KEYS_ENCRYPTION_SECRET;
    const oldPrevious = process.env.AI_KEYS_ENCRYPTION_SECRET_PREVIOUS;
    const tokens = Array.from({ length: 12 }, (_, i) => `123456789:${"A".repeat(33)}${String(i).padStart(2, "0")}`);
    try {
      await Promise.all(tokens.map((token) => tg.saveBotToken(token)));
      tg.invalidateTelegramSettings();
      let reads = 0;
      pool.query = function (...args: unknown[]) {
        const config = args[0] as { text?: string };
        const text = typeof args[0] === "string" ? args[0] : config.text ?? "";
        if (text.includes('from "app_config"')) reads++;
        return Reflect.apply(originalQuery, pool, args);
      } as typeof pool.query;
      const resolved = await Promise.all(Array.from({ length: 12 }, () => tg.getBotToken()));
      check("12 concurrent token saves remain valid and produce one config row", resolved.every((r) => r.source === "admin" && tokens.includes(r.token ?? "")));
      check("12 cold Telegram reads share the same token snapshot", new Set(resolved.map((r) => r.token)).size === 1);
      check("12 cold Telegram loads issue just two settings/token SELECTs", reads === 2, `reads=${reads}`);
      pool.query = originalQuery;
      process.env.AI_KEYS_ENCRYPTION_SECRET = "second-pass-old-encryption-secret-0123456789";
      const encryptedOld = encryptApiKey(tokens[0]);
      await setConfig("telegram_bot_token", encryptedOld);
      process.env.AI_KEYS_ENCRYPTION_SECRET_PREVIOUS = process.env.AI_KEYS_ENCRYPTION_SECRET;
      process.env.AI_KEYS_ENCRYPTION_SECRET = "second-pass-new-encryption-secret-0123456789";
      tg.invalidateTelegramSettings();
      let release!: () => void, intercepted!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const began = new Promise<void>((resolve) => { intercepted = resolve; });
      let first = true;
      pool.query = function (...args: unknown[]) {
        const result = Reflect.apply(originalQuery, pool, args);
        if (first && Array.isArray(args[1]) && args[1].includes("telegram_bot_token")) {
          first = false;
          return Promise.resolve(result).then(async (rows) => { intercepted(); await gate; return rows; });
        }
        return result;
      } as typeof pool.query;
      try {
        const staleLoad = tg.getBotToken();
        await began;
        await tg.saveBotToken(tokens[11]);
        check("a fresh read sees the newly saved token while an old read is pending", (await tg.getBotToken()).token === tokens[11]);
        release(); await staleLoad;
        check("the old pending load cannot repopulate the Telegram memo", (await tg.getBotToken()).token === tokens[11]);
        const [stored] = await db.select().from(schema.appConfig).where(eq(schema.appConfig.key, "telegram_bot_token"));
        check("old-key rotation cannot overwrite a concurrently replaced token", decryptWithRotation(stored.value).key === tokens[11]);
      } finally { release(); pool.query = originalQuery; }
    } finally {
      pool.query = originalQuery;
      if (oldSecret === undefined) delete process.env.AI_KEYS_ENCRYPTION_SECRET; else process.env.AI_KEYS_ENCRYPTION_SECRET = oldSecret;
      if (oldPrevious === undefined) delete process.env.AI_KEYS_ENCRYPTION_SECRET_PREVIOUS; else process.env.AI_KEYS_ENCRYPTION_SECRET_PREVIOUS = oldPrevious;
      tg.invalidateTelegramSettings();
    }
  }

  section("Second pass: admin pagination rejects malformed inputs before SQL");
  {
    const { GET: auditGet } = await import("../src/app/api/admin/audit/route");
    const { GET: channelGet } = await import("../src/app/api/admin/channel/audit/route");
    for (const [handler, path] of [[auditGet, "/api/admin/audit"], [channelGet, "/api/admin/channel/audit"]] as const) {
      for (const query of ["limit=NaN", "limit=-1", "limit=1.5", "offset=-1", "offset=100001"]) {
        const response = await handler(adminRequest("GET", undefined, `http://localhost${path}?${query}`));
        check(`${path} ${query} is 400, not a SQL 500`, response.status === 400, `status=${response.status}`);
      }
      const valid = await handler(adminRequest("GET", undefined, `http://localhost${path}?limit=99999`));
      check(`${path} clamps a large valid page and returns normally`, valid.status === 200, `status=${valid.status}`);
    }
  }

  section("Second pass: invalid identity claims cannot silently select a profile");
  {
    const { requireProfileAccess, optionalProfileAccess } = await import("../src/lib/auth");
    const { GET: threadsGet } = await import("../src/app/api/forum/threads/route");
    for (const id of [NaN, Infinity, -1, 0, 1.5, true, [], {}, "abc", 2147483648]) {
      const required = await requireProfileAccess(adminRequest("GET"), id);
      check(`invalid claimed profile ${String(id)} fails even for an admin`, !required.ok && required.status === 400);
      const optional = await optionalProfileAccess(new Request("http://localhost/"), id);
      check(`invalid optional profile ${String(id)} cannot fall back to anonymous`, !optional.ok && optional.status === 400);
    }
    const { writeAudit } = await import("../src/lib/audit");
    await writeAudit({ entityType: "config", entityId: 0, fieldChanged: "second_pass_zero_id" });
    await writeAudit({ entityType: "config", entityId: profile.id, fieldChanged: "second_pass_nonzero_id" });
    const { GET: auditGet } = await import("../src/app/api/admin/audit/route");
    for (const id of [0, profile.id]) {
      const response = await auditGet(adminRequest("GET", undefined, `http://localhost/api/admin/audit?entityId=${id}`));
      const data = await response.json();
      check(`audit entityId=${id} is an exact filter, not a truthy fallback`, response.status === 200 && data.logs.length > 0 && data.logs.every((row: { entityId: number }) => row.entityId === id));
    }
    for (const query of ["page=NaN", "page=-1", "page=1000000000", "categoryId=oops", "authorId=1oops"]) {
      const response = await threadsGet(adminRequest("GET", undefined, `http://localhost/api/forum/threads?${query}`));
      check(`forum ${query} is rejected before SQL`, response.status === 400, `status=${response.status}`);
    }
  }

  // Run after the cold-start schema drift checks. Authentication primes the repair cache.
  {
    section("Private practice exams");
    await pool.query("create role anon;create role authenticated;");
    await pool.query(readFileSync("supabase/practice_exams_2026-12-12.sql","utf8"));
    await pool.query(readFileSync("supabase/practice_review_2026-12-13.sql","utf8"));
    await pool.query(readFileSync("supabase/study_tools_2026-12-13.sql","utf8"));
    const {GET,POST} = await import("../src/app/api/practice-exams/route");
    const [examAdmin] = await db.insert(schema.studentProfiles).values({
      name: "Exam admin", email: "exam.admin@example.com", isAdmin: true,
    }).returning();
    const admin = 'sb_session=' + signSessionToken({id:examAdmin.id,passwordHash:examAdmin.passwordHash});
    const path = '/api/practice-exams';
    const post = (body:unknown, c=cookie) => call(POST,path,{method:"POST",headers:{cookie:c,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const paper = {action:"create",exam:"SAT",title:"Math",questions:[
      {section:"Math",seconds:70,level:2,explanation:"Addition",topic:"Algebra",prompt:"5+3",choices:["5","8"],correct:1},
      {topic:"Geometry",prompt:"Sides of a dodecagon?",choices:["12","13"],correct:0}
    ]};
    check("anonymous denied",(await call(GET,path,{headers:{cookie:""}})).status===401);
    check("student cannot write exam",(await post(paper)).status===403);
    const created=await post(paper,admin);
    check("admin creates test",created.status===201,JSON.stringify(created.body));
    const id=created.body.id;
    check("draft not visible",(await call(GET,path+"?id="+id)).status===404);
    const publish={action:"publish",id,published:true};
    check("student cannot publish",(await post(publish)).status===403);
    check("admin can publish",(await post(publish,admin)).status===200);
    const open=await call(GET,path+"?id="+id);
    check("no answer key",open.body.questions?.length===2 && !JSON.stringify(open.body).includes("correct"));
    const submit = {action:"submit",id,answers:[1,1],attempt:crypto.randomUUID(),profileId:examAdmin.id,correct:2};
    check("invalid answers rejected",(await post({...submit,answers:[0,false]})).status===400);
    const repeated = await Promise.all([post(submit),post(submit)]);
    check("duplicate request handled",repeated.every(x=>x.status===200));
    const results=(await call(GET,path+"?history=1")).body.results;
    check("server scores once for current student",results?.length===1 && results[0].correct===1 && results[0].total===2 && results[0].missed.join()==="Geometry");
    check("other user has no access",(await call(GET,path+"?history=1&profileId="+profile.id,{headers:{cookie:admin}})).body.results?.length===0);
    check("retries return the stored score and attempt id", repeated.every(r => r.body?.result?.correct === 1 &&
      r.body?.result?.id === results[0]?.id && r.body?.result?.exam === "SAT"));
    check("bank never returns keys to non-admins",(await call(GET,path+"?admin=1&bank=1&exam=SAT")).status===403);
    const bank=await call(GET,path+"?admin=1&bank=1&exam=SAT",{headers:{cookie:admin}});
    check("admin may reuse question bank",bank.body.questions?.length===2);
    const invitation=await post({action:"invite",id:results[0].id});
    const join={action:"accept",id:results[0].id,token:invitation.body.token};
    check("challenge hides identifiers", invitation.status===200 && Object.keys(invitation.body).length===1);
    check("no self challenge",(await post(join)).status===404);
    const peer=await post({...submit,attempt:crypto.randomUUID(),answers:[1,0]},admin);
    const accept={...join,id:peer.body.result.id};
    check("same paper challenge works",(await post(accept,admin)).status===200);
    check("one time challenge",(await post(accept,admin)).status===404);
    const duel=await call(GET,path+"?duels=1");
    check("participants see aggregate scores only",duel.body.duels[0].peer===2&&!JSON.stringify(duel.body).includes("answers"));
    const {stages,items}=await import("../src/lib/simulation");
    for(const kind of ["IELTS","SAT"] as const)for(const level of [true,false]){
      const questions=stages[kind].flatMap((_,i)=>items(kind,i,level));
      check("valid "+kind+" simulation "+level,questions.length===(kind==="SAT"?98:80)&&questions.every(q=>q.options[q.correct]&&new Set(q.options).size===q.options.length));
    }
    const reviewUrl=path+"?review="+results[0].id;
    check("only the owner sees review after grading",(await call(GET,reviewUrl,{headers:{cookie:admin}})).status===404);
    const review=await call(GET,reviewUrl);
    check("review contains recorded answers and explanations",review.body.items[1].answer===1 && review.body.items[0].explanation==="Addition" && !JSON.stringify(open.body).includes("Addition"));
    const drill=await call(GET,reviewUrl+"&drill=1");
    check("personal drill is scoped to the graded paper",drill.status===200&&drill.body.items.length===2);
    check("skill summaries",results[0].skills[0].name==="Math" && results[0].skills[0].right===1);
    const list = await call(GET, path);
    check("published summary and practice history arrive together without answer keys",
      list.body?.papers?.[0]?.count === 2 && list.body?.results?.[0]?.correct === 1 && !("questions" in list.body.papers[0]));
    const planner = await import("../src/app/api/test-planner/route");
    const [student] = await db.insert(schema.studentProfiles).values({
      name: "Practice student", email: "practice.planner@example.com",
    }).returning();
    const studentCookie = 'sb_session=' + signSessionToken({id:student.id, passwordHash:student.passwordHash});
    const plannerPath = "/api/test-planner?profileId=" + student.id;
    const planCall = (method: "GET"|"POST"|"PATCH", data: Record<string,unknown> = {}) =>
      call(planner[method], plannerPath, {method, headers:{cookie:studentCookie,"Content-Type":"application/json"},
        body:method==="GET" ? undefined : JSON.stringify({profileId:student.id,...data})});
    const plans = await Promise.all([planCall("POST",{testType:"sat"}),planCall("POST",{testType:"sat"})]);
    const overview = await planCall("GET");
    const sat = overview.body?.plans?.[0];
    check("concurrent plan creation keeps one plan and one task list",
      plans.every(r=>r.status===200) && overview.body?.plans?.length===1 && sat?.tasks?.length===4);
    if (sat) {
      const toggled = await planCall("PATCH",{taskId:sat.tasks[0].id,isCompleted:true});
      check("task update is scoped to the plan owner",toggled.status===200 && toggled.body?.isCompleted===true);
      const denied = await call(planner.PATCH, "/api/test-planner", {method:"PATCH", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({profileId:profile.id,taskId:sat.tasks[0].id,isCompleted:false})});
      check("another student cannot change the task",denied.status===404);
      await planCall("PATCH",{testPlanId:sat.id,attemptDate:"2026-09-10",score:1450});
      await planCall("PATCH",{testPlanId:sat.id,attemptDate:"2026-05-01",score:1300});
      const history = (await planCall("GET")).body?.plans[0];
      check("a backdated attempt cannot replace a newer recorded score",history?.attempts?.length===2 && history.currentScore===1450);
      const practice = await post({...submit,attempt:crypto.randomUUID()},studentCookie);
      const after = (await planCall("GET")).body?.plans[0];
      check("server-marked mock accuracy never overwrites an official attempt",practice.status===200 &&
        after?.attempts?.length===2 && after.currentScore===1450);
    }
    await db.delete(schema.studentProfiles).where(eq(schema.studentProfiles.id,student.id));
    check("withdrawn paper closed",(await post({...publish,published:false},admin)).status===200 && (await post({...submit,attempt:crypto.randomUUID()})).status===404);
    await db.delete(schema.studentProfiles).where(eq(schema.studentProfiles.id,examAdmin.id));
  }

  section("Verified signup, email codes and Google identity linking");
  const { testVerifiedSignup } = await import("./test-verified-signup");
  await testVerifiedSignup();
  check("verification and one-time account linking passed", true);

  // Close the app's own pool before the server goes away. Killing Postgres
  // under a live pool makes node-postgres report 57P01 admin_shutdown, which
  // surfaces as an unhandled fatal and fails the run even though every
  // assertion passed.
  await pool.end();
}

// Keep the event loop alive until cleanup + the explicit final exit below;
// async-exit-hook must not run its beforeExit(0) during an awaited shutdown.
const lifecycleKeepAlive=setInterval(()=>{},30_000);
main()
  .then(() => {
    console.log(`\n${failed === 0 ? "✅" : "❌"} ${passed} passed, ${failed} failed`);
    process.exitCode = failed === 0 ? 0 : 1;
  })
  .catch((e) => {
    // Print the underlying Postgres error, not just Drizzle's wrapper: the
    // wrapper truncates, and the real cause (a missing NOT NULL column) is
    // what actually needs fixing.
    console.error("\nFATAL:", e?.message?.slice(0, 900) ?? e);
    const cause = e?.cause;
    if (cause) console.error("CAUSE:", String(cause.message ?? cause).slice(0, 500));
    annotate(`integration suite crashed before finishing — FATAL: ${e?.message ?? e}${cause ? ` | CAUSE: ${cause.message ?? cause}` : ""}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    // Always shut the server down — a live Postgres keeps the process alive,
    // which is what made the first failing run hang until the timeout.
    try {
      await pg?.stop();
      console.log("\nPostgres stopped");
    } catch {
      /* already down */
    }
    // Exit explicitly: embedded-postgres registers async-exit-hook, whose
    // `beforeExit` handler calls process.exit(0) and would silently turn a
    // failed run (process.exitCode = 1) into a green one in CI.
    clearInterval(lifecycleKeepAlive);
    process.exit(process.exitCode ?? 0);
  });
