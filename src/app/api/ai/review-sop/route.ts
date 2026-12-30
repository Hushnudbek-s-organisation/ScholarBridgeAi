import { NextResponse } from "next/server";
import { essayReviewInstruction, ieltsWritingInstruction, reviewMaterial } from "@/lib/ai/writingCoach.server";
import { essayTypeFor } from "@/lib/writingGoals";
import { analyzeEssay } from "@/lib/essay";
import { callAI } from "@/lib/ai";
import { normalizeAiReply } from "@/lib/ai/format-reply";
import { guardAiRequest, safePromptFields } from "@/lib/ai/guard";
import { localeToLanguageName } from "@/i18n/config";
import { buildSopReviewFallback } from "@/lib/sopGuidance";
import { rememberEssayPrivately } from "@/lib/privateEssayMemory";
import { scoreConversationBehaviors } from "@/lib/ai/behaviorScore";

export async function POST(req: Request) {
  try {
    // Size cap + rate limit (see lib/ai/guard).
    const guarded = await guardAiRequest(req, { bodyLimit: 256 * 1024, feature: "ai_essay" });
    if (!guarded.ok) return guarded.response;

    const { sopText, targetUniversity, targetMajor, language } = safePromptFields(guarded.body);
    if (!sopText || sopText.trim().length < 50 || guarded.body.sopText.length > 40000) {
      return NextResponse.json(
        { error: "Please provide an essay draft of 50 to 40,000 characters." },
        { status: 400 }
      );
    }

    const locale = language === "ru" || language === "uz" ? language : "en";
    const langName = localeToLanguageName(locale);
    const question = typeof guarded.body.writingPrompt === "string" ? guarded.body.writingPrompt.trim().slice(0, 2400) : "";
    if (guarded.body.writingTask === "ielts") {
      if (!question || sopText.length > 14000) return NextResponse.json({ error: "Invalid task" }, { status: 400 });
      const review = await callAI(
        JSON.stringify({ task: question, submission: sopText }),
        ieltsWritingInstruction(guarded.body.ieltsTask, langName),
        { taskType: "essay", profileId: guarded.usageProfileId },
      );
      return NextResponse.json({ review: review || null, aiUsed: !!review }, { headers: { "Cache-Control": "private, no-store" } });
    }
    const type = essayTypeFor(guarded.body.writingTask);
    const limit = guarded.body.wordLimit;
    const wordLimit = typeof limit === "number" && Number.isInteger(limit) && limit >= 1 && limit <= 5000 ? limit : null;
    const targetUni = targetUniversity.trim();
    const targetProgram = targetMajor.trim();
    const rubric = analyzeEssay(sopText, {
      type, prompt: question, wordLimit,
      targetName: targetUni || targetProgram || undefined,
    });
    if (guarded.profileId) {
      try {
        await rememberEssayPrivately({ profileId: guarded.profileId, content: sopText, targetName: targetUni || targetProgram, source: "review" });
      } catch (memoryError) {
        console.warn("Private essay memory save failed:", memoryError);
      }
    }
    const prompt = reviewMaterial(sopText, question, wordLimit, targetUni, targetProgram, rubric);
    const instructions = essayReviewInstruction(type, langName) + `
FORMAT RULES (follow exactly)
Use plain Markdown with short headings, bullets and exact quotations.
NO HTML, NO markdown tables, NO HTML entities, NO literal backslash-n sequences.`;

    const behaviorScorePromise = scoreConversationBehaviors({
      transcriptOrText: JSON.stringify({ task: question, essayType: type, submission: sopText }),
      profileId: guarded.profileId,
      timeoutMs: 3_500,
      behaviors: [
        { key: "specificityAndEvidence", description: "The essay uses concrete, verifiable personal evidence rather than generic claims." },
        { key: "promptRelevance", description: "The draft directly answers the stated application prompt and stays focused on it." },
        { key: "personalOwnership", description: "The writing communicates the student's own perspective and agency rather than generic template language." },
        { key: "unsupportedOrInconsistentClaims", description: "The essay contains claims that appear unsupported internally, exaggerated, or inconsistent with other statements in this draft." },
      ],
    });

    const generated = await callAI(
      prompt,
      instructions,
      { taskType: "essay", profileId: guarded.usageProfileId }
    );
    const aiUsed = Boolean(generated);
    const review = normalizeAiReply(
      generated || buildSopReviewFallback(locale, sopText, targetUni, targetProgram, type, rubric)
    );

    const behaviorSignals = await behaviorScorePromise;
    return NextResponse.json({ review, aiUsed, rubric, behaviorSignals }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("POST /api/ai/review-sop error:", error);
    return NextResponse.json({ error: "Failed to review SOP" }, { status: 500 });
  }
}
