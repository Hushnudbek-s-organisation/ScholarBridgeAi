// Build the low-zoom map only. Source: Natural Earth 1:110m (public domain).
// Run with two locally downloaded GeoJSON files from the same release.
// https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson
// node scripts/prepare-map-overview.mjs ne_110m_admin_0_countries.geojson ne_110m_admin_0_boundary_lines_land.geojson
import { readFileSync, writeFileSync } from "node:fs";

const load = (file) => JSON.parse(readFileSync(file, "utf8")).features;
const round = (n) => Math.round(n * 100) / 100;
// Many browsers ship without Uzbek ICU data. Keep these short labels
// available even when Intl.DisplayNames would silently fall back to English.
const uz = new Intl.DisplayNames(["uz"], { type: "region" });
const labels = load(process.argv[2])
  .map((f) => f.properties)
  .filter((p) => p.MIN_LABEL <= 3.5 && /^[A-Z]{2}$/.test(p.ISO_A2_EH))
  .sort((a, b) => a.MIN_LABEL - b.MIN_LABEL || a.LABELRANK - b.LABELRANK)
  .map((p) => [p.ISO_A2_EH, round(p.LABEL_Y), round(p.LABEL_X), p.MIN_LABEL, uz.of(p.ISO_A2_EH)]);

// Simplify to about one screen pixel at zoom 3. Keep endpoints shared
// between neighbouring countries and never use these lines at street scale.
function simplify(line) {
  const [x, y] = line[0];
  const [u, v] = line.at(-1);
  const dx = u - x,
    dy = v - y;
  let farthest = 0.16,
    split = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [a, b] = line[i];
    const t = Math.min(1, Math.max(0, ((a - x) * dx + (b - y) * dy) / (dx * dx + dy * dy || 1)));
    const dist = Math.hypot(a - x - t * dx, b - y - t * dy);
    if (dist > farthest) {
      farthest = dist;
      split = i;
    }
  }
  return split
    ? simplify(line.slice(0, split + 1))
        .slice(0, -1)
        .concat(simplify(line.slice(split)))
    : [line[0], line.at(-1)];
}
const lines = load(process.argv[3]).flatMap(({ geometry: g }) =>
  g.type === "LineString" ? [g.coordinates] : g.coordinates,
);
const borders = lines.map((line) => simplify(line).map(([x, y]) => [round(y), round(x)]));
writeFileSync("src/components/tools/mapOverview.json", JSON.stringify({ labels, borders }) + "\n");
