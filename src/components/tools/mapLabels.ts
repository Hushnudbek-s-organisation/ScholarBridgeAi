import type * as Leaflet from "leaflet";
import { labels, borders } from "./mapOverview.json";

export function drawOverview(map: Leaflet.Map, L: typeof Leaflet, locale: string) {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const lines = L.polyline(borders as Leaflet.LatLngTuple[][], {
    className: "sb-map-borders",
    interactive: false,
    weight: 1,
    opacity: 0.78,
    attribution: '<a href="https://www.naturalearthdata.com/">Natural Earth</a>',
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let frame: number;
  function draw() {
    layer.clearLayers();
    const used: Leaflet.Bounds[] = [];
    const { x: width, y: height } = map.getSize();
    const box = (x: number, y: number, w: number, h: number) => L.bounds([x - w, y - h], [x + w, y + h]);
    used.push(box(0, 0, 160, 56), box(width, 0, 60, 160), box(width, height, width, 34));
    map.eachLayer((node) => {
      if (node instanceof L.Marker) {
        const { x, y } = map.latLngToContainerPoint(node.getLatLng());
        used.push(box(x, y, 21, 21));
      }
    });
    // Low zoom tiles show terrain. Draw localised names only where the
    // label fits without covering a university, a control or another name.
    for (const [code, lat, lng, min, uz] of labels as [string, number, number, number, string][]) {
      if (min > Math.max(2.5, map.getZoom() + 0.55)) continue;
      const center = L.latLng(lat, lng);
      const { x, y } = map.latLngToContainerPoint(center);
      if (x < 0 || y < 0 || x > width || y > height) continue;
      const name = locale.startsWith("uz") ? uz : (names.of(code) ?? code);
      const half = Math.ceil(name.length * 3.8) + 6;
      if (x < half || x + half > width || y < 12) continue;
      const bounds = box(x, y, half, 11);
      if (used.some((b) => b.intersects(bounds))) continue;
      used.push(bounds);
      const text = document.createElement("span");
      text.textContent = name;
      L.marker(center, {
        pane: "shadowPane",
        interactive: false,
        keyboard: false,
        icon: L.divIcon({ html: text, className: "sb-map-country", iconSize: [2 * half, 22] }),
      }).addTo(layer);
    }
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  refresh();
  map.on("moveend resize", refresh);
  return () => {
    cancelAnimationFrame(frame);
    map.off("moveend resize", refresh);
    layer.remove();
    lines.remove();
  };
}
