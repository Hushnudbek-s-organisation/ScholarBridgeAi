/** Shared by browser filters and the catalogue. Query strings are always literals. */
export function searchText(value: string): string {
  const text = value.toLowerCase().normalize("NFKD")
    .replace(/\p{M}/gu, "").replace(/['’‘`ʻʼ]/gu, "")
    .replace(/\b(?:[a-z]\.){2,}[a-z]?/g, initials => initials.replaceAll(".", ""))
    .replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
  return /^(?:[a-z] ){1,6}[a-z]$/.test(text) ? text.replaceAll(" ", "") : text;
}

/** Padded tokens prevent a short code like MIT from hitting RMIT or Semitic. */
export function hasTerm(padded: string, term: string): boolean {
  if (!term) return false;
  if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(term)) return padded.includes(term);
  if (term.length === 1 || term.length >= 4 || /\d/u.test(term)) return padded.includes(" " + term);
  return padded.includes(" " + term + " ");
}

export function textFilter(raw: string) {
  const terms = searchText(raw).split(" ");
  return (value: string) => {
    if (!raw.trim()) return true;
    const haystack = " " + searchText(value) + " ";
    return terms.every(term => hasTerm(haystack, term));
  };
}
