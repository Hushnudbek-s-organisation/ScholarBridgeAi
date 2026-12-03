"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useTranslations } from "next-intl";
import { HelpCircle, ChevronDown } from "lucide-react";
import { useLocaleContext } from "@/i18n/LocaleProvider";

const topics = [
  { id: "platform", questions: ["product", "scores", "proPlanValue"] },
  { id: "applications", questions: ["scholarship", "costs", "gpaConversion", "multiCurrency", "elYurtUmidi", "gksKorea", "englishWaivers"] },
  { id: "visa", questions: ["sperrkontoGermany", "sponsorAffidavit", "visaMockInterview", "documentApostille"] },
] as const;

export function FaqSection() {
  const t = useTranslations("faq");
  const { locale } = useLocaleContext();
  const [active, setActive] = useState<typeof topics[number]["id"]>("platform");
  const items = topics.flatMap(({ id, questions }) => questions.map(key => ({
    id: key, topic: id, question: t(`items.${key}.question`), answer: t(`items.${key}.answer`),
  })));
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    inLanguage: locale,
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };

  return (
    <section className="min-w-0" aria-label={t("title")}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c") }}
      />
      <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900 sm:p-7">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-surface bg-indigo-50 dark:bg-indigo-950/50">
            <HelpCircle className="h-5 w-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">{t("title")}</h2>
            <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{t("intro")}</p>
          </div>
        </div>
        <div role="group" aria-label={t("title")} className="mb-4 flex flex-wrap gap-2">
          {topics.map(({ id }) => (
            <Button key={id} type="button" size="sm" variant={active === id ? "secondary" : "outline"} aria-pressed={active === id} onClick={() => setActive(id)}>
              {t(`categories.${id}`)}
            </Button>
          ))}
        </div>
        <div className="space-y-2.5">
          {items.map((item) => (
            <details key={item.id} hidden={item.topic !== active} className="group rounded-surface border border-slate-200 bg-slate-50/50 transition-colors open:border-indigo-200 open:bg-white dark:border-slate-700 dark:bg-slate-800/50 dark:open:border-indigo-700 dark:open:bg-slate-900">
              <summary className="flex min-h-11 cursor-pointer list-none select-none items-center gap-3 px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                <h3 className="flex-1 text-sm font-bold text-slate-900 dark:text-white">{item.question}</h3>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform duration-200 group-open:rotate-180 dark:text-slate-300" aria-hidden="true" />
              </summary>
              <p className="px-4 pb-4 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
