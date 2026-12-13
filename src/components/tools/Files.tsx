"use client";
import { useState } from "react";
import { zipSync } from "fflate";
import { Button } from "@/components/ui/Button";
import { field, card, grid, useText, useData, Status, download, type Props } from "./common";
type Recognizer = {
  createWorker: (
    lang: string,
    oem: number,
    options: Record<string, unknown>,
  ) => Promise<{ recognize: (file: File) => Promise<{ data: { text: string } }>; terminate: () => Promise<void> }>;
};
export async function scan(file: File) {
  const scope = window as Window & { Tesseract?: Recognizer };
  if (!scope.Tesseract)
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "/study-ocr/tesseract.min.js";
      s.onload = () => resolve();
      s.onerror = reject;
      document.head.append(s);
    });
  const root = location.origin + "/study-ocr";
  const worker = await scope.Tesseract!.createWorker("eng", 1, {
    workerBlobURL: false,
    langPath: root,
    workerPath: root + "/worker.min.js",
    corePath: root + "/tesseract-core-lstm.wasm.js",
  });
  try {
    return (await worker.recognize(file)).data.text;
  } finally {
    await worker.terminate();
  }
}
function LocalFiles({ id }: Props) {
  const pack = id === "pack",
    t = useText(),
    [files, F] = useState<File[]>([]),
    [busy, B] = useState(false),
    [fail, E] = useState(false),
    [consent, C] = useState(false),
    [text, T] = useState("");
  const size = files.reduce((sum, f) => sum + f.size, 0),
    big = size > (pack ? 32 : 8) * 1024 * 1024 || files.length > 60;
  async function run() {
    B(true);
    E(false);
    try {
      if (pack) {
        const data: Record<string, Uint8Array> = {};
        for (const [i, f] of files.entries())
          data[i + 1 + "-" + f.name.replace(/[\/\\:\r\n]/g, "_")] = new Uint8Array(await f.arrayBuffer());
        download(
          "ScholarBridge.zip",
          new Blob([new Uint8Array(zipSync(data, { level: 0 }))], { type: "application/zip" }),
        );
      } else {
        const result = await scan(files[0]);
        if (!result.trim()) throw Error();
        T(result);
      }
    } catch {
      E(true);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <p>
        {t(
          "Fayllar faqat qurilmangizda qayta ishlanadi.",
          "Files stay on your device.",
          "Файлы останутся на устройстве.",
        )}{" "}
        · {pack ? "60 / 32 MB" : "JPG, PNG · English · 8 MB"}
      </p>
      <input
        type="file"
        className={field}
        disabled={busy}
        multiple={pack}
        accept={pack ? undefined : "image/png,image/jpeg"}
        onChange={(e) => {
          F(Array.from(e.target.files ?? []));
          C(false);
          T("");
          E(false);
        }}
      />
      {files.map((f, i) => (
        <p className="break-all" key={i}>
          {f.name} · {Math.ceil(f.size / 1024)} KB
        </p>
      ))}
      {!pack && (
        <label className="block">
          <input type="checkbox" checked={consent} onChange={(e) => C(e.target.checked)} />{" "}
          {t(
            "Matnni o‘qishga roziman. Natijani tekshiraman.",
            "I consent to scanning and will check the result.",
            "Разрешаю распознавание и проверю результат.",
          )}
        </label>
      )}
      <Button disabled={busy || big || !files.length || (!pack && !consent)} onClick={run}>
        {busy ? "…" : pack ? "ZIP ↓" : t("Matnni olish", "Read text", "Распознать")}
      </Button>
      {(big || fail) && (
        <p role="alert">
          {t(
            "Fayl turini, hajmini va sifatini tekshiring",
            "Check file type, size and quality",
            "Проверьте формат, размер и качество",
          )}
        </p>
      )}
      {text && <textarea className={field} rows={9} value={text} onChange={(e) => T(e.target.value)} />}
    </>
  );
}
type Application = {
  id: number;
  universityName: string;
  programName: string | null;
  applicationRound: string | null;
  intakeTerm: string | null;
  deadline: string | null;
  status: string;
};
function Check({ profileId, profile }: Props) {
  const t = useText(),
    data = useData<{ applications: Application[] }>("/api/applications?profileId=" + profileId);
  const [id, S] = useState(0),
    [cv, C] = useState(""),
    [essay, E] = useState("");
  if (!data) return <Status failed={data === null} />;
  const app = data.applications.find((a) => a.id === id) ?? data.applications[0];
  if (!app) return <p>{t("Avval ariza qo‘shing", "Add an application first", "Добавьте заявку")}</p>;
  const notes = new Set<string>();
  for (const [source, body] of [
    ["CV", cv],
    ["Essay", essay],
  ]) {
    for (const [exam, score] of [
      ["IELTS", profile?.ieltsScore],
      ["SAT", profile?.satScore],
    ] as const) {
      const scores = Array.from(
        body.matchAll(new RegExp("\\b" + exam + "(?:\\s+(?:band|score))?\\s*[:=–-]?\\s*(\\d+(?:[.,]\\d+)?)", "gi")),
        (m) => Number(m[1].replace(",", ".")),
      );
      scores.forEach((n) => {
        if (score != null && score !== n) notes.add(source + " · " + exam + " " + n + " ↔ " + score);
        if (scores.some((x) => x !== n)) notes.add(source + " · " + exam + " " + scores.join(" / "));
      });
    }
    for (const a of data.applications)
      if (
        a.universityName !== app.universityName &&
        a.universityName.length > 3 &&
        body.toLowerCase().includes(a.universityName.toLowerCase())
      )
        notes.add(source + " · " + a.universityName + " ↔ " + app.universityName);
  }
  const phrases = essay.match(
    /(?:ever since I was (?:young|a child)|world[- ]class (?:education|faculty)|passionate about|change the world|prestigious university|bolaligimdan|с детства)/gi,
  );
  return (
    <>
      <select aria-label="Application" className={field} value={app.id} onChange={(e) => S(+e.target.value)}>
        {data.applications.map((a) => (
          <option key={a.id} value={a.id}>
            {a.universityName} · {a.programName}
          </option>
        ))}
      </select>
      <article className={card}>
        <b>
          {profile?.name} · {app.universityName}
        </b>
        <p>{[app.programName, app.applicationRound, app.intakeTerm, app.deadline].filter(Boolean).join(" · ")}</p>
        <p>
          {profile?.targetMajor} · SAT {profile?.satScore ?? "—"} · IELTS {profile?.ieltsScore ?? "—"}
        </p>
        {[cv, essay].map(
          (x, i) =>
            x && (
              <details key={i}>
                <summary>{i ? "Essay" : "CV"}</summary>
                <p className="whitespace-pre-wrap break-words">{x}</p>
              </details>
            ),
        )}
      </article>
      <p>
        {t(
          "CV va essedagi SAT, IELTS va boshqa arizalardagi universitet nomlarini tekshiring. Matn saqlanmaydi.",
          "Check SAT, IELTS and names of other schools on your list. Text stays unsaved.",
          "Сверьте SAT, IELTS и названия других вузов в списке. Текст не сохраняется.",
        )}
      </p>
      <div className={grid}>
        {[cv, essay].map((x, i) => (
          <textarea
            key={i}
            className={field}
            rows={6}
            maxLength={36000}
            value={x}
            placeholder={i ? "Essay" : "CV"}
            onChange={(e) => (i ? E : C)(e.target.value)}
          />
        ))}
      </div>
      {(cv || essay) && (
        <div role="status">
          {t("Tekshirib chiqing", "Review", "Проверьте")} · {notes.size}
          {[...notes].map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      {phrases && (
        <div className={card}>
          “{phrases.join("”, “")}” ·{" "}
          {t(
            "Qaysi aniq voqea bunga sabab bo‘ldi? O‘zingiz qilgan ish va natijani yozing.",
            "Which event prompted this? Describe your own action and its outcome.",
            "Какое событие это подтверждает? Опишите свой поступок и результат.",
          )}
        </div>
      )}
    </>
  );
}
export default function Files(p: Props) {
  return p.id === "check" ? <Check {...p} /> : <LocalFiles {...p} />;
}
