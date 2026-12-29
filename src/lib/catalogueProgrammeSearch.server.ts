import { pool } from "@/db";
import type { Locale } from "@/i18n/config";
import { preserveProgrammeDegree, scriptConfig } from "./catalogueTranslationText.server";
import { searchNeedle, searchText } from "./searchText";

type Target = Exclude<Locale, "en">;
type Aliases = { byProgramme: Map<number, string>; bySchool: Map<number, string> };
type Cached = { until: number; labels: Promise<Aliases> };
const empty: Aliases = { byProgramme: new Map(), bySchool: new Map() };
const cache = new Map<Target, Cached>();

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
      from visible v join public.catalogue_translations t on t.source_hash = v.key
      where ${label} is not null
      order by v.world_ranking asc nulls last, v.id`,
    rowMode: "array" as const,
    query_timeout: 2400,
  };
  const result = await pool.query<[number, number, string, string]>(lookup);
  const byProgramme = new Map<number, string>();
  const schools = new Map<number, string[]>();
  for (const [id, school, source, translated] of result.rows) {
    if (source.length > 350 || translated.length < 2 || translated.length > 420) continue;
    const text = searchText(preserveProgrammeDegree(source, translated, locale));
    if (!text) continue;
    byProgramme.set(id, " " + text + " ");
    const list = schools.get(school);
    if (list) list.push(text);
    else schools.set(school, [text]);
  }
  const bySchool = new Map<number, string>();
  for (const [id, titles] of schools) bySchool.set(id, " " + titles.join(" ") + " ");
  return { byProgramme, bySchool };
}

export function clearProgrammeAliases() {
  cache.clear();
}

async function aliases(locale: Locale, term?: string): Promise<Aliases> {
  if (locale === "en" || !term || term.length < 3 ||
    (locale === "ru" ? !/[а-яё]/i.test(term) : !/[a-z]{4}/i.test(term)) ||
    (!scriptConfig() && process.env.CATALOGUE_TRANSLATION_CACHE !== "1")) return empty;
  const hit = cache.get(locale);
  if (hit && hit.until > Date.now()) return hit.labels;
  const next: Cached = {
    until: Date.now() + 10 * 60_000,
    labels: read(locale).catch(() => {
      // The optional translation table must never block ordinary search.
      // Briefly back off on connection errors, even for concurrent input.
      if (cache.get(locale) === next) next.until = Date.now() + 30_000;
      return empty;
    }),
  };
  cache.set(locale, next);
  return next.labels;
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
  for (const [id, text] of byProgramme) {
    if (text === whole) exact.push(id);
    else if (partial.length < 8 && words.every(word => text.includes(word))) partial.push(id);
    if (exact.length === 5) break;
  }
  return [...exact, ...partial].slice(0, 8);
}
