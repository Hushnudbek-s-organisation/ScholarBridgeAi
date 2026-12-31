import { searchTermGroups } from "./catalogLocalizer";
import { countriesMatch } from "./countries";
import { catalogueWords, findCatalogueMatchesByWords } from "./catalogueSearch";
import { searchNeedle, searchText } from "./searchText";

type Field = string | null | undefined;
type School = { id: number; name: string; country: string; shortName?: Field;
  canonicalName?: Field; programMajor?: Field; universityType?: Field; city?: Field };
type Snapshot = { programFieldsByUni: Map<number, string[]>;
  programsByUni?: Map<number, { name: string }[]> };

function compile(query: string) {
  const groups = searchTermGroups(query).map(options =>
    [...new Set(options.map(searchText).filter(Boolean))]).filter(options => options.length);
  const needles = groups.map(options => options.map(searchNeedle));
  const countryHits = new Map<string, Set<number>>();
  return (haystack: string, country?: Field, programmes?: string) => {
    if (!groups.length) return false;
    let places = country ? countryHits.get(country) : undefined;
    if (country && !places) {
      places = new Set<number>();
      groups.forEach((terms, i) => {
        if (terms.some(term => countriesMatch(country, term))) places!.add(i);
      });
      countryHits.set(country, places);
    }
    return needles.every((options, index) => places?.has(index) ||
      options.some(term => haystack.includes(term) || programmes?.includes(term)));
  };
}

const searchable = (fields: Field[]) => " " + searchText(fields.filter(Boolean).join(" ")) + " ";

/** Keys are the read-only catalogue snapshot and its rows. Refreshing the
 * catalogue also releases the old search strings. Never index student data. */
type Entry = { aliases: string[]; fields?: string; words?: string[] };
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

function indexFor(snapshot: Snapshot) {
  let index = indexes.get(snapshot);
  if (!index) { index = new WeakMap(); indexes.set(snapshot, index); }
  return (school: School) => schoolEntry(index, school);
}

/** Exact school matches take priority over every programme match. */
export function hasExactInstitution(snapshot: Snapshot & { unis: School[] }, raw: string) {
  const query = searchText(raw);
  if (!query) return false;
  const entry = indexFor(snapshot);
  return snapshot.unis.some(school => entry(school).aliases.includes(query));
}

export function searchUniversities<T extends School>(schools: T[], raw: string, snapshot: Snapshot, translatedProgrammes?: ReadonlyMap<number, string>): T[] {
  if (!raw.trim()) return schools;
  const query = searchText(raw);
  if (!query) return [];
  const entry = indexFor(snapshot);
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
  return findCatalogueMatchesByWords(pool, query, school => {
    const record = entry(school);
    record.fields ??= searchable(fields(school));
    return matches(record.fields, school.country, translatedProgrammes?.get(school.id));
  }, school => {
    const record = entry(school);
    return record.words ??= catalogueWords([school.name, school.shortName, school.canonicalName, school.city, school.country, school.programMajor]);
  });
}

type NameRow = School & { isActive?: boolean | null; websiteUrl?: Field; officialWebsiteUrl?: Field };
const nameIndex = new WeakMap<NameRow, readonly string[]>();
const namesOnly: Snapshot = { programFieldsByUni: new Map() };

/** Cache only normalized, public names. A search or an eligible set belongs
 * to one request and cannot steer any other student's results. */
export function universitySuggestions<T extends NameRow>(schools: T[], raw: string, eligible?: Set<number>) {
  const query = searchText(raw);
  if (query.length < 2) return [];
  const active = (row: T) => row.isActive !== false && (!eligible || eligible.has(row.id));
  const exact: T[] = [];
  const prefix: T[] = [];
  const word = !query.includes(" ");
  for (const school of schools) {
    if (!active(school)) continue;
    let names = nameIndex.get(school);
    if (!names) {
      names = [searchText(school.name), searchText(school.shortName ?? "")];
      nameIndex.set(school, names);
    }
    if (names.includes(query)) {
      exact.push(school);
      if (exact.length === 5) break;
    } else if (!exact.length && prefix.length < 5 &&
        names.some(name => name.startsWith(query) || (word && name.includes(" " + query)))) {
      prefix.push(school);
    }
  }
  const fallback = !exact.length && !prefix.length;
  const rows = exact.length ? exact : prefix.length ? prefix : searchUniversities(schools.filter(active), query, namesOnly);
  return rows.slice(0, 5).map(row => ({
    id: row.id,
    name: row.name,
    site: row.officialWebsiteUrl || row.websiteUrl,
    country: row.country,
    correction: fallback && word && !searchText(row.country + " " + row.city).includes(query),
  }));
}

type Award = { id?: number; title: string; provider: string; country: string; description?: Field;
  eligibleMajors?: Field; coverageType?: Field; degreeLevels?: Field };

// A refresh replaces the row objects. Hold neither search strings nor results.
const awardText = new WeakMap<Award, { text: string; words?: string[] }>();
function awardEntry(row: Award) {
  let entry = awardText.get(row);
  if (!entry) {
    entry = { text: searchable([row.title, row.provider, row.country, row.eligibleMajors, row.coverageType, row.degreeLevels, row.description]) };
    awardText.set(row, entry);
  }
  return entry;
}

export function searchAwards<T extends Award>(rows: T[], query: string, labels?: ReadonlyMap<number, string>): T[] {
  if (!query.trim()) return rows;
  const matches = compile(query);
  return findCatalogueMatchesByWords(rows, query, row => {
    const source = awardEntry(row).text;
    const extra = row.id == null ? undefined : labels?.get(row.id);
    return matches(extra ? source + extra : source, row.country);
  }, row => {
    const entry = awardEntry(row);
    return entry.words ??= catalogueWords([row.title, row.provider, row.country, row.eligibleMajors]);
  });
}

export function catalogueFilter(query: string) {
  const test = compile(query);
  return (fields: Field[], country?: Field) => test(searchable(fields), country);
}
