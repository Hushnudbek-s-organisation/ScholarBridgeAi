"use client";
import { useLocale } from "next-intl";
import { displayDate } from "@/i18n/displayDate";
import { MapView } from "./Campus";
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
  const locale = useLocale();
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
    doc.body.append(displayDate(locale).format(new Date()));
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
        <select className={field} aria-label={t("Guruh bo‘yicha saralash","Filter by group","Фильтр по группе")} value={filter} onChange={(e) => F(e.target.value)}>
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
