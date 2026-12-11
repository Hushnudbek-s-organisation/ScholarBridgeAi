/**
 * Safe display formatters (spec §19 — "DATA ACCURACY > COMPLETENESS").
 *
 * NULL / undefined / NaN are NEVER rendered as "0", "NaN" or "undefined".
 * They render as the placeholder (default: "Not specified").
 * Never call value.toLocaleString() / toFixed() / Intl.NumberFormat directly
 * on nullable database values — always route through these helpers.
 */

export type FormatOptions = {
  /** Placeholder for null/undefined/NaN. Default "Not specified". */
  placeholder?: string;
  /** Max fraction digits (default: 0 for money/counts). */
  decimals?: number;
  /** Suffix appended after the number, e.g. "/yr" or "%" (formatPercent handles % itself). */
  suffix?: string;
};

const SYMBOLS: Record<string, string> = {
  USD: "$",
  GBP: "£",
  EUR: "€",
  CHF: "CHF ",
  CAD: "C$",
  AUD: "A$",
  HKD: "HK$",
  SGD: "S$",
  JPY: "¥",
  KRW: "₩",
  UZS: "so'm ",
  NZD: "NZ$",
  CNY: "¥",
  INR: "₹",
};

/** Is the value a real finite number we can display? */
export function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** Safe integer/float formatter. null/undefined/NaN → placeholder. */
export function formatNumber(
  value: number | string | null | undefined,
  options: FormatOptions = {}
): string {
  const { placeholder = "Not specified", decimals = 0, suffix = "" } = options;
  if (value === null || value === undefined || value === "") return placeholder;
  const n = typeof value === "string" ? Number(value) : value;
  if (!isFiniteNumber(n)) return placeholder;
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
  return `${formatted}${suffix}`;
}

type DurationUnit = "year" | "month" | "week" | "day" | "semester";

const durationUnits = new Map<string, DurationUnit>([
  ["year", "year"], ["yr", "year"], ["month", "month"],
  ["week", "week"], ["day", "day"], ["semester", "semester"],
]);

/** Format the native unit and recover old durations recorded as fractional years. */
export function formatProgrammeDuration(
  value: number | null | undefined,
  storedUnit: string | null | undefined,
  locale: "en" | "uz" | "ru",
): string | null {
  if (!isFiniteNumber(value) || value <= 0) return null;
  let unit = durationUnits.get(storedUnit?.trim().toLowerCase().replace(/s$/, "") || "year");
  if (!unit) return null;

  let duration = value;
  if (unit === "year" && !Number.isInteger(duration)) {
    const months = Math.round(duration * 12);
    const hasLongFraction = Math.abs(duration * 100 - Math.round(duration * 100)) > 1e-8;
    if (months > 0 && (duration < 1 || hasLongFraction) && Math.abs(duration * 12 - months) < 1e-8) {
      unit = "month";
      duration = months;
    }
  }

  // Some browsers fall back to another language for Uzbek unit names.
  if (locale === "uz" && (unit === "year" || unit === "month")) {
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(duration);
    return `${number} ${unit === "year" ? "yil" : "oy"}`;
  }

  if (unit === "semester") {
    const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(duration);
    const plural = new Intl.PluralRules(locale).select(duration);
    const russian = { one: "семестр", few: "семестра", many: "семестров", other: "семестра", two: "семестра", zero: "семестров" };
    const label = locale === "uz" ? "semestr" : locale === "ru" ? russian[plural] : plural === "one" ? "semester" : "semesters";
    return `${n} ${label}`;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit", unit, unitDisplay: "long", maximumFractionDigits: 2,
  }).format(duration);
}

/**
 * Safe money formatter with currency symbol (never converts currencies —
 * the currency is displayed as stored). null/undefined/NaN → placeholder.
 */
export function formatMoney(
  value: number | string | null | undefined,
  currency?: string | null,
  options: FormatOptions = {}
): string {
  const { placeholder = "Not specified", suffix = "" } = options;
  if (value === null || value === undefined || value === "") return placeholder;
  const n = typeof value === "string" ? Number(value) : value;
  if (!isFiniteNumber(n)) return placeholder;
  const sym = (currency && SYMBOLS[currency]) || (currency ? `${currency} ` : "");
  return `${sym}${formatNumber(n, { placeholder, suffix: "" })}${suffix}`;
}

/**
 * Safe calendar-year formatter. Admission cycles, QS editions and founding
 * years must never be grouped as "2,026" or "1,861". Only a plausible integer
 * year is rendered; everything else uses the placeholder.
 */
export function formatYear(
  value: number | string | null | undefined,
  options: { placeholder?: string } = {}
): string {
  const { placeholder = "Not specified" } = options;
  if (value === null || value === undefined || value === "") return placeholder;
  const n = typeof value === "string" ? Number(value) : value;
  if (!isFiniteNumber(n) || !Number.isInteger(n) || n < 1000 || n > 9999) return placeholder;
  return String(Math.trunc(n));
}

/** Safe percentage formatter. null/undefined/NaN → placeholder. */
export function formatPercent(
  value: number | string | null | undefined,
  options: FormatOptions = {}
): string {
  const { placeholder = "Not specified", decimals = 1 } = options;
  if (value === null || value === undefined || value === "") return placeholder;
  const n = typeof value === "string" ? Number(value) : value;
  if (!isFiniteNumber(n)) return placeholder;
  return `${formatNumber(n, { placeholder, decimals, suffix: "%" })}`;
}

/** Safe count formatter (no decimals). null/undefined/NaN → placeholder. */
export function formatCount(
  value: number | string | null | undefined,
  options: FormatOptions = {}
): string {
  const { placeholder = "Not specified" } = options;
  return formatNumber(value, { placeholder, decimals: 0 });
}
