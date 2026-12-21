import { readJsonBody } from "@/lib/request";
import { NextResponse } from "next/server";
import { requireProfileAccess } from "@/lib/auth";
import { db } from "@/db";
import { notifications, notificationPreferences } from "@/db/schema";
import { eq, and, desc, notLike, count, lte, sql, getTableColumns } from "drizzle-orm";
import { privateNoStoreJson } from "@/lib/apiResponse";

/** Hidden idempotency markers (`muted:<type>`, see lib/notificationSweep). */
const visible = notLike(notifications.type, "muted:%");

/** GET: list notifications for a profile (spec §20 — in-app channel). */
export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const profileId = Number(searchParams.get("profileId"));
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }
    if (!profileId) {
      return NextResponse.json({ error: "profileId is required" }, { status: 400 });
    }
    const unreadOnly = searchParams.get("unreadOnly") === "true";
    const requestedLimit = Number(searchParams.get("limit") ?? 50);
    if (!Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
      return NextResponse.json({ error: "limit must be a positive integer" }, { status: 400 });
    }
    const limit = Math.min(requestedLimit, 200);
    const own = and(eq(notifications.profileId, profileId), visible);
    if (searchParams.get("view") === "badge") {
      const [row] = await db.select({ unread: count() }).from(notifications)
        .where(and(own, eq(notifications.isRead, false)));
      return privateNoStoreJson(row);
    }
    if (searchParams.get("view") === "inbox") {
      // The boundary covers the whole inbox, including older pages, but
      // never an item inserted while the student is opening the panel.
      const page = await db.select({
        ...getTableColumns(notifications),
        throughId: sql<number>`max(${notifications.id}) over ()`,
        unread: sql<number>`(count(*) filter (where not ${notifications.isRead}) over ())::int`,
      }).from(notifications).where(own)
        .orderBy(desc(notifications.createdAt), desc(notifications.id)).limit(limit);
      return privateNoStoreJson({
        notifications: page.map(({ throughId, unread, ...item }) => item),
        throughId: page[0]?.throughId ?? null,
        unread: page[0]?.unread ?? 0,
      });
    }

    const rows = unreadOnly
      ? await db
          .select()
          .from(notifications)
          .where(and(eq(notifications.profileId, profileId), eq(notifications.isRead, false), visible))
          .orderBy(desc(notifications.createdAt))
          .limit(limit)
      : await db
          .select()
          .from(notifications)
          .where(and(eq(notifications.profileId, profileId), visible))
          .orderBy(desc(notifications.createdAt))
          .limit(limit);

    return NextResponse.json({ notifications: rows });
  } catch (error) {
    console.error("GET /api/notifications error:", error);
    return NextResponse.json({ error: "Failed to load notifications" }, { status: 500 });
  }
}

/** PATCH: mark notification(s) as read. */
export async function PATCH(req: Request) {
  try {
    const boundedJson = await readJsonBody<Record<string, any>>(req);
    if (!boundedJson.ok) return Response.json({ error: boundedJson.error, code: boundedJson.code }, { status: boundedJson.status });
    const body = boundedJson.body;
    const { notificationId, profileId, all, throughId } = body;
    const access = await requireProfileAccess(req, profileId);
    if (!access.ok) {
      return NextResponse.json(
        { error: access.error, code: access.code },
        { status: access.status }
      );
    }
    if (all && profileId) {
      if (throughId !== undefined && (!Number.isSafeInteger(throughId) || throughId < 1 || throughId > 2147483647)) {
        return NextResponse.json({ error: "Invalid notification boundary" }, { status: 400 });
      }
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.profileId, Number(profileId)), eq(notifications.isRead, false),
          visible, throughId === undefined ? undefined : lte(notifications.id, throughId)));
      if (throughId !== undefined) {
        // Keep the badge correct if a new reminder arrived after the snapshot.
        const [remaining] = await db.select({ unread: count() }).from(notifications)
          .where(and(eq(notifications.profileId, Number(profileId)), eq(notifications.isRead, false), visible));
        return privateNoStoreJson({ success: true, unread: remaining.unread });
      }
      return NextResponse.json({ success: true });
    }
    if (notificationId) {
      // Row-level check: only the caller's own notification (ids are guessable).
      const ownerId = access.targetId ?? access.session.profile.id;
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, Number(notificationId)), eq(notifications.profileId, ownerId)));
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "notificationId or profileId+all required" }, { status: 400 });
  } catch (error) {
    console.error("PATCH /api/notifications error:", error);
    return NextResponse.json({ error: "Failed to update notification" }, { status: 500 });
  }
}

/** PUT: update notification preferences. */
export async function PUT(req: Request) {
  try {
    const boundedJson = await readJsonBody<Record<string, any>>(req);
    if (!boundedJson.ok) return Response.json({ error: boundedJson.error, code: boundedJson.code }, { status: boundedJson.status });
    const body = boundedJson.body;
    // Previously unauthenticated: anyone could rewrite anyone's preferences.
    const access = await requireProfileAccess(req, body.profileId);
    if (!access.ok || !access.targetId) {
      return NextResponse.json(
        { error: access.ok ? "profileId is required" : access.error, code: access.ok ? "bad_request" : access.code },
        { status: access.ok ? 400 : access.status }
      );
    }
    const profileId = access.targetId;
    const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
    body.inApp = bool(body.inApp);
    body.email = bool(body.email);
    body.push = bool(body.push);
    body.types = Array.isArray(body.types) ? body.types.filter((t: unknown) => typeof t === "string").slice(0, 50) : undefined;
    const [existing] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.profileId, profileId));
    if (existing) {
      await db
        .update(notificationPreferences)
        .set({
          inApp: body.inApp ?? existing.inApp,
          email: body.email ?? existing.email,
          push: body.push ?? existing.push,
          types: body.types ? JSON.stringify(body.types) : existing.types,
          updatedAt: new Date(),
        })
        .where(eq(notificationPreferences.profileId, profileId));
    } else {
      await db.insert(notificationPreferences).values({
        profileId,
        inApp: body.inApp ?? true,
        email: body.email ?? false,
        push: body.push ?? false,
        types: body.types ? JSON.stringify(body.types) : undefined,
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PUT /api/notifications error:", error);
    return NextResponse.json({ error: "Failed to save preferences" }, { status: 500 });
  }
}
