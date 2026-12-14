"use client";
import { useState } from "react";
import { draftDifferences } from "@/lib/studentDecisions";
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

type Draft = { cv:string; essay:string; form:string; reviewed:number[]; rehearsed:boolean };
const blank: Draft = {cv:"",essay:"",form:"",reviewed:[],rehearsed:false};
function Check({ profileId, profile }: Props) {
  const t = useText(),
    data = useData<{ applications: Application[] }>("/api/applications?profileId=" + profileId);
  const [id, S] = useState(0);
  const [drafts, setDrafts] = useState<Record<number,Draft>>({});
  if (!data) return <Status failed={data === null} />;
  const app = data.applications.find((a) => a.id === id) ?? data.applications[0];
  if (!app) return <p>{t("Avval ariza qo‘shing", "Add an application first", "Добавьте заявку")}</p>;
  // Keep drafts and checks in memory for this panel only, separated by application.
  const {cv,essay,form,reviewed,rehearsed} = drafts[app.id] ?? blank;
  const amend = (patch: Partial<Draft>) => setDrafts(prev => ({...prev,
    [app.id]:{...(prev[app.id] ?? blank), rehearsed:false,...patch}
  }));
  const labels = ["CV", t("Esse","Essay","Эссе"), t("Ariza matni","Application text","Текст заявки")];
  const texts = [cv,essay,form];
  const differences = draftDifferences(texts,profile);
  const notes = new Set(differences.exams);
  if (differences.name) notes.add(t("Ism yozilishi","Name spelling","Написание имени"));
  if (differences.birth) notes.add(t("Tug‘ilgan sana","Birth date","Дата рождения"));
  for (const [i,body] of texts.entries()) {
    const source = labels[i];
    for (const a of data.applications)
      if (
        a.universityName !== app.universityName &&
        a.universityName.length > 3 &&
        body.toLowerCase().includes(a.universityName.toLowerCase())
      )
        notes.add(source + " · " + a.universityName + " ↔ " + app.universityName);
  }
  const verify = [
    t("Ism va sanalarni asl hujjatlar bilan solishtirdim","I checked names and dates against original documents","Сверены имена и даты в документах"),
    t("Dastur, qabul davri va mahalliy muddatni tekshirdim","I confirmed the programme, intake and local deadline","Сверены программа, набор и местный срок"),
    t("Barcha majburiy hujjatlar va test natijalarini tekshirdim","I checked required documents and scores","Проверены обязательные документы и баллы"),
    t("Ariza yig‘imi yoki imtiyoz shartlarini tekshirdim","I checked fees or waiver conditions","Проверены сборы или условия льготы"),
  ];
  if (notes.size) verify.push(t("Yuqoridagi farqlarni tekshirdim","I reviewed the differences above","Я проверил расхождения выше"));
  const offline = [
    t("Mashq nusxasi · ariza yuborilmadi","Rehearsal copy · no submission","Тренировочная копия · не отправлена"),
    app.universityName, app.programName, app.intakeTerm, app.applicationRound,
    t("Muddat","Deadline","Срок")+" · "+(app.deadline ?? "—"),
    t("Tekshiruv bandlari","Review checklist","Список проверки"),
    ...verify.map((line,i)=>(reviewed.includes(i)?"[x] ":"[ ] ")+line),
    t("Yuborgach, portalda holatni tekshiring va tasdiq raqamini saqlang.","After submitting, check the portal and save the confirmation number.","После отправки проверьте статус и сохраните номер подтверждения."),
  ].filter(Boolean).join("\n");
  const phrases = essay.match(
    /(?:ever since I was (?:young|a child)|world[- ]class (?:education|faculty)|passionate about|change the world|prestigious university|bolaligimdan|с детства)/gi,
  );
  return (
    <>
      <select aria-label={t("Ariza","Application","Заявка")} className={field} value={app.id} onChange={(e) => S(+e.target.value)}>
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
        {texts.map(
          (x, i) =>
            x && (
              <details key={i}>
                <summary>{labels[i]}</summary>
                <p className="whitespace-pre-wrap break-words">{x}</p>
              </details>
            ),
        )}
      </article>
      <p>
        {t(
          "Kerakli matnlarni kiriting. Ism, sana va ballarni solishtiramiz. Oyna yopilganda matnlar o‘chadi.",
          "Paste the relevant drafts to compare names, dates and scores. Text clears on close.",
          "Вставьте тексты для сверки имён, дат и баллов. При закрытии окна тексты удаляются.",
        )}
      </p>
      <div className={grid}>
        {texts.map((x, i) => (
          <textarea
            key={i}
            className={field}
            rows={6}
            maxLength={36000}
            value={x}
            aria-label={labels[i]}
            placeholder={labels[i]}
            onChange={(e) => amend({[["cv","essay","form"][i]]:e.target.value,reviewed:[]})}
          />
        ))}
      </div>
      {texts.some(Boolean) && (
        <div role="status">
          {t("Tekshirib chiqing", "Review", "Проверьте")} · {notes.size}
          {[...notes].map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      <details className={card} key={app.id}>
        <summary className="cursor-pointer font-semibold">
          {t("Arizani mashq qilish","Rehearse submission","Пробная подача")} · {reviewed.length}/{verify.length}
        </summary>
        <p>{t("Bu mashq. Hech narsa universitetga yuborilmaydi.","Practice only. Nothing is sent to the university.","Тренировка. Ничего не отправляется в вуз.")}</p>
        {verify.map((item,i)=><label key={i} className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={reviewed.includes(i)} onChange={e=>amend({reviewed:e.target.checked?[...reviewed,i]:reviewed.filter(n=>n!==i)})}/>
          {item}
        </label>)}
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={reviewed.length!==verify.length || rehearsed} onClick={()=>amend({rehearsed:true})}>
            {t("Mashqni yakunlash","Finish rehearsal","Завершить тренировку")}
          </Button>
          <Button type="button" variant="outline" onClick={()=>download("application-"+app.id+".txt",new Blob([offline],{type:"text/plain;charset=utf-8"}))}>
            {t("Oflayn ro‘yxat","Offline checklist","Скачать список")}
          </Button>
        </div>
        {rehearsed && <p role="status">{t("Mashq tugadi. Ariza holati o‘zgarmadi.","Rehearsal complete. Application status unchanged.","Тренировка завершена. Статус заявки не изменён.")}</p>}
      </details>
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
