import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pool } from "@/db";
import type { Locale } from "@/i18n/config";
import { scriptConfig } from "./catalogueTranslationText.server";
import {
  parsePreparedIndex, programmeIndexFile, programmeIndexLimit, readProgrammeDirectory,
  type Batches, type Directory,
} from "./programmeIndex.server";
import { searchNeedle } from "./searchText";

type Target = Exclude<Locale, "en">;
type Index = Directory & { bySchool: Record<Target, Map<number, string>> };
type Cached = { until: number; ready: Promise<Index | null> };
type State = { known?: Promise<Batches>; cached?: Cached };
const worker = globalThis as typeof globalThis & { __sbProgrammeDirectory?: State };
const state: State = process.env.NODE_ENV === "production" ? (worker.__sbProgrammeDirectory ??= {}) : {};
const empty: ReadonlyMap<number, string> = new Map();

function enabled() {
  return !!scriptConfig() || process.env.CATALOGUE_TRANSLATION_CACHE === "1";
}

function prepared() {
  if (state.known) return state.known;
  // This optional file is private to the build, never part of a browser bundle.
  const source = join(/* turbopackIgnore: true */ process.cwd(), ".next", programmeIndexFile);
  state.known = process.env.RENDER === "true"
    ? readFile(source, "utf8").then(parsePreparedIndex).catch(() => new Map())
    : Promise.resolve(new Map());
  return state.known;
}

async function refresh(): Promise<Index> {
  const directory = await readProgrammeDirectory(pool, await prepared());
  const bySchool = { uz: new Map<number, string>(), ru: new Map<number, string>() };
  for (const [id, { titles }] of directory.schools) {
    for (const language of ["uz", "ru"] as const) {
      const index = language === "uz" ? 4 : 5;
      const labels = titles.map(title => title[index].join("")).join("");
      if (labels) bySchool[language].set(id, labels);
    }
  }
  return { ...directory, bySchool };
}

function currentIndex(refreshSnapshot = false): Promise<Index | null> {
  const hit = state.cached;
  if (hit && (hit.until === Infinity || (!refreshSnapshot && hit.until > Date.now()))) return hit.ready;
  const entry: Cached = {
    until: Infinity,
    ready: refresh().then(index => {
      if (entry === state.cached) {
        state.known = Promise.resolve(index.schools);
        entry.until = Date.now() + 300_000;
      }
      return index;
    }).catch(() => {
      // No translation table or failed validation. Retain candidate groups
      // for another live check but never serve them without that check.
      if (entry === state.cached) entry.until = Date.now() + 5_000;
      return null;
    }),
  };
  state.cached = entry;
  return entry.ready;
}

export function clearProgrammeAliases() {
  // Only the next query can decide whether prior groups are reusable.
  state.cached = undefined;
}

export async function warmProgrammeSearch() {
  if (enabled()) await currentIndex();
}

/** Where a prepared index exists, the same live query supplies the names,
 * fields and degrees needed for academic matching. In every other deployment
 * the ordinary catalogue keeps working independently, including above the cap. */
export async function preparedProgrammeRows() {
  if (!enabled() || !(await prepared()).size) return null;
  const directory = await currentIndex(true);
  if (!directory || directory.ranked.length >= programmeIndexLimit) return null;
  return directory.schools;
}

function searchable(locale: Locale, term?: string): locale is Target {
  return locale !== "en" && !!term && term.length >= 3 &&
    (locale === "ru" ? /[а-яё]/i.test(term) : /[a-z]{3}/i.test(term)) && enabled();
}

export async function translatedSchoolProgrammes(locale: Locale, term?: string) {
  if (!searchable(locale, term)) return empty;
  return (await currentIndex())?.bySchool[locale] ?? empty;
}

export async function translatedProgrammeIds(locale: Locale, normalized: string) {
  if (!searchable(locale, normalized)) return [];
  const index = await currentIndex();
  if (!index) return [];
  const position = locale === "uz" ? 4 : 5;
  const words = normalized.split(" ").map(searchNeedle);
  const exact: number[] = [], partial: number[] = [];
  const whole = " " + normalized + " ";
  for (const title of index.ranked) {
    const variants = title[position];
    if (variants.includes(whole)) exact.push(title[0]);
    else if (partial.length < 8 && variants.some(text => words.every(word => text.includes(word)))) partial.push(title[0]);
    if (exact.length === 5) break;
  }
  return [...exact, ...partial].slice(0, 8);
}
