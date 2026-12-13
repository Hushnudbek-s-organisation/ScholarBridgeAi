"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapPin, ArrowUpRight, Maximize2, ArrowLeft, Clock, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { textFilter } from "@/lib/searchText";
import { field, useData, useText, Status } from "./common";
import type { Pin } from "./GeoMap";
const GeoMap = dynamic(() => import("./GeoMap"), {
  ssr: false,
  loading: () => <div role="progressbar" className="h-full animate-pulse bg-well" />,
});
type School = { id: number; name: string; country?: string | null; city?: string | null };
type Atlas = {
  cities: Record<string, [number, number, string]>;
  locations?: Record<string, [number, number, string]>;
};
const key = (s: School) => s.country + "|" + s.city;
function pin(s: School, data: Atlas): Pin[] {
  const campus = data.locations?.[s.id];
  const point = campus ?? data.cities[key(s)];
  return point ? [{ id: s.id, name: s.name, lat: point[0], lng: point[1], cityOnly: !campus }] : [];
}
function source(ref: string) {
  if (ref.startsWith("wiki:"))
    return ["Wikipedia", "https://en.wikipedia.org/wiki/" + encodeURIComponent(ref.slice(5))];
  if (ref.startsWith("osm:")) return ["OpenStreetMap · Mapcarta", "https://mapcarta.com/" + ref.slice(4)];
  return ["Wikidata", "https://www.wikidata.org/wiki/" + ref + "#P625"];
}
function directions(s: School) {
  return (
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent([s.name, s.city, s.country].filter(Boolean).join(", "))
  );
}
function Caption({ school, data }: { school?: School; data: Atlas }) {
  const t = useText();
  const record = school && data.locations?.[school.id];
  const [name, url] = record ? source(record[2]) : ["Wikidata", "https://www.wikidata.org/"];
  const zone = school && data.cities[key(school)]?.[2];
  return (
    <div className="space-y-2 text-sm">
      {school && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {zone && (
            <span className="inline-flex items-center gap-1" title={zone}>
              <Clock size={15} aria-hidden />
              {new Date().toLocaleTimeString(undefined, {
                timeZone: zone,
                hour: "2-digit",
                minute: "2-digit",
              })} · {zone}
            </span>
          )}
          <a
            href={directions(school)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold underline"
          >
            Google Maps <ArrowUpRight size={15} />
          </a>
          {pin(school, data).map((p) => (
            <span key={p.id} className="flex flex-wrap gap-3">
              <a
                className="underline"
                target="_blank"
                rel="noreferrer"
                href={"https://www.openstreetmap.org/#map=14/" + p.lat + "/" + p.lng + "&layers=T"}
              >
                {t("Transport", "Transit", "Транспорт")}
              </a>
              <a
                className="underline"
                target="_blank"
                rel="noreferrer"
                href={"https://www.windy.com/?" + p.lat + "," + p.lng + ",11"}
              >
                {t("Ob-havo", "Weather", "Погода")}
              </a>
            </span>
          ))}
        </div>
      )}
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {school && !record ? (
          t("Kampus nuqtasi mavjud emas", "Campus point unavailable", "Нет координат кампуса")
        ) : (
          <>
            {school
              ? t("Kampus hududi", "Campus area", "Территория вуза")
              : t("Universitetlar", "Universities", "Вузы")}{" "}
            ·{" "}
            <a className="underline" href={url} target="_blank" rel="noreferrer">
              {name}
            </a>
          </>
        )}
        {" · "}
        {t("Shaharlar", "Cities", "Города")}{" "}
        <a className="underline" href="https://www.geonames.org/export/">
          GeoNames
        </a>{" "}
        (
        <a className="underline" href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0
        </a>
        )
      </p>
    </div>
  );
}

export function CampusCard({ school }: { school: School }) {
  const t = useText();
  const container = useRef<HTMLElement>(null);
  const [visible, show] = useState(false);
  const [expanded, expand] = useState(false);
  const data = useData<Atlas>(visible ? "/campus-atlas.json" : "");
  const { id, name, city, country } = school;
  const points = useMemo(
    () => (data ? pin({ id, name, city, country }, data) : []),
    [id, name, city, country, data],
  );
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "180px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const title = t("Joylashuv", "Location", "Расположение");
  return (
    <section
      ref={container}
      className="min-w-0 space-y-3 rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-bold">
            <MapPin size={18} aria-hidden className="text-indigo-600 dark:text-indigo-300" />
            {title}
          </h3>
          <p className="text-sm">{[city, country].filter(Boolean).join(", ")}</p>
        </div>
        {points.length > 0 && (
          <Button variant="outline" onClick={() => expand(true)} aria-haspopup="dialog">
            <Maximize2 size={16} />
            {t("Kengaytirish", "Expand", "Развернуть")}
          </Button>
        )}
      </div>
      {data === undefined ? (
        <div className="h-64 rounded-surface bg-well" aria-busy="true" />
      ) : data && points.length ? (
        <div className="h-64 overflow-hidden rounded-surface sm:h-80">
          <GeoMap embedded title={school.name} points={points} selected={id} />
        </div>
      ) : (
        <a className="underline" href={directions(school)} target="_blank" rel="noreferrer">
          {t("Xaritada qidirish", "Find on map", "Найти на карте")}
        </a>
      )}
      {data && <Caption school={school} data={data} />}
      {expanded && data && (
        <PanelDialog
          fullscreen
          title={school.name}
          onClose={() => expand(false)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-48 flex-1">
            <GeoMap key={id} title={school.name} points={points} selected={id} />
          </div>
          <div className="p-3">
            <Caption school={school} data={data} />
          </div>
        </PanelDialog>
      )}
    </section>
  );
}

export function MapView({ openSchool }: { openSchool: (id: number) => void }) {
  const t = useText(),
    data = useData<Atlas>("/campus-atlas.json"),
    catalog = useData<{ schools: School[] }>("/api/universities?view=atlas");
  const [q, query] = useState(""),
    [city, pick] = useState(""),
    [id, select] = useState<number>();
  const matches = useMemo(() => {
    const match = textFilter(q);
    return (
      catalog?.schools.filter((s) =>
        match(
          [
            s.name,
            s.city,
            s.country,
            s.name
              .split(/\s+/)
              .filter((w) => !/^(of|and|the|for)$/i.test(w))
              .map((w) => w[0])
              .join(""),
          ].join(" "),
        ),
      ) ?? []
    );
  }, [catalog, q]);
  const list = useMemo(() => matches.filter((s) => !city || key(s) === city), [matches, city]);
  const points = useMemo(() => (data ? list.flatMap((s) => pin(s, data)) : []), [data, list]);
  const current = list.find((s) => s.id === id) ?? (list.length === 1 ? list[0] : undefined);
  const cities = [...new Set(matches.filter((s) => s.city).map(key))].sort();
  if (!data || !catalog)
    return (
      <div className="p-6">
        <Status failed={data === null || catalog === null} />
      </div>
    );
  const label = t("Shahar, davlat yoki universitet", "City, country or university", "Город, страна или вуз");
  const title = t("Universitetlar xaritasi", "University map", "Карта вузов");
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(12rem,54%)_minmax(10rem,1fr)] overflow-auto md:grid-cols-[minmax(19rem,25rem)_1fr] md:grid-rows-[auto_minmax(0,1fr)]">
      <div className="space-y-2 border-b border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-surface">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute start-3 top-3" aria-hidden />
          <input
            type="search"
            aria-label={label}
            placeholder={label}
            className={field + " min-h-11 ps-10"}
            value={q}
            onChange={(e) => {
              query(e.target.value);
              pick("");
              select(undefined);
            }}
          />
        </div>
        <div className="flex gap-2">
          <select
            className={field}
            aria-label={t("Shahar", "City", "Город")}
            value={city}
            onChange={(e) => {
              pick(e.target.value);
              select(undefined);
            }}
          >
            <option value="">
              {t("Barcha shaharlar", "All cities", "Все города")} ({cities.length})
            </option>
            {cities.map((k) => (
              <option key={k} value={k}>
                {k.split("|").reverse().join(", ")}
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            onClick={() => {
              query("");
              pick("");
              select(undefined);
            }}
          >
            {t("Hammasi", "Reset", "Сброс")}
          </Button>
        </div>
      </div>
      <div className="min-h-0 min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">
        <GeoMap title={title} points={points} selected={current?.id} select={select} />
      </div>
      <div className="flex min-h-0 flex-col bg-white dark:bg-surface">
        {current ? (
          <div key={current.id} className="space-y-3 overflow-auto p-4">
            {list.length > 1 && (
              <Button variant="ghost" onClick={() => select(undefined)}>
                <ArrowLeft size={16} />
                {t("Natijalar", "Results", "Результаты")} ({list.length})
              </Button>
            )}
            <h3 className="text-lg font-bold">{current.name}</h3>
            <p>
              {current.city}, {current.country}
            </p>
            <Button onClick={() => openSchool(current.id)}>
              {t("Universitetni ochish", "View university", "Открыть вуз")}
              <ArrowUpRight size={16} />
            </Button>
            <Caption school={current} data={data} />
          </div>
        ) : (
          <>
            <p aria-live="polite" className="px-4 py-2 font-semibold">
              {list.length} ·{" "}
              {list.length
                ? t("Universitetlar", "Universities", "Вузы")
                : t("Qidiruvni qisqartiring", "Try fewer words", "Сократите запрос")}
            </p>
            <div
              key={city + q}
              className="min-h-0 flex-1 divide-y divide-slate-200 overflow-auto dark:divide-slate-700"
            >
              {list.map((s) => (
                <Button
                  variant="unstyled"
                  key={s.id}
                  className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-well"
                  onClick={() => select(s.id)}
                >
                  <MapPin size={17} className="shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
                  <span>
                    <b className="block break-words">{s.name}</b>
                    {s.city}, {s.country}
                  </span>
                </Button>
              ))}
            </div>
            <div className="hidden border-t border-slate-200 p-3 dark:border-slate-700 md:block">
              <Caption data={data} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
