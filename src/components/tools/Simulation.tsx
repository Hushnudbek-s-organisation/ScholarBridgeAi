"use client";
import { useEffect, useState, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { interview, items, stages, writingTasks, type Item } from "@/lib/simulation";
import { Writing } from "./Study";
import { examSection, Status, field, card, grid, useText, useSaved, type Props } from "./common";
type Run = {
  kind: keyof typeof stages;
  step: number;
  due: number;
  i: number;
  answers: number[];
  scores: number[];
  hard: boolean;
  writing: string[];
  notes: Record<string, { mark: string; text: string }>;
};
function Calculator() {
  const t = useText();
  const [a, A] = useState(""),
    [b, B] = useState(""),
    [op, O] = useState("+");
  const result =
    op === "+" ? +a + +b : op === "−" ? +a - +b : op === "×" ? +a * +b : op === "÷" ? +a / +b : Math.pow(+a, +b);
  return (
    <details>
      <summary className="cursor-pointer">± {t("Kalkulyator", "Calculator", "Калькулятор")}</summary>
      <div className="flex items-center gap-1">
        <input className={field} aria-label="A" type="number" value={a} onChange={(e) => A(e.target.value)} />
        <select
          value={op}
          aria-label={t("Amal", "Operation", "Действие")}
          onChange={(e) => O(e.target.value)}
          className="sb-field rounded-control border p-2"
        >
          {["+", "−", "×", "÷", "^"].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        <input type="number" className={field} aria-label="B" value={b} onChange={(e) => B(e.target.value)} />
      </div>
      <output className="break-all text-lg">= {a && b && isFinite(result) ? result : "—"}</output>
    </details>
  );
}
function Voice() {
  const t = useText(),
    rec = useRef<MediaRecorder | null>(null),
    [url, U] = useState(""),
    [on, O] = useState(false),
    [failed, F] = useState(false);
  useEffect(
    () => () => {
      rec.current?.stream.getTracks().forEach((track) => track.stop());
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function toggle() {
    if (on) {
      rec.current?.stop();
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const r = (rec.current = new MediaRecorder(stream));
      r.ondataavailable = (e) => {
        if (mounted.current) U(URL.createObjectURL(e.data));
      };
      r.onstop = () => {
        r.stream.getTracks().forEach((track) => track.stop());
        O(false);
      };
      r.start();
      O(true);
      F(false);
    } catch {
      F(true);
      stream?.getTracks().forEach((track) => track.stop());
    }
  }
  return (
    <div className="space-y-2">
      <Button variant="outline" onClick={toggle}>
        {on ? t("To‘xtatish", "Stop", "Стоп") : t("Ovozni vaqtincha yozish", "Record locally", "Временная запись")}
      </Button>
      {failed && <p>{t("Mikrofon ishlamadi", "Mic unavailable", "Нет микрофона")}</p>}
      {url && <audio controls src={url} />}
    </div>
  );
}
function advance(r: Run, qs: Item[], now: number) {
  const score = qs.reduce((n, q, i) => n + Number(q.correct === r.answers[i]), 0),
    step = r.step + 1;
  const next = stages[r.kind][step];
  return {
    ...r,
    i: 0,
    answers: [],
    scores: [...r.scores, score],
    step,
    hard: qs.length > 0 && score / qs.length >= 0.65,
    due: next ? now + next[1] * 60000 : 0,
  };
}
export default function Simulation({ profileId }: Props) {
  const t = useText(),
    [run, S, fail] = useSaved<Run | null>("sb:sim2:" + profileId, null),
    [now, T] = useState(() => Date.now()),
    [review, R] = useState(-1);
  useEffect(() => {
    const timer = setInterval(() => T(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      window.speechSynthesis?.cancel();
    };
  }, []);
  useEffect(() => {
    if (run && run.due > 0 && run.due <= now) {
      let r = run;
      while (r.due > 0 && r.due <= now) r = advance(r, items(r.kind, r.step, r.hard), r.due);
      window.speechSynthesis?.cancel();
      S(r);
    }
  }, [run, now, S]);
  if (!run)
    return (
      <>
        <p>
          {t(
            "Mustaqil mashq. Javoblar shu qurilmada saqlanadi. Yopganda ham vaqt davom etadi. Rasmiy ball hisoblanmaydi.",
            "Original pacing drills. Saved on this device. Timer keeps running when closed. No official score.",
            "Тренировка темпа. Ответы на устройстве. Таймер идёт при закрытии. Без официальной оценки.",
          )}
        </p>
        <div className={grid}>
          {(["IELTS", "SAT"] as const).map((kind) => (
            <div className={card} key={kind}>
              <h3 className="text-xl font-bold">{kind === "SAT" ? "Digital SAT" : "IELTS Academic"}</h3>
              {stages[kind].map(([name, min]) => (
                <p key={name}>
                  {examSection(name, t)} · {min} {t("daq.", "min", "мин")}
                </p>
              ))}
              <p>
                {kind === "SAT"
                  ? t(
                      "27+27, 22+22. Ikkinchi modul 65% dan murakkablashadi. Bu mashq qoidasi.",
                      "27+27, 22+22. Practice rule: harder second module at 65%.",
                      "27+27, 22+22. Тренировочный порог усложнения 65%.",
                    )
                  : t("40 + 40 · 2 ta yozma topshiriq · 3 ta og‘zaki qism", "40 + 40 · 2 Writing · 3 Speaking", "40 + 40 · 2 письменных задания · 3 части устной речи")}
              </p>
              <a
                className="block underline"
                target="_blank"
                rel="noreferrer"
                href={
                  kind === "SAT"
                    ? "https://satsuite.collegeboard.org/sat/whats-on-the-test/structure"
                    : "https://ielts.org/take-a-test/test-types/ielts-academic-test"
                }
              >
                {t("Rasmiy format", "Official format", "Официальный формат")} ↗
              </a>
              <Button
                onClick={() =>
                  S({
                    kind,
                    i: 0,
                    answers: [],
                    step: 0,
                    scores: [],
                    hard: false,
                    due: Date.now() + stages[kind][0][1] * 60000,
                    writing: ["", ""],
                    notes: {},
                  })
                }
              >
                {t("Boshlash", "Start", "Начать")}
              </Button>
            </div>
          ))}
        </div>
      </>
    );
  const r = run,
    stage = stages[r.kind][r.step],
    qs = items(r.kind, r.step, r.hard),
    q = qs[r.i];
  if (!stage)
    return (
      <>
        <h3>
          {r.kind} · {t("Mashq natijasi", "Practice result", "Результат тренировки")}
        </h3>
        {r.scores.map((n, i) => {
          const max = items(r.kind, i, false).length;
          return max ? (
            <div key={i}>
              {examSection(stages[r.kind][i][0], t)} · {n}/{max}
              <progress className="sb-practice-meter w-full" max={max} value={n} />
            </div>
          ) : null;
        })}
        {r.kind === "IELTS" &&
          writingTasks.map((task, i) => (
            <div className={card} key={i}>
              <Button variant="outline" onClick={() => R(i)}>
                {examSection("Writing", t)} {i + 1} · {t("Tahlil", "Review", "Анализ")}
              </Button>
              {review === i && <Writing prompt={task} essay={r.writing[i]} />}
            </div>
          ))}
        <Button
          onClick={() => {
            R(-1);
            S(null);
          }}
        >
          {t("Yangi mashq", "New session", "Новая тренировка")}
        </Button>
      </>
    );
  const [name] = stage,
    left = Math.max(0, Math.ceil((r.due - Math.max(now, r.due - stage[1] * 60000)) / 1000)),
    isWriting = name === "Writing",
    listening = name === "Listening",
    noteId = r.step + "-" + r.i,
    note = r.notes[noteId] ?? { text: "", mark: "" };
  const parts = qs.length || (isWriting ? 2 : name === "Speaking" ? 3 : 0);
  function patch(change: Partial<Run>) {
    S({ ...r, ...change });
  }
  function annotate(change: Partial<typeof note>) {
    patch({ notes: { ...r.notes, [noteId]: { ...note, ...change } } });
  }
  const split = note.mark ? q?.passage.split(note.mark) : null;
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <strong>
          {examSection(name, t)} · {r.step + 1}/{stages[r.kind].length}
        </strong>
        <b role="timer" className="text-lg tabular-nums">
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </b>
      </div>
      {fail && <Status failed />}
      {name.startsWith("Math") && <Calculator />}
      {q ? (
        <div className={q.passage ? grid : "space-y-2"}>
          {q.passage && (
            <aside className={card}>
              {listening ? (
                <>
                  {typeof window !== "undefined" && window.speechSynthesis ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        speechSynthesis.cancel();
                        const a = new SpeechSynthesisUtterance(q.passage);
                        a.lang = "en-GB";
                        a.rate = 0.92;
                        speechSynthesis.speak(a);
                      }}
                    >
                      ▶ {examSection("Listening", t)} · {1 + Math.floor(r.i / 4)}
                    </Button>
                  ) : (
                    <p>{q.passage}</p>
                  )}
                </>
              ) : (
                <>
                  <p
                    className="select-text leading-7"
                    onMouseUp={() => {
                      const mark = window.getSelection()?.toString().trim();
                      if (mark && q.passage.includes(mark)) annotate({ mark });
                    }}
                  >
                    {split
                      ? split.map((x, i) => (
                          <span key={i}>
                            {i > 0 && <mark>{note.mark}</mark>}
                            {x}
                          </span>
                        ))
                      : q.passage}
                  </p>
                  <input
                    className={field}
                    placeholder={t("Belgilash uchun so‘z", "Highlight a phrase", "Выделить фразу")}
                    value={note.mark}
                    onChange={(e) => annotate({ mark: e.target.value })}
                  />
                </>
              )}
              <textarea
                className={field}
                maxLength={1500}
                placeholder={t("Qayd", "Notes", "Заметки")}
                value={note.text}
                onChange={(e) => annotate({ text: e.target.value })}
              />
            </aside>
          )}
          <div className="space-y-2">
            <b>
              {r.i + 1}. {q.ask}
            </b>
            {q.options.map((o, i) => (
              <label
                className={
                  "block cursor-pointer rounded-control border p-3 " +
                  (r.answers[r.i] === i
                    ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950"
                    : "border-slate-200 dark:border-slate-700")
                }
                key={i}
              >
                <input
                  type="radio"
                  name="sim"
                  checked={r.answers[r.i] === i}
                  onChange={() => {
                    const answers = [...r.answers];
                    answers[r.i] = i;
                    patch({ answers });
                  }}
                />{" "}
                {o}
              </label>
            ))}
          </div>
        </div>
      ) : isWriting ? (
        <>
          <p>{writingTasks[r.i]}</p>
          <textarea
            className={field}
            rows={10}
            maxLength={14000}
            value={r.writing[r.i]}
            onChange={(e) => patch({ writing: r.writing.map((s, i) => (i === r.i ? e.target.value : s)) })}
          />
          <p>{r.writing[r.i].match(/\S+/g)?.length ?? 0}</p>
        </>
      ) : name === "Speaking" ? (
        <>
          <p>{interview[r.i]}</p>
          <Voice />
        </>
      ) : null}
      {parts > 0 && (
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" disabled={!r.i} onClick={() => patch({ i: r.i - 1 })}>
            ←
          </Button>
          <select
            className="sb-field rounded-control border p-2"
            aria-label={t("Savol", "Question", "Вопрос")}
            value={r.i}
            onChange={(e) => patch({ i: +e.target.value })}
          >
            {Array.from({ length: parts }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} / {parts} {r.answers[i] != null || (isWriting && r.writing[i]) ? "✓" : ""}
              </option>
            ))}
          </select>
          <Button disabled={r.i >= parts - 1} onClick={() => patch({ i: r.i + 1 })}>
            →
          </Button>
        </div>
      )}
      <details key={r.step}>
        <summary className="cursor-pointer py-2">
          {t("Bo‘limni tugatish", "End section", "Завершить раздел")}
        </summary>
        <Button
          onClick={() => {
            window.speechSynthesis?.cancel();
            const instant = Date.now();
            T(instant);
            S(advance(r, qs, instant));
          }}
        >
          {t("Tasdiqlash va o‘tish", "Confirm and continue", "Подтвердить и продолжить")}{" "}
          {qs.length > 0 && " · " + r.answers.filter((n) => n != null).length + "/" + qs.length}
        </Button>
      </details>
    </>
  );
}
