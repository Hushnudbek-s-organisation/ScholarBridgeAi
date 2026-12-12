import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { universities, universityPrograms } from "@/db/schema";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { loadCatalogueFacts } from "@/lib/catalogueFacts.server";
import { postgresId } from "@/lib/pagination";
import { programmeGuide, programmeGuideFields } from "@/lib/programmeGuide";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; programId: string }> }) {
  const values = await params;
  const university = postgresId(values.id);
  const program = postgresId(values.programId);
  if (university === null || program === null) return privateNoStoreJson({ error: "Invalid id" }, { status: 400 });

  const p = universityPrograms;
  const [published] = await db.select({ id: p.id }).from(p)
    .innerJoin(universities, eq(universities.id, p.universityId))
    .where(and(eq(universities.id, university), eq(universities.isActive, true),
      eq(p.id, program), eq(p.isActive, true), eq(p.isVerified, true),
      eq(p.verificationStatus, "verified"), isNotNull(p.lastVerifiedAt))).limit(1);
  if (!published) return privateNoStoreJson({ error: "Program not found" }, { status: 404 });
  const rows = await loadCatalogueFacts("program", [program], db, programmeGuideFields);
  return privateNoStoreJson({ entries: programmeGuide(rows.get(program) ?? [], program) });
}
