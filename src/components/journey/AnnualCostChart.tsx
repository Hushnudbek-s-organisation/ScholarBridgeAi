"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import type { AnnualFundingCostLine } from "@/lib/journey/funding";
import styles from "./AnnualCostChart.module.css";

const titles = { en: "Where your budget goes", uz: "Xarajatlar taqsimoti", ru: "Структура расходов" };

/** The caller only supplies a complete, positive annual budget. Never add
 * one-off fees or amounts from possible awards to these slices. */
export function AnnualCostChart({ lines, total, estimated, money }: {
  lines: AnnualFundingCostLine[];
  total: number;
  estimated: string[];
  money: (amount: number) => string;
}) {
  const headingId = useId();
  const t = useTranslations("journey");
  const locale = useLocale();
  const title = titles[locale === "uz" || locale === "ru" ? locale : "en"];
  const [selected, setSelected] = useState<string>();
  const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const parts = lines.flatMap((line) => {
    if (line.cost == null || line.cost <= 0) return [];
    const share = line.cost / total;
    const amount = money(line.cost);
    const approximate = estimated.includes(line.label);
    return [{
      ...line, cost: line.cost, share,
      amount: approximate && !amount.startsWith("≈") ? `≈ ${amount}` : amount,
      approximate,
      name: t.has(`fpCosts.${line.key}` as never) ? t(`fpCosts.${line.key}` as never) : line.label,
      percentage: share < .001 ? `<${percent.format(.001)}` : percent.format(share),
    }];
  });
  if (!parts.length) return null;
  const active = parts.find(part => part.key === selected)
    ?? parts.reduce((largest, part) => part.cost > largest.cost ? part : largest);

  return (
    <figure className={styles.figure} aria-labelledby={headingId}>
      <figcaption id={headingId}>
        <strong>{title}</strong>
        {estimated.length > 0 && <span>≈ {t("fpEstimated")}</span>}
      </figcaption>
      <div className={styles.content}>
        <div className={styles.wheel} aria-hidden="true">
          <svg viewBox="0 0 120 120" fill="none">
            {parts.map((item, index) => {
              const start = parts.slice(0, index).reduce((sum, prev) => sum + prev.share, 0) * 100;
              const length = item.share * 100;
              const gutter = parts.length > 1 ? Math.min(.6, length * .1) : 0;
              return <circle key={item.key} cx="60" cy="60" r="50" pathLength="100"
                data-cost={item.key} stroke="currentColor" strokeWidth={item === active ? 15 : 10}
                onClick={() => setSelected(item.key)}
                transform="rotate(-90 60 60)" strokeDashoffset={-start - gutter / 2}
                strokeDasharray={`${length - gutter} 100`} />;
            })}
          </svg>
          <div><b>{active.percentage}</b><span>{active.name}</span></div>
        </div>
        <div className={styles.key} role="group" aria-labelledby={headingId}>
          {parts.map(part => (
            <Button variant="unstyled" className={styles.item} key={part.key}
              aria-pressed={part === active} onClick={() => setSelected(part.key)}>
              <i aria-hidden data-cost={part.key} />
              <span>{part.name}{part.approximate && <span className="sr-only"> {t("fpEstimated")}</span>}</span>
              <strong>{part.amount}</strong>
              <span className={styles.share}>{part.percentage}</span>
            </Button>
          ))}
        </div>
      </div>
    </figure>
  );
}
