import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calculateFit, PRESETS } from "./flightFit";
import flightCopy from "./flight-copy.json";

const flightMarkup = readFileSync(join(process.cwd(), "src/components/landing/flight-markup.html"), "utf8")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\n\s*/g, " ")
  .trim();

type FlightLocale = keyof typeof flightCopy;
const markupByLocale = new Map<FlightLocale, string>();

export function localizedFlightMarkup(locale: FlightLocale): string {
  const cached = markupByLocale.get(locale);
  if (cached !== undefined) return cached;

  const copy = flightCopy[locale] as Record<string, string | string[]>;
  const escapeText = (value: string) => value.replace(/[&<>]/g, character =>
    character === "&" ? "&amp;" : character === "<" ? "&lt;" : "&gt;");
  const { overallFit, budgetLabel, rows } = calculateFit(PRESETS.aziza, copy);
  const markup = flightMarkup
    .replace(/class="(lang-btn|lang-card-btn)" data-lang="(uz|en|ru)"/g, (_, name, lang) =>
      `class="${name}${lang === locale ? " is-active" : ""}" data-lang="${lang}" aria-pressed="${lang === locale}"`)
    .replace(/(id="heroRotatingWord">)[^<]*/, (_, opening) => opening + escapeText(copy.rot_words[0]))
    .replace(/(id="(?:liveFitScore|inlineFitText)"[^>]*>)[^<]*/g, (_, opening) => opening + overallFit + "%")
    .replace(/(id="budgetValLabel">)[^<]*/, (_, opening) => opening + escapeText(budgetLabel))
    .replace('id="liveMatchList">', () => 'id="liveMatchList">' + rows)
    .replace(/(data-i18n-(?:aria|alt)="([a-z0-9_]+)" (?:aria-label|alt)=")[^"]*"/g, (unchanged, opening, key) => {
      const label = copy[key];
      return typeof label === "string" ? opening + escapeText(label).replace(/"/g, "&quot;") + '"' : unchanged;
    })
    .replace(/(data-i18n="([a-z0-9_]+)"[^>]*>)[^<]*(?=<)/g, (unchanged, opening, key) => {
      const label = copy[key];
      return typeof label === "string" ? opening + escapeText(label) : unchanged;
    });
  markupByLocale.set(locale, markup);
  return markup;
}
