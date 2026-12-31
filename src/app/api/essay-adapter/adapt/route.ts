import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { essayVersions, scholarships, studentProfiles } from "@/db/schema";
import { guardAiRequest } from "@/lib/ai/guard";
import { callAI } from "@/lib/ai";
import { adaptationInstruction } from "@/lib/ai/writingCoach.server";
import { normalizeAiReply } from "@/lib/ai/format-reply";
import { fitAward, fitLocale, fitProfile, fitVersion } from "@/lib/essayAdapterRows.server";
import { localeToLanguageName } from "@/i18n/config";
import { rememberEssayPrivately } from "@/lib/privateEssayMemory";
import {
  adaptationPlan,
  scoreEssayFit,
  type EssayInput,
} from "@/lib/essayAdapter";

/**
 * #18 — AI half of the scholarship essay adapter.
 *
 * POST { essayText? | essayVersionId?, scholarshipId }
 *
 * The deterministic fit + plan are ALWAYS computed and returned. The AI
 * rewrite is a bonus layered on top: when the model is unavailable the
 * response carries `adapted: null` with `source: "fallback"` — the client
 * then shows the plan instead of pretending nothing happened.
 */
export async function POST(req: Request) {
  try {
    const guarded = await guardAiRequest(req, { bodyLimit: 256 * 1024, feature: "ai_essay" });
    if (!guarded.ok) return guarded.response;

    const profileId = guarded.profileId;
    if (!profileId) return NextResponse.json({ error: "Sign in to adapt your essay" }, { status: 401 });

    const body = guarded.body;
    const scholarshipId = Number(body?.scholarshipId ?? NaN);
    if (!Number.isInteger(scholarshipId) || scholarshipId <= 0) {
      return NextResponse.json({ error: "scholarshipId is required" }, { status: 400 });
    }
    const [[row], [shRow]] = await Promise.all([
      db.select(fitProfile).from(studentProfiles).where(eq(studentProfiles.id, profileId)).limit(1),
      db.select(fitAward).from(scholarships)
        .where(and(eq(scholarships.id, scholarshipId), eq(scholarships.isActive, true))).limit(1),
    ]);
    if (!row) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    if (!shRow) return NextResponse.json({ error: "Scholarship not found" }, { status: 404 });

    // Resolve the essay — explicit only (no "latest" guess on a paid call).
    let essay: EssayInput;
    const versionId = Number(body?.essayVersionId ?? NaN);
    if (Number.isInteger(versionId) && versionId > 0) {
      const v = await db
        .select(fitVersion)
        .from(essayVersions)
        .where(and(eq(essayVersions.id, versionId), eq(essayVersions.profileId, profileId)))
        .limit(1);
      if (!v.length) return NextResponse.json({ error: "Essay version not found" }, { status: 404 });
      essay = { text: v[0].content, wordCount: v[0].wordCount };
    } else if (typeof body?.essayText === "string" && body.essayText.trim().length >= 50) {
      essay = { text: body.essayText.trim() };
    } else {
      return NextResponse.json(
        { error: "Provide essayText (at least 50 characters) or essayVersionId" },
        { status: 400 }
      );
    }

    if (essay.text.trim().length < 50 || essay.text.length > 40_000) {
      return NextResponse.json({ error: "Use a draft between 50 and 40,000 characters.", code: "essay_length" }, { status: 400 });
    }
    const locale = fitLocale(body.locale, row.preferredLocale);
    const fit = scoreEssayFit(essay, shRow, row, locale);
    const plan = adaptationPlan(fit, shRow, essay, locale);

    const essayLanguage = localeToLanguageName(locale);
    const prompt = JSON.stringify({
      preferredLanguage: essayLanguage,
      award: { name: shRow.title, focus: shRow.description?.slice(0, 1200), requirements: shRow.requirements?.slice(0, 2000) },
      hints: fit.codes,
      submission: essay.text,
    });
    const response = await callAI(
      prompt,
      adaptationInstruction,
      { taskType: "essay", profileId: guarded.usageProfileId }
    );
    const adapted = response ? normalizeAiReply(response).trim() : "";
    try {
      await rememberEssayPrivately({ profileId, content: adapted || essay.text, targetName: shRow.title, source: "adaptation" });
    } catch {
      console.warn("Private essay memory save failed");
    }
    if (!adapted) {
      // Honest fallback: the deterministic plan is still returned.
      return NextResponse.json({ fit, plan, adapted: null, source: "fallback" }, { headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ fit, plan, adapted, source: "ai" }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Failed to adapt the essay" }, { status: 500 });
  }
}
