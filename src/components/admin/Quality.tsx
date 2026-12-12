"use client";
import { useState } from "react";
import { Button } from "../ui/Button";
import { useText, field, card, request, Status } from "../tools/common";
type Snapshot = {
  schools: { id: number; name: string; missing: string[] }[];
  duplicates: { kind: string; label: string; scope: string; refs: string[] }[];
  links: { url: string; state: string; checked: string }[];
  total: number;
  scanned: number;
  searches: { label: string; requests: number; empty: number }[];
};
const endpoint = "/api/admin/diagnostics";
export function Quality() {
  const t = useText(),
    [q, Q] = useState(""),
    [data, D] = useState<Snapshot>(),
    [busy, B] = useState(false),
    [fail, F] = useState(false);
  async function run(body?: unknown) {
    B(true);
    F(false);
    try {
      if (body) await request(endpoint, body);
      D(await request<Snapshot>(endpoint + "?view=quality"));
    } catch {
      F(true);
    } finally {
      B(false);
    }
  }
  return (
    <details
      className={card}
      onToggle={(e) => {
        if (e.currentTarget.open && !data && !busy) void run();
      }}
    >
      <summary className="cursor-pointer font-semibold">
        {t("Ma’lumotlar sifati va havolalar", "Data quality & links", "Качество данных и ссылки")}
      </summary>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy} onClick={() => run()}>
          {t("Yangilash", "Refresh", "Обновить")}
        </Button>
        <Button disabled={busy} onClick={() => run({ action: "inspect" })}>
          {t(
            "Keyingi 5 manbani va saqlanganlarni tekshirish",
            "Check next 5 sources & saved schools",
            "Проверить 5 ссылок и сохранённые вузы",
          )}
        </Button>
      </div>
      {(busy || fail) && <Status failed={fail} />}
      {data && (
        <>
          <p>
            {t(
              "8 maydon qamrovi. Foiz aniqlikni baholamaydi.",
              "Coverage of 8 fields, independent of accuracy.",
              "Заполнение 8 полей, без оценки достоверности.",
            )}
          </p>
          <input
            className={field}
            value={q}
            onChange={(e) => Q(e.target.value)}
            placeholder={t("Universitet yoki bo‘sh maydon", "School or missing field", "Вуз или пустое поле")}
          />
          <div className="max-h-72 overflow-y-auto">
            {data.schools
              .filter((s) => (s.name + " " + s.missing.join(" ")).toLowerCase().includes(q.toLowerCase()))
              .map((s) => (
                <div key={s.id} className="border-b py-2">
                  <b>
                    {s.name} · {(8 - s.missing.length) * 12.5}%
                  </b>
                  <progress value={8 - s.missing.length} max={8} className="sb-practice-meter block h-2 w-full" />
                  <small>{s.missing.join(" · ")}</small>
                </div>
              ))}
          </div>
          <details>
            <summary>
              {t("Havolalar tekshirildi", "Links scanned", "Ссылок проверено")} · {data.scanned}/{data.total}
            </summary>
            <p>
              404/410 · {t("buzilgan", "broken", "недоступна")} ·{" "}
              {t(
                "Boshqa xatolar tekshiruv talab qiladi. O‘zgarish avtomatik nashr etilmaydi.",
                "Other failures need review. Changes are never auto-published.",
                "Остальные ошибки требуют проверки. Изменения не публикуются автоматически.",
              )}
            </p>
            <div className="max-h-72 overflow-auto">
              {data.links.map((l) => (
                <div className="break-all border-b py-3" key={l.url}>
                  <b>
                    {l.state} · {l.checked.slice(0, 10)}
                  </b>{" "}
                  <a href={l.url} rel="noreferrer" target="_blank" className="underline">
                    {l.url}
                  </a>{" "}
                  {l.state === "changed" && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => run({ action: "ack", url: l.url, checked: l.checked })}
                    >
                      {t("Ko‘rib chiqdim", "Mark reviewed", "Проверено")}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </details>
          <details>
            <summary>
              {t("Ehtimoliy takrorlar", "Possible duplicates", "Возможные дубликаты")} · {data.duplicates.length}
            </summary>
            <div className="max-h-72 overflow-y-auto">
              {data.duplicates.map((d, i) => (
                <p key={i} className="break-words border-b py-2">
                  {d.kind} · {d.label} · {d.scope} · #{d.refs.join(", #")}
                </p>
              ))}
            </div>
          </details>
          <details>
            <summary>{t("Natijasiz qidiruvlar", "Search misses", "Пустые выдачи")}</summary>
            <p>
              {t(
                "Shu server ishga tushganidan beri, belgilar soni bo‘yicha",
                "This server since start, grouped by query length",
                "С запуска сервера, по длине запроса",
              )}
            </p>
            {data.searches.map((row) => (
              <p key={row.label}>
                {row.label} · {row.empty}/{row.requests}
              </p>
            ))}
          </details>
        </>
      )}
    </details>
  );
}
