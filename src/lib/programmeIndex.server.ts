import { setImmediate as yieldToRequests } from "node:timers/promises";
import type { Pool } from "pg";
import { programmeSearchLabels } from "./programmeSearchLabels.server";

// This file is internal to the deployed server. The build can do the expensive
// title parsing ahead of time, but only a fresh database read determines which
// programmes and translations are visible. Nothing is keyed by a student.
export const programmeIndexLimit = 40_000;
export const programmeIndexFile = "sb-public-programmes-v1.json";
type Source = [number, string, string | null, string | null, string | null, string | null];
export type Title = [number, string, string | null, string | null, string[], string[]];
export type Batch = { digest: string; titles: Title[] };
export type Batches = Map<number, Batch>;
export type Group = {
  university_id: number; world_ranking: number | null; digest: string; changed: string | null;
};
export type Directory = { schools: Batches; ranked: Title[] };

export function indexQuery(known: Batches) {
  // Compare one ordered group per university. With a matching digest we only
  // transfer the school id, current ranking and digest, even after a restart.
  // The bounded scan and aggregate share a single PostgreSQL snapshot.
  return {
    text: `with visible as materialized (
    select p.id, p.university_id, p.name, p.field, p.degree_level, u.world_ranking,
      encode(sha256(convert_to('en:v1' || chr(10) || btrim(p.name), 'UTF8')), 'hex') as key
    from public.programs p
    join public.universities u on u.id = p.university_id and u.is_active
    where p.is_active
    order by u.world_ranking asc nulls last, p.id
    limit ${programmeIndexLimit}
  ), batches as materialized (
    select v.university_id, v.world_ranking, json_agg(json_build_array(v.id, v.name, v.field, v.degree_level, t.uz, t.ru) order by v.id)::text payload
    from visible v left join public.catalogue_translations t on t.source_hash = v.key
    group by v.university_id, v.world_ranking
  ), current_groups as materialized (
    select *, encode(sha256(convert_to(payload, 'UTF8')), 'hex') as digest from batches
  )
  select g.university_id, g.world_ranking, g.digest, case when g.digest = known.digest then null else g.payload end as changed
  from current_groups g
  left join unnest($1::int[], $2::text[]) as known(university_id, digest) using (university_id)
  order by g.world_ranking asc nulls last, g.university_id`,
    values: [[...known.keys()], Array.from(known.values(), batch => batch.digest)],
    query_timeout: 8500,
  };
}

export async function compileGroups(rows: Group[], known: Batches): Promise<Directory> {
  const schools: Batches = new Map();
  const ranked: Title[] = [];
  let slice = performance.now();
  let rank: number | null | undefined;
  let tied: Title[] = [];
  function flushRank() {
    // Ranking ties used to follow the original programme id across schools.
    if (!tied.length) return;
    tied.sort((a, b) => a[0] - b[0]);
    for (const row of tied) ranked.push(row);
    tied = [];
  }
  for (const row of rows) {
    const id = row.university_id;
    const previous = known.get(id);
    let batch: Batch;
    if (row.changed === null) {
      if (!previous || previous.digest !== row.digest) throw new Error("Unmatched programme group");
      batch = previous;
    } else {
      const sources: Source[] = JSON.parse(row.changed);
      const titles: Title[] = [];
      for (const [key, source, field, degree, uz, ru] of sources) {
        if (performance.now() - slice > 5) {
          await yieldToRequests();
          slice = performance.now();
        }
        titles.push([key, source, field, degree,
          programmeSearchLabels(source, uz, "uz"), programmeSearchLabels(source, ru, "ru")]);
      }
      batch = { digest: row.digest, titles };
    }
    if (rank !== row.world_ranking) flushRank();
    rank = row.world_ranking;
    schools.set(id, batch);
    for (const title of batch.titles) tied.push(title);
  }
  flushRank();
  // Entries disappearing from the live query are intentionally dropped.
  return { schools, ranked };
}

export async function readProgrammeDirectory(db: Pick<Pool, "query">, known: Batches): Promise<Directory> {
  const result = await db.query<Group>(indexQuery(known));
  return compileGroups(result.rows, known);
}

export function parsePreparedIndex(text: string): Batches {
  const rows: [number, Batch][] = JSON.parse(text);
  if (!Array.isArray(rows) || rows.length > programmeIndexLimit) throw new Error("Invalid programme index");
  let count = 0;
  for (const [id, batch] of rows) {
    if (!Number.isSafeInteger(id) || !/^[a-f0-9]{64}$/.test(batch.digest) || !Array.isArray(batch.titles)) {
      throw new Error("Invalid programme group");
    }
    count += batch.titles.length;
    if (count > programmeIndexLimit) throw new Error("Programme index exceeds capacity");
  }
  return new Map(rows);
}
