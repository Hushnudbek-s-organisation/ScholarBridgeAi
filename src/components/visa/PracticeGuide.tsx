import { useEffect, useState } from "react";
import { Lightbulb, RotateCcw, Timer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { sentenceStarter } from "@/lib/practicePhrases";
import type { SpeakerStyle } from "@/lib/daily-speaking";
import type { Activity } from "@/lib/speakingPractice";

type Props = {
  mode: Activity | "visa";
  language: string;
  locale: string;
  style?: SpeakerStyle;
  review?: boolean;
};

type Advice = [uz: string, en: string, ru: string];
const retry: Record<Props["mode"], Advice> = {
  visa: ["Dastur tanlovingizni haqiqiy o‘quv maqsadingiz bilan bog‘lang.", "Connect your choice of programme to one real study goal.", "Свяжите выбор программы с конкретной учебной целью."],
  admission: ["Bitta loyiha tanlang. O‘zingiz nima qilganingizni va nimani o‘rganganingizni ayting.", "Pick one project. Name your own contribution and what it taught you.", "Выберите проект. Объясните свой вклад и чему вы научились."],
  part1: ["Qisqa javobingizga bitta sabab yoki hayotiy misol qo‘shing.", "Add one reason or an everyday example to a short answer.", "Дополните короткий ответ одной причиной или примером из жизни."],
  part2: ["Voqeani uch bosqichda aytib bering. Avval vaziyatni, so‘ng qiyinchilikni va nihoyat natijani tasvirlang.", "Retell the story in three steps. Set the scene, explain a difficulty and show what changed.", "Перескажите историю в три шага. Опишите обстановку, трудность и то, что изменилось."],
  part3: ["Fikringizni sabab bilan asoslang. So‘ng istisnoga misol keltiring.", "Support your claim with a reason, then give a possible exception.", "Обоснуйте мнение и приведите возможное исключение."],
  teacher: ["Bitta gapingizni tanlab, sababini tushuntirib qayta ayting.", "Pick one sentence. Say it again and explain the reason.", "Повторите одну свою фразу и добавьте объяснение."],
  daily: ["Manzilni aniqlashtiring, so‘ng tushunganingizni tekshiring.", "Ask about the stop, then check that you understood.", "Уточните остановку, затем проверьте, правильно ли вы поняли ответ."],
  free: ["Bitta tafsilot qo‘shing va suhbatdoshga shu mavzuda savol bering.", "Add a detail and ask the other person a related question.", "Добавьте деталь и задайте собеседнику вопрос по теме."],
};
const exchange: Record<SpeakerStyle, Advice> = {
  normal: retry.daily,
  calm: ["Tushunmagan joyingizni takrorlashni so‘rang.", "Ask the speaker to repeat one detail.", "Попросите собеседника повторить одну деталь."],
  fast: ["Muhim ma’lumotni qisqa savol bilan tasdiqlang.", "Confirm the key detail with a short question.", "Коротким вопросом уточните главное."],
  irritated: ["Norozilikni tushunganingizni bildiring va yechim taklif qiling.", "Acknowledge the frustration and offer a solution.", "Покажите, что понимаете недовольство, и предложите решение."],
};

export function PracticeGuide({ mode, language, style = "normal", locale, review }: Props) {
  const i = locale === "uz" ? 0 : locale === "ru" ? 2 : 1;
  const advice = (mode === "daily" || (mode === "free" && style !== "normal")) ? exchange[style] : retry[mode];
  const title = review ? ["Qayta urinib ko‘ring", "Try again", "Попробуйте ещё раз"]
    : ["Foydali ibora", "Useful phrase", "Полезная фраза"];
  return <div className="sb-practice-guide">
    <span><Lightbulb size={15} aria-hidden />{title[i]}</span>
    <strong lang={language} dir="auto">{sentenceStarter(mode, language, style)}</strong>
    <small>{advice[i]}</small>
  </div>;
}

// Only the clock ticks. No countdown interrupts recording or submits an answer.
export function LongTurnClock({ locale }: { locale: string }) {
  const [start, setStart] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const i = locale === "uz" ? 0 : locale === "ru" ? 2 : 1;
  useEffect(() => {
    if (start === null) return;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - start) / 1000);
      setSeconds(Math.min(elapsed, 180));
      if (elapsed >= 180) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [start]);
  const remaining = seconds < 60 ? 60 - seconds : 180 - seconds;
  const phase = seconds === 180 ? ["Vaqt tugadi", "Time’s up", "Время вышло"]
    : seconds < 60 ? ["Tayyorlaning", "Prepare", "Подготовка"] : ["Gapiring", "Speak", "Речь"];
  return <div className="sb-long-turn">
    {start === null ? <Button size="sm" type="button" variant="outline" onClick={() => setStart(performance.now())}>
      <Timer size={16} aria-hidden />{["Taymerni boshlash", "Start timer", "Запустить таймер"][i]} · 1 + 2 {["daq", "min", "мин"][i]}
    </Button> : <>
      <span role="status">{phase[i]}</span>
      <strong role="timer">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</strong>
      <progress max={seconds < 60 ? 60 : 120} value={remaining} aria-label={phase[i]} />
      <Button size="sm" variant="ghost" type="button" onClick={() => { setStart(null); setSeconds(0); }}>
        <RotateCcw size={15} aria-hidden />{["Tiklash", "Reset", "Сбросить"][i]}
      </Button>
    </>}
  </div>;
}
