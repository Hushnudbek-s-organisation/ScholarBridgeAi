import { parseApplicantContext } from "@/lib/applicantContext";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { studentProfiles } from "@/db/schema";
import { seedForRequest } from "@/db/requestSeed";
import { hashPassword, passwordPolicyProblem, sanitizeProfile } from "@/lib/password";
import { awardPoints } from "@/lib/gamification";
import { ensureReferralCode, applyReferralCodeToProfile } from "@/lib/referrals";
import { recordVisit } from "@/lib/visits";
import { authenticate, sessionCookieHeader } from "@/lib/auth";
import { LIMITS, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { checkSharedRateLimit } from "@/lib/rate-limit-shared";
import { clampString, readJsonBody } from "@/lib/request";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { isUniqueViolation } from "@/lib/db-errors";
import { consumeEmailProof, normalizedMailbox } from "@/lib/emailVerification";
import { createGoogleProfile } from "@/lib/google/flows";
import { googleClientId } from "@/lib/google/config";
import { parseStudyInterestSelections } from "@/lib/studyInterests";

/** Detect a schema-mismatch error (new columns missing in the database). */
function isMissingColumnsError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err);
  return (
    msg.includes("does not exist") ||
    msg.includes("column") ||
    msg.includes("referral_code") ||
    msg.includes("onboarding_step")
  );
}

/**
 * GET /api/profiles
 *
 * Privacy: this used to return EVERY student profile (names, emails, GPAs,
 * budgets) to any anonymous caller. It is now session-scoped:
 *  - signed-in student → only their own profile
 *  - signed-in admin   → all profiles (user administration)
 *  - anonymous         → 401
 */
export async function GET(req: Request) {
  try {
    const auth = await authenticate(req);
    if (!auth.ok) {
      return privateNoStoreJson(
        { error: auth.error, code: auth.code },
        { status: auth.status, headers: { "Cache-Control": "no-store" } }
      );
    }

    await seedForRequest("catalogue");

    if (auth.session.isAdmin) {
      const profiles = await db.select().from(studentProfiles);
      return privateNoStoreJson({ profiles: profiles.map((p) => sanitizeProfile(p)) });
    }

    return privateNoStoreJson({ profiles: [sanitizeProfile(auth.session.profile)] });
  } catch (error) {
    console.error("GET /api/profiles error:", error);
    if (isMissingColumnsError(error)) {
      return privateNoStoreJson(
        {
          error:
            "Database schema is out of date. The application is configured to NEVER modify the database automatically. Please review the app schema vs your Supabase schema and align them manually.",
        },
        { status: 500 }
      );
    }
    return privateNoStoreJson({ error: "Failed to fetch student profiles" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const ip = clientIp(req);
    const limit = await checkSharedRateLimit(`signup:ip:${ip}`, LIMITS.signUp);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec);

    const parsed = await readJsonBody<Record<string, any>>(req, 64 * 1024);
    if (!parsed.ok) {
      return privateNoStoreJson({ error: parsed.error, code: parsed.code }, { status: parsed.status });
    }
    const body = parsed.body;
    let applicantContext;
    try{applicantContext=parseApplicantContext(body.applicantContext);}
    catch(error){return privateNoStoreJson({error:error instanceof Error?error.message:"Invalid applicant context",code:"applicant_context_invalid"},{status:400});}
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

    // Sign up: one account per email (case-insensitive). If the email already
    // has an account, the visitor must sign in instead of creating a second
    // profile — otherwise email+password sign-in would be ambiguous.
    const emailInput = normalizedMailbox(body.email);
    if (!emailInput) {
      return privateNoStoreJson(
        { error: "Please provide a valid email address", code: "invalid_email" },
        { status: 400 }
      );
    }
    // The Telegram placeholder domain is reserved for accounts created by the
    // bot — letting anyone claim tg<id>@… would hijack that Telegram sign-in.
    if (isTelegramPlaceholderEmail(emailInput)) {
      return privateNoStoreJson(
        { error: "Please provide a valid email address", code: "invalid_email" },
        { status: 400 }
      );
    }
    const usingGoogle = body.googleProof !== undefined;
    const verificationRequired = () => privateNoStoreJson(
      { error: "Verify your email address before continuing.", code: "verification_required" },
      { status: 403 }
    );
    if (usingGoogle ? !googleClientId() || typeof body.googleProof !== "string" :
      typeof body.emailProof !== "string") return verificationRequired();

    // Parse preferredCountries if passed as array. Nothing is invented when
    // the student has not chosen: the column stays NULL (= "not chosen yet").
    let countriesStr: string | null = null;
    if (body.preferredCountries) {
      if (typeof body.preferredCountries === "string") {
        countriesStr = body.preferredCountries;
      } else {
        countriesStr = JSON.stringify(body.preferredCountries);
      }
    }

    // NEVER fabricate academic data (spec §19): empty/missing answers are
    // stored as NULL, not as fake defaults (3.5 GPA, IELTS 7.0, SAT 1350,
    // $25 000 budget, a fabricated target major / degree / country list).
    // NULL is what the engines read as "unknown", so a half-filled profile
    // produces honest "not enough data" answers instead of a personalised-
    // looking score built on numbers the student never entered.
    const numOrNull = (v: unknown): number | null => {
      if (v === null || v === undefined || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    // Test scores must be positive — a 0 (or negative) is not a real score.
    const scoreOrNull = (v: unknown): number | null => {
      const n = numOrNull(v);
      return n !== null && n > 0 ? n : null;
    };
    // Only a verified Google identity may create a passwordless web account.
    const plainPassword = !usingGoogle && typeof body.password === "string" ? body.password.trim() : "";
    if (!usingGoogle) {
      const policyProblem = passwordPolicyProblem(plainPassword);
      if (policyProblem) {
        // `reason` lets the wizard say "choose a less common password" instead
        // of the misleading length message it used to show for every refusal.
        return privateNoStoreJson(
          { error: policyProblem.message, code: "weak_password", reason: policyProblem.problem },
          { status: 400 }
        );
      }
    }

    let newProfile: typeof studentProfiles.$inferSelect;
    try {
      const values: typeof studentProfiles.$inferInsert = {
        name: clampString(body.name, 120) || "New Student Profile",
        email: emailInput,
        degreeLevel: clampString(body.degreeLevel, 60) || null,
        targetMajor: isExploringInterests ? "" : clampString(body.targetMajor, 160) || null,
        studyInterests: submittedStudyInterests ? JSON.stringify(submittedStudyInterests) : undefined,
        applicantContext,
        gpa: scoreOrNull(body.gpa),
        gpaScale: scoreOrNull(body.gpaScale),
        ieltsScore: scoreOrNull(body.ieltsScore),
        toeflScore: scoreOrNull(body.toeflScore),
        satScore: scoreOrNull(body.satScore),
        greScore: scoreOrNull(body.greScore),
        budgetAnnualUsd:
          numOrNull(body.budgetAnnualUsd) != null && Number(body.budgetAnnualUsd) >= 0
            ? Math.round(Number(body.budgetAnnualUsd))
            : null,
        preferredCountries: countriesStr,
        // The legacy boolean is kept for compatibility; only explicit yes is
        // true. The nullable column preserves "not answered" separately from
        // an explicit no.
        needScholarship: body.needScholarship === true,
        needsFinancialAid:
          typeof body.needsFinancialAid === "boolean" ? body.needsFinancialAid : null,
        extracurriculars: clampString(body.extracurriculars, 4000) || null,
        workExperienceYears: numOrNull(body.workExperienceYears),
        researchPublications: numOrNull(body.researchPublications),
        preferredLocale: body.preferredLocale === "uz" || body.preferredLocale === "ru" ? body.preferredLocale : "en",
        // The onboarding wizard saves the step it will resume from on EVERY
        // save — including the very first one, which creates the account. Without
        // this a student who reloads (or comes back on another device) after
        // step 1 was sent back to step 1 with the form empty, even though the
        // account already existed. Clamped to the wizard's 8 steps.
        onboardingStep: Math.min(Math.max(Number(body.onboardingStep) || 0, 0), 3),
        onboardingCompleted: body.onboardingCompleted === true && body.onboardingStep === 3,
      };
      const verified = usingGoogle
        ? await createGoogleProfile(req, body.googleProof, values)
        : await db.transaction(async (tx) => {
            if (!await consumeEmailProof(tx, emailInput, "signup", body.emailProof)) return null;
            const [existing] = await tx.select({ id: studentProfiles.id }).from(studentProfiles)
              .where(sql`lower(${studentProfiles.email}) = ${emailInput}`).limit(1);
            if (existing) return "taken" as const;
            const [created] = await tx.insert(studentProfiles).values({
              ...values, passwordHash: hashPassword(plainPassword), passwordChangedAt: new Date(),
            }).returning();
            return created;
          });
      if (!verified) return verificationRequired();
      if (verified === "taken") return privateNoStoreJson(
        { error: "This email already has an account. Sign in instead.", code: "email_taken" },
        { status: 409 }
      );
      newProfile = verified;
    } catch (err) {
      // Two sign-ups for the same address at the same moment: the earlier
      // existence check cannot cover this, so the unique index does.
      if (isUniqueViolation(err)) {
        return privateNoStoreJson(
          {
            error:
              "An account with this email already exists. Close this window and use Sign in instead.",
            code: "email_taken",
          },
          { status: 409 }
        );
      }
      throw err;
    }

    // Analytics: attribute the signup to the anonymous visitor cookie so the
    // admin dashboard can show the visitor → signup funnel. Never throws.
    try {
      await recordVisit({
        eventType: "signup",
        path: "/",
        profileId: newProfile.id,
        locale: newProfile.preferredLocale,
        headers: req.headers,
      });
    } catch (err) {
      console.warn("Failed to record signup analytics:", err);
    }

    // Welcome points for the new student (idempotent per profile).
    try {
      await awardPoints(newProfile.id, 20, "profile_created", newProfile.id);
    } catch (err) {
      console.error("Failed to award welcome points:", err);
    }

    // Referral system: generate the new profile's own unique code, and if a
    // ?ref= code was stored (from the signup link) apply it to referred_by.
    try {
      await ensureReferralCode(newProfile.id);
      if (body.referralCode) {
        const applied = await applyReferralCodeToProfile(newProfile.id, body.referralCode);
        if (applied.error === "SELF") {
          console.warn("Self-referral blocked for profile", newProfile.id);
        }
      }
    } catch (err) {
      console.error("Failed to set up referral for new profile:", err);
    }

    // The referral setup above CHANGED the row (its own code, and referred_by
    // when a ?ref= code was applied), so the freshly inserted object would ship
    // a stale `referredBy: null` to the client — which stores this payload as
    // the active profile. Re-read the row so the response, the database and
    // every later screen agree.
    const [freshProfile] = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, newProfile.id));

    // The new account is immediately the caller's session — the browser gets
    // a signed HttpOnly cookie, not just an id to keep in localStorage.
    const profileForClient = freshProfile ?? newProfile;
    const response = privateNoStoreJson({ profile: sanitizeProfile(profileForClient) });
    response.headers.set("Set-Cookie", sessionCookieHeader(profileForClient, req));
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    console.error("POST /api/profiles failed");
    // Unique-violation on email (race, or the legacy default email reused).
    if (isUniqueViolation(error)) {
      return privateNoStoreJson(
        {
          error:
            "An account with this email already exists. Close this window and use Sign in instead.",
        },
        { status: 409 }
      );
    }
    if (isMissingColumnsError(error)) {
      return privateNoStoreJson(
        {
          error:
            "Database schema is out of date. The application is configured to NEVER modify the database automatically. Please review the app schema vs your Supabase schema and align them manually.",
        },
        { status: 500 }
      );
    }
    return privateNoStoreJson({ error: "Failed to create student profile" }, { status: 500 });
  }
}
