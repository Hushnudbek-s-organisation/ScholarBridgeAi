import {ensureRequirements} from "@/lib/journey/requirements.server";
import {resolveDocumentStatuses} from "@/lib/documentReviews.server";
import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import {
  admissionOffers,
  applicationRequirements,
  applications,
  essayVersions,
  fundingItems,
  journeyDeadlines,
  recommendationRequests,
  testPlans,
  userDocuments,
  applicationDocumentLinks,
} from "@/db/schema";
import { dateOnly, guardStudent, idParam, jsonError, oneOf, readBody, serverError, text } from "@/lib/journey/api";
import { computeWorkspaceProgress, isRecommendationPlaceholder, parseApplicationFee, WORKSPACE_TABS } from "@/lib/journey/workspace";
import { reversePlan } from "@/lib/journey/planning";
import { updateTrackedApplication } from "@/lib/scholly-application-reward.server";

export const dynamic = "force-dynamic";

/**
 * GET /api/workspace?profileId=[&applicationId=]
 *
 * The Application Workspace (spec §6): one workspace per university, ten tabs,
 * a live progress bar that every requirement feeds, and a final submission
 * checklist. With no `applicationId` it returns the list of workspaces, which
 * is what the sidebar section opens on.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const g = await guardStudent(req, searchParams.get("profileId"));
  if (!g.ok) return g.response;
  const { profileId } = g.value;
  const rawApplicationId = searchParams.get("applicationId");
  const applicationId = rawApplicationId == null ? null : Number(rawApplicationId);
  if (rawApplicationId != null && (!Number.isInteger(applicationId) || applicationId! <= 0)) {
    return jsonError(400, "applicationId must be a positive integer", "bad_request");
  }

  try {
    const owned = and(eq(applications.profileId, profileId));

    if (applicationId == null) {
      const rows = await db
        .select({
          id: applications.id,
          universityId: applications.universityId,
          universityName: applications.universityName,
          programName: applications.programName,
          deadline: applications.deadline,
          status: applications.status,
          submittedAt: applications.submittedAt,
          applicationFeePaid: applications.applicationFeePaid,
          updatedAt: applications.updatedAt,
        })
        .from(applications)
        .where(owned)
        .orderBy(desc(applications.updatedAt));

      const ids = rows.map((row) => row.id);
      const [requirements, requests] = ids.length ? await Promise.all([
        db.select({
          applicationId: applicationRequirements.applicationId,
          key: applicationRequirements.itemKey,
          section: applicationRequirements.section,
          status: applicationRequirements.status,
          isRequired: applicationRequirements.isRequired,
          linkedType: applicationRequirements.linkedType,
        }).from(applicationRequirements)
          .where(and(eq(applicationRequirements.profileId, profileId), inArray(applicationRequirements.applicationId, ids))),
        db.select({
          applicationId: recommendationRequests.applicationId,
          status: recommendationRequests.status,
        }).from(recommendationRequests)
          .where(and(eq(recommendationRequests.profileId, profileId), inArray(recommendationRequests.applicationId, ids))),
      ]) : [[], []];

      const requirementsByApp = new Map<number, typeof requirements>();
      for (const requirement of requirements) {
        const items = requirementsByApp.get(requirement.applicationId) ?? [];
        items.push(requirement);
        requirementsByApp.set(requirement.applicationId, items);
      }
      const requestsByApp = new Map<number, { total: number; submitted: number }>();
      for (const request of requests) {
        if (request.applicationId == null) continue;
        const counts = requestsByApp.get(request.applicationId) ?? { total: 0, submitted: 0 };
        counts.total++;
        if (request.status === "submitted") counts.submitted++;
        requestsByApp.set(request.applicationId, counts);
      }
      const workspaces = rows.map(({ applicationFeePaid, ...row }) => {
        const recs = requestsByApp.get(row.id);
        const progress = computeWorkspaceProgress(requirementsByApp.get(row.id) ?? [], {}, {
          recommendationsSubmitted: recs?.submitted,
          recommendationsTotal: recs?.total,
          applicationFeePaid,
          submitted: !!row.submittedAt,
        });
        return {
          ...row,
          deadline: row.deadline ? String(row.deadline).slice(0, 10) : null,
          progressPct: progress.pct,
          requiredChecklist: progress.requiredChecklist,
          done: progress.done,
          total: progress.total,
          blockers: progress.blockers.length,
        };
      });
      return NextResponse.json({ tabs: WORKSPACE_TABS, workspaces });
    }

    // ---- One workspace -----------------------------------------------------
    const [app] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, applicationId), owned))
      .limit(1);
    if (!app) return jsonError(404, "Application not found", "not_found");

    await ensureRequirements(profileId,applicationId);
    const [requirements, offers, recs, docs, essays, finance, plans, deadlines] = await Promise.all([
      db
        .select()
        .from(applicationRequirements)
        .where(and(eq(applicationRequirements.profileId, profileId), eq(applicationRequirements.applicationId, applicationId)))
        .orderBy(asc(applicationRequirements.sortOrder), asc(applicationRequirements.id)),
      db.select().from(admissionOffers).where(and(eq(admissionOffers.profileId, profileId), eq(admissionOffers.applicationId, applicationId))).limit(1),
      db.select().from(recommendationRequests).where(and(eq(recommendationRequests.profileId, profileId), eq(recommendationRequests.applicationId, applicationId))),
      db
        .select()
        .from(userDocuments)
        .innerJoin(applicationDocumentLinks, eq(applicationDocumentLinks.documentId, userDocuments.id))
        .where(and(eq(userDocuments.profileId, profileId), eq(applicationDocumentLinks.applicationId, applicationId))),
      db.select().from(essayVersions).where(and(
        eq(essayVersions.profileId, profileId),
        app.universityId != null
          ? or(eq(essayVersions.universityId, app.universityId), isNull(essayVersions.universityId))
          : isNull(essayVersions.universityId),
      )),
      db.select().from(fundingItems).where(and(eq(fundingItems.profileId, profileId), eq(fundingItems.applicationId, applicationId))),
      db.select().from(testPlans).where(eq(testPlans.profileId, profileId)),
      db.select().from(journeyDeadlines).where(and(
        eq(journeyDeadlines.profileId, profileId),
        eq(journeyDeadlines.entityType, "application"),
        eq(journeyDeadlines.entityId, applicationId),
        eq(journeyDeadlines.isCompleted, false),
      )),
    ]);

    const usageById=new Map(docs.map(row=>[row.user_documents.id,row.application_document_links.usage]));
    // Auto-reuse is a private checklist reference. Expose just the owned source
    // title here, without creating an attachment or returning additional URLs.
    const sourceIds = requirements.flatMap((r) =>
      r.status === "done" && r.linkedType === "document" && r.linkedId != null ? [r.linkedId] : []);
    const sources = sourceIds.length ? await db.select({ id: userDocuments.id, title: userDocuments.title })
      .from(userDocuments).where(and(eq(userDocuments.profileId, profileId), inArray(userDocuments.id, sourceIds))) : [];
    const documentTitles = new Map(sources.map((d) => [d.id, d.title]));
    const essayTitles = new Map(essays.filter((e) => app.universityId != null && e.universityId === app.universityId)
      .map((e) => [e.id, e.title || e.essayType]));
    const effectiveDocs=await resolveDocumentStatuses(docs.map(row=>row.user_documents));
    const progress = computeWorkspaceProgress(
      requirements.map((r) => ({ key: r.itemKey, section: r.section, status: r.status, isRequired: r.isRequired, linkedType: r.linkedType })),
      Object.fromEntries(requirements.map((r) => [r.itemKey, r.title])),
      {
        recommendationsSubmitted: recs.filter((r) => r.status === "submitted").length,
        recommendationsTotal: recs.length,
        applicationFeePaid: app.applicationFeePaid,
        submitted: !!app.submittedAt,
      }
    );

    // ---- Final submission checklist (spec §22) -----------------------------
    const feeItem = requirements.find((r) => r.itemKey === "application.fee" && r.isRequired);
    const requiredRows = requirements.filter((r) => r.isRequired);
    const isDone = (r: (typeof requirements)[number]) => r.status === "done" || r.status === "not_required";
    const isTrackedRecommendationPlaceholder = (r: (typeof requirements)[number]) => isRecommendationPlaceholder({
      key: r.itemKey,
      section: r.section,
      linkedType: r.linkedType,
    });
    const countedRequiredRows = requiredRows.filter((r) => !(recs.length > 0 && isTrackedRecommendationPlaceholder(r)));
    const feeDone = !feeItem || app.applicationFeePaid || isDone(feeItem);
    const recommendationRowsDone = countedRequiredRows.filter((r) => r.section === "recommendations").every(isDone);
    const recommendationsSubmitted = recs.every((r) => r.status === "submitted");
    const submissionChecklist = [
      { key: "documents", label: "Required documents", ok: requiredRows.filter((r) => r.section === "documents").every(isDone) },
      { key: "essays", label: "Required essays", ok: requiredRows.filter((r) => r.section === "essays").every(isDone) },
      { key: "recommendations", label: "Recommendations", ok: recommendationsSubmitted && recommendationRowsDone },
      { key: "tests", label: "Tests", ok: requiredRows.filter((r) => r.section === "testing" || r.section === "english").every(isDone) },
      { key: "finance", label: "Financial forms", ok: requiredRows.filter((r) => r.section === "finance").every(isDone) },
      { key: "fee", label: "Application fee", ok: feeDone },
      { key: "requirements", label: "Required checklist tracked and complete", ok: requirements.length > 0 && countedRequiredRows.filter((r) => r.itemKey !== "application.fee").every(isDone) },
    ];

    const deadline = app.deadline ? String(app.deadline).slice(0, 10) : null;

    return NextResponse.json({
      tabs: WORKSPACE_TABS,
      application: {
        id: app.id,
        universityId: app.universityId,
        universityName: app.universityName,
        programName: app.programName,
        applicationRound: app.applicationRound,
        intakeTerm: app.intakeTerm,
        deadline,
        status: app.status,
        submittedAt: app.submittedAt,
        portalUrl: app.portalUrl,
        feeAmount: app.feeAmount,
        applicationFeePaid: app.applicationFeePaid,
        notes: app.notes,
      },
      progress,
      requirements: requirements.map((r) => ({
        id: r.id,
        section: r.section,
        itemKey: r.itemKey,
        title: r.title,
        instructions: r.instructions,
        isRequired: r.isRequired,
        status: r.status,
        dueDate: r.dueDate ? String(r.dueDate).slice(0, 10) : null,
        sourceUrl: r.sourceUrl,
        sourceName: r.sourceName,
        sourceType: r.sourceType,
        lastVerifiedAt: r.lastVerifiedAt,
        verificationStatus: r.verificationStatus,
        linkedType: r.linkedType,
        evidenceTitle: r.status !== "done" || r.linkedId == null ? null
          : r.linkedType === "document" ? documentTitles.get(r.linkedId) ?? null
          : r.linkedType === "essay" ? essayTitles.get(r.linkedId) ?? null : null,
      })),
      documents: effectiveDocs.map((d) => ({
        id: d.id,
        title: d.title,
        docType: d.docType,
        status: d.status,
        expiresAt: d.expiresAt ? String(d.expiresAt).slice(0, 10) : null,
        fileUrl: d.fileUrl,
        usage:usageById.get(d.id),
        verificationProvenance:d.verificationProvenance,
      })),
      essays: essays.map((e) => ({ id: e.id, essayType: e.essayType, title: e.title, wordCount: e.wordCount, versionNumber: e.versionNumber })),
      recommendations: recs,
      tests: plans.map((p) => ({ id: p.id, testType: p.testType, currentScore: p.currentScore, targetScore: p.targetScore, targetDate: p.targetDate ? String(p.targetDate).slice(0, 10) : null })),
      finance: finance.map((f) => ({ id: f.id, kind: f.kind, name: f.name, amountUsd: f.amountUsd, status: f.status })),
      deadlines: deadlines
        .filter((d) => d.entityType === "application" && d.entityId === applicationId)
        .map((d) => ({ id: d.id, title: d.title, dueDate: String(d.dueDate).slice(0, 10), kind: d.kind })),
      offer: offers[0] ?? null,
      submissionChecklist,
      readyToSubmit: progress.readyToSubmit,
      reversePlan: deadline ? reversePlan(deadline, "application") : [],
    });
  } catch (err) {
    return serverError("workspace GET", err);
  }
}

const APPLICATION_STATUSES = ["not_started", "preparing", "submitted", "accepted", "rejected", "waitlisted", "deferred"] as const;

/** PATCH — update the application, or mark it submitted. */
export async function PATCH(req: Request) {
  const b = await readBody(req);
  if (!b.ok) return b.response;
  const g = await guardStudent(req, b.value.profileId, { write: true });
  if (!g.ok) return g.response;
  const { profileId } = g.value;
  const id = Number(b.value.id);
  if (!Number.isInteger(id) || id <= 0) return jsonError(400, "id is required", "bad_request");

  try {
    const [app] = await db
      .select()
      .from(applications)
      .where(and(eq(applications.id, id), eq(applications.profileId, profileId)))
      .limit(1);
    if (!app) return jsonError(404, "Application not found", "not_found");

    // ---- Mark as submitted (spec §22) ------------------------------------
    if (b.value.markSubmitted) {
      const [requirements, recs] = await Promise.all([
        db.select().from(applicationRequirements).where(and(
          eq(applicationRequirements.profileId, profileId),
          eq(applicationRequirements.applicationId, id),
        )),
        db.select().from(recommendationRequests).where(and(
          eq(recommendationRequests.profileId, profileId),
          eq(recommendationRequests.applicationId, id),
        )),
      ]);
      const gate = computeWorkspaceProgress(
        requirements.map((r) => ({ key: r.itemKey, section: r.section, status: r.status, isRequired: r.isRequired, linkedType: r.linkedType })),
        {},
        {
          recommendationsTotal: recs.length,
          recommendationsSubmitted: recs.filter((r) => r.status === "submitted").length,
          applicationFeePaid: app.applicationFeePaid,
        },
      );
      if (!gate.readyToSubmit) {
        const feeItem = requirements.find((r) => r.itemKey === "application.fee" && r.isRequired);
        const outstanding = [
          ...requirements
            .filter((r) => r.isRequired && r.itemKey !== "application.fee" && !(recs.length > 0 && isRecommendationPlaceholder({
              key: r.itemKey,
              section: r.section,
              linkedType: r.linkedType,
            })) && r.status !== "done" && r.status !== "not_required")
            .map((r) => ({ id: r.id, title: r.title, section: r.section })),
          ...recs
            .filter((r) => r.status !== "submitted")
            .map((r) => ({ id: r.id, title: `Recommendation from ${r.recommenderName}`, section: "recommendations" })),
          ...(feeItem && !app.applicationFeePaid && feeItem.status !== "done" && feeItem.status !== "not_required"
            ? [{ id: feeItem.id, title: feeItem.title, section: feeItem.section }]
            : []),
          ...(requirements.length === 0 ? [{ id: 0, title: "No tracked requirements exist for this application", section: "requirements" }] : []),
        ];
        return NextResponse.json(
          {
            error: gate.blockers.join("; ") || "The application is not ready to submit.",
            code: "not_ready",
            outstanding,
          },
          { status: 409 }
        );
      }
      const { application, schollyPointsAwarded } = await db.transaction(async tx => {
        const result = await updateTrackedApplication(tx, profileId, id, {
          status: "submitted",
          notes: b.value.notes === undefined ? app.notes : text(b.value.notes),
          updatedAt: new Date(),
        }, g.value.session.profile.id === profileId);
        if (result.newlySubmitted && result.application?.deadline) {
          await tx.insert(journeyDeadlines).values({
            profileId,
            kind: "university",
            title: `${result.application.universityName || "Application"} — submitted`,
            dueDate: result.application.deadline,
            entityType: "application",
            entityId: id,
            isAutoGenerated: true,
            isCompleted: true,
          });
        }
        return result;
      });
      if (!application) return jsonError(404, "Application not found", "not_found");
      return NextResponse.json({ ok: true, id, status: "submitted", submittedAt: application.submittedAt?.toISOString(), schollyPointsAwarded });
    }

    const patch: Partial<typeof applications.$inferInsert> = { updatedAt: new Date() };
    if (b.value.status !== undefined) patch.status = oneOf(b.value.status, APPLICATION_STATUSES, app.status);
    if (b.value.portalUrl !== undefined) patch.portalUrl = text(b.value.portalUrl);
    if (b.value.notes !== undefined) patch.notes = text(b.value.notes);
    if (b.value.feeAmount !== undefined) {
      const amount = parseApplicationFee(b.value.feeAmount);
      if (amount === undefined) return jsonError(400, "Invalid application fee", "bad_request");
      patch.feeAmount = amount;
    }
    if (b.value.applicationFeePaid !== undefined) patch.applicationFeePaid = !!b.value.applicationFeePaid;
    if (b.value.deadline !== undefined) patch.deadline = dateOnly(b.value.deadline)?.toISOString().slice(0, 10) ?? null;

    const { application: updated, schollyPointsAwarded } = await db.transaction(tx =>
      updateTrackedApplication(tx, profileId, id, patch, g.value.session.profile.id === profileId));
    if (!updated) return jsonError(404, "Application not found", "not_found");
    return NextResponse.json({ ok: true, id, schollyPointsAwarded });
  } catch (err) {
    return serverError("workspace PATCH", err);
  }
}
