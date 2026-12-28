import { searchText } from "./searchText";

function words(value: string): string[] {
  return searchText(value).split(" ").filter(Boolean);
}

/** An exact institution name or short name takes priority over text matches. */
export function prioritizeInstitutionName<T extends { name: string; shortName?: string | null }>(rows: T[], search: string): T[] {
  const term = words(search).join(" ");
  if (!term) return rows;
  const matches: T[] = [];
  const rest: T[] = [];
  for (const row of rows) {
    const name = row.name.replace(/\s*\([^()]+\)\s*$/, "");
    const names = [row.name, name, row.shortName ?? ""];
    (names.some((value) => words(value).join(" ") === term) ? matches : rest).push(row);
  }
  return matches.length ? [...matches, ...rest] : rows;
}

function oneEditApart(query: string, word: string): boolean {
  if (query.length < 4 || Math.abs(query.length - word.length) > 1) return false;
  let index = 0;
  while (index < query.length && query[index] === word[index]) index++;
  if (query.length > word.length) return query.slice(index + 1) === word.slice(index);
  if (query.length < word.length) return query.slice(index) === word.slice(index + 1);
  return query.slice(index + 1) === word.slice(index + 1) || (
    query[index] === word[index + 1] &&
    query[index + 1] === word[index] &&
    query.slice(index + 2) === word.slice(index + 2)
  );
}

/** Preserve exact results. Try a bounded typo fallback only when they are empty. */
export function findCatalogueMatches<T>(
  rows: T[],
  search: string,
  exact: (row: T) => boolean,
  getNames: (row: T) => (string | null | undefined)[],
): T[] {
  return findCatalogueMatchesByWords(rows, search, exact, row => catalogueWords(getNames(row)));
}

export function catalogueWords(names: (string | null | undefined)[]) {
  return words(names.filter(Boolean).join(" "));
}

export function findCatalogueMatchesByWords<T>(
  rows: T[],
  search: string,
  exact: (row: T) => boolean,
  getWords: (row: T) => string[],
): T[] {
  const matches = rows.filter(exact);
  if (matches.length) return matches;
  const terms = words(search);
  if (terms.some(term => term.length > 50)) return [];
  if (!terms.length || terms.length > 8 || !terms.some((term) => term.length >= 4)) return [];
  return rows.filter((row) => {
    const candidates = getWords(row);
    return terms.every((term) => candidates.some((word) => term.length < 4 ? word === term : word.startsWith(term) || oneEditApart(term, word)));
  });
}
