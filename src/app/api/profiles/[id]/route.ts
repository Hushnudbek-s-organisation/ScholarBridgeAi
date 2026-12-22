import {parseExamInput} from "@/lib/examRecords";
import { postgresId } from "@/lib/pagination";
import { parseApplicantContext } from "@/lib/applicantContext";
import { normalizeAssessmentPreferencesForWrite } from "@/lib/assessmentStored";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { db } from "@/db";
import { studentProfiles } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { hashPassword, passwordPolicyProblem, sanitizeProfile } from "@/lib/password";
import { consumeEmailProof, normalizedMailbox } from "@/lib/emailVerification";
import { completeReferralIfDue, activateReferralReward } from "@/lib/referrals";
import { requireAdmin, requireProfileAccess, sessionCookieHeader, invalidateAuthCacheForProfile } from "@/lib/auth";
import { clampString, optionalNumber, readJsonBody } from "@/lib/request";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { currentOwnerId } from "@/lib/ownership/service";
import { writeAudit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { parseStudyInterestSelections } from "@/lib/studyInterests";
import { invalidateProfileMatchCache } from "@/lib/catalogCache";
import { invalidateDashboardRecommendationsForProfile } from "@/lib/dashboardRecommendationCache";
import { awardSchollyPoints } from "@/lib/scholly-points.server";
import { missingSchollyProfileFields } from "@/lib/scholly-mission-store.server";
import type { SchollyProfileField } from "@/lib/scholly-missions";

// Stored as ledger entity IDs. Keep the numbers stable if mission fields are reordered.
const SCHOLLY_PROFILE_FIELD_REWARD_IDS: Record<SchollyProfileField, number> = {
  country: 1,
  targetMajor: 2,
  degreeLevel: 3,
  gpa: 4,
  ieltsScore: 5,
  budgetAnnualUsd: 6,
  preferredCountries: 7,
};

/**
 * Authorization: identity comes from the signed session cookie — never from an
 * id in the body or the URL. The owner may read/update their own profile; a
 * live admin (is_admin) may read/update/delete any profile.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const profileId = postgresId(id);
    if (profileId === null) return privateNoStoreJson({ error: "Invalid id" }, { status: 400 });

    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return privateNoStoreJson(
        { error: access.error, code: access.code },
        { status: access.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [profile] = await db.select().from(studentProfiles).where(eq(studentProfiles.id, profileId));

    if (!profile) {
      return privateNoStoreJson({ error: "Profile not found" }, { status: 404 });
    }

    // Never send the password hash to the browser.
    return privateNoStoreJson({ profile: sanitizeProfile(profile) });
  } catch (error) {
    console.error("GET /api/profiles/[id] error:", error);
    return privateNoStoreJson({ error: "Failed to fetch profile" }, { status: 500 });
  }
}


/**
 * Postgres `undefined_column` (42703) — the migration was not applied. Matched on
 * the SQLSTATE when the driver exposes it, and on the message otherwise, so the
 * check works with both the pg error and a wrapped driver error.
 */
function isMissingColumnError(error: unknown): boolean {
  const code = (error as { code?: unknown })?.code;
  if (code === "42703") return true;
  const message = (error as { message?: unknown })?.message;
  return typeof message === "string" && /column .* does not exist/i.test(message);
}

/**
 * Field coercers for the "complete profile" inputs.
 *
 * `undefined` means "not sent" → the column is left untouched. An empty
 * string/array means "cleared" → NULL. Values are never invented.
 */
/**
 * PATCH semantics for a nullable column: absent key = leave unchanged,
 * explicit null/"" = clear to NULL (unknown), otherwise the parsed number.
 */
function patchNumber(
  value: unknown,
  opts: { min: number; max: number; integer?: boolean },
): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return optionalNumber(value, opts);
}

/** Same semantics for nullable text: absent = unchanged, blank = NULL. */
function patchText(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  const text = clampString(value, max);
  return text.length ? text : null;
}

function numField(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/** Round an optional number for integer columns, preserving null/undefined. */
function roundOpt(value: number | null | undefined): number | null | undefined {
  return typeof value === "number" ? Math.round(value) : value;
}

function boolField(value: unknown): boolean | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return Boolean(value);
}

function textField(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  const text = clampString(value, max);
  return text.length ? text : null;
}

/** Accept an array (or a JSON/comma string) and store it as a JSON array. */
function jsonListField(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const items = Array.isArray(value)
    ? value
    : String(value)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
  const clean = items
    .map((item) => clampString(typeof item === "string" ? item : JSON.stringify(item), 300))
    .filter(Boolean)
    .slice(0, 60);
  return clean.length ? JSON.stringify(clean) : null;
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const profileId = postgresId(id);
    if (profileId === null) return privateNoStoreJson({ error: "Invalid id" }, { status: 400 });

    // Authorization: session owner or live admin. `requesterId` in the body is
    // ignored — it was forgeable.
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return privateNoStoreJson(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }

    const parsed = await readJsonBody<Record<string, any>>(req);
    if (!parsed.ok) {
      return privateNoStoreJson({ error: parsed.error, code: parsed.code }, { status: parsed.status });
    }
    const body = parsed.body;
    let applicantContext;
    try{applicantContext=parseApplicantContext(body.applicantContext);}
    catch(error){return privateNoStoreJson({error:error instanceof Error?error.message:"Invalid applicant context",code:"applicant_context_invalid"},{status:400});}
    let exams;
    try{exams={greScore:parseExamInput("gre",body.greScore),ieltsScore:parseExamInput("ielts",body.ieltsScore),satScore:parseExamInput("sat",body.satScore),actScore:parseExamInput("act",body.actScore),duolingoScore:parseExamInput("duolingo",body.duolingoScore),toeflScore:parseExamInput("toefl",body.toeflScore,"120")};}
    catch{return privateNoStoreJson({error:"Invalid exam range, step or numeric format",code:"academic_input_invalid"},{status:400});}
    // Preference modes (must / prefer / no_preference + the study_load and
    // delivery_mode axes). Invalid input is rejected rather than silently
    // dropped, because a lost `must` would quietly change an assessment.
    let assessmentPreferences: ReturnType<typeof normalizeAssessmentPreferencesForWrite> | undefined;
    if (body.assessmentPreferences !== undefined) {
      if (body.assessmentPreferences === null) {
        assessmentPreferences = null;
      } else {
        const normalised = normalizeAssessmentPreferencesForWrite(body.assessmentPreferences);
        if (!normalised) {
          return privateNoStoreJson(
            { error: "Invalid assessment preferences", code: "assessment_preferences_invalid" },
            { status: 400 }
          );
        }
        assessmentPreferences = normalised;
      }
    }
    const hasStudyInterests = body.studyInterests !== undefined;
    const submittedStudyInterests = hasStudyInterests
      ? parseStudyInterestSelections(body.studyInterests)
      : null;
    if (hasStudyInterests && !submittedStudyInterests) {
      return privateNoStoreJson(
        { error: "Choose at least one valid study interest", code: "study_interests_invalid" },
        { status: 400 }
      );
    }
    const isExploringInterests =
      submittedStudyInterests?.length === 1 && submittedStudyInterests[0]?.kind === "exploring";

    // Stored as a JSON array string. Anything that is not an array or a
    // string (e.g. an object) is ignored rather than crashing the insert.
    let countriesStr: string | undefined;
    if (Array.isArray(body.preferredCountries)) {
      countriesStr = JSON.stringify(
        body.preferredCountries
          .filter((c: unknown) => typeof c === "string")
          .map((c: string) => clampString(c, 80))
          .filter(Boolean)
          .slice(0, 40)
      );
    } else if (typeof body.preferredCountries === "string" && body.preferredCountries.trim()) {
      countriesStr = clampString(body.preferredCountries, 4000);
    }

    const actorIsTarget = access.session.profile.id === profileId;
    if (!actorIsTarget && (body.password !== undefined || body.email !== undefined)) {
      return privateNoStoreJson({ error: "Use Accounts recovery to update a student's credentials.", code: "recovery_required" }, { status: 403 });
    }

    // Email change: it must not collide with another account's email
    // (one account per email — that's what makes sign-in work).
    const [current] = await db
      .select({ email: studentProfiles.email })
      .from(studentProfiles)
      .where(eq(studentProfiles.id, profileId));
    if (!current) {
      return privateNoStoreJson({ error: "Profile not found" }, { status: 404 });
    }
    const requestedEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const changedEmail = requestedEmail && requestedEmail !== current.email.trim().toLowerCase() ? requestedEmail : null;
    if (changedEmail) {
      // Reserved for bot-created accounts (see /api/profiles POST).
      if (!normalizedMailbox(changedEmail) || isTelegramPlaceholderEmail(changedEmail)) {
        return privateNoStoreJson(
          { error: "Please provide a valid email address", code: "invalid_email" },
          { status: 400 }
        );
      }
    }

    // Password change: only when a new one is supplied, and it must satisfy
    // the password policy (min 8 chars, not a common password).
    const newPasswordPlain =
      typeof body.password === "string" && body.password.trim() ? body.password.trim() : "";
    if (newPasswordPlain) {
      const policyProblem = passwordPolicyProblem(newPasswordPlain);
      if (policyProblem) {
        return privateNoStoreJson(
          { error: policyProblem.message, code: "weak_password", reason: policyProblem.problem },
          { status: 400 }
        );
      }
    }
    const newPasswordHash = newPasswordPlain ? hashPassword(newPasswordPlain) : undefined;


    const updateProfile = (connection: Pick<typeof db, "update">) => connection.update(studentProfiles)
      .set({
        name: body.name !== undefined ? clampString(body.name, 120) : undefined,
        // An empty email would break sign-in — leave the stored one untouched.
        email: changedEmail ?? undefined,
        passwordHash: newPasswordHash,
        passwordChangedAt: newPasswordHash ? new Date() : undefined,
        // Text fields can now be cleared to NULL ("not chosen yet").
        degreeLevel: patchText(body.degreeLevel, 60),
        // Keep legacy callers' blank value as a no-op, except an explicit
        // exploration selection, which must never be stored as a literal major.
        targetMajor: isExploringInterests ? "" : patchText(body.targetMajor, 160),
        studyInterests: submittedStudyInterests ? JSON.stringify(submittedStudyInterests) : undefined,
        // Numbers: `Number("abc")` is NaN and Postgres would store NaN in a
        // double column. Clearing a field (null/"") now stores NULL — the
        // column is nullable on purpose, so "I don't know this yet" is
        // representable and every engine reads it as unknown.
        applicantContext,
        gpa: patchNumber(body.gpa, { min: 0, max: 100 }),
        gpaScale: patchNumber(body.gpaScale, { min: 1, max: 100 }),
        // Test scores: null/0/negative -> NULL (a 0 is not a real score).
        // Integer columns are rounded — "95.5" would otherwise be a 500.
        ieltsScore: exams.ieltsScore,
        toeflScore: exams.toeflScore,
        satScore: exams.satScore,
        greScore: exams.greScore,
        budgetAnnualUsd: patchNumber(body.budgetAnnualUsd, { min: 0, max: 10_000_000, integer: true }),
        preferredCountries: countriesStr,
        needScholarship:
          typeof body.needScholarship === "boolean" ? body.needScholarship : undefined,
        extracurriculars: textField(body.extracurriculars, 4000),
        workExperienceYears: patchNumber(body.workExperienceYears, { min: 0, max: 80, integer: true }),
        researchPublications: patchNumber(body.researchPublications, { min: 0, max: 1000, integer: true }),
        preferredLocale:
          body.preferredLocale === "en" || body.preferredLocale === "ru" || body.preferredLocale === "uz"
            ? body.preferredLocale
            : undefined,
        // --- Complete profile (Academic / Personal / Financial / Activities /
        //     Achievements / Goals). Never invent values: absent fields stay
        //     untouched, empty ones become NULL (spec §19).
        actScore: exams.actScore,
        duolingoScore: exams.duolingoScore,
        apCourses: jsonListField(body.apCourses),
        ibCourses: jsonListField(body.ibCourses),
        aLevelSubjects: jsonListField(body.aLevelSubjects),
        courseworkNotes: textField(body.courseworkNotes, 2000),
        country: textField(body.country, 80),
        age: roundOpt(numField(body.age)),
        graduationYear: roundOpt(numField(body.graduationYear)),
        familyIncomeUsd: roundOpt(numField(body.familyIncomeUsd)),
        needsFinancialAid: boolField(body.needsFinancialAid),
        requiresFullScholarship: boolField(body.requiresFullScholarship),
        leadership: jsonListField(body.leadership),
        volunteering: jsonListField(body.volunteering),
        sports: jsonListField(body.sports),
        clubs: jsonListField(body.clubs),
        researchExperience: jsonListField(body.researchExperience),
        projects: jsonListField(body.projects),
        olympiads: jsonListField(body.olympiads),
        awards: jsonListField(body.awards),
        competitions: jsonListField(body.competitions),
        certificates: jsonListField(body.certificates),
        targetUniversities: jsonListField(body.targetUniversities),
        careerGoal: textField(body.careerGoal, 500),
        // NOT NULL column — only ever true/false, never null.
        dataShareConsent:
          body.dataShareConsent === undefined ? undefined : Boolean(body.dataShareConsent),
        dataShareConsentAt:
          body.dataShareConsent === true && !body.dataShareConsentAt ? new Date() : undefined,
        // Onboarding wizard persistence (resume support)
        onboardingStep:
          optionalNumber(body.onboardingStep, { min: 0, max: 3, integer: true }) ?? undefined,
        onboardingCompleted: body.onboardingCompleted !== undefined ? !!body.onboardingCompleted : undefined,
        // Preference modes: absent = unchanged, explicit null = cleared (the
        // legacy reader migration then applies again).
        assessmentPreferences,
        updatedAt: new Date(),
      })
      .where(eq(studentProfiles.id, profileId))
      .returning();

    let schollyPointsAwarded = 0;
    const result = actorIsTarget ? await db.transaction(async (tx) => {
      const [previous] = await tx.select().from(studentProfiles)
        .where(eq(studentProfiles.id, profileId)).for("no key update");
      if (changedEmail) {
        // Check ownership before disclosing whether the address is taken.
        if (!await consumeEmailProof(tx, changedEmail, `change:${profileId}`, body.emailProof)) return [];
        const [taken] = await tx.select({ id: studentProfiles.id }).from(studentProfiles)
          .where(sql`lower(${studentProfiles.email}) = ${changedEmail} AND ${studentProfiles.id} != ${profileId}`)
          .limit(1);
        if (taken) return "taken" as const;
      }
      const updated = await updateProfile(tx);
      if (previous && updated[0]) {
        const stillMissing = new Set(missingSchollyProfileFields(updated[0]));
        const filled = missingSchollyProfileFields(previous).filter(field => !stillMissing.has(field));
        for (const field of filled) {
          const award = await awardSchollyPoints(profileId, "profile_field_filled", `field:${field}`, tx,
            { relatedEntityId: SCHOLLY_PROFILE_FIELD_REWARD_IDS[field] });
          schollyPointsAwarded += award.points;
        }
      }
      return updated;
    }) : await updateProfile(db);
    if (result === "taken") {
      return privateNoStoreJson({ error: "This email is already used by another account" }, { status: 409 });
    }
    const [updatedProfile] = result;
    if (changedEmail && !updatedProfile) {
      return privateNoStoreJson({ error: "Verify your new email address.", code: "verification_required" }, { status: 403 });
    }

    // When the profile reaches completion, complete any pending referral.
    if (updatedProfile) {
      try {
        await completeReferralIfDue(profileId);
      } catch (err) {
        console.error("Failed to complete referral:", err);
      }
      // Referral v2: when onboarding is completed, activate the referrer's
      // reward server-side (idempotent — guarded by referral_rewarded).
      if (updatedProfile.onboardingCompleted) {
        try {
          const reward = await activateReferralReward(profileId);
          if (reward.ok) {
            console.log(
              `Referral activated: profile ${profileId} → referrer +1 point (${reward.points} total${reward.premiumGranted ? ", premium granted" : ""})`
            );
          }
        } catch (err) {
          console.error("Failed to activate referral reward:", err);
        }
      }
    }

    // The student's own view of every match/score must reflect the edit
    // immediately — drop the short-lived derived match inputs for this profile.
    invalidateProfileMatchCache(profileId);
    if (updatedProfile) {
      invalidateAuthCacheForProfile(profileId);
      await invalidateDashboardRecommendationsForProfile(profileId);
    }
    const response = privateNoStoreJson({ profile: sanitizeProfile(updatedProfile), schollyPointsAwarded });
    /**
     * Re-issue the cookie ONLY for the account that changed its own password.
     *
     * This used to fire on every password write. When an admin edited another
     * account — a support reset — the response carried a session cookie signed
     * for THAT STUDENT, so the admin's browser was silently switched into the
     * student's account: the admin lost their own session, and every later
     * action was recorded against the student instead. A password reset must
     * never hand the actor a session on someone else's account.
     */
    if (newPasswordHash && updatedProfile && actorIsTarget) {
      response.headers.set(
        "Set-Cookie",
        sessionCookieHeader({ id: updatedProfile.id, passwordHash: newPasswordHash }, req)
      );
    }
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    console.error("PUT /api/profiles/[id] failed");
    // Reported before the generic fallback on purpose: a missing column must
    // never be presented as a plain "failed to update" (nor as a success).
    // (Handled at the end of this block so the unique-email check stays first.)
    // Race on the unique email index.
    if (isUniqueViolation(error)) {
      return privateNoStoreJson(
        { error: "This email is already used by another account" },
        { status: 409 }
      );
    }
    // A missing column is a DEPLOYMENT problem, not a user error: the migration
    // that adds `assessment_preferences` has not been applied to this database.
    // Say so explicitly instead of reporting a generic failure — a silent
    // "saved" here would be worse than the error, because the student's required
    // choices would be silently dropped from their assessment.
    if (isMissingColumnError(error)) {
      console.error(
        "PUT /api/profiles/[id]: missing column — apply supabase/add_assessment_preferences_2026-11-11.sql"
      );
      return privateNoStoreJson(
        {
          error:
            "Preference storage is not available on this deployment yet. Your previous settings were kept; nothing was saved.",
          code: "assessment_preferences_unavailable",
        },
        { status: 503 }
      );
    }
    return privateNoStoreJson({ error: "Failed to update profile" }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const profileId = postgresId(id);
    if (profileId === null) return privateNoStoreJson({ error: "Invalid id" }, { status: 400 });

    // Only a live admin may delete a profile (deleting is destructive).
    const access = await requireAdmin(req);
    if (!access.ok) {
      return privateNoStoreJson({ error: access.error, code: access.code }, { status: access.status });
    }

    if (!Number.isInteger(profileId) || profileId <= 0) {
      return privateNoStoreJson({ error: "Invalid profile id" }, { status: 400 });
    }
    // The platform owner cannot be deleted — transfer ownership first.
    if ((await currentOwnerId()) === profileId) {
      return privateNoStoreJson(
        { error: "This account owns the platform. Transfer ownership before deleting it.", code: "owner_protected" },
        { status: 409 }
      );
    }

    await db.delete(studentProfiles).where(eq(studentProfiles.id, profileId));
    await invalidateDashboardRecommendationsForProfile(profileId);
    await writeAudit({
      entityType: "admin_role",
      entityId: profileId,
      fieldChanged: "profile_deleted",
      oldValue: null,
      newValue: true,
      source: `admin:${access.session.profile.id}`,
      actor: "ADMIN",
    }).catch(() => {});
    return privateNoStoreJson({ success: true });
  } catch (error) {
    console.error("DELETE /api/profiles/[id] error:", error);
    return privateNoStoreJson({ error: "Failed to delete profile" }, { status: 500 });
  }
}
