import type { Pin } from "@/components/tools/mapClusters";
import type { School } from "@/components/tools/atlasData";
import { searchText } from "./searchText";
export const defaultFilters = {
  cap: "",
  rank: "",
  field: "",
  aid: false,
  saved: false,
  heat: false,
};
export type MapFilters = typeof defaultFilters;
export function filterSchool(s: School, f: MapFilters, saved?: Set<number>) {
  const term = searchText(f.field);
  return (
    (!f.cap || (s.tuition != null && s.tuition <= Number(f.cap))) &&
    (!f.rank || (s.rank != null && s.rank <= Number(f.rank))) &&
    (!f.saved || !!saved?.has(s.id)) &&
    (!f.aid || (s.grants ?? 0) > 0) &&
    (!term || s.subjects?.some((name) => searchText(name).includes(term)))
  );
}

// Canvas and Leaflet renderer colours in sRGB, independent of the page theme.
export const campusPalette = {
  edge: "#5b56d6",
  boundary: "#6965d817",
  bright: "#6983a9",
  shade: "#456588",
  roof: "#cfdef0",
  outline: "#55779e",
  market: "#15803d",
  transit: "#ea580c",
  dorm: "#704be3",
  library: "#007eb1",
} as const;
export function distanceKm(
  a: Pick<Pin, "lat" | "lng">,
  b: Pick<Pin, "lat" | "lng">,
) {
  const r = Math.PI / 180,
    dlat = (a.lat - b.lat) * r,
    dlng = (a.lng - b.lng) * r;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin(dlat / 2) ** 2 +
            Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dlng / 2) ** 2,
        ),
      ),
    )
  );
}
export function costShade(amount: number) {
  return amount < 10000 ? "#10b981" : amount < 20000 ? "#eab308" : "#ef5b48";
}
export function logo(site?: string | null) {
  try {
    const u = new URL(site || "");
    if (
      /^https?:$/.test(u.protocol) &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname)
    )
      return "https://" + u.hostname + "/favicon.ico";
  } catch {}
}
