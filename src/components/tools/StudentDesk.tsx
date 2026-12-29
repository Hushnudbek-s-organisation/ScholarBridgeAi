"use client";
import { displayDate } from "@/i18n/displayDate";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useLocale } from "next-intl";
import { ArrowUpRight, CheckCircle2, CircleDashed } from "lucide-react";
import type { StudentProfile } from "../Navbar";
import { Button } from "../ui/Button";
import { card, field, useSaved, useText, download } from "./common";
import { studentTools, type StudentTool } from "@/lib/studentTools";
import { milestoneDates, schoolProgress, flags } from "@/lib/studentDecisions";
const Money = dynamic(() => import("./StudentMoney"));
const Reader = dynamic(() => import("./StudentReader"));
type Args = {
  tool: StudentTool;
  profile: StudentProfile;
  saved: number;
  hidden: string[];
  go: (id: string) => void;
  choose: (id: StudentTool) => void;
};
export default function StudentDesk({
  tool,
  profile: p,
  saved,
  hidden,
  go,
  choose,
}: Args) {
  const t = useText(),
    lang = useLocale(),
    [text, set] = useState("");
  const progress = schoolProgress(p, saved);
  const [list, update, failed] = useSaved<string[]>(
    "sb:arrival:v1:" + p.id,
    [],
  );
  const [country, destination] = useState("");
  const button = (id: string, label: string) =>
    id.split("/").some((s) => hidden.includes(s)) ? null : (
      <Button type="button" size="sm" variant="outline" onClick={() => go(id)}>
        {label}
        <ArrowUpRight size={14} />
      </Button>
    );
  const items = [
    t("Daraja va yo‘nalish", "Degree and subject", "Степень и направление"),
    t("Yillik budjet", "Annual budget", "Годовой бюджет"),
    "GPA",
    "IELTS / TOEFL",
    t("Saqlangan universitet", "Saved university", "Сохранённый вуз"),
  ];
  const [deadline, setDeadline, unsavedDate] = useSaved("sb:plan-date:v1:" + p.id, "");
  const plan = [
    t(
      "Maqsad va budjetni yozing",
      "Set a goal and budget",
      "Укажите цель и бюджет",
    ),
    t(
      "Talablari mos 3 ta dastur tanlang",
      "Shortlist 3 suitable programmes",
      "Выберите 3 программы",
    ),
    t(
      "Grant va hujjat muddatlarini tekshiring",
      "Check grant and document dates",
      "Сверьте сроки грантов и документов",
    ),
    t(
      "Esseni ko‘rib chiqing va arizani sinang",
      "Review the essay and rehearse submission",
      "Проверьте эссе и заявку",
    ),
  ];
  const aidFirst = p.requiresFullScholarship || p.needScholarship || p.needsFinancialAid || p.budgetAnnualUsd === 0;
  const steps: [string,string][] = [];
  if (progress.missing.slice(0,3).some(Boolean)) steps.push(["profile/readiness",plan[0]]);
  if (aidFirst) steps.push(["scholarships", t("Grant qamrovi va muddatini tekshiring","Check scholarship coverage and dates","Сверьте покрытие и сроки гранта")]);
  if (!saved) steps.push(["universities/search",plan[1]]);
  if (progress.missing[3]) steps.push(["study-plan/tests", t("Til talabi va test sanasini tekshiring","Check language rules and test dates","Сверьте требования к языку и даты")]);
  steps.push(["tasks/deadlines", plan[2]], ["applications/tracker",plan[3]]);
  const dates = milestoneDates(new Date(),deadline,steps.length);
  const roadmap = steps.map(([,label],i) =>
    (dates[i] ? displayDate(lang).format(dates[i]) + " · " : "") + label);
  const safety = flags(text);
  const tasks = [
    t(
      "Yozma qabul shartlari va depozit sanasini tekshirish",
      "Confirm written conditions and deposit date",
      "Сверить условия и депозит",
    ),
    t(
      "Viza, sug‘urta va yo‘l hujjatlari",
      "Visa, insurance and travel documents",
      "Виза, страховка, документы",
    ),
    t(
      "Shartnoma va yotoqxonani tekshirish",
      "Verify housing and agreement",
      "Проверить жильё и договор",
    ),
    t(
      "1–3 kun · kampusda ro‘yxatdan o‘tish",
      "Days 1–3 · campus check-in",
      "Дни 1–3 · регистрация в вузе",
    ),
    t(
      "1-hafta · universitetdan mahalliy ro‘yxat muddatini aniqlash",
      "Week 1 · confirm local deadlines with the university",
      "Неделя 1 · уточнить сроки регистрации",
    ),
    t(
      "2-hafta · darslar va transport",
      "Week 2 · classes and transport",
      "Неделя 2 · занятия и транспорт",
    ),
    t(
      "30-kun · xarajatlar va grant shartlarini qayta tekshirish",
      "Day 30 · review expenses and funding terms",
      "День 30 · расходы и условия гранта",
    ),
  ];
  return (
    <div className="space-y-4 text-sm">
      <label className="block font-semibold">
        {t("Hozir nima kerak?", "What do you need?", "Что вам нужно?")}
        <select
          className={field + " mt-1"}
          value={tool}
          onChange={(e) => {
            set("");
            choose(e.target.value as StudentTool);
          }}
        >
          {studentTools.map(([k, u, e, r]) => (
            <option value={k} key={k}>
              {t(u, e, r)}
            </option>
          ))}
        </select>
      </label>
      {tool === "strategy" && (
        <>
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <strong>
                {p.targetMajor ||
                  t(
                    "Yo‘nalish tanlash",
                    "Choose a subject",
                    "Выбор направления",
                  )}
              </strong>
              <span>{progress.done} / 5</span>
            </div>
            <progress
              className="w-full accent-indigo-600"
              value={progress.done}
              max={5}
            />
            <p>
              {t(
                "Reja uchun ma’lumotlar",
                "Planning inputs",
                "Данные для плана",
              )}
            </p>
            {items.map((name, i) => (
              <div key={i} className="flex items-center gap-2">
                {progress.missing[i] ? (
                  <CircleDashed size={16} />
                ) : (
                  <CheckCircle2 className="text-emerald-600" size={16} />
                )}
                {name}
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {button(
                steps.find(([id])=>!id.split("/").some(s=>hidden.includes(s)))?.[0] ?? "dashboard",
                t("Keyingi qadam", "Next step", "Следующий шаг"),
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => choose("cost")}
              >
                {t("Muqobil reja", "Backup plan", "Запасной план")}
              </Button>
            </div>
          </div>
          <div className={card}>
            <h3 className="font-bold">
              {t("Oyma-oy reja", "Suggested roadmap", "План по месяцам")}
            </h3>
            <label className="block">
              {t("Eng yaqin ariza yoki grant muddati (ixtiyoriy)", "Earliest application or scholarship deadline (optional)", "Ближайший срок заявки или гранта (необязательно)")}
              <input type="date" className={field} value={deadline} onChange={event=>setDeadline(event.target.value)} />
            </label>
            {unsavedDate && <p role="status">{t("Sana saqlanmadi.","Date not saved.","Дата не сохранена.")}</p>}
            {deadline && !dates.length && <p role="alert">{t("Muddatni tekshirib, yangi sana tanlang.","Check the deadline and choose a new date.","Проверьте срок и выберите новую дату.")}</p>}
            {roadmap.map((line, i) => (
              <div key={line}>
                {button(steps[i][0], line) ?? <span>{line}</span>}
              </div>
            ))}
            <p>
              {t(
                "Rasmiy muddatlarni birinchi o‘ringa qo‘ying.",
                "Official deadlines take priority.",
                "Официальные сроки приоритетны.",
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {button(
                "tasks/tasks",
                t("Haftalik vazifalar", "Weekly tasks", "Задачи недели"),
              )}
              {button("profile/goals", t("Maqsadlar", "Goals", "Цели"))}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  download(
                    "plan.txt",
                    new Blob(
                      [
                        [
                          ...(deadline && dates.length ? [t("Muddat","Deadline","Срок") + " · " + deadline] : []),
                          ...roadmap,
                          ...items.filter((_, i) => progress.missing[i]),
                        ].join("\n"),
                      ],
                      { type: "text/plain" },
                    ),
                  )
                }
              >
                {t("Oflayn reja", "Offline plan", "Скачать план")} ↓
              </Button>
            </div>
          </div>
        </>
      )}
      {tool === "cost" && <Money profile={p} go={go} hidden={hidden} />}
      {(tool === "story" || tool === "forms" || tool === "local") && (
        <Reader key={tool} profile={p} mode={tool} button={button} />
      )}
      {tool === "safety" && (
        <div className={card}>
          <label>
            {t(
              "Shaxsiy ma’lumotsiz taklif matni",
              "Paste an offer without personal data",
              "Текст без персональных данных",
            )}
            <textarea
              maxLength={12000}
              className={field}
              rows={5}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {text && (
            <div role="status">
              {safety.map(
                (flag, i) =>
                  flag && (
                    <p
                      key={i}
                      className="font-semibold text-orange-700 dark:text-orange-300"
                    >
                      ⚠{" "}
                      {
                        [
                          t(
                            "Kafolat va’dasi",
                            "Guaranteed result",
                            "Гарантия результата",
                          ),
                          t(
                            "Shubhali to‘lov usuli",
                            "Suspicious payment method",
                            "Подозрительная оплата",
                          ),
                          t(
                            "Shoshiltirish",
                            "Time pressure",
                            "Давление сроками",
                          ),
                          t(
                            "Maxfiy kod so‘ralmoqda",
                            "Credentials requested",
                            "Запрос пароля",
                          ),
                        ][i]
                      }
                    </p>
                  ),
              )}
              <p>
                {t(
                  "Belgilar topilmasa ham taklifni rasmiy universitetdan tekshiring. Kod va parolni bermang.",
                  "Even without flags, verify through the university. Never share passwords or codes.",
                  "Даже без сигналов проверьте через вуз. Не сообщайте пароли и коды.",
                )}
              </p>
            </div>
          )}
          <a
            className="underline"
            href="https://consumer.ftc.gov/articles/how-avoid-scholarship-financial-aid-scams"
            target="_blank"
            rel="noreferrer"
          >
            FTC ↗
          </a>{" "}
          {button(
            "guidance/consulting",
            t("Mutaxassis", "Expert help", "Консультант"),
          )}
        </div>
      )}
      {tool === "arrival" && (
        <div className={card}>
          <label>
            {t(
              "Universitet yoki shahar",
              "University or city",
              "Вуз или город",
            )}
            <input
              value={country}
              className={field}
              onChange={(e) => destination(e.target.value)}
            />
          </label>
          {country.trim() && (
            <a
              className="block underline"
              href={
                "https://www.google.com/maps/search/?api=1&query=" +
                encodeURIComponent("student dormitory " + country)
              }
              rel="noreferrer"
              target="_blank"
            >
              {t(
                "Yotoqxonalarni xaritada izlash",
                "Search student housing on map",
                "Общежития на карте",
              )}{" "}
              ↗
            </a>
          )}
          <progress
            max={tasks.length}
            value={tasks.filter((_, i) => list.includes(String(i))).length}
            className="w-full accent-emerald-500"
          />
          {tasks.map((task, i) => (
            <label key={i} className="flex items-start gap-2">
              <input
                className="mt-1"
                type="checkbox"
                checked={list.includes(String(i))}
                onChange={(e) =>
                  update(
                    e.target.checked
                      ? [...list, String(i)]
                      : list.filter((x) => x !== String(i)),
                  )
                }
              />
              {task}
            </label>
          ))}
          {failed && (
            <p role="alert">{t("Saqlanmadi", "Not saved", "Не сохранено")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {button("offers", t("Takliflar", "Offers", "Предложения"))}
            {button(
              "visa/visa",
              t("Rasmiy talablar", "Official requirements", "Требования"),
            )}
            {button("visa/departure", t("Jo‘nash", "Departure", "Выезд"))}
            {button(
              "post-admission-funding",
              t("Moliyaviy yordam", "Aid", "Финансирование"),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
