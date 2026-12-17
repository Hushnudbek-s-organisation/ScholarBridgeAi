"use client";
import { MapView } from "./Campus";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { field, card, grid, useText, useSaved, useData, Status, download, type Props } from "./common";
import { FitScenario } from "./FitScenario";

type School = {
  id: number;
  name: string;
  city: string;
  country: string;
  annualTuitionUsd?: number;
  officialWebsiteUrl?: string;
};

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
    <FitScenario key={p.profileId} profileId={p.profileId} openSchool={p.openSchool} />
  ) : (
    <MapView {...p} />
  );
}
