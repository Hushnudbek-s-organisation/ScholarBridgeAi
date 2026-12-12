"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useText, useSaved, field, card } from "./common";
export function StudyNotes({ owner, id, name, city }: { owner: number; id: number; name: string; city: string }) {
  const t = useText(),
    [open, O] = useState(false),
    [note, S, error] = useSaved("sb:uni-note:" + owner + ":" + id, "");
  const links = [
    ["dormitories", t("Yotoqxona", "Housing", "Общежития")],
    ["library", t("Kutubxona", "Library", "Библиотека")],
    ["transit", t("Transport", "Transport", "Транспорт")],
  ];
  return (
    <details className={card}>
      <summary className="cursor-pointer font-bold">
        {t("Kampus, transport va qaydlar", "Campus, transit & notes", "Кампус, транспорт и заметки")}
      </summary>
      <div className="flex flex-wrap items-center gap-4">
        {links.map(([q, label]) => (
          <a
            className="underline"
            target="_blank"
            rel="noreferrer"
            key={q}
            href={
              "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + " " + city + " " + q)
            }
          >
            {label} ↗
          </a>
        ))}
        <Button variant="outline" size="sm" onClick={() => O(!open)}>
          {t("Qaydlar", "Notes", "Заметки")}
        </Button>
      </div>
      {open && (
        <aside
          className={
            card +
            " fixed inset-x-3 bottom-24 z-40 shadow-lg sm:inset-x-auto sm:end-6 sm:top-28 sm:bottom-auto sm:w-80"
          }
        >
          <div className="flex items-center justify-between gap-2">
            <b>{name}</b>
            <Button variant="ghost" onClick={() => O(false)}>
              ×
            </Button>
          </div>
          <textarea
            className={field}
            maxLength={10000}
            rows={6}
            placeholder={t("Shu qurilmada saqlanadi", "Stored on this device", "На этом устройстве")}
            value={note}
            onChange={(e) => S(e.target.value)}
          />
          {error && <p role="alert">{t("Saqlanmadi", "Save failed", "Не сохранено")}</p>}
        </aside>
      )}
    </details>
  );
}
