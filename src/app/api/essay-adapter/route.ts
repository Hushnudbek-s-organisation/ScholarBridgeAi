import { readJsonBody } from "@/lib/request";
import { NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { essayVersions, savedScholarships, scholarships, studentProfiles } from "@/db/schema";
import { requireProfileAccess } from "@/lib/auth";
import { premiumGate } from "@/lib/premium";
import {
  adaptationPlan,
  prepareEssayFit,
  type EssayInput,
  type ScholarshipInput,
} from "@/lib/essayAdapter";
import { fitAward, fitLocale, fitProfile, fitVersion } from "@/lib/essayAdapterRows.server";

export const dynamic = "force-dynamic";

/**
 * #18 Scholarship essay adapter — score ONE essay against MANY scholarships.
 *
 * POST { essayText?, essayVersionId?, scholarshipIds? }
 *  - essay: explicit text (≥50 chars) or one of the profile's own saved
 *    versions (never another student's — the ownership check is in the WHERE)
 *  - scholarships: explicit ids (1–10), otherwise the profile's saved list
 */
export async function POST(req: Request) {
  try {
    const access = await requireProfileAccess(req, undefined);
    if (!access.ok) {
      return NextResponse.json({ error: access.error, code: access.code }, { status: access.status });
    }
    const locked = await premiumGate(access.session.profile.id, "ai_essay");
    if (locked) return locked;
    const profileId = access.targetId!;
    const boundedJson = await readJsonBody<Record<string, any>>(req);
    if (!boundedJson.ok) return Response.json({ error: boundedJson.error, code: boundedJson.code }, { status: boundedJson.status });
    const body = boundedJson.body;

    const [ap] = await db.select(fitProfile).from(studentProfiles).where(eq(studentProfiles.id, profileId)).limit(1);
    if (!ap) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    const locale = fitLocale(body.locale, ap.preferredLocale);

    // ---- resolve the essay -------------------------------------------------
    let essay: EssayInput;
    let source: "version" | "text" | "latest";
    let versionNumber: number | null = null;

    const versionId = Number(body.essayVersionId ?? NaN);
    if (Number.isInteger(versionId) && versionId > 0) {
      const v = await db
        .select(fitVersion)
        .from(essayVersions)
        .where(and(eq(essayVersions.id, versionId), eq(essayVersions.profileId, profileId)))
        .limit(1);
      if (!v.length) return NextResponse.json({ error: "Essay version not found" }, { status: 404 });
      essay = { text: v[0].content, wordCount: v[0].wordCount };
      source = "version";
      versionNumber = v[0].versionNumber;
    } else if (body.essayText !== undefined) {
      if (typeof body.essayText !== "string" || body.essayText.trim().length < 50 || body.essayText.length > 60_000) {
        return NextResponse.json({ error: "Use a draft between 50 and 60,000 characters.", code: "essay_length" }, { status: 400 });
      }
      essay = { text: body.essayText };
      source = "text";
    } else {
      const latest = await db
        .select(fitVersion)
        .from(essayVersions)
        .where(eq(essayVersions.profileId, profileId))
        .orderBy(desc(essayVersions.versionNumber), desc(essayVersions.id))
        .limit(1);
      if (!latest.length) {
        return NextResponse.json({ error: "No essay found — write one in AI SOP & Essays first" }, { status: 400 });
      }
      essay = { text: latest[0].content, wordCount: latest[0].wordCount };
      source = "latest";
      versionNumber = latest[0].versionNumber;
    }

    // ---- resolve the scholarships ------------------------------------------
    let shRows: ScholarshipInput[];
    const ids = Array.isArray(body.scholarshipIds)
      ? body.scholarshipIds.map(Number).filter((n: number) => Number.isInteger(n) && n > 0).slice(0, 10)
      : [];
    if (ids.length) {
      shRows = await db.select(fitAward).from(scholarships)
        .where(and(inArray(scholarships.id, ids), eq(scholarships.isActive, true)));
    } else {
      shRows = await db.select(fitAward).from(scholarships)
        .innerJoin(savedScholarships, eq(scholarships.id, savedScholarships.scholarshipId))
        .where(and(eq(savedScholarships.profileId, profileId), eq(scholarships.isActive, true)));
      if (!shRows.length) {
        return NextResponse.json({ code: "no_saved_awards", error: "Save scholarships first, or pass scholarshipIds" }, { status: 400 });
      }
    }
    if (!shRows.length) return NextResponse.json({ error: "Scholarships not found" }, { status: 404 });

    // ---- score --------------------------------------------------------------
    const score = prepareEssayFit(essay, ap, locale);
    const matches = shRows
      .map((sh) => {
        const fit = score(sh);
        return { ...fit, plan: adaptationPlan(fit, sh, essay, locale) };
      })
      .sort((a, b) => b.fit - a.fit || a.scholarshipId - b.scholarshipId);

    return NextResponse.json({
      essay: { source, versionNumber, wordCount: matches[0].wordCount },
      matches,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Failed to score essay fit" }, { status: 500 });
  }
}
