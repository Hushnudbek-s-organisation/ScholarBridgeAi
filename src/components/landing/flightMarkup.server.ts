import { readFileSync } from "node:fs";
import { join } from "node:path";
import flightCopy from "./flight-copy.json";

const flightMarkup = readFileSync(join(process.cwd(), "src/components/landing/flight-markup.html"), "utf8");

type FlightLocale = keyof typeof flightCopy;
const markupByLocale = new Map<FlightLocale, string>();

export function localizedFlightMarkup(locale: FlightLocale): string {
  const cached = markupByLocale.get(locale);
  if (cached !== undefined) return cached;

  const copy = flightCopy[locale] as Record<string, string | string[]>;
  const escapeText = (value: string) => value.replace(/[&<>]/g, character =>
    character === "&" ? "&amp;" : character === "<" ? "&lt;" : "&gt;");
  const markup = flightMarkup.replace(/(data-i18n-(?:aria|alt)="([a-z0-9_]+)" (?:aria-label|alt)=")[^"]*"/g, (unchanged, opening, key) => {
    const label = copy[key];
    return typeof label === "string" ? opening + escapeText(label).replace(/"/g, "&quot;") + '"' : unchanged;
  }).replace(/(data-i18n="([a-z0-9_]+)"[^>]*>)[^<]*(?=<)/g, (unchanged, opening, key) => {
    const label = copy[key];
    return typeof label === "string" ? opening + escapeText(label) : unchanged;
  });
  markupByLocale.set(locale, markup);
  return markup;
}
