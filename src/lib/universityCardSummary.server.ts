import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { safeAcademicLink, type PublishedCardDeadline, type VerifiedCardProgramme } from "./universityCardSummary";

type ProgrammeRow = Omit<VerifiedCardProgramme, "tuition"> & {
  amount: string | number | null;
  currency: string;
  period: string;
  tuitionUrl: string | null;
  tuitionTitle: string | null;
};

type CycleRow = PublishedCardDeadline & { cycleId: number };
type Group<T> = { digest: string; entries: T[] };
type Groups<T> = Map<number, Group<T>>;
type Cards = { programmes: Groups<VerifiedCardProgramme>; deadlines: Groups<PublishedCardDeadline> };
type Result = { universityId: number; digest: string; payload: string | null };

export const cardIndexFile = "sb-public-cards-v1.json";
const worker = globalThis as typeof globalThis & { __sbCardCandidates?: Promise<Cards> };
const empty = (): Cards => ({ programmes: new Map(), deadlines: new Map() });

// Only reuse a school's prepared data after checking its current verified
// sources, fees and deadlines. Even a matching id or update timestamp alone
// is insufficient because the publication rules depend on several tables.
async function candidates(): Promise<Cards> {
  if (process.env.NODE_ENV !== "production") return empty();
  if (worker.__sbCardCandidates) return worker.__sbCardCandidates;
  const path = join(/* turbopackIgnore: true */ process.cwd(), ".next", cardIndexFile);
  worker.__sbCardCandidates = process.env.RENDER === "true"
    ? readFile(path, "utf8").then(text => {
        const saved = JSON.parse(text);
        return {
          programmes: new Map<number, Group<VerifiedCardProgramme>>(saved.programmes),
          deadlines: new Map<number, Group<PublishedCardDeadline>>(saved.deadlines),
        };
      }).catch(empty)
    : Promise.resolve(empty());
  return worker.__sbCardCandidates;
}

async function groupCards<R extends { universityId: number }, T>(
  source: SQL, order: SQL, previous: Groups<T>, verify: (row: R) => T | null,
): Promise<Groups<T>> {
  const result: Groups<T> = new Map();
  const known = Array.from(previous, ([id, group]) => ({ id, value: group.digest }));
  const rows = await db.execute<Result>(sql`
    with groups_by_school as materialized (
      select evidence."universityId", json_agg(evidence order by ${order})::text payload
      from (${source}) evidence group by evidence."universityId"
    ), signed_groups as materialized (
      select *, encode(sha256(convert_to(payload, 'UTF8')), 'hex') as digest from groups_by_school
    )
    select current_group."universityId", digest,
      case when digest = previous.value then null else payload end as payload
    from signed_groups current_group
    left join json_to_recordset(${JSON.stringify(known)}::json) as previous(id int, value text)
      on previous.id = current_group."universityId"
  `);
  for (const { universityId, digest, payload } of rows.rows) {
    const old = previous.get(universityId);
    if (payload === null) {
      if (!old || old.digest !== digest) throw new Error("Invalid evidence fingerprint");
      result.set(universityId, old);
      continue;
    }
    const entries: T[] = [];
    for (const item of JSON.parse(payload) as R[]) {
      const published = verify(item);
      if (published) entries.push(published);
    }
    result.set(universityId, { digest, entries });
  }
  return result;
}

function programme({ amount, currency, period, tuitionUrl, tuitionTitle, ...row }: ProgrammeRow): VerifiedCardProgramme | null {
  const sourceUrl = safeAcademicLink(row.sourceUrl);
  if (!sourceUrl) return null;
  const feeLink = safeAcademicLink(tuitionUrl);
  const tuition: VerifiedCardProgramme["tuition"] = amount != null && Number.isFinite(Number(amount)) && Number(amount) >= 0
    && /^[A-Z]{3}$/.test(currency) && (period === "year" || period === "semester" || period === "total")
    && feeLink
    ? { amount: Number(amount), currency, period, sourceUrl: feeLink, sourceTitle: tuitionTitle } : null;
  return { ...row, sourceUrl, tuition };
}

function deadline(row: CycleRow): PublishedCardDeadline | null {
  const sourceUrl = safeAcademicLink(row.sourceUrl);
  if (!sourceUrl || !row.category || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return null;
  const { universityId, programmeId, programmeName, degreeLevel, date, category } = row;
  return { universityId, programmeId, programmeName, degreeLevel, date, category, sourceUrl };
}

function forSchool<T>(groups: Groups<T>, id: number) {
  const entry = groups.get(id);
  return entry ? new Map([[id, entry]]) : new Map<number, Group<T>>();
}

async function loadGroups(ids: number[], previous: Cards, single: boolean): Promise<Cards> {
  if (!ids.length) return empty();
  const universityIds = sql.join(ids.map(id => sql`${id}`), sql`,`);
  // Opening one school must not sort every source in the entire catalogue.
  const scopeSources = single ? sql`and ps.program_id in (
    select id from public.programs where university_id in (${universityIds}) and is_active
  )` : sql``;
  const [programmes, deadlines] = await Promise.allSettled([
    groupCards(sql`
      with picked as (
        select distinct on (ps.program_id, (ps.source_type = 'tuition'))
          ps.program_id, ps.source_type = 'tuition' as is_fee, s.url, s.title
        from public.program_sources ps join public.sources s on s.id = ps.source_id
        where s.is_official and s.is_verified and ps.source_type <> 'admission_requirement'
          and s.url ~ '^https://[^/]+/[^/?#]'
          ${scopeSources}
        order by ps.program_id, (ps.source_type = 'tuition'), s.accessed_at desc nulls last, s.id
      )
      , linked as (
        select program_id,max(url) filter(where not is_fee) as programme_url,
          max(url) filter(where is_fee) as fee_url,max(title) filter(where is_fee) as fee_title
        from picked group by program_id
      )
      select p.id, p.university_id as "universityId", p.name, p.field, p.degree_level as "degreeLevel",
        coalesce(official.url, linked.programme_url) as "sourceUrl", p.annual_tuition as amount,
        p.tuition_currency as currency, p.tuition_period as period, case when p.annual_tuition is not null then linked.fee_url end as "tuitionUrl", case when p.annual_tuition is not null then linked.fee_title end as "tuitionTitle"
      from public.programs p
      left join public.sources official on official.url = p.source_url and official.is_official and official.is_verified
        and official.url ~ '^https://[^/]+/[^/?#]'
      left join linked on linked.program_id=p.id
      where p.university_id in (${universityIds}) and p.is_active and p.is_verified
        and p.verification_status = 'verified' and p.last_verified_at is not null
        and coalesce(official.url, linked.programme_url) is not null`, sql`evidence.id`, previous.programmes, programme),
    groupCards(sql`
      select a.id as "cycleId", a.university_id as "universityId", a.program_id as "programmeId", p.name as "programmeName",
        p.degree_level as "degreeLevel", a.deadline::text as date,
        coalesce(nullif(btrim(a.application_type), ''), nullif(btrim(a.deadline_type), ''), a.academic_year) as category,
        a.source_url as "sourceUrl"
      from public.application_cycles a
      left join public.programs p on p.id = a.program_id and p.university_id = a.university_id and p.is_active
      left join public.sources exact on exact.url = a.source_url and exact.is_official and exact.is_verified
      left join public.sources linked on linked.id = a.source_id and linked.is_official and linked.is_verified
      left join public.sources publisher on publisher.id = a.official_source_id and publisher.is_official and publisher.is_verified
      where a.university_id in (${universityIds}) and a.is_active and a.is_verified and not a.is_estimated
        and a.verification_status = 'verified' and a.deadline >= current_date - 1
        and a.last_verified_at is not null and (a.program_id is null or p.id is not null)
        and a.source_url ~ '^https://[^/]+/[^/?#]'
        and coalesce(exact.id, linked.id, publisher.id) is not null`, sql`evidence.date, evidence."cycleId"`, previous.deadlines, deadline),
  ]);

  if (programmes.status === "rejected") console.warn("Verified catalogue programmes unavailable", programmes.reason?.name);
  if (deadlines.status === "rejected") console.warn("Verified catalogue deadlines unavailable", deadlines.reason?.name);
  return {
    programmes: programmes.status === "fulfilled" ? programmes.value : new Map(),
    deadlines: deadlines.status === "fulfilled" ? deadlines.value : new Map(),
  };
}

export async function prepareCardIndex() {
  const schools = await db.execute<{ id: number }>(sql`select id from public.universities where is_active`);
  const cards = await loadGroups(schools.rows.map(school => school.id), empty(), false);
  return { programmes: [...cards.programmes], deadlines: [...cards.deadlines] };
}

function unpack<T>(groups: Groups<T>) {
  const result = new Map<number, T[]>();
  for (const [id, { entries }] of groups) if (entries.length) result.set(id, entries);
  return result;
}

export async function loadUniversityCardEvidence(ids: number[]) {
  const single = ids.length <= 1;
  const cached = await candidates();
  const index = await loadGroups(ids, single ? {
    programmes: forSchool(cached.programmes, ids[0]),
    deadlines: forSchool(cached.deadlines, ids[0]),
  } : cached, single);
  if (!single && process.env.NODE_ENV === "production") {
    // This is only candidate data. Future lookups must revalidate it in SQL.
    worker.__sbCardCandidates = Promise.resolve(index);
  }
  return { programmes: unpack(index.programmes), deadlines: unpack(index.deadlines) };
}
