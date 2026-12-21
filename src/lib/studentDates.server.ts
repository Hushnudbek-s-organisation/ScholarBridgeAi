import { sql } from "drizzle-orm";
import { db } from "@/db";
import {
  admissionOffers, applicationRequirements, applications, journeyDeadlines,
  recommendationRequests, userDocuments,
} from "@/db/schema";
import { daysUntil } from "@/lib/nextActions";

type PersonalDate = {
  id: string;
  type: "document" | "departure" | "offer" | "deposit" | "requirement" | "recommendation" | "milestone";
  title: string;
  subtitle: string;
  date: string;
};

/**
 * Project dates from the records the student already maintains. No calendar
 * copies to reconcile on edit/delete, and no file paths, emails or notes in
 * the result. The caller must have verified access to this profile.
 */
export async function studentDates(profileId: number, now: Date) {
  const { rows } = await db.execute<PersonalDate>(sql`
    with owned as (
      select id, university_name from ${applications}
      where profile_id = ${profileId} and status not in ('withdrawn', 'rejected')
    )
    select 'doc-' || id as id, 'document' as type, title, '' as subtitle, expires_at::text as date
      from ${userDocuments}
      where profile_id = ${profileId} and expires_at is not null and status <> 'rejected'
    union all
    select 'journey-' || j.id, case when j.kind = 'departure' then 'departure' else 'milestone' end,
           j.title, '', j.due_date::text
      from ${journeyDeadlines} j
      where j.profile_id = ${profileId} and not j.is_completed
        and (j.kind = 'departure' or not j.is_auto_generated)
        and (j.entity_type is distinct from 'application' or j.entity_id in (select id from owned))
    union all
    select 'offer-' || d.kind || '-' || o.id, d.kind, a.university_name, '', d.due::text
      from ${admissionOffers} o join owned a on a.id = o.application_id
      cross join lateral (values ('offer', o.response_deadline), ('deposit', o.deposit_due_date)) d(kind, due)
      where o.profile_id = ${profileId} and o.status <> 'rejected' and d.due is not null
    union all
    select 'req-' || r.id, 'requirement', r.title, a.university_name, r.due_date::text
      from ${applicationRequirements} r join owned a on a.id = r.application_id
      where r.profile_id = ${profileId} and r.is_required and r.due_date is not null
        and r.status not in ('done', 'not_required') and r.verification_status = 'verified'
        and not (r.linked_type is not distinct from 'recommendation' and exists (
          select 1 from ${recommendationRequests} q
          where q.id = r.linked_id and q.profile_id = r.profile_id
            and q.application_id = r.application_id and q.due_date = r.due_date
        ))
    union all
    select 'rec-' || r.id, 'recommendation', a.university_name, '', r.due_date::text
      from ${recommendationRequests} r join owned a on a.id = r.application_id
      where r.profile_id = ${profileId} and r.due_date is not null and r.status <> 'submitted'
  `);
  return rows.map(row => ({
    ...row, source: null, saved: true, recommended: false, status: "PENDING",
    daysRemaining: daysUntil(now, row.date),
  }));
}
