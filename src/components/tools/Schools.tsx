"use client";
import { textFilter } from "@/lib/searchText";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { field, card, grid, useText, useSaved, useData, Status, download, request, type Props } from "./common";
type School = {
  id: number;
  name: string;
  city: string;
  country: string;
  annualTuitionUsd?: number;
  officialWebsiteUrl?: string;
};
type Atlas = { cities: Record<string, [number, number, string]>; path: string };
const key = (s: School) => s.country + "|" + s.city;
function MapView({ openSchool }: Props) {
  const t = useText(),
    atlas = useData<Atlas>("/campus-atlas.json"),
    catalog = useData<{ schools: School[] }>("/api/universities?view=atlas");
  const [q, query] = useState(""),
    [city, pick] = useState(""),
    [zoom, setZoom] = useState(1);
  if (!atlas || !catalog) return <Status failed={atlas === null || catalog === null} />;
  const matchesText = textFilter(q);
  const matches = catalog.schools.filter((s) =>
    matchesText(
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
  );
  const points = [...new Set(matches.map(key))].filter((k) => atlas.cities[k]);
  const [lat, lon, zone] = atlas.cities[city] ?? [0, 0, ""];
  const shown = matches.filter((s) => !city || key(s) === city);
  const w = 360 / zoom,
    h = w / 2;
  return (
    <>
      <div className="flex gap-2">
        <input
          type="search"
          className={field}
          placeholder={t("Shahar, davlat yoki universitet", "City, country or university", "Город, страна или вуз")}
          value={q}
          onChange={(e) => {
            query(e.target.value);
            pick("");
            setZoom(1);
          }}
        />
        <Button
          variant="outline"
          onClick={() => {
            setZoom(1);
            pick("");
            query("");
          }}
        >
          {t("Hammasi", "Reset", "Сброс")}
        </Button>
      </div>
      <svg
        role="group"
        aria-label={t("Shaharlar", "Cities", "Города")}
        className="aspect-[2] w-full rounded-surface bg-sky-50 dark:bg-slate-950"
        viewBox={[
          Math.max(0, Math.min(360 - w, 180 + lon - w / 2)),
          Math.max(0, Math.min(180 - h, 90 - lat - h / 2)),
          w,
          h,
        ].join(" ")}
      >
        <path d={atlas.path} fill="currentColor" className="text-sky-200 dark:text-slate-700" />
        {points.map((k) => {
          const [y, x] = atlas.cities[k];
          return (
            <circle
              key={k}
              cx={180 + x}
              cy={90 - y}
              r={(k === city ? 3 : 1.7) / zoom}
              fill="currentColor"
              className={k === city ? "text-amber-500" : "cursor-pointer text-indigo-600 dark:text-indigo-300"}
              onClick={() => {
                pick(k);
                setZoom(Math.min(16, zoom * 4));
              }}
            >
              <title>{k.replace("|", " · ")}</title>
            </circle>
          );
        })}
      </svg>
      <p className="text-sm">
        {t("Taxminiy shahar markazlari", "Approximate city centres", "Примерные центры городов")} ·{" "}
        <a href="https://www.geonames.org/export/" className="underline">
          GeoNames
        </a>{" "}
        (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · subset) ·{" "}
        <a className="underline" href="https://www.naturalearthdata.com/about/terms-of-use/">
          Natural Earth
        </a>
      </p>
      <select
        aria-label={t("Shahar", "City", "Город")}
        className={field}
        value={city}
        onChange={(e) => {
          pick(e.target.value);
          setZoom(e.target.value ? 8 : 1);
        }}
      >
        <option value="">
          {t("Barcha shaharlar", "All cities", "Все города")} ({matches.length})
        </option>
        {points.sort().map((k) => (
          <option key={k} value={k}>
            {k.replace("|", " · ")}
          </option>
        ))}
      </select>
      {city && (
        <div className="flex flex-wrap gap-4 font-semibold">
          <time>
            {new Date().toLocaleTimeString(undefined, { timeZone: zone, hour: "2-digit", minute: "2-digit" })} ·{" "}
            {zone}
          </time>
          <a
            className="underline"
            target="_blank"
            rel="noreferrer"
            href={"https://www.openstreetmap.org/#map=13/" + lat + "/" + lon + "&layers=T"}
          >
            {t("Transport", "Transit", "Транспорт")}
          </a>
          <a
            className="underline"
            target="_blank"
            rel="noreferrer"
            href={"https://www.windy.com/?" + lat + "," + lon + ",11"}
          >
            {t("Ob-havo", "Weather", "Погода")}
          </a>
        </div>
      )}
      <div className="max-h-64 divide-y overflow-y-auto">
        {!shown.length && t("Qidiruvni qisqartiring", "Try fewer words", "Сократите запрос")}
        {shown.map((s) => (
          <Button
            key={s.id}
            variant="unstyled"
            className="block w-full py-3 text-start hover:underline"
            onClick={() => openSchool(s.id)}
          >
            <b>{s.name}</b> · {s.city}, {s.country}
          </Button>
        ))}
      </div>
    </>
  );
}
type Fit = {
  universityId: number;
  universityName: string;
  fitScore: number | null;
  fitIssues: string[];
  programmes: { id: number; name: string; eligibilityStatus?: string }[];
};
function Scenario({ profileId, openSchool }: Props) {
  const t = useText(),
    [sat, S] = useState(""),
    [ielts, I] = useState(""),
    [busy, B] = useState(false),
    [results, R] = useState<(Fit & { before: number | null; changes: string[] })[] | null>();
  async function compare() {
    B(true);
    const url = "/api/chancing?view=changes&all=1&profileId=" + profileId;
    try {
      const [a, b] = await Promise.all(
        [
          url,
          url + "&scenario=1" + (sat ? "&scenarioSat=" + sat : "") + (ielts ? "&scenarioIelts=" + ielts : ""),
        ].map((path) => request<{ results: Fit[] }>(path)),
      );
      const prev = new Map(a.results.map((s) => [s.universityId, s]));
      const status = (v?: string) =>
        v === "met"
          ? t("Mos", "Met", "Выполнено")
          : v === "unmet"
            ? t("Talab bajarilmadi", "Unmet", "Не выполнено")
            : v === "not_applicable"
              ? t("Tegishli emas", "Not applicable", "Неприменимо")
              : t("Noma’lum", "Unknown", "Неизвестно");
      R(
        b.results
          .map((s) => {
            const old = prev.get(s.universityId);
            const byProgram = new Map(old?.programmes.map((p) => [p.id, p.eligibilityStatus]));
            const changes = s.programmes
              .filter((p) => byProgram.has(p.id) && byProgram.get(p.id) !== p.eligibilityStatus)
              .map((p) => p.name + " · " + status(byProgram.get(p.id)) + " → " + status(p.eligibilityStatus));
            return { ...s, before: old?.fitScore ?? null, changes };
          })
          .sort(
            (a, b) =>
              Number(!!b.changes.length) - Number(!!a.changes.length) ||
              (b.fitScore ?? 0) - (b.before ?? 0) - ((a.fitScore ?? 0) - (a.before ?? 0)),
          ),
      );
    } catch {
      R(null);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <p>
        {t(
          "Profil o‘zgarmaydi. Moslik qabul ehtimolini bildirmaydi.",
          "Your profile stays unchanged. Fit does not predict admission.",
          "Профиль не меняется. Соответствие не прогнозирует поступление.",
        )}
      </p>
      <form
        className={grid}
        onSubmit={(e) => {
          e.preventDefault();
          void compare();
        }}
      >
        <label>
          SAT
          <input
            className={field}
            type="number"
            step={10}
            min={400}
            max={1600}
            value={sat}
            onChange={(e) => {
              S(e.target.value);
              R(undefined);
            }}
          />
        </label>
        <label>
          IELTS
          <input
            className={field}
            type="number"
            step={0.5}
            min={0}
            max={9}
            value={ielts}
            onChange={(e) => {
              I(e.target.value);
              R(undefined);
            }}
          />
        </label>
        <Button type="submit" disabled={busy || (!sat && !ielts)}>
          {busy ? "…" : t("Taqqoslash", "Compare", "Сравнить")}
        </Button>
      </form>
      {results === null ? (
        <Status failed />
      ) : (
        results && (
          <div className="max-h-80 overflow-y-auto">
            {!results.length && t("Avval universitet saqlang", "Save a university first", "Сохраните вуз")}
            {results.length > 0 && !results.some((s) => s.changes.length || s.fitScore !== s.before) && (
              <p>
                {t(
                  "Mavjud talablar bo‘yicha farq topilmadi. Ayrim ballar uchun rasmiy minimum e’lon qilinmagan bo‘lishi mumkin.",
                  "No change under available rules. Some scores may have no published minimum.",
                  "Изменений по доступным требованиям нет. Минимум может быть не опубликован.",
                )}
              </p>
            )}
            {results.map((s) => (
              <div className="border-b py-3" key={s.universityId}>
                <Button
                  variant="unstyled"
                  className="text-start font-bold underline"
                  onClick={() => openSchool(s.universityId)}
                >
                  {s.universityName}
                </Button>{" "}
                · {s.before ?? "—"} → {s.fitScore ?? "—"} / 100<p>{s.fitIssues?.[0]}</p>
                {s.changes.map((text, i) => (
                  <p key={i} className="my-1 rounded-control bg-well p-2">
                    {text}
                  </p>
                ))}
              </div>
            ))}
          </div>
        )
      )}
    </>
  );
}
function Folders({ profileId, openSchool }: Props) {
  const t = useText(),
    data = useData<{ savedUniversities: { university: School }[] }>(
      "/api/saved-universities?profileId=" + profileId,
    );
  const [names, save, failed] = useSaved<Record<number, string>>("sb:folders:" + profileId, {});
  const [filter, F] = useState("");
  if (!data) return <Status failed={data === null} />;
  const groups = [...new Set(["Dream", "Target", "Safety", ...Object.values(names).filter(Boolean)])];
  const list = data.savedUniversities.map((r) => r.university).filter((s) => !filter || names[s.id] === filter);
  function exportList() {
    const doc = document.implementation.createHTMLDocument("ScholarBridge");
    doc.documentElement.setAttribute("dir", "auto");
    const meta = doc.createElement("meta");
    meta.setAttribute("charset", "utf-8");
    doc.head.append(meta);
    for (const s of list) {
      const title = doc.createElement("h2"),
        p = doc.createElement("p");
      title.textContent = s.name;
      p.textContent = [
        s.country,
        s.city,
        names[s.id],
        s.annualTuitionUsd != null ? "USD " + s.annualTuitionUsd : null,
        s.officialWebsiteUrl,
      ]
        .filter(Boolean)
        .join(" · ");
      doc.body.append(title, p);
    }
    doc.body.append(new Date().toLocaleDateString());
    download(
      "ScholarBridge.html",
      new Blob(["<!doctype html>", doc.documentElement.outerHTML], { type: "text/html" }),
    );
  }
  return (
    <>
      <p>
        {t(
          "Shaxsiy guruhlar shu qurilmada saqlanadi. Nomni tanlang yoki yozing.",
          "Groups stay on this device. Pick a label or type your own.",
          "Группы на этом устройстве. Выберите или введите название.",
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <select className={field} aria-label="Filter" value={filter} onChange={(e) => F(e.target.value)}>
          <option value="">{t("Hammasi", "All", "Все")}</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <Button disabled={!list.length} onClick={exportList}>
          {t("Oflayn saqlash", "Save offline", "Скачать офлайн")}
        </Button>
      </div>
      <datalist id="sb-group">
        {groups.map((g) => (
          <option key={g}>{g}</option>
        ))}
      </datalist>
      {failed && <Status failed />}
      {!list.length &&
        t(
          "Universitet kartasida «Ro‘yxatga qo‘shish»ni bosing.",
          "Use Save on a university card.",
          "Сохраните вуз в его карточке.",
        )}
      {list.map((s) => (
        <div className={grid} key={s.id}>
          <Button variant="unstyled" className="text-start font-bold underline" onClick={() => openSchool(s.id)}>
            {s.name}
          </Button>
          <input
            list="sb-group"
            className={field}
            maxLength={45}
            aria-label={s.name}
            value={names[s.id] ?? ""}
            onChange={(e) => {
              F("");
              save({ ...names, [s.id]: e.target.value });
            }}
          />
        </div>
      ))}
    </>
  );
}
function Awards() {
  const t = useText(),
    [cost, C] = useState(""),
    [rows, A] = useState([{ name: "", amount: "", allowed: false }]);
  const total = rows.reduce((n, r) => n + (r.allowed && r.name.trim() ? Math.max(0, Number(r.amount) || 0) : 0), 0);
  return (
    <>
      <p>
        {t(
          "Yillik summalarni bir valyutada kiriting. Faqat shartlari birga olishga ruxsat bergan grantlarni belgilang.",
          "Use annual amounts in one currency. Only confirm awards whose terms allow combining them.",
          "Годовые суммы в одной валюте. Отметьте только совместимые стипендии по их условиям.",
        )}
      </p>
      <label>
        {t("Yillik xarajat", "Annual cost", "Расходы за год")}
        <input type="number" className={field} min={0} value={cost} onChange={(e) => C(e.target.value)} />
      </label>
      {rows.map((r, i) => {
        function update(change: Partial<typeof r>) {
          A(rows.map((row, j) => (i === j ? { ...r, ...change } : row)));
        }
        return (
          <div className={card} key={i}>
            <div className={grid}>
              <input
                className={field}
                placeholder={t("Grant nomi", "Award name", "Название")}
                value={r.name}
                onChange={(e) => update({ name: e.target.value, allowed: false })}
              />
              <input
                type="number"
                min={0}
                className={field}
                placeholder="0"
                value={r.amount}
                onChange={(e) => update({ amount: e.target.value })}
              />
            </div>
            <label>
              <input type="checkbox" checked={r.allowed} onChange={(e) => update({ allowed: e.target.checked })} />{" "}
              {t("Birga olishga ruxsat bor", "Can be combined", "Совместимость подтверждена")}
            </label>{" "}
            <Button variant="ghost" onClick={() => A(rows.filter((_, j) => i !== j))}>
              ×
            </Button>
          </div>
        );
      })}
      <Button variant="outline" onClick={() => A([...rows, { name: "", amount: "", allowed: false }])}>
        + {t("Grant", "Award", "Стипендия")}
      </Button>
      {Number(cost) > 0 && (
        <>
          <progress className="sb-practice-meter w-full" value={Math.min(total, +cost)} max={+cost} />
          <b>
            {t("Qoplanadi", "Covered", "Покрыто")} {Math.min(total, +cost).toLocaleString()} ·{" "}
            {t("Qoladi", "Remaining", "Остаток")} {Math.max(0, +cost - total).toLocaleString()}
          </b>
        </>
      )}
    </>
  );
}
export default function Schools(p: Props) {
  return p.id === "aid" ? (
    <Awards />
  ) : p.id === "folders" ? (
    <Folders {...p} />
  ) : p.id === "whatIf" ? (
    <Scenario {...p} />
  ) : (
    <MapView {...p} />
  );
}
