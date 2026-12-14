"use client";
import { useState } from "react";
import { Button } from "../ui/Button";
import { useData, useText, field, grid, card, Status } from "./common";
import type { StudentProfile } from "../Navbar";
import type { School } from "./atlasData";
import { costTotal, numberField, fundingGap, options } from "@/lib/studentDecisions";
type Award = {
  id: number;
  title: string;
  country: string;
  url: string;
  degree: string;
  eligibility?: string | null;
  scope?: string | null;
  deadline: string | null;
};
export default function StudentMoney({
  profile: p,
  go,
  hidden,
}: {
  profile: StudentProfile;
  go: (id: string) => void;
  hidden: string[];
}) {
  const t = useText(),
    data = useData<{ schools: School[]; awards?: Award[] }>(
      "/api/universities?view=map-details&funding=1&profileId=" + p.id,
    );
  const [v, set] = useState<Record<string, string>>({
    budget: String(p.budgetAnnualUsd ?? ""),
    major: p.targetMajor ?? "",
    aid: "0",
    other: "",
    currency: "USD",
    fees: "",
    possible: "0",
  });
  const [itemized, split] = useState(false);
  const parts = [
    ["applicationFee",t("Ariza yig‘imi, $","Application fee, $","Сбор за заявку, $")],
    ["visas",t("Viza va ruxsatnomalar, $","Visa and permits, $","Виза и разрешения, $")],
    ["insurance",t("Sug‘urta, $","Insurance, $","Страховка, $")],
    ["travel",t("Yo‘l, $","Travel, $","Дорога, $")],
    ["documents",t("Test, tarjima va hujjatlar, $","Tests, translation and documents, $","Тесты, перевод и документы, $")],
    ["misc",t("Boshqa xarajatlar, $","Other expenses, $","Прочие расходы, $")],
  ];
  const [region, setRegion] = useState("");
  const awards = data?.awards?.filter(
    (a) =>
      !region ||
      new RegExp("\\b" + region + "\\b", "i").test(a.eligibility ?? ""),
  );
  const [search, change] = useState(false),
    [stack, allow] = useState(false),
    [renew, extend] = useState(false);
  const update = (k: string, val: string) =>
    set((old) => ({ ...old, [k]: val }));
  function entry(k: string, label: string, n = true) {
    return (
      <label key={k} className="block">
        {label}
        <input
          className={field}
          value={v[k] ?? ""}
          onChange={(e) => update(k, e.target.value)}
          type={n ? "number" : "search"}
          min={n ? 0 : undefined}
          step="any"
        />
      </label>
    );
  }
  const read = (key: string) => numberField(v[key] ?? "");
  const budget = read("budget"),
    fees = read("fees"),
    aid = read("aid"),
    possible = read("possible");
  const matches =
    data && budget != null && fees != null
      ? options(data.schools, budget, fees, v.major, search)
      : [];
  const currency = v.currency,
    rate = currency === "USD" ? 1 : read("rate");
  const money = (usd: number) =>
    "$" +
    usd.toLocaleString("en-US") +
    (currency !== "USD" && rate
      ? " · " + Math.round(usd * rate).toLocaleString() + " " + currency
      : "");
  const expenses = itemized ? costTotal(parts.map(([key])=>v[key] ?? "")) : read("other");
  const calc = (award: number | null) =>
      fundingGap(read("tuition"), read("living"), award, expenses, budget),
    current = calc(aid),
    potential = calc(aid != null && possible != null ? aid + possible : null);
  return (
    <>
      <div className={card}>
        <div className={grid}>
          {entry(
            "budget",
            t(
              "Oila budjeti / yil, $",
              "Family budget / year, $",
              "Семья за год, $",
            ),
          )}
          {entry(
            "fees",
            t(
              "Arizalar budjeti, $",
              "Application budget, $",
              "Бюджет заявок, $",
            ),
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              set({ ...v, budget: "0", fees: "0" });
              change(true);
            }}
          >
            {t("Nol budjet", "Zero budget", "Без бюджета")}
          </Button>
          <label>
            <input
              type="checkbox"
              checked={search}
              onChange={(e) => change(e.target.checked)}
            />{" "}
            {t(
              "Grantli variantlarni ham izlash",
              "Look for funded options",
              "Искать со стипендиями",
            )}
          </label>
        </div>
        {entry(
          "major",
          t(
            "Yo‘nalish · inglizcha",
            "Subject · English",
            "Предмет · английский",
          ),
          false,
        )}
        <p>
          {t(
            "Avval eng kam ariza yig‘imi. Grantlar hali yutilmagan. Noma’lum narxlar hisobga kiritilmaydi.",
            "Lowest application fee first. Grants are unconfirmed. Unknown costs are excluded.",
            "Сначала меньшие сборы. Стипендии не гарантированы. Неизвестные цены исключены.",
          )}
        </p>
        {search && data && !hidden.includes("scholarships") && (
          <section className="rounded-control bg-well p-3 space-y-2">
            <h3 className="font-bold">
              {t(
                "To‘liq moliyalashtirish",
                "Full funding",
                "Полное финансирование",
              )}
            </h3>
            <p>
              {t(
                "Grant manbasidan talablar, ariza yig‘imi va yashash xarajatlari qamrovini tekshiring.",
                "Check eligibility, application fees and living coverage with the provider.",
                "Уточните условия, сборы и покрытие проживания у организатора.",
              )}
            </p>
            <select
              className={field}
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              aria-label={t("Fuqarolik", "Citizenship", "Гражданство")}
            >
              <option value="">
                {t("Barcha manbalar", "All sources", "Все источники")}
              </option>
              {[
                "Uzbekistan",
                "Kazakhstan",
                "Kyrgyzstan",
                "Tajikistan",
                "Turkmenistan",
              ].map((k) => (
                <option key={k} value={k}>
                  {k} · {t("matnda bor", "mentioned", "упомянуто")}
                </option>
              ))}
            </select>
            {!awards ? (
              <Status failed />
            ) : awards.length === 0 ? (
              <p>
                {t(
                  "Manbada aniq moslik topilmadi.",
                  "No explicit matches found.",
                  "Явных совпадений нет.",
                )}
              </p>
            ) : (
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-400/30">
                {awards.map((a) => (
                  <details className="py-2 break-words" key={a.id}>
                    <summary className="cursor-pointer font-medium">
                      {a.title} · {a.country}
                      {a.deadline ? " · " + a.deadline : ""}
                    </summary>
                    <p>{a.degree.replace(/[\[\]"]/g, " ").trim()}</p>
                    <p>{a.scope}</p>
                    <p>{a.eligibility?.replace(/[\[\]"]/g, " ").trim()}</p>
                    <a
                      href={a.url}
                      className="underline"
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t(
                        "Manbani tekshirish",
                        "Check source",
                        "Проверить источник",
                      )}{" "}
                      ↗
                    </a>
                  </details>
                ))}
              </div>
            )}
          </section>
        )}
        {!data ? (
          <Status failed={data === null} />
        ) : budget == null || fees == null ? (
          <p role="status">
            {t(
              "Ikkala budjetni kiriting.",
              "Enter both budgets.",
              "Укажите оба бюджета.",
            )}
          </p>
        ) : !matches.length ? (
          <p>
            {t(
              "Mos natija yo‘q. Yo‘nalishni kengaytiring yoki grant bo‘limini oching.",
              "No matches. Broaden your subject or check scholarships.",
              "Нет результатов. Расширьте поиск или проверьте гранты.",
            )}
          </p>
        ) : (
          matches.slice(0, 6).map((s) => (
            <Button
              variant="unstyled"
              type="button"
              key={s.id}
              className="block w-full text-start rounded-control border border-slate-300 p-3 hover:bg-well dark:border-slate-600"
              onClick={() => {
                allow(false);
                extend(false);
                set({
                  ...v,
                  applicationFee: String(s.fee),
                  other: "",
                  school: s.name,
                  tuition: String(s.tuition),
                  living: String(s.living),
                  aid: "0",
                  possible: "0",
                });
              }}
            >
              <b>{s.name} ↘</b>
              {s.priceExample && (
                <small className="block">
                  {s.priceEstimated ? "≈ " : ""}
                  {s.priceExample}
                </small>
              )}
              <br />
              {t("Ariza", "Fee", "Сбор")} {money(s.fee!)} ·{" "}
              {t("Yil", "Year", "Год")} {money(s.tuition! + s.living!)}
              {s.fit != null && (
                <progress
                  className="mt-1 block h-2 w-full accent-indigo-500"
                  aria-label={t("Moslik", "Profile match", "Соответствие")}
                  max={100}
                  value={s.fit}
                />
              )}
            </Button>
          ))
        )}
        <div className="flex flex-wrap gap-2">
          {!hidden.includes("funding") && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => go("funding/waivers")}
            >
              {t("Yig‘imdan ozod bo‘lish", "Fee waivers", "Льготы")}
            </Button>
          )}
          {!hidden.includes("browse") && !hidden.includes("scholarships") && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => go("scholarships/browse")}
            >
              {t("Grantlarni tekshirish", "Review awards", "Стипендии")}
            </Button>
          )}
        </div>
      </div>
      <article className={card}>
        <h3 className="font-bold">
          {v.school ||
            t(
              "Oila xarajati · birinchi yil",
              "Family costs · year one",
              "Расходы семьи · первый год",
            )}
        </h3>
        <div className={grid}>
          {entry("tuition", t("Kontrakt, $", "Tuition, $", "Обучение, $"))}
          {entry("living", t("Yashash, $", "Living, $", "Проживание, $"))}
          {!itemized && entry(
            "other",
            t(
              "Viza, sug‘urta, safar va yig‘imlar, $",
              "Visa, insurance, travel and fees, $",
              "Виза, страховка, дорога и сборы, $",
            ),
          )}
          {entry(
            "aid",
            t(
              "Tasdiqlangan yordam, $",
              "Confirmed aid, $",
              "Подтверждённая помощь, $",
            ),
          )}
        </div>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" checked={itemized} onChange={e=>split(e.target.checked)}/>
          {t("Qo‘shimcha xarajatlarni alohida hisoblash","Itemize additional costs","Рассчитать расходы по статьям")}
        </label>
        {itemized && <div className={grid}>
          {parts.map(([key,label])=>entry(key,label))}
          {expenses!=null && <b>{t("Qo‘shimcha xarajatlar","Additional costs","Дополнительные расходы")} · {money(expenses)}</b>}
        </div>}
        <div className={grid}>
          <label>
            {t("Valyuta", "Currency", "Валюта")}
            <select
              className={field}
              value={currency}
              onChange={(e) =>
                set({ ...v, currency: e.target.value, rate: "" })
              }
            >
              {["USD", "UZS", "KZT", "KGS", "TJS", "TMT"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {currency !== "USD" && entry("rate", "1 USD → " + currency)}
        </div>
        {current ? (
          <div className="space-y-2 rounded-control bg-well p-3" role="status">
            <b>
              {t("Oiladan kerak", "Family contribution", "Вклад семьи")} ·{" "}
              {money(current.need)}
            </b>
            <progress
              value={current.need ? Math.min(1, budget! / current.need) : 1}
              aria-label={t("Qoplangan", "Covered", "Покрытие")}
              max={1}
              className="block w-full accent-emerald-600"
            />
            <p>
              {t("Yetishmaydi", "Shortfall", "Дефицит")} · {money(current.gap)}
            </p>
          </div>
        ) : (
          <p>
            {t(
              "Hisob uchun miqdorlarni kiriting. Xarajat bo‘lmasa 0 yozing.",
              "Enter each amount, including any zeros.",
              "Введите суммы, при отсутствии расходов укажите 0.",
            )}
          </p>
        )}
        <details>
          <summary className="cursor-pointer font-semibold">
            {t(
              "Qo‘shimcha grant ssenariysi",
              "Extra grant scenario",
              "Дополнительный грант",
            )}
          </summary>
          {entry(
            "possible",
            t(
              "Hali yutilmagan yordam, $",
              "Potential aid, $",
              "Возможная помощь, $",
            ),
          )}
          <label className="block">
            <input
              type="checkbox"
              checked={stack}
              onChange={(e) => allow(e.target.checked)}
            />{" "}
            {t(
              "Birga ishlatishga yozma ruxsat bor",
              "Written permission to combine",
              "Разрешено совмещать письменно",
            )}
          </label>
          <label className="block">
            <input
              type="checkbox"
              checked={renew}
              onChange={(e) => extend(e.target.checked)}
            />{" "}
            {t(
              "Keyingi yil shartlarini tekshirdim",
              "I checked renewal requirements",
              "Проверены условия продления",
            )}
          </label>
          {stack && potential && (
            <p>
              {t(
                "Agar yutilsa qoladi",
                "Remaining if awarded",
                "Остаток при получении",
              )}{" "}
              · {money(potential.gap)}
            </p>
          )}
          {aid != null && aid > 0 && current && (
            <p className="mt-3 rounded-control bg-well p-3">
              {t("Keyingi yili grant uzaymasa, faqat kontrakt va yashash uchun yetishmaydi", "If aid ends next year, shortfall for tuition and living alone", "Если помощь прекратится, дефицит на учёбу и проживание")} · {money(Math.max(0, read("tuition")! + read("living")! - budget!))}
              <span className="block">{t("Narx va budjet o‘zgarmasa.","Assumes unchanged prices and budget.","При тех же ценах и бюджете.")}</span>
            </p>
          )}
          {!renew && (
            <p>
              {t(
                "Keyingi yil uchun GPA, kredit va qayta ariza shartlarini tasdiqlang.",
                "Verify renewal GPA, credits and reapplication rules.",
                "Уточните GPA, кредиты и продление.",
              )}
            </p>
          )}
        </details>
      </article>
    </>
  );
}
