import { scholarshipAcceptsApplications, scholarshipBrowsingWindow } from "@/lib/scholarshipBrowsing";
import { loadCatalogueFacts } from "@/lib/catalogueFacts.server";
import { hasUniversityMatchEvidence } from "@/lib/matching";
import {prepareAwardCoverage} from "@/lib/awardCoverageContext.server";
import { NextResponse } from "next/server";
import { requireProfileAccess } from "@/lib/auth";
import { db } from "@/db";
import {
  universities,
  scholarships,
  savedUniversities,
  savedScholarships,
  applicationTasks,
  applications,
  applicationCycles,
  studentProfiles,
  testBookings,
  testPlans,
} from "@/db/schema";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { studentDates } from "@/lib/studentDates.server";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { statusLabel } from "@/lib/scholarshipStatus";
import { daysUntil } from "@/lib/nextActions";
import { parseListColumn } from "@/lib/chancing";
import { countriesMatch } from "@/lib/countries";
import { supportsDegreeLevel } from "@/lib/degreeLevels";
import { resolvedUsdUniversityCosts, resolvedUsdScholarshipAmount } from "@/lib/usdCosts";
import { toMatchProfileWithActivities, toUniversityData } from "@/lib/profileMapping";
import { calculateUniversityMatch } from "@/lib/matching";
import { assessCatalogueProgramme } from "@/lib/assessment/adapters";
import { ADMISSION_PROBABILITY } from "@/lib/chancing";
import { roadmapLanguage } from "@/lib/roadmapLanguage.server";
import { localeFromRequest } from "@/lib/engineText";
import {
  localizeCountry,
  localizeApplicationCycleRow,
  localizeMajorOrField,
  localizeScholarshipProvider,
  localizeScholarshipTitle,
} from "@/lib/catalogLocalizer";
import {
  coverageTier,
  evaluateScholarshipForSavedUnis,
  type SavedUniCoverage,
  type SavedUniRef,
} from "@/lib/savedUniCoverage";

/**
 * Unified deadline center (spec §21 + user request #10). Merges:
 *  - application deadlines (applications table); saved universities with no deadline on file
 *  - scholarship deadlines (with computed status)
 *  - test dates (IELTS / SAT / TOEFL / Duolingo / GRE)
 *  - user-created milestones (applicationTasks)
 * Each item carries date, type, source, status, days remaining and an urgency
 * bucket (🔴 critical ≤14d, 🟠 soon ≤45d, 🟡 planned) so the calendar can be
 * read at a glance.
 *
 * Module 3 — the feed is the STUDENT'S timeline, not the catalogue:
 *  • scholarships appear only when the student saved them; a student with
 *    fewer than three saved awards gets at most three full-coverage
 *    recommendations that apply to their saved universities (flagged
 *    `recommended: true`) — the previous behaviour dumped every active
 *    catalogue scholarship (60+) onto every student's plan;
 *  • saved universities resolve a REAL date (own application row → next
 *    verified cycle → published deadline) and carry the canonical assessment
 *    (`assessment`: preference fit with interval/coverage, eligibility, finance,
 *    `admissionProbability: null`) plus the university fit `matchScore`, so the
 *    backwards planner can order by what the student can still act on;
 *  • up to four catalogue universities join as suggestions. The retired
 *    `chanceScore >= 60` gate is gone: a plan suggestion is ordered by its
 *    cycle deadline and its fit LOWER bound — never by a fabricated chance.
 */

/** Urgency bucket from days remaining — the user asked for 🔴🟠🟡. */
function urgencyFor(daysRemaining: number | null): "critical" | "soon" | "planned" | "past" | "undated" {
  if (daysRemaining === null) return "undated";
  if (daysRemaining < 0) return "past";
  if (daysRemaining <= 14) return "critical";
  if (daysRemaining <= 45) return "soon";
  return "planned";
}
/**
 * Status line for a saved university: a future cycle date on file makes the
 * row OPEN; nothing on file stays honestly "NO DEADLINE ON FILE" — we never
 * fabricate an OPEN for a blank, and never invent a date.
 */
function savedUniStatusLabel(upcoming: string | null): string {
  return upcoming ? "OPEN" : "NO DEADLINE ON FILE";
}

/**
 * Strict `YYYY-MM-DD` extraction — a published deadline counts ONLY when the
 * text actually carries an ISO date. Free-form values ("Jan 15", "Rolling")
 * stay NULL instead of being coerced into an invented date.
 */
function isoDateOr(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date && !Number.isFinite(value.getTime())) return null;
  const raw = value instanceof Date ? value.toISOString() : String(value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!m) return null;
  const parsed = new Date(`${m[0]}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === m[0] ? m[0] : null;
}

type UniRow = typeof universities.$inferSelect;

/**
 * Scores for one candidate university, from the SAME canonical service the
 * Explorer and the Chancing screen use. There is no chance score any more: the
 * row carries the university fit and an institution-level assessment whose
 * eligibility stays `unknown` (an institution is not a programme), plus
 * `admissionProbability: null`.
 */
function scoreUniversityRow(
  u: UniRow,
  scoring: {
    profile: Parameters<typeof assessCatalogueProgramme>[0]["profile"];
    matchProfile: Awaited<ReturnType<typeof toMatchProfileWithActivities>>;
    targetMajor: string;
    degreeLevel: string | null;
    universityFacts: Awaited<ReturnType<typeof loadCatalogueFacts>>;
  }
) {
  const assessedAt = new Date().toISOString();
  const assessment = assessCatalogueProgramme({
    programme: {
      id: -u.id,
      universityId: u.id,
      name: scoring.targetMajor || u.programMajor || u.name,
      field: scoring.targetMajor || u.programMajor || null,
      degree: scoring.degreeLevel || u.degreeLevel || null,
      language: null,
      studyMode: null,
      programUrl: u.officialWebsiteUrl ?? u.websiteUrl ?? null,
      sourceUrl: u.sourceUrl ?? null,
    },
    university: {
      id: u.id,
      name: u.name,
      country: u.country,
      officialWebsiteUrl: u.officialWebsiteUrl ?? null,
      websiteUrl: u.websiteUrl ?? null,
    },
    profile: scoring.profile,
    requirementRow: null,
    tuitionUsd: resolvedUsdUniversityCosts(u).annualTuitionUsd,
    livingUsd: resolvedUsdUniversityCosts(u).annualLivingEstUsd,
    degreeLevel: scoring.degreeLevel,
    assessedAt,
    asOfDate: assessedAt.slice(0, 10),
  });
  const match = calculateUniversityMatch(scoring.matchProfile, toUniversityData(u, scoring.universityFacts.get(u.id), { degreeLevel: scoring.degreeLevel }));
  return {
    matchScore: hasUniversityMatchEvidence(match.breakdown) ? match.matchScore : null,
    assessment,
  };
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const profileId = Number(searchParams.get("profileId"));
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }
    if (!profileId) {
      return NextResponse.json({ error: "profileId is required" }, { status: 400 });
    }

    // A calendar needs dates, not a ranking of every programme and award.
    // The full feed remains available to the catalogue and backwards planner.
    const personalOnly = searchParams.get("view") === "personal";
    const items: any[] = [];
    const now = new Date();
    // Feed rows are translated for the student's locale (en = source values);
    // machine-readable statuses (COMPLETED/PENDING/REGISTERED) stay raw so
    // client chips can re-style them.
    const locale = localeFromRequest(req);

    // --- Private context in one parallel read: what the student saved, and
    //     the profile the scoring engines need. ---
    const [savedSchRows, uniRows, profileRows, appRows] = await Promise.all([
      db.select({ scholarship: scholarships }).from(savedScholarships)
        .innerJoin(scholarships, eq(scholarships.id, savedScholarships.scholarshipId))
        .where(eq(savedScholarships.profileId, profileId)),
      personalOnly
        ? db.select({
            id: universities.id, name: universities.name, country: universities.country,
            programMajor: universities.programMajor, websiteUrl: universities.websiteUrl,
            annualTuition: universities.annualTuition, annualTuitionUsd: universities.annualTuitionUsd,
            tuitionCurrency: universities.tuitionCurrency, tuitionPeriod: universities.tuitionPeriod,
          }).from(savedUniversities).innerJoin(universities, eq(universities.id, savedUniversities.universityId))
            .where(eq(savedUniversities.profileId, profileId))
        : db.select({ university: universities }).from(savedUniversities)
            .innerJoin(universities, eq(universities.id, savedUniversities.universityId))
            .where(eq(savedUniversities.profileId, profileId)).then(rows => rows.map(row => row.university)),
      personalOnly && !searchParams.has("coverageProgramId") ? Promise.resolve([]) :
        db.select().from(studentProfiles).where(eq(studentProfiles.id, profileId)),
      db.select({
        id: applications.id, universityId: applications.universityId, universityName: applications.universityName,
        programName: applications.programName, applicationRound: applications.applicationRound,
        intakeTerm: applications.intakeTerm, deadline: applications.deadline, status: applications.status,
        portalUrl: applications.portalUrl,
      }).from(applications).where(eq(applications.profileId, profileId)),
    ]);
    const profile = profileRows[0] ?? null;
    const savedScholarshipsRows = savedSchRows.map(row => row.scholarship);
    const savedSchIds = savedScholarshipsRows.map(row => row.id);
    const savedSchSet = new Set(savedSchIds);
    const savedUniIds = uniRows.map(u => u.id);

    // These personal events don't depend on matching or cycle resolution.
    const [activeScholarships, tasks, bookings, plans, otherDates] = await Promise.all([
      personalOnly || savedSchIds.length >= 3 ? Promise.resolve([]) :
        db.select().from(scholarships).where(eq(scholarships.isActive, true)),
      db.select({
        id: applicationTasks.id, title: applicationTasks.title, category: applicationTasks.category, universityId: applicationTasks.universityId,
        dueDate: applicationTasks.dueDate, isCompleted: applicationTasks.isCompleted,
      }).from(applicationTasks).where(eq(applicationTasks.profileId, profileId)),
      db.select({
        id: testBookings.id, testDate: testBookings.testDate, testType: testBookings.testType,
        registered: testBookings.registered, location: testBookings.location,
      }).from(testBookings).where(eq(testBookings.profileId, profileId)),
      db.select({
        id: testPlans.id, testType: testPlans.testType, nextTestDate: testPlans.nextTestDate,
        targetDate: testPlans.targetDate, currentScore: testPlans.currentScore, targetScore: testPlans.targetScore,
      }).from(testPlans).where(and(eq(testPlans.profileId, profileId), eq(testPlans.isActive, true))),
      studentDates(profileId, now),
    ]);
    // A student's explicit save remains part of their personal timeline even
    // if the catalogue record later becomes inactive. Recommendations below
    // still come only from the active, verified catalogue.
    const allScholarships = Array.from(
      new Map([...activeScholarships, ...savedScholarshipsRows].map((s) => [s.id, s])).values()
    );

    // Coverage refs — the SAME rules the dashboard and the Scholarship Hub
    // use, so "covers a saved university" means one thing everywhere.
    const savedUniRefs: SavedUniRef[] = uniRows.map((u) => ({
      id: u.id,
      name: u.name,
      country: u.country,
      annualTuitionUsd: resolvedUsdUniversityCosts(u).annualTuitionUsd,
    }));

    // Scoring context (canonical assessment + university fit). Best-effort: a
    // profile that cannot be scored simply means no suggestions and no scores.
    let scoring: {
      profile: typeof profile;
      matchProfile: Awaited<ReturnType<typeof toMatchProfileWithActivities>>;
      targetMajor: string;
      degreeLevel: string | null;
      universityFacts: Awaited<ReturnType<typeof loadCatalogueFacts>>;
    } | null = null;
    if (profile && !personalOnly) {
      try {
        const matchProfile = await toMatchProfileWithActivities(profile);
        scoring = {
          profile,
          matchProfile,
          targetMajor: (profile.targetMajor ?? "").trim(),
          degreeLevel: profile.degreeLevel ?? null,
          universityFacts: await loadCatalogueFacts("university", savedUniIds),
        };
      } catch {
        scoring = null;
      }
    }

    /** Chance/fit per candidate university id (computed once, reused below). */
    const scoresByUniId = new Map<number, ReturnType<typeof scoreUniversityRow>>();
    const scoreOf = (u: UniRow) => {
      if (!scoring) return null;
      const hit = scoresByUniId.get(u.id) ?? scoreUniversityRow(u, scoring);
      scoresByUniId.set(u.id, hit);
      return hit;
    };

    /**
     * Shortlist suggestions: active, degree-compatible universities in the
     * student's preferred countries that are NOT saved yet, capped at four and
     * ordered by the fit LOWER bound (desc), then the university fit, then id.
     *
     * The old rule kept only rows whose unvalidated composite index was ≥ 60 —
     * a fabricated "worth an application" gate. A suggestion is now simply a
     * plausible next step: it carries its own assessment and an explicit
     * `admissionProbability: null`. With no stated preferences the pool is
     * skipped, exactly like the dashboard's "Recommended for you".
     */
    let recommendedUnis: { row: UniRow; fitScore: number; lowerBound: number | null }[] = [];
    const preferredCountries = profile ? parseListColumn(profile.preferredCountries) : [];
    if (scoring && (preferredCountries.length > 0 || scoring.targetMajor)) {
      const countries = preferredCountries;
      try {
        const pool = await db.select().from(universities).where(eq(universities.isActive, true));
        scoring.universityFacts = await loadCatalogueFacts("university", pool.map(row => row.id));
        recommendedUnis = pool
          .filter((u) => !savedUniIds.includes(u.id))
          .filter((u) => supportsDegreeLevel(u.degreeLevel, scoring!.degreeLevel))
          .filter((u) => (countries.length > 0 ? countries.some((c) => countriesMatch(u.country, c)) : true))
          .map((u) => {
            const scores = scoreOf(u);
            return {
              row: u,
              fitScore: scores?.matchScore ?? 0,
              lowerBound: scores?.assessment.preferenceFit.lowerBound ?? null,
            };
          })
          // Lower bound first (a conservative order, not a chance ranking);
          // an unknown fit is kept last instead of being given a fake 0.
          .sort(
            (a, b) =>
              (b.lowerBound ?? -1) - (a.lowerBound ?? -1) ||
              b.fitScore - a.fitScore ||
              a.row.id - b.row.id
          )
          .slice(0, 4);
      } catch {
        recommendedUnis = [];
      }
    }

    const candidateIds = [...new Set([...savedUniIds, ...recommendedUnis.map((r) => r.row.id)])];

    // Nearest UPCOMING verified cycle per candidate (one batched query,
    // never a per-university loop).
    //
    // The `verification_status = 'verified'` filter is the contract the comment
    // above describes and the detail page already follows: an unverified or
    // estimated cycle is a catalogue guess (the import once wrote one identical
    // "Fall 2027, 15 January" row for every programme of 217 universities) and
    // must never become a countdown here. A university with no verified cycle
    // falls through to "NO DEADLINE ON FILE".
    const cycleRows =
      candidateIds.length > 0
        ? await db
            .select({
              universityId: applicationCycles.universityId,
              deadline: applicationCycles.deadline,
            })
            .from(applicationCycles)
            .where(
              and(
                inArray(applicationCycles.universityId, candidateIds),
                gte(applicationCycles.deadline, new Date().toISOString().slice(0, 10)),
                eq(applicationCycles.verificationStatus, "verified"),
                eq(applicationCycles.isActive, true)
              )
            )
            .orderBy(asc(applicationCycles.deadline))
        : [];
    const upcomingDeadlineByUni = new Map<number, string>();
    for (const c of cycleRows) {
      if (c.deadline && !upcomingDeadlineByUni.has(c.universityId)) {
        const d = new Date(c.deadline);
        upcomingDeadlineByUni.set(
          c.universityId,
          Number.isNaN(d.getTime()) ? String(c.deadline).slice(0, 10) : d.toISOString().slice(0, 10)
        );
      }
    }

    // Priority 1 for a real date: the student's own (non-withdrawn)
    // application row for that university.
    const appDeadlineByUni = new Map<number, string>();
    for (const a of appRows) {
      if (a.status === "withdrawn" || a.universityId == null) continue;
      const iso = isoDateOr(a.deadline);
      if (iso && !appDeadlineByUni.has(a.universityId)) appDeadlineByUni.set(a.universityId, iso);
    }

    /**
     * Resolve the date a university deadline item should carry, in order of
     * trustworthiness: the student's own application row → the next upcoming
     * VERIFIED cycle (the same rows the programme deadlines are derived from
     * on the detail page) → nothing. No date, no countdown — ever.
     */
    function resolvedUniDeadline(u: Pick<UniRow, "id">): string | null {
      return appDeadlineByUni.get(u.id) ?? upcomingDeadlineByUni.get(u.id) ?? null;
    }

    // --- Scholarships: the student's saved awards (+ a small recommended
    //     full-coverage shortlist when they have barely saved anything) ---
    const scholarshipDates = allScholarships.map(s => {
      const window = scholarshipBrowsingWindow(s, now);
      return { s, date: window.closesOn, window };
    });
    // Unverified dates may be stale or copied from prior cycles. Keep an
    // explicitly saved item visible with its provenance, but recommend only
    // verified dates from the active catalogue.
    const verifiedDatedScholarships = scholarshipDates.filter(
      ({ s, date, window }) => s.isActive && s.verificationStatus === "verified" && date !== null && scholarshipAcceptsApplications(window.computedStatus),
    );
    const awardCoverage=await prepareAwardCoverage(req,profile,savedUniRefs,allScholarships.map(s=>s.id));
    const coverageOf = new Map<number, SavedUniCoverage | null>();
    const coverageFor = (s: (typeof scholarships.$inferSelect)) => {
      if (!coverageOf.has(s.id)) {
        coverageOf.set(
          s.id,
          savedUniRefs.length > 0
            ? evaluateScholarshipForSavedUnis({ ...s, amountUsdValue: resolvedUsdScholarshipAmount(s),catalogueFacts:awardCoverage.facts.get(s.id)??[] }, awardCoverage.references)
            : null
        );
      }
      return coverageOf.get(s.id) ?? null;
    };
    for (const { s, date, window } of scholarshipDates) {
      if (!savedSchSet.has(s.id)) continue;
      const status = window.computedStatus;
      const cov = coverageFor(s);
      items.push({
        id: `sch-${s.id}`,
        type: "scholarship",
        title: localizeScholarshipTitle(s.title, locale),
        subtitle: localizeScholarshipProvider(s.provider, locale),
        date,
        status: statusLabel(status).toUpperCase(),
        ...("closesAt" in window ? { closesAt: window.closesAt, timezone: window.timezone, applicantScope: window.applicantScope } : {}),
        daysRemaining: daysUntil(now, date),
        source: s.sourceUrl || s.websiteUrl || null,
        saved: true,
        recommended: false,
        verificationStatus: s.verificationStatus ?? "unverified",
        coverageAssessment:cov,
        coverageState:cov?.coverageState??"unknown",
        coversSavedUni: cov?.coversSavedUni ?? false,
        isFullCoverage: cov?.isFullCoverage ?? false,
      });
    }
    if (!personalOnly && savedSchIds.length < 3) {
      // Top full-coverage awards that apply to a saved university (or, with
      // no saved universities yet, simply the published full-coverage ones).
      // Maximum three, flagged `recommended`, so a brand-new student still
      // sees WHAT could fund their plan without drowning in the catalogue.
      const candidates = verifiedDatedScholarships
        .filter(({ s }) => !savedSchSet.has(s.id))
        .map(({ s, date, window }) => ({ s, date, window, cov: coverageFor(s) }))
        .filter((x) => (savedUniRefs.length > 0 ? (x.cov ? coverageTier(x.cov) >= 2 : false) : /\bfull\b/i.test(x.s.coverageType || "") ))
        .sort((a, b) => {
          const ta = a.cov ? coverageTier(a.cov) : 0;
          const tb = b.cov ? coverageTier(b.cov) : 0;
          if (tb !== ta) return tb - ta;
          return (a.date ?? "").localeCompare(b.date ?? "");
        })
        .slice(0, 3);
      for (const { s, date, window } of candidates) {
        const status = window.computedStatus;
        const cov = coverageFor(s);
        items.push({
          id: `sch-${s.id}`,
          type: "scholarship",
          title: localizeScholarshipTitle(s.title, locale),
          subtitle: localizeScholarshipProvider(s.provider, locale),
          date,
          status: statusLabel(status).toUpperCase(),
          ...("closesAt" in window ? { closesAt: window.closesAt, timezone: window.timezone, applicantScope: window.applicantScope } : {}),
          daysRemaining: daysUntil(now, date),
          source: s.sourceUrl || s.websiteUrl || null,
          saved: false,
          recommended: true,
          verificationStatus: s.verificationStatus ?? "unverified",
          coverageAssessment:cov,
          coverageState:cov?.coverageState??"unknown",
          coversSavedUni: cov?.coversSavedUni ?? false,
          isFullCoverage: cov?.isFullCoverage ?? false,
        });
      }
    }

    // --- Saved universities (real deadlines come from the verified cycles
    //     catalogue — one batched query, never a per-university loop) ---
    if (uniRows.length > 0) {
      for (const u of uniRows) {
        // The personal view already has the student's own application below.
        if (personalOnly && appDeadlineByUni.has(u.id)) continue;
        const deadline = resolvedUniDeadline(u);
        if (!deadline) {
          // Nothing on file → no invented countdown either: NULL stays NULL
          // and the row reads "NO DEADLINE ON FILE" (check-journey pins this).
          items.push({
            id: `uni-${u.id}`,
            type: "university",
            title: u.name,
            subtitle: `${localizeCountry(u.country, locale)} · ${localizeMajorOrField(u.programMajor, locale)}`,
            date: null,
            status: "NO DEADLINE ON FILE",
            daysRemaining: null,
            source: u.websiteUrl || null,
            saved: true,
            country: localizeCountry(u.country, locale),
            rawCountry: u.country,
            universityId: u.id,
          });
          continue;
        }
        const scores = "degreeLevel" in u ? scoreOf(u) : null;
        items.push({
          id: `uni-${u.id}`,
          type: "university",
          title: u.name,
          subtitle: `${localizeCountry(u.country, locale)} · ${localizeMajorOrField(u.programMajor, locale)}`,
          date: deadline,
          status: savedUniStatusLabel(deadline),
          daysRemaining: daysUntil(now, deadline),
          source: u.websiteUrl || null,
          saved: true,
          recommended: false,
          country: localizeCountry(u.country, locale),
          rawCountry: u.country,
          universityId: u.id,
          matchScore: scores?.matchScore ?? null,
          assessment: scores?.assessment ?? null,
          probability: ADMISSION_PROBABILITY,
        });
      }
    }

    // --- User milestones ---
    items.push(...otherDates);
    const universityNames = new Map(uniRows.map(u => [u.id, u.name]));
    const shown = new Set(items.filter(item => item.type === "scholarship").map(item => item.id));
    const selected = allScholarships.filter(row => shown.has("sch-" + row.id));
    const localized = await roadmapLanguage(locale, selected);
    const awardById = new Map(selected.map(row => ["sch-" + row.id, row]));
    for (const item of items) {
      if (item.type !== "scholarship") continue;
      const original = awardById.get(item.id);
      if (!original) continue;
      item.title = localized.language.text(original.title, item.title);
      item.subtitle = localized.language.text(original.provider, item.subtitle);
    }
    for (const t of tasks) {
      const due = isoDateOr(t.dueDate);
      const task = localized.task({ ...t, universityName: t.universityId ? universityNames.get(t.universityId) : null });
      items.push({
        id: `task-${t.id}`,
        taskId: t.id,
        type: "milestone",
        title: task.title,
        subtitle: task.category,
        date: due,
        status: t.isCompleted ? "COMPLETED" : "PENDING",
        daysRemaining: daysUntil(now, due),
        source: null,
        saved: false,
      });
    }

    // --- Application deadlines (from the universal tracker) ---
    for (const a of appRows) {
      if (a.status === "withdrawn") continue;
      const due = isoDateOr(a.deadline);
      const cycle = localizeApplicationCycleRow({ intake: a.intakeTerm, applicationType: a.applicationRound }, locale);
      items.push({
        id: `app-${a.id}`,
        type: "application",
        title: `${a.universityName}${a.programName ? ` — ${a.programName}` : ""}`,
        subtitle: [cycle.applicationType, cycle.intake].filter(Boolean).join(" · "),
        date: due,
        status: String(a.status || "PENDING").toUpperCase(),
        daysRemaining: daysUntil(now, due),
        source: a.portalUrl || null,
        saved: true,
      });
    }

    // --- Test dates (IELTS / SAT / TOEFL / Duolingo / GRE) ---
    for (const b of bookings) {
      const testDay = isoDateOr(b.testDate);
      items.push({
        id: `test-${b.id}`,
        type: "test",
        title: `${b.testType.toUpperCase()} test${b.location ? ` — ${b.location}` : ""}`,
        subtitle: b.registered ? "Registered" : "Not registered yet",
        testType: b.testType,
        testDateKind: "booking",
        testLocation: b.location,
        testRegistered: b.registered,
        date: testDay,
        status: b.registered ? "REGISTERED" : "PENDING",
        daysRemaining: daysUntil(now, testDay),
        source: null,
        saved: true,
      });
    }

    const bookedTestDates = new Set(bookings.map((b) => `${String(b.testType).toLowerCase()}|${isoDateOr(b.testDate)}`));
    for (const plan of plans) {
      const examDate = isoDateOr(plan.nextTestDate);
      const targetDate = isoDateOr(plan.targetDate);
      for (const [testDateKind, candidateDate] of [["planned_exam", examDate], ["preparation_target", targetDate]] as const) {
        if (!candidateDate) continue;
        const isExam = testDateKind === "planned_exam";
        if (isExam && bookedTestDates.has(`${plan.testType.toLowerCase()}|${candidateDate}`)) continue;
        items.push({
          id: `test-plan-${plan.id}-${candidateDate}${isExam ? "" : "-target"}`,
          type: "test",
          title: isExam ? `${plan.testType.toUpperCase()} exam date` : `${plan.testType.toUpperCase()} preparation target`,
          subtitle: plan.currentScore == null ? "Study plan" : `Current ${plan.currentScore}; target ${plan.targetScore ?? "—"}`,
          testType: plan.testType,
          testDateKind,
          testRegistered: false,
          date: candidateDate,
          status: "PENDING",
          daysRemaining: daysUntil(now, candidateDate),
          source: null,
          saved: true,
        });
      }
    }

    // --- Shortlist suggestions (outside the student's saved list) ---
    // Placed after the saved sections: the backwards planner shows them with
    // `recommended: true` and their assessment (fit interval + coverage),
    // nearest verified deadline when one is actually on file.
    for (const { row: u } of recommendedUnis) {
      const scores = scoreOf(u);
      const deadline = resolvedUniDeadline(u);
      items.push({
        id: `uni-${u.id}`,
        type: "university",
        title: u.name,
        subtitle: `${localizeCountry(u.country, locale)} · ${localizeMajorOrField(u.programMajor, locale)}`,
        date: deadline,
        status: savedUniStatusLabel(deadline),
        daysRemaining: deadline ? daysUntil(now, deadline) : null,
        source: u.websiteUrl || null,
        saved: false,
        recommended: true,
        country: localizeCountry(u.country, locale),
        rawCountry: u.country,
        universityId: u.id,
        matchScore: scores?.matchScore ?? null,
        assessment: scores?.assessment ?? null,
        probability: ADMISSION_PROBABILITY,
      });
    }

    // Sort: items with dates first, nearest first; items without dates last.
    items.sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return new Date(a.date).getTime() - new Date(b.date).getTime();
    });

    // Urgency buckets: 🔴 critical (≤14d) · 🟠 soon (≤45d) · 🟡 planned
    const withUrgency = items.map((item) => ({ ...item, urgency: urgencyFor(item.daysRemaining) }));
    const critical = withUrgency.filter((i) => i.urgency === "critical").length;
    const soon = withUrgency.filter((i) => i.urgency === "soon").length;

    return privateNoStoreJson({ items: withUrgency, summary: { critical, soon, total: withUrgency.length } });
  } catch (error) {
    console.error("GET /api/deadlines error:", error);
    return NextResponse.json({ error: "Failed to load deadlines" }, { status: 500 });
  }
}
