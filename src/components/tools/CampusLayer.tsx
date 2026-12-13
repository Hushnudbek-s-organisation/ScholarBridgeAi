"use client";
import { Button } from "../ui/Button";
import { useEffect, useState } from "react";
import type { Map as MapView } from "leaflet";
import type { Pin } from "./mapClusters";
import { campusPalette, distanceKm } from "@/lib/atlasTools";
import { useText } from "./common";
import { AsyncTtlCache } from "@/lib/asyncTtlCache";
type Coord = { lat: number; lon: number };
type Place = Partial<Coord> & {
  id: number;
  tags?: Record<string, string>;
  geometry?: Coord[];
  center?: Coord;
};
const cache = new AsyncTtlCache<string, Place[]>(3600000, 12);
function near(p: Pin) {
  const center = p.lat.toFixed(5) + "," + p.lng.toFixed(5);
  return cache.getOrCreate(center, async () => {
    const data =
      '[out:json][timeout:12];(way["building"](around:280,' +
      center +
      ');way["amenity"="university"](around:1200,' +
      center +
      "););out geom 180;" +
      '(nwr["amenity"="library"](around:1300,' +
      center +
      ');nwr["building"="dormitory"](around:1300,' +
      center +
      ');nwr["shop"="supermarket"](around:1300,' +
      center +
      ');nwr["railway"~"^(station|subway_entrance)$"](around:1300,' +
      center +
      "););out center 90;";
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      body: new URLSearchParams({ data }),
      signal: AbortSignal.timeout(16000),
      referrerPolicy: "no-referrer",
      credentials: "omit",
    });
    if (!res.ok) throw Error("Not available");
    const json = await res.json();
    if (!Array.isArray(json.elements) || json.remark) throw Error("Incomplete");
    return json.elements.slice(0, 280) as Place[];
  });
}
// Pinhole projection of OSM footprints. Heights are visual estimates when missing.
function buildings(map: MapView, places: Place[], school: Pin) {
  const canvas = document.createElement("canvas");
  canvas.className = "absolute inset-0 z-[410] pointer-events-none";
  map.getContainer().appendChild(canvas);
  let frame = 0;
  function paint() {
    const { x: w, y: h } = map.getSize(),
      ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = w;
    canvas.height = h;
    if (map.getZoom() < 15) return;
    const px =
      1 /
      Math.max(
        0.001,
        map.distance(
          map.containerPointToLatLng([0, 0]),
          map.containerPointToLatLng([1, 0]),
        ),
      );
    const project = (p: Coord) => map.latLngToContainerPoint([p.lat, p.lon]);
    const draw = (
      points: { x: number; y: number }[],
      color: string,
      stroke: string,
    ) => {
      ctx.beginPath();
      points.forEach(({ x, y }, i) =>
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y),
      );
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };
    const shapes = places
      .filter(
        (p) => p.geometry && p.geometry.length >= 4 && p.geometry.length < 2500,
      )
      .map((p) => ({ points: p.geometry!.map(project), tags: p.tags ?? {} }))
      .sort((a, b) => a.points[0].y - b.points[0].y);
    for (const { points, tags } of shapes) {
      if (tags.amenity === "university") {
        if (
          [tags.name, tags["name:en"]].some(
            (n) =>
              n && n.toLowerCase() === school.name.split(" (")[0].toLowerCase(),
          )
        ) {
          ctx.lineWidth = 2;
          draw(points, campusPalette.boundary, campusPalette.edge);
          ctx.lineWidth = 1;
        }
        continue;
      }
      if (!tags.building) continue;
      const height = Math.min(
        250,
        Math.max(
          2,
          parseFloat(tags.height) || Number(tags["building:levels"]) * 3.2 || 9,
        ),
      );
      const z = Math.min(0.28, (height * px) / Math.max(440, h * 2));
      const top = points.map((p) => ({
        x: (p.x - (w / 2) * z) / (1 - z),
        y: (p.y - h * 1.55 * z) / (1 - z),
      }));
      for (let i = 1; i < points.length; i++)
        draw(
          [points[i - 1], points[i], top[i], top[i - 1]],
          points[i].x > points[i - 1].x
            ? campusPalette.bright
            : campusPalette.shade,
          campusPalette.shade,
        );
      draw(top, campusPalette.roof, campusPalette.outline);
    }
  }
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  };
  schedule();
  map.on("move resize zoomend", schedule);
  return () => {
    cancelAnimationFrame(frame);
    map.off("move resize zoomend", schedule);
    canvas.remove();
  };
}
export default function CampusLayer({
  map,
  L,
  pin,
}: {
  map: MapView;
  L: typeof import("leaflet");
  pin: Pin;
}) {
  const t = useText(),
    [list, set] = useState<Place[] | null>(),
    [opened, show] = useState(false),
    [raised, raise] = useState(true);
  useEffect(() => {
    if (!opened) return;
    let ok = true;
    near(pin).then(
      (rows) => {
        if (ok) set(rows);
      },
      () => {
        if (ok) set(null);
      },
    );
    return () => {
      ok = false;
    };
  }, [opened, pin]);
  useEffect(() => {
    if (!list || !opened) return;
    const group = L.layerGroup().addTo(map);
    const clear = raised ? buildings(map, list, pin) : undefined;
    for (const x of list) {
      const p = x.center ?? x;
      if (p.lat == null || p.lon == null || x.geometry) continue;
      const label = document.createElement("span");
      const tags = x.tags ?? {};
      label.textContent =
        (tags.name ||
          tags.amenity ||
          tags.shop ||
          tags.railway ||
          tags.building) +
        " · " +
        Math.round(distanceKm(pin, { lat: p.lat, lng: p.lon }) * 1000) +
        " m";
      L.circleMarker([p.lat, p.lon], {
        radius: 7,
        color: "white",
        weight: 2,
        fillColor: tags.shop
          ? campusPalette.market
          : tags.railway
            ? campusPalette.transit
            : tags.building
              ? campusPalette.dorm
              : campusPalette.library,
        fillOpacity: 1,
      })
        .bindTooltip(label)
        .bindPopup(label.cloneNode(true) as HTMLElement)
        .addTo(group);
    }
    return () => {
      group.remove();
      clear?.();
    };
  }, [L, map, pin, list, opened, raised]);
  return (
    <div className="absolute bottom-9 start-2 z-[480] max-w-[72%] rounded-control bg-surface p-2 text-xs shadow-md">
      <Button
        variant="unstyled"
        type="button"
        className="min-h-8 font-semibold"
        aria-expanded={opened}
        onClick={() => {
          show(!opened);
          if (!opened) {
            if (list === null) set(undefined);
            map.setView([pin.lat, pin.lng], 17);
          }
        }}
      >
        {opened ? "× " : ""}3D · {t("Yaqin joylar", "Nearby", "Рядом")}
      </Button>
      {opened && (
        <div className="max-h-32 overflow-auto">
          {!list?.length ? (
            <p>
              {list === undefined
                ? "…"
                : t("Ma’lumot olinmadi", "No data available", "Нет данных")}
            </p>
          ) : (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={raised}
                  onChange={(e) => raise(e.target.checked)}
                />{" "}
                {t(
                  "Binolar · balandlik taxminiy",
                  "Buildings · estimated heights",
                  "Здания · высота примерная",
                )}
              </label>
              <p>
                🟣 {t("Yotoqxona", "Dorm", "Общежитие")} · 🔵{" "}
                {t("Kutubxona", "Library", "Библиотека")}
              </p>
              <p>
                🟠 {t("Bekat", "Station", "Станция")} · 🟢{" "}
                {t("Market", "Market", "Магазин")}
              </p>
            </>
          )}
          <a
            className="underline"
            href="https://www.openstreetmap.org/copyright"
            rel="noreferrer"
            target="_blank"
          >
            © OpenStreetMap
          </a>
        </div>
      )}
    </div>
  );
}
