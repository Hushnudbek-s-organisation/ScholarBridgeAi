import { searchTermGroups } from "./catalogLocalizer";
import { countriesMatch } from "./countries";
import { findCatalogueMatches } from "./catalogueSearch";
import { hasTerm, searchText } from "./searchText";

type Field = string | null | undefined;
type School = { id: number; name: string; country: string; shortName?: Field;
  canonicalName?: Field; programMajor?: Field; universityType?: Field; city?: Field };
type Snapshot = { programFieldsByUni: Map<number, string[]>;
  programsByUni?: Map<number, { name: string }[]> };

function compile(query: string) {
  const groups = searchTermGroups(query).map(options =>
    [...new Set(options.map(searchText).filter(Boolean))]).filter(options => options.length);
  const countryHits = new Map<string, Set<number>>();
  return (haystack: string, country?: Field) => {
    if (!groups.length) return false;
    let places = country ? countryHits.get(country) : undefined;
    if (country && !places) {
      places = new Set<number>();
      groups.forEach((terms, i) => {
        if (terms.some(term => countriesMatch(country, term))) places!.add(i);
      });
      countryHits.set(country, places);
    }
    return groups.every((options, index) => places?.has(index) ||
      options.some(term => hasTerm(haystack, term)));
  };
}

const searchable = (fields: Field[]) => " " + searchText(fields.filter(Boolean).join(" ")) + " ";

/** Keys are the read-only catalogue snapshot and its rows. Refreshing the
 * catalogue also releases the old search strings. Never index student data. */
type Entry = { aliases: string[]; fields?: string };
const indexes = new WeakMap<Snapshot, WeakMap<School, Entry>>();
function schoolEntry(index: WeakMap<School, Entry>, school: School) {
  let entry = index.get(school);
  if (!entry) {
    const aliases = [school.name, school.shortName, school.canonicalName,
      school.name.replace(/\s*\([^()]+\)\s*$/, ""),
      ...Array.from(school.name.matchAll(/\(([A-Z0-9.]{2,12})\)/g), m => m[1])];
    entry = { aliases: [...new Set(aliases.map(value => searchText(value ?? "")).filter(Boolean))] };
    index.set(school, entry);
  }
  return entry;
}

export function searchUniversities<T extends School>(schools: T[], raw: string, snapshot: Snapshot): T[] {
  if (!raw.trim()) return schools;
  const query = searchText(raw);
  if (!query) return [];
  let index = indexes.get(snapshot);
  if (!index) { index = new WeakMap(); indexes.set(snapshot, index); }
  const entry = (school: T) => schoolEntry(index, school);
  const exact = schools.filter(school => entry(school).aliases.includes(query));
  if (exact.length) return exact;
  // With a known code plus a subject, only search that institution's programmes.
  const codes = new Set(query.split(" ").filter(word => /^[a-z]{3,5}$/.test(word)));
  const named = codes.size && query.includes(" ")
    ? schools.filter(row => entry(row).aliases.some(name => codes.has(name))) : [];
  const pool = named.length ? named : schools;
  const matches = compile(raw);
  const fields = (school: T) => [school.name, school.canonicalName, school.shortName,
    school.city, school.country, school.universityType, school.programMajor,
    ...(snapshot.programFieldsByUni.get(school.id) ?? []),
    ...(snapshot.programsByUni?.get(school.id)?.map(item => item.name) ?? [])];
  return findCatalogueMatches(pool, query, school => {
    const record = entry(school);
    record.fields ??= searchable(fields(school));
    return matches(record.fields, school.country);
  }, school => [school.name, school.shortName, school.canonicalName, school.city, school.country, school.programMajor]);
}

type Award = { title: string; provider: string; country: string; description?: Field;
  eligibleMajors?: Field; coverageType?: Field; degreeLevels?: Field };

export function searchAwards<T extends Award>(rows: T[], query: string): T[] {
  if (!query.trim()) return rows;
  const matches = catalogueFilter(query);
  return findCatalogueMatches(rows, query, row =>
    matches([row.title, row.provider, row.country, row.eligibleMajors, row.coverageType, row.degreeLevels, row.description], row.country),
    row => [row.title, row.provider, row.country, row.eligibleMajors]);
}

export function catalogueFilter(query: string) {
  const test = compile(query);
  return (fields: Field[], country?: Field) => test(searchable(fields), country);
}
