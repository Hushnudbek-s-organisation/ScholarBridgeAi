import type { Locale } from "@/i18n/config";
import styles from "./YearlyCostSplit.module.css";

const copy = {
  en: {
    subtotal: "Tuition and living costs per year", budget: "Yearly expenses before aid",
    tuition: "Tuition", living: "Living costs", insurance: "Insurance", other: "Other fees",
    note: "Estimate excludes other fees and scholarships.",
  },
  uz: {
    subtotal: "Bir yillik kontrakt va yashash xarajatlari", budget: "Grantdan oldingi yillik xarajat",
    tuition: "Kontrakt", living: "Yashash", insurance: "Sug‘urta", other: "Boshqa xarajatlar",
    note: "Hisobga boshqa to‘lovlar va grantlar kiritilmagan.",
  },
  ru: {
    subtotal: "Обучение и проживание за год", budget: "Расходы за год до вычета стипендии",
    tuition: "Обучение", living: "Проживание", insurance: "Страховка", other: "Прочие расходы",
    note: "В расчёт не входят другие расходы и стипендии.",
  },
};

/** Both sources use annual USD. Never combine local currency or one-off
 * amounts with the yearly figures. A missing amount is different from zero. */
export function YearlyCostSplit({ locale, tuition, living, extras }: {
  locale: Locale;
  tuition: number | null;
  living: number | null;
  extras?: { insurance: number; other: number };
}) {
  if (tuition == null || living == null) return null;
  const labels = copy[locale];
  const items = [
    { id: "tuition", label: labels.tuition, value: tuition },
    { id: "living", label: labels.living, value: living },
    ...(extras ? [
      { id: "insurance", label: labels.insurance, value: extras.insurance },
      { id: "other", label: labels.other, value: extras.other },
    ].filter(item => item.value !== 0) : []),
  ];
  if (items.some(item => !Number.isFinite(item.value) || item.value < 0)) return null;
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0 || !Number.isFinite(total)) return null;
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

  return (
    <figure className={styles.split} data-annual-cost={extras ? "calculator" : "profile"}>
      <figcaption>
        <span>{extras ? labels.budget : labels.subtotal}</span>
        <strong>{extras ? "" : "≈ "}{usd.format(total)}</strong>
      </figcaption>
      <div aria-hidden className={styles.bar}>
        {items.map(item => (
          <span key={item.id} data-expense={item.id} style={{ width: `${item.value / total * 100}%` }} />
        ))}
      </div>
      <ul>
        {items.map(item => (
          <li key={item.id}><i data-expense={item.id} aria-hidden />{item.label} <b>{usd.format(item.value)}</b></li>
        ))}
      </ul>
      {!extras && <p>{labels.note}</p>}
    </figure>
  );
}
