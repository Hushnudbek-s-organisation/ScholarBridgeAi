"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback,useEffect, useMemo, useRef, useState } from "react";
import { MapPin, ArrowUpRight, Maximize2, ArrowLeft, Clock, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { hasTerm, searchText } from "@/lib/searchText";
import { locations, schools, startMap, useMapData, type School, type Atlas } from "./atlasData";
import {campusPhotoSrc,onWikimediaThumbError} from "@/lib/wikimediaThumb";
import {defaultFilters,filterSchool,distanceKm,type MapFilters} from "@/lib/atlasTools";
import { field, useText, Status, useData,read,storeValue } from "./common";
import type { Camera } from "./GeoMap";
import type { Pin } from "./mapClusters";
const GeoMap = dynamic(() => import("./GeoMap"), {
  ssr: false,
  loading: () => <div role="progressbar" className="h-full animate-pulse bg-well" />,
});
const key = (s: School) => s.country + "|" + s.city;
function pin(s: School, data: Atlas): Pin[] {
  const campus = data.locations?.[s.id];
  const point = campus ?? data.cities[key(s)];
  return point ? [{ id: s.id, name: s.name, lat: point[0], lng: point[1], site:s.site,country:s.country,cityOnly: !campus }] : [];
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
              })}{" "}
              · {zone}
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
              <a className="underline" target="_blank" rel="noreferrer" href={"https://www.google.com/maps/@?api=1&map_action=map&basemap=satellite&zoom=18&center="+p.lat+","+p.lng}>{t("Sun’iy yo‘ldosh","Satellite","Спутник")} ↗</a>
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

export function CampusCard({ school, place }: { school: School; place?: string }) {
  const t = useText();
  const container = useRef<HTMLElement>(null);
  const [visible, show] = useState(false);
  const [camera, remember] = useState<Camera>();
  const [expanded, expand] = useState(false);
  const data = useMapData(locations, visible);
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
          startMap(false);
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
          <p className="text-sm">{place ?? [city, country].filter(Boolean).join(", ")}</p>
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
          {!expanded && (
            <GeoMap
              key={id}
              embedded
              title={school.name}
              points={points}
              selected={id}
              camera={camera}
              onCamera={remember}
            />
          )}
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
            <GeoMap
              key={id}
              title={school.name}
              points={points}
              selected={id}
              camera={camera}
              onCamera={remember}
            />
          </div>
          <div className="p-3">
            <Caption school={school} data={data} />
          </div>
        </PanelDialog>
      )}
    </section>
  );
}

// Keep the initial paint small even when the catalogue has hundreds of rows.
function Results({ list, select }: { list: School[]; select: (id: number) => void }) {
  const [limit, setLimit] = useState(24);
  function revealMore() {
    if (limit < list.length) setLimit((n) => Math.min(n + 24, list.length));
  }
  return (
    <div
      className="min-h-0 flex-1 divide-y divide-slate-200 overflow-auto dark:divide-slate-700"
      onScroll={({ currentTarget: el }) => {
        if (el.scrollHeight - el.clientHeight - el.scrollTop < 320) revealMore();
      }}
    >
      {list.slice(0, limit).map((s, i) => (
        <Button
          variant="unstyled"
          key={s.id}
          className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-well"
          onFocus={i === limit - 1 ? revealMore : undefined}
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
  );
}

type Memory={q:string;city:string;id?:number;filters:MapFilters;camera?:Camera};
export function MapView({ openSchool,profileId,savedIds }: { openSchool:(id:number)=>void;profileId:number;savedIds?:Set<number> }) {
  const t=useText(),data=useMapData(locations),catalog=useMapData(schools);
  const more=useData<{schools:School[]}>("/api/universities?view=map-details&profileId="+profileId);
  const storage="sb:map:v2:"+profileId;
  const [initial]=useState(()=>read<Memory>(storage,{q:"",city:"",filters:defaultFilters}));
  const [q,query]=useState(initial.q),[term,search]=useState(initial.q),[city,pick]=useState(initial.city),
    [id,select]=useState(initial.id),[filters,filter]=useState(initial.filters),[dest,to]=useState(0);
  const latest=useRef<Memory>(initial);
  const saveCamera=useCallback((camera:Camera)=>{latest.current={...latest.current,camera};storeValue(storage,latest.current)},[storage]);
  useEffect(()=>{latest.current={...latest.current,q,city,id,filters};storeValue(storage,latest.current)},[storage,q,city,id,filters]);
  function patch(f:Partial<MapFilters>){filter({...filters,...f});select(undefined)}
  const all=more?.schools??catalog?.schools;
  const filtered=Object.values(filters).some(Boolean);
  const count=Object.values(filters).filter(Boolean).length;
  useEffect(() => {
    if (q === term) return;
    const timer = window.setTimeout(() => search(q), 150);
    return () => clearTimeout(timer);
  }, [q, term]);

  const index = useMemo(
    () =>
      all?.map((s) => {
        const initials = s.name
          .split(/\s+/)
          .filter((w) => !/^(of|and|the|for)$/i.test(w))
          .map((w) => w[0])
          .join("");
        return { school: s, text: " " + searchText([s.name, s.shortName, s.city, s.country, s.address, initials].join(" ")) + " " };
      }) ?? [],
    [all],
  );
  const matches = useMemo(() => {
    const terms = searchText(term).split(" ").filter(Boolean);
    return index.filter(({ text,school }) => (!more || filterSchool(school,filters,savedIds)) && terms.every((word) => hasTerm(text, word))).map((item) => item.school);
  }, [index, term,more,filters,savedIds]);
  const list = useMemo(() => matches.filter((s) => !city || key(s) === city), [matches, city]);
  const points = useMemo(() => (data ? list.flatMap((s) => pin(s,data).map(p=>({...p,saved:savedIds?.has(s.id),cost:filters.heat?s.living:null,grant:filters.aid}))) : []), [data, list,savedIds,filters]);
  const current = list.find((s) => s.id === id) ?? (list.length === 1 ? list[0] : undefined);
  const start=points.find(p=>p.id===current?.id), end=data?all?.filter(s=>s.id===dest).flatMap(s=>pin(s,data))[0]:undefined;
  const km=start&&end&&start.id!==end.id?distanceKm(start,end):null;
  const cities = useMemo(() => [...new Set(matches.filter((s) => s.city).map(key))].sort(), [matches]);
  const label = t("Universitet, shahar yoki manzil", "University, city or address", "Вуз, город или адрес");
  const title = t("Universitetlar xaritasi", "University map", "Карта вузов");
  return (
    <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(12rem,54%)_minmax(10rem,1fr)] overflow-auto md:grid-cols-[minmax(19rem,25rem)_1fr] md:grid-rows-[auto_minmax(0,1fr)]">
      <div className="max-h-[34dvh] overflow-auto space-y-2 border-b border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-surface">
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
              filter(defaultFilters);to(0);
              query("");
              search("");
              pick("");
              select(undefined);
            }}
          >
            {t("Hammasi", "Reset", "Сброс")}
          </Button>
        </div>
        <details>
          <summary className="cursor-pointer py-1 font-semibold text-indigo-700 dark:text-indigo-300">{t("Narx, grant va boshqa filtrlar","Price, funding and filters","Стоимость и фильтры")} {filtered&&"· "+count}</summary>
          {!more&&<p role="status">{more===null?t("Tafsilotlar yuklanmadi","Details unavailable","Нет данных"):t("Yuklanmoqda…","Loading…","Загрузка…")}</p>}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <label>{t("Yillik kontrakt ≤ $","Tuition ≤ $/yr","Обучение ≤ $/год")}<input type="number" min="0" value={filters.cap} className={field} onChange={e=>patch({cap:e.target.value})}/></label>
            <label>QS Top<input type="number" min="1" className={field} value={filters.rank} onChange={e=>patch({rank:e.target.value})}/></label>
            <label className="col-span-2">{t("Yo‘nalish","Subject","Направление")}<input value={filters.field} className={field} onChange={e=>patch({field:e.target.value})}/></label>
            {(["aid","saved","heat"] as const).map((k,i)=><label key={k} className="flex items-center gap-2"><input type="checkbox" checked={filters[k]} onChange={e=>patch({[k]:e.target.checked})}/>{[t("Grantlar","With grants","Гранты"),t("Saqlangan","Saved","Сохранённые"),t("Yashash narxi","Living cost","Проживание")][i]}</label>)}
          </div>
        </details>
        {filters.heat&&<div className="text-xs">{t("Yashash / yil","Living / year","Проживание / год")} · 🟢 &lt;$10k · 🟡 $10–20k · 🔴 ≥$20k</div>}
      </div>
      <div className="min-h-0 min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">
        <GeoMap title={title} points={points} selected={current?.id} select={select} camera={initial.camera} onCamera={saveCamera} />
      </div>
      <div className="flex min-h-0 flex-col bg-white dark:bg-surface">
        {!data || (!catalog && !more) ? (
          <div className="p-4">
            <Status failed={data === null || catalog === null} />
          </div>
        ) : current ? (
          <div key={current.id} className="space-y-3 overflow-auto p-4">
            {list.length > 1 && (
              <Button variant="ghost" onClick={() => select(undefined)}>
                <ArrowLeft size={16} />
                {t("Natijalar", "Results", "Результаты")} ({list.length})
              </Button>
            )}
            {current.image&&/^https:\/\//.test(current.image)&&<Image alt="" unoptimized width={640} height={320} loading="lazy" className="h-36 w-full rounded-surface object-cover" src={campusPhotoSrc(current.image,640)} onError={onWikimediaThumbError(current.image)}/>}
            <h3 className="text-lg font-bold">{savedIds?.has(current.id)?"★ ":""}{current.name}</h3>
            {current.address&&<p>{current.address}</p>}
            <div className="grid grid-cols-2 gap-2">{[
              ["QS "+(current.year??""),current.rank?"#"+current.rank:null],
              [t("Moslik","Profile fit","Соответствие"),current.fit==null?null:current.fit+"/100"],
              [t("Kontrakt / yil","Tuition / yr","Обучение / год"),current.tuition==null?null:(current.priceEstimated?"≈ $":"$")+current.tuition.toLocaleString()],
              [t("Yashash / yil","Living / yr","Проживание / год"),current.living==null?null:"$"+current.living.toLocaleString()],
              [t("Grantlar","Scholarships","Стипендии"),current.grants]
            ].map(([k,v])=>v==null?null:<div key={k} className="rounded-control bg-well p-2"><small>{k}</small><strong className="block">{v}</strong></div>)}</div>
            {current.priceExample&&<p className="text-sm">{t("Kontrakt misoli","Tuition example","Пример стоимости")} · {current.priceExample}</p>}
            <p>
              {current.city}, {current.country}
            </p>
            <Button onClick={() => openSchool(current.id)}>
              {t("Universitetni ochish", "View university", "Открыть вуз")}
              <ArrowUpRight size={16} />
            </Button>
            <Caption school={current} data={data} />
            {start&&<details><summary className="font-semibold cursor-pointer">{t("Masofa va yo‘l vaqti","Distance and travel","Расстояние и время")}</summary>
              <select className={field} value={dest} aria-label={t("Manzil","Destination","Куда")} onChange={e=>to(Number(e.target.value))}><option value={0}>{t("Ikkinchi universitet","Second university","Второй вуз")}</option>
              {all?.filter(s=>s.id!==current.id&&pin(s,data).length).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
              {km!=null&&end&&<div className="space-y-2 py-2"><b>{km.toFixed(1)} km</b> · {t("to‘g‘ri chiziqda","straight line","по прямой")}
              <p>{t("Taxminiy vaqt, 40 km/soat","Estimate at 40 km/h","Оценка при 40 км/ч")} · {Math.ceil(km/40*60)} {t("daq.", "min", "мин")}</p>
              <a target="_blank" rel="noreferrer" className="underline" href={"https://www.google.com/maps/dir/?api=1&origin="+start.lat+","+start.lng+"&destination="+end.lat+","+end.lng}>{t("Yo‘l va haqiqiy qatnov vaqtini ko‘rish","Check route and travel time","Проверить маршрут и время")} ↗</a></div>}
            </details>}
          </div>
        ) : (
          <>
            <p aria-live="polite" className="px-4 py-2 font-semibold">
              {list.length} ·{" "}
              {list.length
                ? t("Universitetlar", "Universities", "Вузы")
                : t("Qidiruvni qisqartiring", "Try fewer words", "Сократите запрос")}
            </p>
            <Results list={list} select={select} key={city + "|" + term} />
            <div className="hidden border-t border-slate-200 p-3 dark:border-slate-700 md:block">
              <Caption data={data} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
