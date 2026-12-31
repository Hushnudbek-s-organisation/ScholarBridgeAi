import { NextResponse } from "next/server";
import { writingReferenceNotes } from "@/lib/ai/writingReferenceNotes";
import { db } from "@/db";
import { applications, essayVersions, studentProfiles } from "@/db/schema";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { requireProfileAccess, requireRowAccess } from "@/lib/auth";
import { premiumGate } from "@/lib/premium";
import { readJsonBody, clampString, optionalNumber, positiveInt } from "@/lib/request";
import { analyzeEssay, compareVersions, type EssayType } from "@/lib/essay";
import { scoreConversationBehaviors } from "@/lib/ai/behaviorScore";
import { recordDailyActivity } from "@/lib/gamification";
import { awardSchollyPoints } from "@/lib/scholly-points.server";
import { schollySopCandidates, SCHOLLY_SOP_DAILY_PARAGRAPHS } from "@/lib/scholly-sop-reward.server";
import { logSchollyEvent } from "@/lib/scholly-events";

/**
 * Essay versions + rubric (#8).
 *
 * The rubric numbers are computed by src/lib/essay.ts from the text itself —
 * never by a model. Two readers get the same score, and a student who improves
 * a draft can see the number move for a reason they can verify. `aiFeedback`
 * is the only field a model writes.
 */

const ESSAY_TYPES = ["sop", "personal_statement", "why_us", "supplemental", "scholarship"];
const MAX_CHARS = 60_000; // ~9k words, far above any real limit

function parseType(value: unknown): EssayType {
  return ESSAY_TYPES.includes(String(value)) ? (String(value) as EssayType) : "sop";
}

function parseWordLimit(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  return optionalNumber(value, { min: 1, max: 5000, integer: true }) ?? null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const profileId = Number(searchParams.get("profileId"));
    if (!profileId) {
      return NextResponse.json({ error: "profileId is required" }, { status: 400 });
    }
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error, code: access.code }, { status: access.status });
    }
    const locked = await premiumGate(access.session.profile.id, "ai_essay");
    if (locked) return locked;

    const type = searchParams.get("essayType");
    const applicationId = positiveInt(searchParams.get("applicationId"));
    let universityId = positiveInt(searchParams.get("universityId"));
    if (applicationId) {
      const [application] = await db
        .select({ universityId: applications.universityId })
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.profileId, profileId)))
        .limit(1);
      if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
      // The owned application row, never a caller-provided ID, is authoritative.
      universityId = application.universityId;
    }
    const contextFilter = universityId != null
      ? or(eq(essayVersions.universityId, universityId), isNull(essayVersions.universityId))
      : isNull(essayVersions.universityId);
    const rows = await db
      .select()
      .from(essayVersions)
      .where(and(
        eq(essayVersions.profileId, profileId),
        // Private background memories are never returned to the student-facing history API.
        inArray(essayVersions.essayType, ESSAY_TYPES),
        type ? eq(essayVersions.essayType, parseType(type)) : undefined,
        contextFilter,
      ))
      .orderBy(desc(essayVersions.versionNumber))
      .limit(50);

    return NextResponse.json({ versions: rows });
  } catch (error) {
    console.error("GET /api/essays error:", error);
    return NextResponse.json({ error: "Failed to load essays" }, { status: 500 });
  }
}

/** Save a new version. The score is computed here, not supplied by the client. */
export async function POST(req: Request) {
  try {
    const parsed = await readJsonBody<Record<string, any>>(req, 256 * 1024);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: parsed.code }, { status: parsed.status });
    }
    const body = parsed.body;
    const profileId = positiveInt(body.profileId);
    if (!profileId) {
      return NextResponse.json({ error: "profileId must be a positive integer" }, { status: 400 });
    }
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error, code: access.code }, { status: access.status });
    }
    const locked = await premiumGate(access.session.profile.id, "ai_essay");
    if (locked) return locked;

    const applicationId = positiveInt(body.applicationId);
    let universityId = positiveInt(body.universityId);
    if (applicationId) {
      const [application] = await db
        .select({ universityId: applications.universityId })
        .from(applications)
        .where(and(eq(applications.id, applicationId), eq(applications.profileId, access.targetId!)))
        .limit(1);
      if (!application) return NextResponse.json({ error: "Application not found" }, { status: 404 });
      // Resolve association from the profile-owned application, not from client input.
      universityId = application.universityId;
    }

    const content = clampString(body.content, MAX_CHARS);
    if (!content || !content.trim()) {
      return NextResponse.json({ error: "Essay text is required" }, { status: 400 });
    }

    const essayType = parseType(body.essayType);
    const wordLimit = parseWordLimit(body.wordLimit);
    const targetName = clampString(body.targetName, 200) || null;
    const prompt = clampString(body.prompt, 2000) || null;

    // Score the text server-side. A client-supplied score would be worthless —
    // the whole point is that the rubric cannot be talked into a number.
    const feedback = analyzeEssay(content, {
      type: essayType,
      wordLimit,
      targetName,
      prompt,
    });
    const behaviorSignalsPromise = scoreConversationBehaviors({
      transcriptOrText: JSON.stringify({ essayType, prompt, submission: content }),
      profileId: access.session.profile.id,
      timeoutMs: 3_500,
      behaviors: [
        { key: "specificityAndEvidence", description: ["Uses concrete, verifiable personal evidence rather than generic claims.", writingReferenceNotes(essayType)].filter(Boolean).join(" ") },
        { key: "promptRelevance", description: "Directly answers the application prompt and stays focused." },
        { key: "personalOwnership", description: "Communicates the student's own perspective rather than generic template language." },
      ],
    });

    const { row, last, schollyPointsAwarded } = await db.transaction(async (tx) => {
      await tx.select({ id: studentProfiles.id }).from(studentProfiles)
        .where(eq(studentProfiles.id, profileId)).for("no key update");
      const draft = and(
        eq(essayVersions.profileId, profileId),
        eq(essayVersions.essayType, essayType),
        universityId != null ? eq(essayVersions.universityId, universityId) : isNull(essayVersions.universityId),
      );
      const [last] = await tx.select().from(essayVersions).where(draft)
        .orderBy(desc(essayVersions.versionNumber)).limit(1);
      const ownSop = essayType === "sop" && access.session.profile.id === profileId
        && body.writingSource !== "generated_draft";
      let newParagraphs: string[] = [];
      if (ownSop && last?.content !== content && (await schollySopCandidates(content)).length) {
        const ownDrafts = and(eq(essayVersions.profileId, profileId), or(
          eq(essayVersions.essayType, "sop"),
          and(eq(essayVersions.essayType, "private_memory"), inArray(essayVersions.title, [
            "Private essay memory (draft)", "Private essay memory (adaptation)",
          ])),
        ));
        const [duplicate] = await tx.select({ id: essayVersions.id }).from(essayVersions)
          .where(and(ownDrafts, eq(essayVersions.content, content))).limit(1);
        if (!duplicate) {
          // Always compare the previous draft and also check recent SOPs for
          // other applications. The durable fingerprint covers exact repeats
          // after a prior version falls out of this near-copy comparison.
          const history = await tx.select({ content: essayVersions.content }).from(essayVersions)
            .where(ownDrafts).orderBy(desc(essayVersions.id)).limit(16);
          const previousDrafts = [...new Set([...(last ? [last.content] : []), ...history.map(version => version.content)])];
          newParagraphs = await schollySopCandidates(content, previousDrafts);
        }
      }
      const versionNumber = (last?.versionNumber ?? 0) + 1;
      const [row] = await tx.insert(essayVersions).values({
        profileId,
        universityId,
        essayType,
        title: clampString(body.title, 200) || `${essayType.replace(/_/g, " ")} v${versionNumber}`,
        content,
        prompt,
        targetName,
        wordLimit,
        wordCount: feedback.wordCount,
        charCount: content.length,
        versionNumber,
        rubricHook: feedback.scores.hook,
        rubricStructure: feedback.scores.structure,
        rubricSpecificity: feedback.scores.specificity,
        rubricLanguage: feedback.scores.language,
        rubricFit: feedback.scores.fit,
        rubricTotal: feedback.scores.total,
        aiFeedback: clampString(body.aiFeedback, 20_000) || null,
      }).returning();
      let meaningful = false;
      let awardedParagraphs = 0;
      let schollyPointsAwarded = 0;
      const rewardAt = new Date();
      for (const fingerprint of newParagraphs) {
        const result = await awardSchollyPoints(profileId, "sop_paragraph", `sop:${profileId}:${fingerprint}`, tx,
          { relatedEntityId: row.id, at: rewardAt });
        meaningful ||= result.awarded || result.limited;
        if (result.awarded) awardedParagraphs++;
        schollyPointsAwarded += result.points;
        if (result.limited || awardedParagraphs >= SCHOLLY_SOP_DAILY_PARAGRAPHS) break;
      }
      if (meaningful) {
        await logSchollyEvent(profileId, "sop_practiced", { versionId: row.id }, tx);
        await recordDailyActivity(profileId, tx);
      }
      return { row, last, schollyPointsAwarded };
    });
    const behaviorSignals = await behaviorSignalsPromise;
    return NextResponse.json({
      version: row,
      schollyPointsAwarded,
      feedback,
      behaviorSignals,
      // What changed against the previous draft, so the history is readable.
      comparison: last
        ? compareVersions(last.content, content, {
            previous: {
              type: parseType(last.essayType),
              wordLimit: last.wordLimit,
              targetName: last.targetName,
              prompt: last.prompt,
            },
            current: { type: essayType, wordLimit, targetName, prompt },
          })
        : null,
    });
  } catch (error) {
    console.error("POST /api/essays error:", error);
    return NextResponse.json({ error: "Failed to save essay" }, { status: 500 });
  }
}

/** Score a draft without saving it (the "check my essay" button). */
export async function PUT(req: Request) {
  try {
    // Preview scoring (nothing is saved) is still part of the Premium essay
    // studio, so it needs an account with the feature like every other method.
    const access = await requireProfileAccess(req, undefined);
    if (!access.ok) {
      return NextResponse.json({ error: access.error, code: access.code }, { status: access.status });
    }
    const locked = await premiumGate(access.session.profile.id, "ai_essay");
    if (locked) return locked;
    const parsed = await readJsonBody<Record<string, any>>(req, 256 * 1024);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: parsed.code }, { status: parsed.status });
    }
    const body = parsed.body;
    const content = clampString(body.content, MAX_CHARS);
    if (!content || !content.trim()) {
      return NextResponse.json({ error: "Essay text is required" }, { status: 400 });
    }

    const essayType = parseType(body.essayType);
    const prompt = clampString(body.prompt, 2000) || null;
    const feedback = analyzeEssay(content, {
      type: essayType,
      wordLimit: parseWordLimit(body.wordLimit),
      targetName: clampString(body.targetName, 200) || null,
      prompt,
    });
    const behaviorSignals = await scoreConversationBehaviors({
      transcriptOrText: JSON.stringify({ essayType, prompt, submission: content }),
      profileId: access.session.profile.id,
      timeoutMs: 3_500,
      behaviors: [
        { key: "specificityAndEvidence", description: ["Uses concrete, verifiable personal evidence rather than generic claims.", writingReferenceNotes(essayType)].filter(Boolean).join(" ") },
        { key: "promptRelevance", description: "Directly answers the application prompt and stays focused." },
        { key: "personalOwnership", description: "Communicates the student's own perspective rather than generic template language." },
      ],
    });

    return NextResponse.json({ feedback, wordCount: feedback.wordCount, behaviorSignals });
  } catch (error) {
    console.error("PUT /api/essays error:", error);
    return NextResponse.json({ error: "Failed to score essay" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = Number(searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "essay id is required" }, { status: 400 });
    }

    // Row ids are guessable — confirm ownership before deleting (IDOR).
    const [target] = await db.select().from(essayVersions).where(eq(essayVersions.id, id));
    const rowAccess = await requireRowAccess(req, target);
    if (!rowAccess.ok) {
      return NextResponse.json(
        { error: rowAccess.error, code: rowAccess.code },
        { status: rowAccess.status }
      );
    }
    const locked = await premiumGate(rowAccess.session.profile.id, "ai_essay");
    if (locked) return locked;

    await db.delete(essayVersions).where(eq(essayVersions.id, id));
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/essays error:", error);
    return NextResponse.json({ error: "Failed to delete essay" }, { status: 500 });
  }
}

/**
 * #24 — Peer review toggle.
 *
 * PATCH /api/essays { id, openForReview: boolean }
 *
 * Only the author can open (or close) their own version for peer review.
 * This is deliberately separate from the stateless PUT scorer above — a
 * review flag is persisted state, not a computation.
 */
export async function PATCH(req: Request) {
  try {
    const access = await requireProfileAccess(req, undefined);
    if (!access.ok) {
      return NextResponse.json({ error: access.error, code: access.code }, { status: access.status });
    }
    const locked = await premiumGate(access.session.profile.id, "ai_essay");
    if (locked) return locked;
    const me = access.session.profile.id;
    const parsed = await readJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error, code: parsed.code }, { status: parsed.status });
    }
    const id = Number(parsed.body.id);
    if (!id) {
      return NextResponse.json({ error: "essay id is required" }, { status: 400 });
    }
    const open = parsed.body.openForReview === true;

    const rows = await db
      .select()
      .from(essayVersions)
      .where(and(eq(essayVersions.id, id), eq(essayVersions.profileId, me)))
      .limit(1);
    if (!rows.length) {
      return NextResponse.json({ error: "Essay not found" }, { status: 404 });
    }
    await db
      .update(essayVersions)
      .set({ openForReview: open })
      .where(eq(essayVersions.id, id));
    return NextResponse.json({ id, openForReview: open });
  } catch (error) {
    console.error("PATCH /api/essays error:", error);
    return NextResponse.json({ error: "Failed to update essay" }, { status: 500 });
  }
}
