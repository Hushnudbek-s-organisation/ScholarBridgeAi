import { pool } from "@/db";
import type { Locale } from "@/i18n/config";
import { setImmediate as yieldToRequests } from "node:timers/promises";
import { scriptConfig } from "./catalogueTranslationText.server";
import { programmeSearchLabels } from "./programmeSearchLabels.server";
import { searchNeedle } from "./searchText";

type Target = Exclude<Locale, "en">;
type Aliases = { byProgramme: Map<number, string[]>; bySchool: Map<number, string> };
type Cached = { until: number; labels: Promise<Aliases> };
const empty: Aliases = { byProgramme: new Map(), bySchool: new Map() };
// The same worker can load separate copies of the page and API modules.
// Both must see the same public labels and the same invalidations.
const worker = globalThis as typeof globalThis & { __sbProgrammeNames?: Map<Target, Cached> };
const cache = process.env.NODE_ENV === "production"
  ? (worker.__sbProgrammeNames ??= new Map<Target, Cached>())
  : new Map<Target, Cached>();

// Only the active public catalogue is indexed. The language is the only
// cache key. Student queries never become keys, SQL patterns or provider input.
async function read(locale: Target): Promise<Aliases> {
  // Compute catalogueKey(name, "en") once per visible programme. Materializing
  // this bounded set keeps PostgreSQL from planning one join per row or
  // processing unrelated descriptions. Renamed programmes get a new key.
  const label = locale === "uz" ? "t.uz" : "t.ru";
  const lookup = {
    text: `with visible as materialized (
        select p.id, p.university_id, p.name, u.world_ranking,
          encode(sha256(convert_to('en:v1' || chr(10) || btrim(p.name), 'UTF8')), 'hex') as key
        from public.programs p
        join public.universities u on u.id = p.university_id and u.is_active
        where p.is_active
        order by u.world_ranking asc nulls last, p.id
        limit 40000
      )
      select v.id, v.university_id, v.name, ${label}
      from visible v left join public.catalogue_translations t on t.source_hash = v.key
      order by v.world_ranking asc nulls last, v.id`,
    rowMode: "array" as const,
    query_timeout: 5500,
  };
  const result = await pool.query<[number, number, string, string | null]>(lookup);
  const byProgramme = new Map<number, string[]>();
  const schools = new Map<number, string[]>();
  let slice = performance.now();
  for (const [id, school, source, translated] of result.rows) {
    // This pass can include thousands of public titles. Yield frequently so
    // it doesn't hold up health checks, typeahead or sign-in on a cold start.
    if (performance.now() - slice > 5) {
      await yieldToRequests();
      slice = performance.now();
    }
    const variants = programmeSearchLabels(source, translated, locale);
    if (!variants.length) continue;
    byProgramme.set(id, variants);
    let list = schools.get(school);
    if (!list) {
      list = [];
      schools.set(school, list);
    }
    list.push(...variants);
  }
  const bySchool = new Map<number, string>();
  for (const [id, titles] of schools) bySchool.set(id, titles.join(""));
  return { byProgramme, bySchool };
}

export function clearProgrammeAliases() {
  cache.clear();
}

function enabled() {
  return !!scriptConfig() || process.env.CATALOGUE_TRANSLATION_CACHE === "1";
}

function labels(locale: Target) {
  const hit = cache.get(locale);
  if (hit && hit.until > Date.now()) return hit.labels;
  const next: Cached = {
    until: Date.now() + 10 * 60_000,
    labels: read(locale).catch(() => {
      // The optional translation table must never block ordinary search.
      // Briefly back off on connection errors, even for concurrent input.
      if (cache.get(locale) === next) next.until = Date.now() + 5_000;
      return empty;
    }),
  };
  cache.set(locale, next);
  return next.labels;
}

// Warm only after the public catalogue is ready. This is read-only and
// never requests translations. No user action waits for startup warming.
export async function warmProgrammeSearch() {
  if (!enabled()) return;
  await labels("uz");
  await labels("ru");
}

async function aliases(locale: Locale, term?: string): Promise<Aliases> {
  if (locale === "en" || !term || term.length < 3 ||
    (locale === "ru" ? !/[а-яё]/i.test(term) : !/[a-z]{3}/i.test(term)) || !enabled()) return empty;
  return labels(locale);
}

export async function translatedSchoolProgrammes(locale: Locale, term?: string) {
  return (await aliases(locale, term)).bySchool;
}

export async function translatedProgrammeIds(locale: Locale, normalized: string) {
  const { byProgramme } = await aliases(locale, normalized);
  if (!byProgramme.size || !normalized) return [];
  const words = normalized.split(" ").map(searchNeedle);
  const exact: number[] = [], partial: number[] = [];
  const whole = " " + normalized + " ";
  for (const [id, variants] of byProgramme) {
    if (variants.includes(whole)) exact.push(id);
    else if (partial.length < 8 && variants.some(text => words.every(word => text.includes(word)))) partial.push(id);
    if (exact.length === 5) break;
  }
  return [...exact, ...partial].slice(0, 8);
}
