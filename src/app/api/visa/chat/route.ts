import {officerPressure,languageChallenge} from "@/lib/speakingOptions";
import { NextResponse } from "next/server";
import { aiChat, isAiConfigured } from "@/lib/ai/index";
import { activities, practiceInstruction, scriptedPractice, type Activity } from "@/lib/speakingPractice";
import { authenticate } from "@/lib/auth";
import {
  buildInstantOpeningLine,
  buildInterviewUserPrompt,
  buildOfficerSystemPrompt,
  getVisaCountry,
  nextScriptedQuestion,
  sanitizeHistory,
  type VisaApplicantProfile,
  type VisaCountry,
  type VisaMessage,
  type VisaOfficerGender,
} from "@/lib/visa-interview";
import { LIMITS, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { checkSharedRateLimit, rateLimitStoreUnavailableResponse } from "@/lib/rate-limit-shared";
import { readJsonBody } from "@/lib/request";

/**
 * POST /api/visa/chat
 * Body: { countryCode, gender?, messages: [{role, text}], profile? }
 * Returns: { reply } — the AI visa officer's next line (first question when
 * `messages` is empty).
 *
 * Metering: the router records every model call in `ai_usage` against the
 * signed-in caller (null for anonymous); throttles are shared across instances.
 * Signed-in callers are throttled per account, anonymous callers per IP. The daily AI request quota is
 * INTENTIONALLY not applied here: one practice interview is a multi-step
 * conversation (10+ messages) and would exhaust a free 5-request/day budget
 * mid-interview — the per-minute limits below are the abuse control instead.
 * This exclusion is deliberate, documented and test-covered.
 */
export async function POST(req: Request) {
  try {
    // Who is calling? A signed-in account gets a per-account budget and its
    // usage is logged against it; an anonymous caller is throttled per IP so
    // the endpoint cannot be used as a free AI proxy.
    const auth = await authenticate(req);
    const session = auth.ok ? auth.session : null;

    const limit = session
      ? await checkSharedRateLimit(`visa:chat:${session.profile.id}`, LIMITS.ai, "closed")
      : await checkSharedRateLimit(`visa:ip:${clientIp(req)}`, LIMITS.aiAnonymous, "closed");
    if (limit.storeUnavailable) return rateLimitStoreUnavailableResponse(limit.retryAfterSec);
    if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec);

    const parsed = await readJsonBody<Record<string, any>>(req, 128 * 1024);
    const body = parsed.ok ? parsed.body : {};
    const country = getVisaCountry(body?.countryCode);
    if (!country) {
      return NextResponse.json(
        { error: "Valid countryCode is required." },
        { status: 400 },
      );
    }

    const gender: VisaOfficerGender = body?.gender === "female" ? "female" : "male";
    if (body?.practice !== undefined) {
      if (!session) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
      if (!activities.includes(body.practice)) return NextResponse.json({ error: "Unknown mode" }, { status: 400 });
      return await practiceReply(body.practice as Activity, country, body, session.profile.id);
    }
    const history = sanitizeHistory(body?.messages);
    // The applicant file comes from the signed-in profile, never the request
    // body: client text must not be placed in the officer's system prompt.
    const profile: VisaApplicantProfile | null = session
      ? {
          name: typeof session.profile.name === "string" ? session.profile.name.slice(0, 80) : null,
          degreeLevel: typeof session.profile.degreeLevel === "string" ? session.profile.degreeLevel.slice(0, 60) : null,
          targetMajor: typeof session.profile.targetMajor === "string" ? session.profile.targetMajor.slice(0, 120) : null,
        }
      : null;

    // The deterministic opening is returned immediately, even when providers
    // are unavailable; it is not falsely attributed to an AI model.
    if (history.length === 0) {
      return NextResponse.json({
        reply: buildInstantOpeningLine(country, gender, profile?.name),
        aiUsed: false,
        source: "instant_opening",
      });
    }

    // Provider = admin's visa mapping. When unavailable, keep the practice
    // useful with the next clearly-labelled scripted consular question.
    if (!(await isAiConfigured("visa"))) {
      const scripted = nextScriptedQuestion(country, history as VisaMessage[]);
      return NextResponse.json({ reply: scripted.reply, aiUsed: false, source: "script", closing: scripted.closing });
    }

    // gpt-oss is a reasoning model: reasoning tokens share max_tokens, so a
    // 300-token cap returns an empty spoken line. 2048 + low effort keeps
    // the officer reply short without starving the visible answer.
    // Transient failures retry once on the same provider (2 attempts total);
    // an explicit admin fallback is used only after that. Keep the retry
    // budget small because each attempt has an 8-second request timeout.
    const result = await aiChat(
      {
        taskType: "visa",
        profileId: session?.profile.id ?? null,
        prompt: "",
        messages: [
          {
            role: "system",
            content: buildOfficerSystemPrompt(country, gender, profile)+officerPressure(body?.pressure),
          },
          {
            role: "user",
            content: buildInterviewUserPrompt(country, history),
          },
        ],
        temperature: 0.8,
        maxTokens: 2048,
        reasoningEffort: "low",
        // Keep follow-up turns bounded; the opening never pays for an LLM request.
        timeoutMs: 8_000,
      },
      { maxAttempts: 2, baseDelayMs: 100 },
    );
    if (!result.ok) {
      // Keep practice usable when a configured provider is overloaded or its
      // key/model is temporarily unusable. This is an explicit scripted reply,
      // labelled to the client as offline rather than pretending it is AI.
      const scripted = nextScriptedQuestion(country, history as VisaMessage[]);
      return NextResponse.json({
        reply: scripted.reply,
        aiUsed: false,
        source: "script",
        closing: scripted.closing,
      });
    }

    const reply = result.response.text.trim();
    if (!reply) {
      return NextResponse.json(
        { error: "The AI officer returned an empty reply. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({ reply });
  } catch (err) {
    console.error("Visa chat error:", (err as Error)?.message);
    return NextResponse.json(
      { error: "The visa interview is temporarily unavailable. Please try again." },
      { status: 500 },
    );
  }
}

async function practiceReply(mode: Activity, country: VisaCountry, body: Record<string, unknown>, profileId: number) {
  const review = body.review === true;
  const turns = sanitizeHistory(body.messages, 48, 2000);
  const offline = () => NextResponse.json({
    aiUsed: false, source: "script",
    reply: review ? "" : scriptedPractice(mode, country, body.persona, turns),
  });
  if (!turns.some(message => message.role === "user") || !(await isAiConfigured("visa"))) return offline();
  const answer = await aiChat({
    taskType: "visa", profileId, prompt: "",
    simpleDialogue: !review && (mode==="daily"||mode==="free"||mode==="part1"),
    messages: [
      { role: "system", content: practiceInstruction(mode, country, body.persona, review, body.locale)+(review?"":languageChallenge(body.challenge)) },
      { role: "user", content: JSON.stringify((review ? turns : turns.slice(-6)).map(turn => ({
        speaker: turn.role === "user" ? "learner" : "partner", text: turn.text,
      }))) },
    ],
    maxTokens: review ? 1100 : 650, temperature: review ? 0.3 : 0.7,
    reasoningEffort: "low", timeoutMs: 10000,
  }, { maxAttempts: 1 });
  if (!answer.ok || !answer.response.text.trim()) return offline();
  return NextResponse.json({ aiUsed: true, reply: answer.response.text.trim() });
}
