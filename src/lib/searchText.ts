/** Shared by browser filters and the catalogue. Query strings are always literals. */
export function searchText(value: string): string {
  const text = value.toLowerCase().normalize("NFKD")
    .replace(/\p{M}/gu, "").replace(/['’‘`ʻʼ]/gu, "")
    .replace(/\b(?:[a-z]\.){2,}[a-z]?/g, initials => initials.replaceAll(".", ""))
    .replace(/[^\p{L}\p{N}+#]+/gu, " ").trim();
  return /^(?:[a-z] ){1,6}[a-z]$/.test(text) ? text.replaceAll(" ", "") : text;
}

/** Padded tokens prevent a short code like MIT from hitting RMIT or Semitic. */
export function searchNeedle(term: string): string {
  if (!term) return "";
  if (/\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(term)) return term;
  if (term.length === 1 || term.length >= 4 || /\d/u.test(term)) return " " + term;
  return " " + term + " ";
}

export function hasTerm(padded: string, term: string): boolean {
  return !!term && padded.includes(searchNeedle(term));
}

export function textFilter(raw: string) {
  const terms = searchText(raw).split(" ").map(searchNeedle);
  return (value: string) => {
    if (!raw.trim()) return true;
    const haystack = " " + searchText(value) + " ";
    return terms.every(term => !!term && haystack.includes(term));
  };
}
