import { sql } from "drizzle-orm";
import { db } from "@/db";
import { createHash } from "node:crypto";
import { fetchOfficialPage, DEFAULT_FETCH_POLICY, htmlToText } from "./officialSourceAdapter";
export async function schoolUpdates() {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(802431,190)`);
    await tx.execute(sql`delete from public.study_challenges where expires<now()`);
    // Only catalogue values are fingerprinted. Never put profile or search text in study_watch.
    const { rows } = await tx.execute<{
      id: number;
      name: string;
      digest: string;
      previous: string | null;
      checked: Date | null;
    }>(sql`
 with schools as (select distinct university_id as id from public.saved_universities),
 programmes as (select p.university_id,md5(string_agg(jsonb_build_array(p.id,p.annual_tuition,p.tuition_amount,p.tuition_currency,p.application_deadline,p.min_sat,p.min_ielts)::text,',' order by p.id)) as sig
 from public.programs p join schools s on s.id=p.university_id where p.is_active group by 1),
 facts as (select entity_id,md5(string_agg(jsonb_build_array(field_key,value_text,value_numeric,unit,currency,period,admission_cycle)::text,',' order by id)) as sig
 from public.catalogue_facts where is_active and entity_type='university' and verification_status='verified' and field_key ~ '(require|tuition|deadline|minimum|fee)' group by 1)
 select u.id,u.name,md5(jsonb_build_array(u.annual_tuition_usd,u.annual_tuition,u.tuition_currency,u.min_gpa,u.min_ielts,u.min_sat,u.min_toefl,p.sig,f.sig)::text) as digest,w.digest as previous,w.checked
 from public.universities u join schools s on s.id=u.id left join programmes p on p.university_id=u.id left join facts f on f.entity_id=u.id
 left join public.study_watch w on w.key='school:'||u.id where u.is_active`);
    for (const row of rows) {
      if (row.previous && row.previous !== row.digest) {
        await tx.execute(sql`insert into public.notifications(profile_id,type,title,body,link)
 select distinct s.profile_id,'deadline_changed',${row.name},case sp.preferred_locale when 'uz' then 'Kontrakt, talablar yoki muddatlar yangilandi. Ariza oldidan tekshiring.' when 'ru' then 'Обновлены цены, требования или сроки. Проверьте перед подачей.' else 'Fees, requirements or dates changed. Review before applying.' end,${"/universities/" + row.id + "?from=app"}
 from public.saved_universities s join public.student_profiles sp on sp.id=s.profile_id left join public.notification_preferences n on n.profile_id=s.profile_id
 where s.university_id=${row.id} and coalesce(n.in_app,true) and coalesce(n.types,'') !~ '"deadline_changed"\\s*:\\s*false'`);
      }
      if (row.digest !== row.previous)
        await tx.execute(
          sql`insert into public.study_watch(key,digest,state) values(${"school:" + row.id},${row.digest},'baseline') on conflict(key) do update set digest=excluded.digest,checked=now()`,
        );
    }
    return rows.length;
  });
}
const urls = sql`select coalesce(nullif(official_website_url,''),website_url) as url from public.universities where is_active
 union select source_url from public.scholarships where is_active
 union select source_url from public.catalogue_facts where is_active and verification_status='verified'
 union select coalesce(official_url,source_url) from public.programs where is_active`;
export async function inspectSources() {
  // Existing server-side fetch policy, bounded batch. No URLs supplied by the client.
  const { rows } = await db.execute<{
    url: string;
  }>(sql`with sources as (${urls}) select url from sources left join public.study_watch on key=url
 where url like 'https://%' and length(url)<1800 and (checked is null or checked<now()-interval '7 days') and state is distinct from 'changed'
 order by checked nulls first,md5(url) limit 5`);
  await Promise.all(
    rows.map(async ({ url }) => {
      // Failed and rejected URLs must rotate out of the batch as well.
      const page = await fetchOfficialPage(url, { ...DEFAULT_FETCH_POLICY, timeoutMs: 4000 }).catch(() => ({
        status: 0,
        reason: "unavailable",
        html: "",
      }));
      const body = page.reason ? "" : htmlToText(page.html).replace(/\s+/g, " ").trim();
      const digest = body.length > 50 ? createHash("sha256").update(body).digest("hex") : null;
      const state =
        page.status === 404 || page.status === 410
          ? "broken"
          : page.status >= 200 && page.status < 300 && digest
            ? "ok"
            : "unverified";
      await db.execute(sql`insert into public.study_watch as w(key,state,digest) values(${url},${state},${state === "ok" ? digest : null})
 on conflict(key) do update set checked=now(),state=case when excluded.state='ok' and w.digest is not null and w.digest<>excluded.digest then 'changed' else excluded.state end,digest=coalesce(excluded.digest,w.digest) where w.state<>'changed'`);
    }),
  );
  return rows.length;
}
export async function catalogHealth() {
  const schools = await db.execute(sql`select id,name,array_remove(array[
 case when city is null or city='' then 'City' end,case when country is null or country='' then 'Country' end,
 case when annual_tuition_usd is null and annual_tuition is null then 'Tuition' end,
 case when annual_living_est_usd is null and annual_living_est is null then 'Living costs' end,
 case when application_fee is null then 'Application fee' end,
 case when nullif(coalesce(official_website_url,website_url),'') is null then 'Website' end,
 case when nullif(admissions_url,'') is null then 'Admissions' end,
 case when not exists (select 1 from public.programs p where p.university_id=u.id and p.is_active) then 'Programs' end
 ],null) as missing from public.universities u where is_active order by name`);
  const duplicates = await db.execute(sql`with labels as (
 select 'University' as kind,name as label,country as scope,id::text as ref from public.universities where is_active
 union all select 'Scholarship',title,provider,id::text from public.scholarships where is_active
 union all select 'Program',name,university_id::text||' '||coalesce(degree_level,''),id::text from public.programs where is_active
 union all select 'Question',item->>'prompt',exam,id::text||'/'||n from public.practice_exams cross join lateral jsonb_array_elements(questions) with ordinality as q(item,n))
 select kind,min(left(label,120)) as label,scope,array_agg(ref order by ref) as refs from labels where length(label)>1 group by kind,scope,regexp_replace(lower(label),'[^[:alnum:]]','','g') having count(*)>1 order by count(*) desc limit 300`);
  const links = await db.execute(
    sql`select key as url,state,checked from public.study_watch where key like 'https://%' and state<>'ok' order by checked desc limit 300`,
  );
  const progress = await db.execute(
    sql`with sources as (${urls}) select count(*)::int as total,count(w.checked)::int as scanned from sources s left join public.study_watch w on w.key=s.url where url like 'https://%' and length(url)<1800`,
  );
  return { schools: schools.rows, duplicates: duplicates.rows, links: links.rows, ...progress.rows[0] };
}
