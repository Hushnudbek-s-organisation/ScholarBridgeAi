/**
 * Notification sweep + event notifications (shared by the API route, the
 * cron endpoint, the in-process scheduler and admin actions).
 *
 *  - runNotificationSweep(profileId)   deadlines / milestones / matches / gaps / essay
 *  - runSweepForLinkedUsers()          the same for every Telegram-linked account,
 *                                      so reminders arrive even if the student
 *                                      never opens the site
 *  - notifyScholarshipDeadlineChanged  admin moved a deadline → everyone who saved it
 *  - notifyScholarshipOpened           status became "open" → everyone who saved it
 *
 * Every notification is idempotent on (profile, type, link), so running the
 * sweep often never duplicates anything.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  appConfig,
  applicationTasks,
  essayVersions,
  notifications,
  savedScholarships,
  savedUniversities,
  scholarships,
  studentProfiles,
  universities,
} from "@/db/schema";
import { scholarshipAssessment } from "@/lib/scholarshipAssessment";
import { loadCatalogueFacts } from "@/lib/catalogueFacts.server";
import { scholarshipAcceptsApplications, scholarshipBrowsingWindow } from "@/lib/scholarshipBrowsing";
import { todayYmd } from "@/lib/catalogueOrder";
import { resolveAcademicRequirements } from "@/lib/universityDetailRequirements";
import { examRule, validExamNumber } from "@/lib/examRecords";
import { toMatchProfileWithActivities } from "@/lib/profileMapping";
import { createNotification, profileLang } from "@/lib/notifications";
import { NOTIFY_TEXTS } from "@/lib/notificationTexts";
import { localizeCountry } from "@/lib/catalogLocalizer";
import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { roadmapLanguage } from "@/lib/roadmapLanguage.server";
import { calendarDaysUntil, parseReminderDays, reminderBucket, reminderTimezone } from "@/lib/telegram/reminders";

async function exists(profileId: number, type: string, link: string): Promise<boolean> {
  const [row] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(notifications.profileId, profileId),
        inArray(notifications.type, [type, `muted:${type}`]),
        eq(notifications.link, link)
      )
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Create a notification once per (profile, type, link). The notifications
 * row is the idempotency record. When the user switched the in-app type off,
 * createNotification skips the insert (Telegram may still have been sent), so
 * a hidden `muted:<type>` marker is stored instead — GET /api/notifications
 * never returns those — and the next sweep does not repeat the message.
 */
async function notifyOnce(profileId: number, type: string, link: string, title: string, body: string): Promise<boolean> {
  if (await exists(profileId, type, link)) return false;
  const row = await createNotification({ profileId, type, title, body, link });
  if (!row) {
    await db
      .insert(notifications)
      .values({ profileId, type: `muted:${type}`, title, body, link, isRead: true })
      .catch(() => undefined);
  }
  return true;
}

/** The profile's reminder offsets (Telegram settings) — defaults when not connected. */
async function reminderDaysFor(profileId: number): Promise<number[]> {
  try {
    const res = await db.execute(sql`SELECT reminder_days FROM telegram_links WHERE profile_id = ${profileId} LIMIT 1`);
    const row = ((res as unknown as { rows?: { reminder_days: string | null }[] }).rows ?? [])[0];
    return parseReminderDays(row?.reminder_days ?? null);
  } catch {
    return parseReminderDays(null); // telegram tables not created yet
  }
}

/** Advisory-lock namespace for reminder sweeps (any constant int4). */
const SWEEP_LOCK_NS = 740_221;

/**
 * Run `fn` only if no other instance/request is sweeping the same key right
 * now. The lock is transaction-scoped on one pooled connection, so it is
 * released automatically — even if the process dies mid-sweep. `null` means
 * someone else holds it (skip; their run covers it).
 */
async function withSweepLock<T>(key: number, fn: () => Promise<T>): Promise<T | null> {
  return db.transaction(async (tx) => {
    const res = await tx.execute(sql`SELECT pg_try_advisory_xact_lock(${SWEEP_LOCK_NS}, ${key}) AS ok`);
    const ok = ((res as unknown as { rows?: { ok: boolean }[] }).rows ?? [])[0]?.ok === true;
    if (!ok) return null;
    return fn();
  });
}

/**
 * Create the due reminders for one profile. Serialised per profile (the
 * scheduler, the cron endpoint and the website's on-open sweep may overlap),
 * so the "already sent?" check and the insert cannot interleave.
 */
export async function runNotificationSweep(profileId: number, windowDays = 14, now: Date = new Date()): Promise<number> {
  const out = await withSweepLock(profileId, () => sweepProfile(profileId, windowDays, now));
  return out ?? 0;
}

async function sweepProfile(profileId: number, _windowDays: number, now: Date): Promise<number> {
  const tz = reminderTimezone();
  const [offsets, lang] = await Promise.all([reminderDaysFor(profileId), profileLang(profileId)]);
  let created = 0;

  // ---------- 1) Saved scholarships with upcoming deadlines ----------
  // One reminder per (scholarship, due date, offset bucket): see
  // telegram/reminders. Unsaved scholarships are simply not in this list, and
  // a moved deadline produces fresh keys — stale dates are never re-sent.
  const saved = await db.select({ scholarship: scholarships }).from(savedScholarships)
    .innerJoin(scholarships, eq(scholarships.id, savedScholarships.scholarshipId))
    .where(eq(savedScholarships.profileId, profileId));
  const savedIds = new Set(saved.map(row => row.scholarship.id));
  const labels = await roadmapLanguage(lang, saved.map(row => row.scholarship));
  for (const { scholarship: sch } of saved) {
    const window = scholarshipBrowsingWindow(sch, now);
    if (!sch.isActive || sch.verificationStatus !== "verified" || !window.closesOn || !scholarshipAcceptsApplications(window.computedStatus)) continue;
    const due = window.closesOn;
    const daysLeft = calendarDaysUntil(due, now, tz);
    if (daysLeft === null) continue;
    const bucket = reminderBucket(daysLeft, offsets);
    if (bucket === null) continue;
    const t = NOTIFY_TEXTS.deadlineApproaching(lang, { title: labels.language.text(sch.title), daysLeft, date: due });
    if (await notifyOnce(profileId, "deadline_approaching", `/scholarships?id=${sch.id}&due=${due}&r=${bucket}`, t.title, t.body)) created++;
  }

  // ---------- 2) User milestones due soon ----------
  // Completed tasks are filtered out, so ticking a task stops its reminders.
  const tasks = await db
    .select({ id: applicationTasks.id, title: applicationTasks.title, dueDate: applicationTasks.dueDate,
      category: applicationTasks.category, universityName: universities.name })
    .from(applicationTasks)
    .leftJoin(universities, eq(universities.id, applicationTasks.universityId))
    .where(and(eq(applicationTasks.profileId, profileId), eq(applicationTasks.isCompleted, false)));
  for (const task of tasks) {
    if (!task.dueDate) continue;
    const due = String(task.dueDate).slice(0, 10);
    const daysLeft = calendarDaysUntil(due, now, tz);
    if (daysLeft === null) continue;
    const bucket = reminderBucket(daysLeft, offsets);
    if (bucket === null) continue;
    const t = NOTIFY_TEXTS.milestoneDue(lang, { title: labels.task(task).title, daysLeft, date: due });
    if (await notifyOnce(profileId, "milestone_due", `/tasks?task=${task.id}&due=${due}&r=${bucket}`, t.title, t.body)) created++;
  }

  // ---------- 3) Matching scholarships + requirement gaps ----------
  const uniRows = await db.select({
    id: universities.id, country: universities.country, isActive: universities.isActive,
  }).from(savedUniversities).innerJoin(universities, eq(universities.id, savedUniversities.universityId))
    .where(eq(savedUniversities.profileId, profileId));
  const [profile] = uniRows.length
    ? await db.select().from(studentProfiles).where(eq(studentProfiles.id, profileId)) : [];
  if (profile) {
    const countries = [...new Set(uniRows.map(u => u.country))];

    if (countries.length > 0) {
      const rows = await db.select().from(scholarships).where(and(
        inArray(scholarships.country, countries), eq(scholarships.isActive, true), eq(scholarships.verificationStatus, "verified")));
      const candidates = rows.filter(row => !savedIds.has(row.id) &&
        scholarshipAcceptsApplications(scholarshipBrowsingWindow(row, now).computedStatus));
      const [facts, matchProfile, candidateLabels] = await Promise.all([
        loadCatalogueFacts("scholarship", candidates.map(row => row.id)),
        candidates.length ? toMatchProfileWithActivities(profile) : null,
        catalogueLanguage(lang, { awardCard: candidates.map(row => ({title: row.title})) }, { readOnly: true }),
      ]);
      let notified = 0;
      for (const sch of candidates) {
        if (!matchProfile || notified >= 3) break; // never spam in one sweep
        const match = scholarshipAssessment(matchProfile, matchProfile, sch, facts.get(sch.id) ?? [], todayYmd(now));
        if (match.bucket === "below" || match.matchScore == null || match.matchScore < 60) continue;
        const t = NOTIFY_TEXTS.newMatch(lang, { title: candidateLabels.text(sch.title), country: localizeCountry(sch.country, lang), score: match.matchScore });
        if (await notifyOnce(profileId, "scholarship_opened", `/scholarships?id=${sch.id}`, t.title, t.body)) {
          created++;
          notified++;
        }
      }
    }

    const universityFacts = await loadCatalogueFacts("university", uniRows.map(row => row.id));
    const minima = uniRows.flatMap(row => {
      if (!row.isActive) return [];
      const academic = resolveAcademicRequirements(universityFacts.get(row.id) ?? [], { degreeLevel: profile.degreeLevel });
      const minimum = academic.summary.ielts?.single;
      if (academic.requirementGroup || minimum == null || academic.summary.toefl || academic.summary.duolingo || academic.summary.pte || academic.summary.cambridgeEnglish) return [];
      return [minimum];
    });
    if (minima.length > 0) {
      const score = validExamNumber(profile.ieltsScore, examRule("ielts")) ? profile.ieltsScore : null;
      const missing = minima.filter(minimum => score == null || score < minimum).length;
      if (missing > 0) {
        const highest = Math.max(...minima);
        const t = NOTIFY_TEXTS.ieltsGap(lang, { score, missing, highest });
        if (await notifyOnce(profileId, "requirement_gap", "/profile?gap=ielts", t.title, t.body)) created++;
      }
    }
  }

  // ---------- 4) Essay improved between versions ----------
  const latestTwo = await db
    .select({ id: essayVersions.id, rubricTotal: essayVersions.rubricTotal })
    .from(essayVersions)
    .where(eq(essayVersions.profileId, profileId))
    .orderBy(desc(essayVersions.id))
    .limit(2);
  if (latestTwo.length === 2) {
    const [latest, previous] = latestTwo;
    const prev = previous.rubricTotal != null ? Number(previous.rubricTotal) : null;
    const last = latest.rubricTotal != null ? Number(latest.rubricTotal) : null;
    if (prev != null && last != null && last >= prev + 5) {
      const t = NOTIFY_TEXTS.essayImproved(lang, { delta: last - prev, latestId: latest.id, last, prev, prevId: previous.id });
      if (await notifyOnce(profileId, "essay_improved", `/sop?version=${latest.id}`, t.title, t.body)) created++;
    }
  }

  return created;
}

export interface SweepSummary {
  profiles: number;
  created: number;
  errors: number;
  startedAt: string;
  finishedAt: string;
}

/**
 * Sweep every account that connected Telegram and still wants alerts.
 * (Accounts without Telegram get their sweep when they open the site.)
 */
export async function runSweepForLinkedUsers(opts: { limit?: number } = {}): Promise<SweepSummary> {
  const startedAt = new Date().toISOString();
  let ids: number[] = [];
  try {
    const res = await db.execute(
      sql`SELECT profile_id FROM telegram_links WHERE blocked = FALSE AND notify_enabled = TRUE ORDER BY last_message_at NULLS FIRST LIMIT ${opts.limit ?? 2000}`
    );
    ids = ((res as unknown as { rows?: { profile_id: number }[] }).rows ?? []).map((r) => Number(r.profile_id));
  } catch {
    ids = []; // telegram tables not created yet → nobody linked
  }
  let created = 0;
  let errors = 0;
  for (const id of ids) {
    try {
      created += await runNotificationSweep(id);
    } catch (err) {
      errors++;
      console.warn(`[sweep] profile ${id} failed:`, err instanceof Error ? err.message : err);
    }
  }
  return { profiles: ids.length, created, errors, startedAt, finishedAt: new Date().toISOString() };
}

/**
 * Everything the scheduler / cron / admin "Run now" does in one go:
 * reminders for every linked account, bounded retries of failed Telegram
 * deliveries, and pruning of the webhook de-duplication table.
 */
export async function runScheduledTelegramJobs(): Promise<SweepSummary & { retried: number; retrySent: number; retryDropped: number; skipped?: boolean }> {
  const startedAt = new Date().toISOString();
  // One run at a time across all instances (key 0 is never a profile id).
  const result = await withSweepLock(0, () => scheduledJobs());
  return result ?? { profiles: 0, created: 0, errors: 0, startedAt, finishedAt: new Date().toISOString(), retried: 0, retrySent: 0, retryDropped: 0, skipped: true };
}

async function scheduledJobs() {
  const summary = await runSweepForLinkedUsers();
  let retry = { retried: 0, sent: 0, dropped: 0 };
  try {
    const { retryFailedDeliveries, pruneTelegramUpdates } = await import("@/lib/telegram/service");
    retry = await retryFailedDeliveries();
    await pruneTelegramUpdates();
  } catch (err) {
    console.warn("[sweep] telegram maintenance failed:", err instanceof Error ? err.message : err);
  }
  return { ...summary, retried: retry.retried, retrySent: retry.sent, retryDropped: retry.dropped, finishedAt: new Date().toISOString() };
}

async function saversOf(scholarshipId: number): Promise<number[]> {
  const rows = await db
    .select({ profileId: savedScholarships.profileId })
    .from(savedScholarships)
    .where(eq(savedScholarships.scholarshipId, scholarshipId));
  return [...new Set(rows.map((r) => r.profileId))];
}

const isoDay = (d: Date | string | null | undefined): string | null => {
  if (!d) return null;
  const date = typeof d === "string" ? new Date(d) : d;
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
};

/** Admin changed a deadline → tell everyone who saved the scholarship. */
export async function notifyScholarshipDeadlineChanged(
  sch: { id: number; title: string },
  oldDate: Date | string | null | undefined,
  newDate: Date | string | null | undefined
): Promise<number> {
  const before = isoDay(oldDate);
  const after = isoDay(newDate);
  if (before === after || !after) return 0; // unchanged, or deadline removed
  let sent = 0;
  for (const profileId of await saversOf(sch.id)) {
    try {
      const lang = await profileLang(profileId);
      const language = await catalogueLanguage(lang, { awardCard: [sch] }, { readOnly: true });
      const t = NOTIFY_TEXTS.deadlineChanged(lang, { title: language.text(sch.title), oldDate: before, newDate: after });
      if (await notifyOnce(profileId, "deadline_changed", `/scholarships?id=${sch.id}&deadline=${after}`, t.title, t.body)) sent++;
    } catch (err) {
      console.warn("[notify] deadline_changed failed:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

/** Scholarship status became "open" → tell everyone who saved it. */
export async function notifyScholarshipOpened(sch: typeof scholarships.$inferSelect): Promise<number> {
  const window = scholarshipBrowsingWindow(sch);
  if (!sch.isActive || sch.verificationStatus !== "verified" || !scholarshipAcceptsApplications(window.computedStatus)) return 0;
  const cycle = window.closesOn ?? "open";
  let sent = 0;
  for (const profileId of await saversOf(sch.id)) {
    try {
      const lang = await profileLang(profileId);
      const language = await catalogueLanguage(lang, { awardCard: [sch] }, { readOnly: true });
      const t = NOTIFY_TEXTS.scholarshipOpened(lang, { title: language.text(sch.title), deadline: window.closesOn });
      if (await notifyOnce(profileId, "scholarship_opened", `/scholarships?id=${sch.id}&opened=${cycle}`, t.title, t.body)) sent++;
    } catch (err) {
      console.warn("[notify] scholarship_opened failed:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

// ---------------------------------------------------------------------------
// Last automatic run (shown in Admin → Telegram bot)
// ---------------------------------------------------------------------------

const LAST_SWEEP_KEY = "notification_last_sweep";

export type SweepSource = "scheduler" | "cron" | "admin";

export async function recordSweep(summary: SweepSummary, source: SweepSource): Promise<void> {
  const value = JSON.stringify({ ...summary, source });
  try {
    const [row] = await db.select({ key: appConfig.key }).from(appConfig).where(eq(appConfig.key, LAST_SWEEP_KEY)).limit(1);
    if (row) await db.update(appConfig).set({ value, updatedAt: new Date() }).where(eq(appConfig.key, LAST_SWEEP_KEY));
    else await db.insert(appConfig).values({ key: LAST_SWEEP_KEY, value, description: "Last scheduled reminder sweep (auto)" });
  } catch (err) {
    console.warn("[sweep] could not record the run:", err instanceof Error ? err.message : err);
  }
}

export async function lastSweep(): Promise<(SweepSummary & { source: SweepSource }) | null> {
  try {
    const [row] = await db.select({ value: appConfig.value }).from(appConfig).where(eq(appConfig.key, LAST_SWEEP_KEY)).limit(1);
    return row?.value ? JSON.parse(row.value) : null;
  } catch {
    return null;
  }
}
