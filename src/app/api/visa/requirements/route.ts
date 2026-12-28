import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { localeFromRequest } from "@/lib/engineText";
import { isPracticeVisaContent, projectVisaEvidence, validateVisaEvidenceWrite } from "@/lib/visaEvidence";
import { NextResponse } from "next/server";
import { and, asc, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { visaRequirements } from "@/db/schema";
import { guardAdmin, guardStudent, jsonError, readBody, serverError, text } from "@/lib/journey/api";
import { ensureJourneyTables } from "@/lib/journey/db";
import { countriesMatch } from "@/lib/countries";

export const dynamic = "force-dynamic";

/**
 * GET /api/visa/requirements?country=&visaType=
 *
 * Country visa requirements (spec §25).
 *
 * SPEC §25: "Do not let AI invent visa requirements." These rows are written
 * ONLY by admins (POST/PATCH are admin-guarded), and every row carries a
 * source URL + last-verified date. A row without a source is returned with
 * `sourceUrl: null` and the UI renders it as "Not specified".
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const country = (searchParams.get("country") ?? "").trim();
  const visaType = (searchParams.get("visaType") ?? "").trim();
  try {
    await ensureJourneyTables();
    // The distinct countries we have published something for. Resolving known
    // aliases against these saved labels keeps the API contract and stored
    // values unchanged while allowing searches such as USA → United States.
    const countries = await db
      .selectDistinct({ country: visaRequirements.country })
      .from(visaRequirements)
      .orderBy(asc(visaRequirements.country));
    const matchedCountry = country
      ? countries.find((entry) => countriesMatch(entry.country, country))?.country ?? country
      : "";

    const conditions = [];
    if (country) conditions.push(eq(visaRequirements.country, matchedCountry));
    if (visaType) conditions.push(eq(visaRequirements.visaType, visaType));
    const rows = conditions.length
      ? await db
          .select()
          .from(visaRequirements)
          .where(and(...conditions))
          .orderBy(asc(visaRequirements.sortOrder), asc(visaRequirements.id))
          .limit(100)
      : [];

    const practiceRows = await db.select().from(visaRequirements)
      .where(or(eq(visaRequirements.visaType, "Student Visa Interview Q&A"), eq(visaRequirements.sourceType, "teaching_material")))
      .orderBy(asc(visaRequirements.sortOrder), asc(visaRequirements.id)).limit(100);
    const locale = localeFromRequest(req);
    const practice = practiceRows.map(projectVisaEvidence);
    const requirements = rows.filter(r => !isPracticeVisaContent(r)).map(r => projectVisaEvidence({
        id: r.id,
        country: r.country,
        visaType: r.visaType,
        title: r.title,
        instructions: r.instructions,
        isRequired: r.isRequired,
        sourceUrl: r.sourceUrl,
        sourceName: r.sourceName,
        sourceType: r.sourceType,
        lastVerifiedAt: r.lastVerifiedAt,
        verificationStatus: r.verificationStatus,
      }));
    const language = await catalogueLanguage(locale, { visa: [...requirements, ...practice] });
    return NextResponse.json({
      practice: practice.map(row => language.fields("visa", row, row)),
      requirements: requirements.map(row => language.fields("visa", row, row)),
      countries: countries.map((c) => c.country),
      notice: {
        en: "Requirements are published by our admin team from official government sources. ScholarBridge never generates a visa requirement with AI.",
        uz: "Talablarni jamoamiz davlat idoralarining rasmiy manbalaridan oladi. Viza talablarini sun’iy intellekt belgilamaydi.",
        ru: "Наша команда публикует требования по официальным государственным источникам. ИИ не определяет визовые требования.",
      }[locale],
    });
  } catch (err) {
    return serverError("visa/requirements GET", err);
  }
}

/** POST — admin: publish a visa requirement. */
export async function POST(req: Request) {
  // Authorize BEFORE parsing: an anonymous caller must never be able to
  // probe the shape of an admin payload from the error messages.
  const g = await guardAdmin(req, { write: true });
  if (!g.ok) return g.response;
  const b = await readBody(req);
  if (!b.ok) return b.response;
  const country = text(b.value.country, 80);
  const visaType = text(b.value.visaType, 80);
  const title = text(b.value.title, 200);
  if (!country || !visaType || !title) return jsonError(400, "country, visaType and title are required", "bad_request");
  const validated = validateVisaEvidenceWrite(b.value, { visaType, title });
  if (!validated.ok) return jsonError(400, validated.error, "bad_request");
  try {
    const [row] = await db
      .insert(visaRequirements)
      .values({
        country,
        visaType,
        title,
        instructions: text(b.value.instructions, 2000),
        isRequired: b.value.isRequired == null ? true : !!b.value.isRequired,
        ...validated.evidence,
        sortOrder: Number(b.value.sortOrder) || 0,
      })
      .returning();
    return NextResponse.json({ ok: true, requirement: row });
  } catch (err) {
    return serverError("visa/requirements POST", err);
  }
}

/** PATCH — admin: update a published visa requirement. */
export async function PATCH(req: Request) {
  // Authorize BEFORE parsing: an anonymous caller must never be able to
  // probe the shape of an admin payload from the error messages.
  const g = await guardAdmin(req, { write: true });
  if (!g.ok) return g.response;
  const b = await readBody(req);
  if (!b.ok) return b.response;
  const id = Number(b.value.id);
  if (!Number.isInteger(id) || id <= 0) return jsonError(400, "id is required", "bad_request");
  try {
    const [row] = await db.select().from(visaRequirements).where(eq(visaRequirements.id, id)).limit(1);
    if (!row) return jsonError(404, "Requirement not found", "not_found");
    const nextTitle = b.value.title === undefined ? row.title : text(b.value.title, 200) ?? row.title;
    const validated = validateVisaEvidenceWrite(b.value, { ...row, title: nextTitle });
    if (!validated.ok) return jsonError(400, validated.error, "bad_request");
    await db
      .update(visaRequirements)
      .set({
        title: nextTitle,
        instructions: b.value.instructions === undefined ? row.instructions : text(b.value.instructions, 2000),
        isRequired: b.value.isRequired == null ? row.isRequired : !!b.value.isRequired,
        ...validated.evidence,
        updatedAt: new Date(),
      })
      .where(eq(visaRequirements.id, id));
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return serverError("visa/requirements PATCH", err);
  }
}

/** DELETE — admin: withdraw a visa requirement. */
export async function DELETE(req: Request) {
  // Authorize BEFORE parsing: an anonymous caller must never be able to
  // probe the shape of an admin payload from the error messages.
  const g = await guardAdmin(req, { write: true });
  if (!g.ok) return g.response;
  const b = await readBody(req);
  if (!b.ok) return b.response;
  const id = Number(b.value.id);
  if (!Number.isInteger(id) || id <= 0) return jsonError(400, "id is required", "bad_request");
  try {
    const deleted = await db
      .delete(visaRequirements)
      .where(eq(visaRequirements.id, id))
      .returning({ id: visaRequirements.id });
    if (!deleted.length) return jsonError(404, "Requirement not found", "not_found");
    return NextResponse.json({ ok: true, id });
  } catch (err) {
    return serverError("visa/requirements DELETE", err);
  }
}
