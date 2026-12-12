"use client";
import { useState } from "react";
import { useLocale } from "next-intl";
import { Button } from "@/components/ui/Button";
import type { MockResult } from "@/lib/practiceExams";
import { field, card, grid, useText, useSaved, useData, Status, download, request, type Props } from "./common";

type Word = { word: string; meaning: string; example: string; due: number; round: number };
function Vocab({ profileId }: Props) {
  const t = useText(),
    [list, L, fail] = useSaved<Word[]>("sb:words:" + profileId, []),
    [show, reveal] = useState(false),
    [now, T] = useState(() => Date.now());
  const [word, W] = useState(""),
    [meaning, M] = useState(""),
    [example, E] = useState("");
  const due = list.filter((w) => w.due <= now).sort((a, b) => a.due - b.due),
    item = due[0];
  function review(ok: boolean) {
    const round = ok ? Math.min(item.round + 1, 6) : 0;
    const time = Date.now();
    L(list.map((w) => (w === item ? { ...w, round, due: time + [0, 1, 3, 7, 14, 30, 60][round] * 86400000 } : w)));
    T(time);
    reveal(false);
  }
  function offline() {
    const doc = document.implementation.createHTMLDocument("ScholarBridge · Vocabulary");
    const meta = doc.createElement("meta");
    meta.setAttribute("charset", "utf-8");
    doc.head.append(meta);
    for (const w of list) {
      const d = doc.createElement("details"),
        s = doc.createElement("summary");
      s.textContent = w.word;
      d.append(s, w.meaning + " · " + w.example);
      doc.body.append(d, doc.createElement("hr"));
    }
    download(
      "Vocabulary.html",
      new Blob(["<!doctype html>", doc.documentElement.outerHTML], { type: "text/html" }),
    );
  }
  return (
    <>
      <form
        className={grid}
        onSubmit={(e) => {
          e.preventDefault();
          if (!word.trim() || !meaning.trim()) return;
          L([...list, { word: word.trim(), meaning, example, due: 0, round: 0 }]);
          W("");
          M("");
          E("");
          T(Date.now());
          reveal(false);
        }}
      >
        <input
          className={field}
          required
          maxLength={120}
          value={word}
          onChange={(e) => W(e.target.value)}
          placeholder={t("So‘z", "Word", "Слово")}
        />
        <input
          className={field}
          required
          maxLength={240}
          value={meaning}
          onChange={(e) => M(e.target.value)}
          placeholder={t("Tarjima", "Translation", "Перевод")}
        />
        <input
          className={field}
          value={example}
          maxLength={400}
          onChange={(e) => E(e.target.value)}
          placeholder={t("Misol", "Example", "Пример")}
        />
        <Button type="submit" disabled={list.some((w) => w.word.toLowerCase() === word.trim().toLowerCase())}>
          + {t("Shu qurilmada saqlash", "Save on device", "Сохранить на устройстве")}
        </Button>
      </form>
      {fail && <Status failed />}
      {item ? (
        <div className={card + " text-center break-words"}>
          <p>
            {due.length} / {list.length}
          </p>
          <h3 className="text-2xl font-bold">{item.word}</h3>
          {show ? (
            <>
              <p>{item.meaning}</p>
              <i>{item.example}</i>
              <div className={grid}>
                <Button variant="outline" onClick={() => review(false)}>
                  {t("Takrorlash", "Again", "Повторить")}
                </Button>
                <Button onClick={() => review(true)}>
                  {t("Bilaman", "Got it", "Знаю")} +{[1, 3, 7, 14, 30, 60, 60][item.round]}d
                </Button>
              </div>
            </>
          ) : (
            <Button onClick={() => reveal(true)}>{t("Javob", "Reveal", "Ответ")}</Button>
          )}
        </div>
      ) : (
        <p>
          {list.length
            ? t("Bugungi mashq tugadi", "Done for today", "На сегодня всё")
            : t("Birinchi so‘zni kiriting", "Add your first word", "Введите первое слово")}
        </p>
      )}
      {list.length > 0 && (
        <>
          <Button variant="outline" onClick={offline}>
            {t("Oflayn kartochkalar", "Offline flashcards", "Офлайн-карточки")}
          </Button>
          {list.map((w) => (
            <div key={w.word} className="flex items-center justify-between gap-2 break-words">
              <b>
                {w.word} · {w.meaning}
              </b>
              {w.due > 0 && new Date(w.due).toLocaleDateString()}
              <Button
                variant="ghost"
                aria-label={"− " + w.word}
                onClick={() => {
                  L(list.filter((x) => x !== w));
                  reveal(false);
                }}
              >
                ×
              </Button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
export function Writing({ prompt = "", essay = "" }: { prompt?: string; essay?: string }) {
  const language = useLocale(),
    t = useText(),
    [task, Q] = useState(prompt),
    [draft, D] = useState(essay),
    [review, R] = useState<string | null>(),
    [busy, B] = useState(false);
  return (
    <>
      <a
        className="underline"
        target="_blank"
        rel="noreferrer"
        href="https://ielts.org/organisations/ielts-for-organisations/ielts-scoring-in-detail"
      >
        IELTS Academic · {t("4 mezon", "4 criteria", "4 критерия")} ↗
      </a>
      <textarea
        disabled={busy}
        className={field}
        maxLength={2400}
        value={task}
        onChange={(e) => {
          Q(e.target.value);
          R(undefined);
        }}
        placeholder={t("Topshiriq", "Writing prompt", "Задание")}
      />
      <textarea
        disabled={busy}
        className={field}
        rows={9}
        maxLength={14000}
        value={draft}
        onChange={(e) => {
          D(e.target.value);
          R(undefined);
        }}
        placeholder={t("Javobingiz", "Response", "Ответ")}
      />
      <p>
        {draft.match(/\S+/g)?.length ?? 0} ·{" "}
        {t(
          "Matn AI xizmatiga yuboriladi. Baho taxminiy.",
          "Text is sent for AI review. Estimates only.",
          "Текст отправится ИИ. Оценки примерные.",
        )}
      </p>
      <Button
        disabled={busy || !task.trim() || draft.trim().length < 50}
        onClick={async () => {
          B(true);
          try {
            const r = await request<{ review: string | null }>("/api/ai/review-sop", {
              sopText: draft,
              language,
              writingTask: "ielts",
              writingPrompt: task,
            });
            R(r.review);
          } catch {
            R(null);
          } finally {
            B(false);
          }
        }}
      >
        {busy ? "…" : t("AI tahliliga yuborish", "Send for review", "Отправить на проверку")}
      </Button>
      <p role="status" className="whitespace-pre-wrap break-words">
        {review === null
          ? t(
              "AI tahlili mavjud emas. Matningiz yuqorida.",
              "Review unavailable. Your text is above.",
              "Проверка недоступна. Текст выше.",
            )
          : review}
      </p>
    </>
  );
}
function Calendar({ profileId }: Props) {
  const t = useText(),
    locale = useLocale(),
    [plan, P] = useSaved("sb:calendar:" + profileId, {
      date: "",
      exam: "IELTS",
      time: "18:00",
      mins: 45,
      days: [1, 3, 5],
    });
  const data = useData<{ results: MockResult[] }>("/api/practice-exams?history=1");
  const [start] = useState(() => new Date());
  const tasks = [
    ...new Set([
      ...(data?.results
        .filter((r) => r.exam.toLowerCase().includes(plan.exam.toLowerCase()))
        .slice(0, 2)
        .flatMap((r) => r.missed) ?? []),
      ...(plan.exam === "IELTS" ? ["Reading", "Writing", "Listening", "Speaking"] : ["Reading & Writing", "Math"]),
    ]),
  ];
  const days: Date[] = [];
  for (let i = 0; i <= 365; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    date.setHours(+plan.time.slice(0, 2), +plan.time.slice(3), 0, 0);
    if (plan.time && plan.days.includes(date.getDay()) && date > start && date < new Date(plan.date + "T00:00"))
      days.push(date);
  }
  const label = (d: Date) => d.toLocaleDateString(locale, { month: "short", day: "numeric", weekday: "short" });
  const topic = (i: number) => tasks[i % tasks.length];
  function calendar() {
    const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    download(
      "Study.ics",
      new Blob(
        [
          [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//ScholarBridge//Study//EN",
            ...days.flatMap((d, i) => [
              "BEGIN:VEVENT",
              "UID:" + crypto.randomUUID() + "@scholarbridge",
              "DTSTAMP:" + stamp(new Date()),
              "DTSTART:" + stamp(d),
              "DTEND:" + stamp(new Date(d.getTime() + plan.mins * 60000)),
              "SUMMARY:" + plan.exam + " " + topic(i).replace(/[\r\n,;\\]/g, " "),
              "END:VEVENT",
            ]),
            "END:VCALENDAR",
            "",
          ].join("\r\n"),
        ],
        { type: "text/calendar" },
      ),
    );
  }
  return (
    <>
      <p>
        {t(
          "Xato mavzular birinchi. Keyingi 12 oy, mahalliy vaqt.",
          "Missed topics first. Next 12 months, local time.",
          "Сначала ошибки. Ближайшие 12 месяцев, местное время.",
        )}
      </p>
      <div className={grid}>
        <select
          className={field}
          aria-label="Exam"
          value={plan.exam}
          onChange={(e) => P({ ...plan, exam: e.target.value })}
        >
          <option>IELTS</option>
          <option>SAT</option>
        </select>
        <label>
          {t("Imtihon sanasi", "Test date", "Дата экзамена")}
          <input
            className={field}
            type="date"
            value={plan.date}
            onChange={(e) => P({ ...plan, date: e.target.value })}
          />
        </label>
        <label>
          {t("Boshlanishi", "Start", "Начало")}
          <input
            className={field}
            type="time"
            value={plan.time}
            onChange={(e) => P({ ...plan, time: e.target.value })}
          />
        </label>
        <label>
          {t("Daqiqa", "Minutes", "Минуты")}
          <select
            className={field}
            value={plan.mins}
            onChange={(e) => P({ ...plan, mins: Number(e.target.value) })}
          >
            {[15, 30, 45, 60, 90, 120].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1">
        {[1, 2, 3, 4, 5, 6, 0].map((n) => {
          const on = plan.days.includes(n);
          return (
            <Button
              key={n}
              aria-pressed={on}
              size="sm"
              variant={on ? "primary" : "outline"}
              onClick={() => P({ ...plan, days: on ? plan.days.filter((x) => x !== n) : [...plan.days, n] })}
            >
              {new Date(2024, 0, 7 + n).toLocaleDateString(locale, { weekday: "short" })}
            </Button>
          );
        })}
      </div>
      {days.length ? (
        <>
          <Button onClick={calendar}>
            {t("Taqvimga yuklash", "Export calendar", "Экспорт календаря")} · {days.length}
          </Button>
          <ol className="max-h-56 overflow-auto">
            {days.map((d, i) => (
              <li className="border-b py-2" key={i}>
                {label(d)} · {plan.time} · <b>{topic(i)}</b>
              </li>
            ))}
          </ol>
        </>
      ) : (
        t("Kelgusi sana va kunlarni tanlang", "Select a future date and days", "Выберите дату и дни")
      )}
    </>
  );
}
function Duel() {
  const t = useText(),
    [selected, S] = useState(0),
    [code, C] = useState(""),
    [rev, R] = useState(0),
    [msg, M] = useState(""),
    [busy, B] = useState(false);
  const data = useData<{ results: MockResult[] }>("/api/practice-exams?history=1");
  const info = useData<{
    duels: { title: string; correct: number; total: number; token: string; peer: number | null }[];
  }>("/api/practice-exams?duels=" + rev);
  if (!data) return <Status failed={data === null} />;
  if (!data.results.length)
    return (
      <p>
        {t(
          "Avval e’lon qilingan sinov testini tugating. Do‘stingiz ham shu testni ishlashi kerak.",
          "Complete a published mock first. Your friend takes the same paper.",
          "Сначала пройдите тот же опубликованный тест, что и друг.",
        )}
      </p>
    );
  async function share() {
    B(true);
    try {
      await request("/api/practice-exams", {
        action: code.trim() ? "accept" : "invite",
        token: code.trim(),
        id: selected || data!.results[0].id,
      });
      C("");
      M("");
      R(rev + 1);
    } catch {
      M(t("Kod yoki tanlangan testni tekshiring", "Check the code and paper", "Проверьте код и тест"));
    } finally {
      B(false);
    }
  }
  return (
    <>
      <p>
        {t(
          "Bir xil testni tanlang. Faqat ballar ulashiladi. Kod bir marta, 7 kun amal qiladi.",
          "Choose the same test. Only scores are shared. Single-use code, 7 days.",
          "Выберите один тест. Видны только баллы. Разовый код на 7 дней.",
        )}
      </p>
      <select
        className={field}
        aria-label="Test"
        value={selected || data.results[0].id}
        onChange={(e) => S(+e.target.value)}
      >
        {data.results.map((r) => (
          <option key={r.id} value={r.id}>
            {r.title} · #{r.examId} · {r.date.slice(0, 10)} · {r.correct}/{r.total}
          </option>
        ))}
      </select>
      <input
        className={field}
        placeholder={t("Do‘stingiz kodi bo‘lsa kiriting", "Optional invite code", "Введите код, если он есть")}
        value={code}
        onChange={(e) => C(e.target.value)}
      />
      <Button disabled={busy} onClick={share}>
        {code.trim()
          ? t("Ballni ulashish", "Share score", "Поделиться баллом")
          : t("Taklif kodi olish", "Create invitation", "Получить код")}
      </Button>{" "}
      {msg}
      {info === null && <Status failed />}
      {info?.duels.map((d) => (
        <div key={d.token} className={card}>
          <strong>{d.title}</strong> · {d.correct}/{d.total} ↔{" "}
          {d.peer === null ? <code className="select-all break-all">{d.token}</code> : d.peer + "/" + d.total}
        </div>
      ))}
    </>
  );
}
export default function Study(p: Props) {
  return p.id === "vocab" ? (
    <Vocab {...p} />
  ) : p.id === "calendar" ? (
    <Calendar {...p} />
  ) : p.id === "duel" ? (
    <Duel />
  ) : (
    <Writing />
  );
}
