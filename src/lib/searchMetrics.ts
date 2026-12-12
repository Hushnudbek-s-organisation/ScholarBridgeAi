// Process-local anonymous counters. No query strings, hashes, session IDs or IPs.
const misses = new Map<string, { requests: number; empty: number }>();
export function observeSearch(scope: "school" | "scholarship" | "global", query: string, count: number) {
  const n = query.trim().length;
  if (!n) return;
  const key = scope + " · " + (n < 4 ? "1–3" : n < 11 ? "4–10" : "11+");
  const value = misses.get(key) ?? { requests: 0, empty: 0 };
  value.requests++;
  if (!count) value.empty++;
  misses.set(key, value);
}
export function searchSummary() {
  return Array.from(misses, ([label, value]) => ({ label, ...value }));
}
