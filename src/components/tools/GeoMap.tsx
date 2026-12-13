"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useText } from "./common";

export type Pin = { id: number; name: string; lat: number; lng: number; cityOnly: boolean };
type Props = {
  points: Pin[];
  selected?: number;
  select?: (id: number) => void;
  embedded?: boolean;
  title: string;
};
const gibs = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
const zoomLimit = 8;
const attributionOSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const attributionNASA = '<a href="https://nasa-gibs.github.io/gibs-api-docs/">NASA GIBS</a> · Blue Marble';

function position(map: LeafletMap, points: Pin[], selected?: number) {
  const current = points.find((p) => p.id === selected) ?? (points.length === 1 ? points[0] : undefined);
  if (current) map.setView([current.lat, current.lng], current.cityOnly ? 11 : 16, { animate: false });
  else if (!points.length) map.setView([21, 10], 2, { animate: false });
  else
    map.fitBounds(
      points.map((p) => [p.lat, p.lng] as [number, number]),
      { padding: [32, 32], maxZoom: 13, animate: false },
    );
}

export default function GeoMap({ points, selected, select, title, embedded = false }: Props) {
  const t = useText();
  const container = useRef<HTMLDivElement>(null);
  const [instance, ready] = useState<{ map: LeafletMap; L: typeof import("leaflet") }>();
  const [satellite, chooseLayer] = useState(!embedded);
  const [zoom, setZoom] = useState(embedded ? 16 : 2);
  const [failure, fail] = useState(false);
  const [retry, reset] = useState(0);
  const [loading, setLoading] = useState(true);
  const isSatellite = satellite && zoom <= zoomLimit;
  const ref = useRef(select);
  useEffect(() => {
    ref.current = select;
  }, [select]);

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    let stop = false,
      cleanup: (() => void) | undefined;
    import("leaflet")
      .then((L) => {
        if (stop) return;
        const map = L.map(root, {
          zoomControl: false,
          scrollWheelZoom: !embedded,
          dragging: !embedded || !L.Browser.mobile,
          touchZoom: true,
          keyboard: true,
          worldCopyJump: false,
          minZoom: 1,
          zoomSnap: 0.1,
          maxZoom: 19,
          maxBounds: [
            [-85.05, -180],
            [85.05, 180],
          ],
          maxBoundsViscosity: 1,
          zoomAnimation: false,
          fadeAnimation: false,
          markerZoomAnimation: false,
        });
        map.attributionControl.setPrefix(false);
        map.on("zoomend", () => setZoom(map.getZoom()));
        const resizeMap = () => {
          map.invalidateSize({ animate: false });
          map.setMinZoom(Math.max(0.5, Math.ceil(10 * Math.log2(Math.max(1, root.clientWidth) / 256)) / 10));
        };
        resizeMap();
        const resize = new ResizeObserver(resizeMap);
        resize.observe(root);
        ready({ map, L });
        cleanup = () => {
          resize.disconnect();
          map.remove();
        };
      })
      .catch(() => {
        if (!stop) fail(true);
      });
    return () => {
      stop = true;
      cleanup?.();
    };
  }, [embedded]);

  useEffect(() => {
    if (!instance) return;
    const { map, L } = instance;
    position(map, points, selected);
    const layer = L.layerGroup().addTo(map);
    function redraw() {
      layer.clearLayers();
      const scale = map.getZoom();
      // Merge nearby screen points, including across tile boundaries, until labels no longer overlap.
      const groups: { center: import("leaflet").Point; items: Pin[] }[] = [];
      for (const p of points) {
        const next = { center: map.project([p.lat, p.lng], scale), items: [p] };
        while (scale < 16) {
          const i = groups.findIndex((g) => g.center.distanceTo(next.center) < 42);
          if (i < 0) break;
          const [other] = groups.splice(i, 1);
          next.center = next.center
            .multiplyBy(next.items.length)
            .add(other.center.multiplyBy(other.items.length))
            .divideBy(other.items.length + next.items.length);
          next.items.push(...other.items);
        }
        groups.push(next);
      }
      for (const { center: pixel, items: group } of groups) {
        const count = group.length;
        const first = group[0];
        const active = group.some((p) => p.id === selected);
        const label = count === 1 ? first.name : String(count);
        const center = map.unproject(pixel, scale);
        const marker = L.marker(center, {
          keyboard: false,
          title: label,
          interactive: !!ref.current,
          zIndexOffset: active ? 1000 : count,
          icon: L.divIcon({
            className: "sb-map-pin" + (active ? " is-current" : "") + (count > 1 ? " is-group" : ""),
            iconSize: count > 1 ? [36, 36] : [24, 24],
            html: count > 1 ? String(count) : "",
          }),
        }).addTo(layer);
        if (count === 1) {
          const name = document.createElement("span");
          name.textContent = first.name;
          marker.bindTooltip(name, {
            direction: "top",
            offset: [0, -12],
            permanent: active && scale >= 13 && map.getSize().y > 270,
          });
        }
        marker.on("click", () => {
          if (count === 1) ref.current?.(first.id);
          else {
            const bounds = L.latLngBounds(group.map((p) => [p.lat, p.lng] as [number, number]));
            map.setView(
              bounds.getCenter(),
              Math.min(16, Math.max(scale + 1, map.getBoundsZoom(bounds, false, L.point(50, 50)))),
              { animate: false },
            );
          }
        });
      }
    }
    redraw();
    map.on("zoomend", redraw);
    return () => {
      map.off("zoomend", redraw);
      layer.remove();
    };
  }, [instance, points, selected]);

  useEffect(() => {
    if (!instance) return;
    const { map, L } = instance;
    const standard = { noWrap: true, updateWhenIdle: true, keepBuffer: 1 };
    const base = isSatellite
      ? L.tileLayer(gibs + "BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg", {
          ...standard,
          attribution: attributionNASA,
          maxZoom: 8,
        })
      : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          ...standard,
          attribution: attributionOSM,
          maxZoom: 19,
        });
    const overlays = isSatellite
      ? ["Reference_Features", "Reference_Labels"].map((id) =>
          L.tileLayer(gibs + id + "/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png", {
            ...standard,
            maxZoom: 8,
          }),
        )
      : [];
    let errors = 0,
      success = 0;
    const done = () => {
      setLoading(false);
      if (errors && !success && isSatellite) chooseLayer(false);
      else fail(errors > 0 && !success);
    };
    base
      .on("loading", () => {
        setLoading(true);
        errors = 0;
        success = 0;
      })
      .on("tileerror", () => errors++)
      .on("tileload", () => {
        success++;
        if (success === 1) setLoading(false);
      })
      .on("load", done);
    const timeout = window.setTimeout(() => {
      if (success) return;
      if (isSatellite) chooseLayer(false);
      else {
        fail(true);
        setLoading(false);
      }
    }, 10000);
    base.addTo(map);
    overlays.forEach((l) => l.addTo(map));
    return () => {
      clearTimeout(timeout);
      base.remove();
      base.off();
      overlays.forEach((l) => l.remove());
    };
  }, [instance, isSatellite, retry]);

  const control =
    "grid size-11 place-items-center rounded-control border border-slate-300 bg-surface text-ink-heading shadow-md dark:border-slate-600";
  const layerName = isSatellite ? t("Ko‘chalar", "Streets", "Улицы") : t("Sun’iy yo‘ldosh", "Satellite", "Спутник");
  return (
    <div className="relative isolate h-full min-h-0 overflow-hidden bg-well">
      <div ref={container} role="region" aria-label={title} className="sb-map h-full w-full" />
      <div className="absolute start-2 top-2 z-[500]">
        <Button
          variant="unstyled"
          className="flex min-h-11 items-center gap-2 rounded-control border border-slate-300 bg-surface px-3 text-sm font-semibold text-ink-heading shadow-md dark:border-slate-600"
          onClick={() => {
            chooseLayer(!isSatellite);
            if (zoom > zoomLimit) instance?.map.setZoom(zoomLimit);
          }}
        >
          <Layers size={16} aria-hidden />
          {layerName}
        </Button>
      </div>
      <div className="absolute end-2 top-2 z-[500] grid gap-1.5">
        <Button
          variant="unstyled"
          className={control}
          aria-label={t("Yaqinlashtirish", "Zoom in", "Приблизить")}
          disabled={zoom >= 19}
          onClick={() => instance?.map.zoomIn()}
        >
          <Plus size={18} />
        </Button>
        <Button
          variant="unstyled"
          className={control}
          aria-label={t("Uzoqlashtirish", "Zoom out", "Отдалить")}
          disabled={zoom <= (instance?.map.getMinZoom() ?? 1)}
          onClick={() => instance?.map.zoomOut()}
        >
          <Minus size={18} />
        </Button>
        <Button
          variant="unstyled"
          className={control}
          aria-label={t("Markazga qaytish", "Recenter", "Вернуть в центр")}
          onClick={() => instance && position(instance.map, points, selected)}
        >
          <LocateFixed size={18} />
        </Button>
      </div>
      {loading && !failure && (
        <div
          role="status"
          className="pointer-events-none absolute inset-x-2 bottom-8 z-[520] mx-auto w-fit rounded-control bg-surface px-3 py-2 text-sm font-semibold text-ink-heading shadow-md"
        >
          {t("Xarita yuklanmoqda…", "Loading map…", "Загружаем карту…")}
        </div>
      )}
      {failure && (
        <div
          role="status"
          className="absolute inset-x-2 bottom-8 z-[600] mx-auto max-w-sm rounded-surface bg-surface p-3 text-sm shadow-md"
        >
          {t("Xarita yuklanmadi.", "Map unavailable.", "Карта не загрузилась.")}{" "}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fail(false);
              if (instance) reset((n) => n + 1);
              else window.location.reload();
            }}
          >
            {t("Qayta urinish", "Retry", "Повторить")}
          </Button>
        </div>
      )}
    </div>
  );
}
