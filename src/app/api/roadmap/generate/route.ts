import { readJsonBody } from "@/lib/request";
import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  applicationTasks,
  savedScholarships,
  savedUniversities,
  scholarships,
  universities,
} from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { createLocalizedNotification } from "@/lib/notifications";
import { requireProfileAccess } from "@/lib/auth";
import { NOTIFY_TEXTS } from "@/lib/notificationTexts";

/**
 * Personalized application roadmap (spec §25).
 *
 * Generates milestone tasks automatically from the user's saved universities
 * and scholarships. Tasks are created once per (profile, title) — idempotent.
 * Document requirements from scholarships become checklist tasks.
 */
export async function POST(req: Request) {
  try {
    const boundedJson = await readJsonBody<Record<string, any>>(req);
    if (!boundedJson.ok) return Response.json({ error: boundedJson.error, code: boundedJson.code }, { status: boundedJson.status });
    const { profileId } = boundedJson.body;
    if (!profileId) {
      return NextResponse.json({ error: "profileId is required" }, { status: 400 });
    }
    const pid = Number(profileId);

    const access = await requireProfileAccess(req, pid);
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }

    // A returning student normally has everything. Fetch only the columns
    // needed to build the checklist, with no follow-up catalogue scans.
    const [existingTasks, schRows, uniRows] = await Promise.all([
      db.select({ title: applicationTasks.title }).from(applicationTasks).where(eq(applicationTasks.profileId, pid)),
      db.select({
        title: scholarships.title, deadlineDate: scholarships.deadlineDate, requiredDocuments: scholarships.requiredDocuments,
      }).from(savedScholarships)
        .innerJoin(scholarships, eq(savedScholarships.scholarshipId, scholarships.id))
        .where(eq(savedScholarships.profileId, pid)),
      db.select({ id: universities.id, name: universities.name }).from(savedUniversities)
        .innerJoin(universities, eq(savedUniversities.universityId, universities.id))
        .where(eq(savedUniversities.profileId, pid)),
    ]);
    const existingTitles = new Set(existingTasks.map(task => task.title));
    const pending: (typeof applicationTasks.$inferInsert)[] = [];
    function ensureTask(title: string, category: string, dueDate: string, priority = "Medium", universityId: number | null = null) {
      if (existingTitles.has(title)) return;
      pending.push({ profileId: pid, universityId, title, category, dueDate, priority, isCompleted: false });
      existingTitles.add(title);
    }

    const today = new Date();
    const iso = (d: Date) => d.toISOString().slice(0, 10);

    // ---------- 1) Tasks from saved scholarships ----------
    for (const sch of schRows) {
      const deadline = sch.deadlineDate ? new Date(sch.deadlineDate) : new Date(today.getTime() + 45 * 86400000);
      const deadlineIso = iso(deadline);

      ensureTask(
        `Prepare ${sch.title} application`,
        "Scholarship Application",
        deadlineIso,
        "High"
      );

      // Document checklist from required_documents.
      try {
        const docs = JSON.parse(sch.requiredDocuments || "[]") as string[];
        for (const d of docs.slice(0, 4)) {
          ensureTask(
            `Prepare ${d.replace(/_/g, " ")} for ${sch.title}`,
            "Document Prep",
            deadlineIso,
            "Medium"
          );
        }
      } catch {
        // ignore malformed
      }
    }

    // ---------- 2) Tasks from saved universities ----------
    for (const uni of uniRows) {
      ensureTask(
        `Research ${uni.name} program details`,
        "Research",
        iso(new Date(today.getTime() + 14 * 86400000)),
        "Low",
        uni.id
      );
      ensureTask(
        `Prepare SOP for ${uni.name}`,
        "SOP & Essays",
        iso(new Date(today.getTime() + 30 * 86400000)),
        "High",
        uni.id
      );
      ensureTask(
        `Request recommendation letters for ${uni.name}`,
        "Document Prep",
        iso(new Date(today.getTime() + 45 * 86400000)),
        "High",
        uni.id
      );
    }

    // ---------- 3) Standard tests & general (once) ----------
    ensureTask(
      "Book IELTS / TOEFL exam date",
      "Test Prep",
      iso(new Date(today.getTime() + 21 * 86400000)),
      "High"
    );
    ensureTask(
      "Prepare academic transcripts (translated)",
      "Document Prep",
      iso(new Date(today.getTime() + 30 * 86400000)),
      "Medium"
    );
    ensureTask(
      "Prepare financial documents for visa",
      "Visa & Finance",
      iso(new Date(today.getTime() + 60 * 86400000)),
      "Medium"
    );

    // Two tabs can sign in simultaneously. Serialize the insert/recheck for
    // this profile only. Manual tasks may still share a title by design.
    const generated = pending.length ? await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(740222, ${pid}::integer)`);
      const latest = await tx.select({ title: applicationTasks.title })
        .from(applicationTasks).where(eq(applicationTasks.profileId, pid));
      const titles = new Set(latest.map(task => task.title));
      const missing = pending.filter(task => !titles.has(task.title));
      for (let i = 0; i < missing.length; i += 500) {
        await tx.insert(applicationTasks).values(missing.slice(i, i + 500));
      }
      return missing.length;
    }) : 0;

    // Notify the user that their roadmap was built.
    if (generated > 0) {
      await createLocalizedNotification(pid, {
        type: "milestone_due",
        link: "/tasks",
        text: (lang) => NOTIFY_TEXTS.roadmapReady(lang, { count: generated }),
      });
    }

    return NextResponse.json({ ok: true, generated });
  } catch (error) {
    console.error("POST /api/roadmap/generate error:", error);
    return NextResponse.json({ error: "Failed to generate roadmap" }, { status: 500 });
  }
}
