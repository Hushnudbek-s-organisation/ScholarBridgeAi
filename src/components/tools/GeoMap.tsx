"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import type { Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import dynamic from "next/dynamic";
import {costShade,logo} from "@/lib/atlasTools";
import { Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useText } from "./common";

import { clusterPins, type Pin } from "./mapClusters";

export type Camera = { id: number; center: [number, number]; zoom: number; satellite: boolean };
type Props = {
  points: Pin[];
  selected?: number;
  select?: (id: number) => void;
  embedded?: boolean;
  title: string;
  camera?: Camera;
  onCamera?: (camera: Camera) => void;
};
const CampusLayer=dynamic(()=>import("./CampusLayer"),{ssr:false});
const gibs = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
const zoomLimit = 8;
const campusZoom = 17;
const overlay = "https://tiles.maps.eox.at/wmts/1.0.0/overlay_bright_3857/default/g/{z}/{y}/{x}.png";
const attributionOSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const attributionNASA = '<a href="https://nasa-gibs.github.io/gibs-api-docs/">NASA GIBS</a> · Blue Marble';
const attributionLabels =
  '<a href="https://maps.eox.at">Overlay bright</a> · ' +
  attributionOSM +
  ' contributors · © <a href="https://eox.at">EOX</a> &amp; <a href="https://github.com/mapserver/basemaps">MapServer</a>';

function position(map: LeafletMap, points: Pin[], selected?: number) {
  const current = points.find((p) => p.id === selected) ?? (points.length === 1 ? points[0] : undefined);
  if (current) map.setView([current.lat, current.lng], current.cityOnly ? 11 : campusZoom, { animate: false });
  else if (!points.length) map.setView([21, 10], Math.max(map.getMinZoom(), 1), { animate: false });
  else
    map.fitBounds(
      points.map((p) => [p.lat, p.lng] as [number, number]),
      { padding: [32, 32], maxZoom: 13, animate: false },
    );
}

export default function GeoMap({ points, selected, select, title, camera, onCamera, embedded = false }: Props) {
  const t = useText();
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [instance, ready] = useState<{ map: LeafletMap; L: typeof import("leaflet") }>();
  const [saved] = useState(camera);
  const [satellite, chooseLayer] = useState(saved?.satellite ?? !embedded);
  const [zoom, setZoom] = useState(saved?.zoom ?? (selected ? campusZoom : 2));
  const [failure, fail] = useState(false);
  const [retry, reset] = useState(0);
  const [loading, setLoading] = useState(true);
  const focus=points.find(p=>p.id===selected);
  const usa=!!focus && /^(United States( of America)?|US|USA)$/i.test(focus.country??"");
  const aerial=usa&&satellite&&zoom>zoomLimit;
  const isSatellite = satellite && Math.round(zoom) <= zoomLimit;
  const overview = isSatellite && zoom < 3.5;
  const ref = useRef(select);
  const interacted = useRef(false);
  const hasPoints = useRef(false);
  const positioned=useRef("");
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
          zoomAnimation: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
          fadeAnimation: false,
          markerZoomAnimation: false,
        });
        map.attributionControl.setPrefix(false);
        L.control.scale({ imperial: false, maxWidth: 80, updateWhenIdle: true }).addTo(map);
        map.on("dragstart zoomstart", () => {
          interacted.current = true;
        });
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
    // If the visitor has already moved the world while the catalogue was
    // loading, don't pull the camera away when the first pins arrive.
    const signature=(selected??0)+"|"+points.map(p=>p.id).sort((a,b)=>a-b).join(",");
    if (positioned.current===signature) {
      // Updating costs and logos should not interrupt the user.
    } else if (saved && !hasPoints.current && saved.id === (selected??0)) {
      map.setView(saved.center, saved.zoom, { animate: false });
    } else if (selected && hasPoints.current && !embedded && !window.matchMedia("(prefers-reduced-motion: reduce)").matches && points.some(p=>p.id===selected)){
      const target=points.find(p=>p.id===selected)!;
      map.flyTo([target.lat,target.lng],target.cityOnly?11:campusZoom,{duration:.75});
    } else if (!interacted.current || hasPoints.current || selected || !points.length) {
      position(map, points, selected);
    }
    positioned.current=signature;
    hasPoints.current = points.length > 0;
    const heat=L.layerGroup().addTo(map);
    for(const p of points)if(p.cost!=null)L.circleMarker([p.lat,p.lng],{interactive:false,radius:32,stroke:false,fillColor:costShade(p.cost),fillOpacity:.32}).addTo(heat);
    interacted.current = false;
    const markers = new Map<string, import("leaflet").Marker>();
    function redraw() {
      const scale = map.getZoom();
      const bounds = map.getBounds().pad(0.18);
      const visible = points.filter((p) => bounds.contains([p.lat, p.lng]));
      const groups = clusterPins(visible, (p) => map.project([p.lat, p.lng], scale), scale >= 16);
      const stale = new Set(markers.keys());
      for (const { x, y, items: group } of groups) {
        const count = group.length;
        const first = group[0];
        const active = group.some((p) => p.id === selected);
        const label = count === 1 ? first.name : String(count);
        const permanent = active && scale >= 13 && map.getSize().y > 270;
        const key = (permanent ? "p" : "m") + group.map((p) => p.id).join(",");
        stale.delete(key);
        if (markers.has(key)) continue;
        const center = map.unproject(L.point(x, y), scale);
        const icon=scale>=6&&count===1?logo(first.site):null;
        const badge=document.createElement("span");
        badge.textContent=count>1?String(count):first.saved?"★":first.grant?"$":"";
        if(icon){
          const img=document.createElement("img");img.alt="";img.src=icon;img.referrerPolicy="no-referrer";
          img.width=20;img.height=20;img.onerror=()=>{img.remove();badge.textContent=first.name[0]};
          badge.replaceChildren(img);
        }
        const marker = L.marker(center, {
          keyboard: false,
          title: label,
          interactive: !!ref.current,
          zIndexOffset: active ? 1000 : count,
          icon: L.divIcon({
            className: "sb-map-pin"+(icon?" with-logo":"")+(group.some(p=>p.saved)?" saved":"")+(group.some(p=>p.grant)?" grant":"") + (active ? " is-current" : "") + (count > 1 ? " is-group" : ""),
            iconSize: count > 1 ? [36, 36] : icon?[32,32]:[24,24],
            html: badge,
          }),
        }).addTo(map);
        markers.set(key, marker);
        if (count === 1) {
          const name = document.createElement("span");
          name.textContent = first.name;
          marker.bindTooltip(name, {
            direction: "top",
            offset: [0, -12],
            permanent,
          });
        }
        marker.on("click", () => {
          if (count === 1) ref.current?.(first.id);
          else {
            const bounds = L.latLngBounds(group.map((p) => [p.lat, p.lng] as [number, number]));
            map.setView(
              bounds.getCenter(),
              Math.min(16, Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, L.point(50, 50)))),
              { animate: false },
            );
          }
        });
      }
      for (const key of stale) {
        markers.get(key)?.remove();
        markers.delete(key);
      }
    }
    redraw();
    map.on("moveend resize", redraw);
    return () => {
      map.off("moveend resize", redraw);
      heat.remove();
      markers.forEach((marker) => marker.remove());
    };
  }, [instance, points, selected, saved,embedded]);

  // Carry the exact campus view between the inline and fullscreen maps.
  useEffect(() => {
    if (!instance || !onCamera || !points.length) return;
    const { map } = instance;
    const remember = () => {
      const { lat, lng } = map.getCenter();
      onCamera({ id: selected??0, center: [lat, lng], zoom: map.getZoom(), satellite });
    };
    remember();
    map.on("moveend", remember);
    return () => {
      map.off("moveend", remember);
    };
  }, [instance, onCamera, selected, satellite,points.length]);

  useEffect(() => {
    if (!instance) return;
    const { map, L } = instance;
    const standard = {
      bounds: L.latLngBounds([-85.05, -179.99999], [85.05, 179.99999]),
      noWrap: true,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 1,
    };
    const base = aerial?L.tileLayer("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}",{
      ...standard,maxNativeZoom:16,maxZoom:19,attribution:'<a href="https://www.usgs.gov/the-national-map-data-delivery">USGS · The National Map</a>'
    }):isSatellite
      ? L.tileLayer(
          gibs + "BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
          {
            ...standard,
            attribution: attributionNASA,
            maxZoom: zoomLimit,
          },
        )
      : L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          ...standard,
          attribution: attributionOSM,
          minZoom: satellite ? zoomLimit + 1 : 0,
          maxZoom: 19,
        });
    let loaded = false;
    let timeout: number;
    function unavailable() {
      clearTimeout(timeout);
      if (isSatellite||aerial) chooseLayer(false);
      else {
        fail(true);
        setLoading(false);
      }
    }
    function begin() {
      clearTimeout(timeout);
      loaded = false;
      setLoading(true);
      fail(false);
      timeout = window.setTimeout(unavailable, isSatellite ? 5000 : 10000);
    }
    function show() {
      if (loaded) return;
      clearTimeout(timeout);
      loaded = true;
      setLoading(false);
      fail(false);
    }
    base
      .on("loading", begin)
      .on("tileload", show)
      .on("load", () => {
        if (!loaded) unavailable();
      });
    base.addTo(map);
    return () => {
      clearTimeout(timeout);
      base.remove();
      base.off();
    };
  }, [instance, isSatellite, satellite, retry,aerial]);

  useEffect(() => {
    if (!instance || !isSatellite) return;
    const { map, L } = instance;
    if (overview) {
      let disposed = false;
      let remove: (() => void) | undefined;
      import("./mapLabels")
        .then(({ drawOverview }) => {
          if (!disposed) remove = drawOverview(map, L, locale);
        })
        .catch(() => {
          if (!disposed) chooseLayer(false);
        });
      return () => {
        disposed = true;
        remove?.();
      };
    }
    let hasLabels = false;
    const labels = L.tileLayer(overlay, {
      bounds: L.latLngBounds([-85.05, -179.99999], [85.05, 179.99999]),
      noWrap: true,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 1,
      minZoom: 4,
      maxZoom: zoomLimit,
      attribution: attributionLabels,
    });
    labels
      .on("loading", () => {
        hasLabels = false;
      })
      .on("tileload", () => {
        hasLabels = true;
      })
      .on("load", () => {
        if (!hasLabels && map.getZoom() >= 3.5 && map.getZoom() < 8.5) chooseLayer(false);
      });
    labels.addTo(map);
    return () => {
      labels.remove();
      labels.off();
    };
  }, [instance, isSatellite, overview, locale]);

  const control =
    "grid size-11 place-items-center rounded-control border border-slate-300 bg-surface text-ink-heading shadow-md dark:border-slate-600";
  const layerName = isSatellite||aerial ? t("Ko‘chalar", "Streets", "Улицы") : t("Sun’iy yo‘ldosh", "Satellite", "Спутник");
  return (
    <div className="relative isolate h-full min-h-0 overflow-hidden bg-well">
      <div ref={container} role="region" aria-label={title} className={"sb-map h-full w-full"+(!isSatellite&&!aerial?" sb-streets":"")} />
      {instance&&focus&&!focus.cityOnly&&!embedded&&<CampusLayer key={focus.id} pin={focus} {...instance}/>}
      <div className="absolute start-2 top-2 z-[500]">
        <Button
          variant="unstyled"
          className="flex min-h-11 items-center gap-2 rounded-control border border-slate-300 bg-surface px-3 text-sm font-semibold text-ink-heading shadow-md dark:border-slate-600"
          onClick={() => {
            chooseLayer(!isSatellite&&!aerial);
            if (zoom > zoomLimit && !usa) instance?.map.setZoom(zoomLimit);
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
