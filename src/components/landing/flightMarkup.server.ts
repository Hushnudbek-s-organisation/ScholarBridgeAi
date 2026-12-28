import { readFileSync } from "node:fs";
import { join } from "node:path";
import { calculateFit, PRESETS } from "./flightFit";
import flightCopy from "./flight-copy.json";

const flightMarkup = readFileSync(join(process.cwd(), "src/components/landing/flight-markup.html"), "utf8")
  .replace(/<!--[\s\S]*?-->/g, "")
  .replace(/\n\s*/g, " ")
  .trim();

type FlightLocale = keyof typeof flightCopy;
const markupByLocale = new Map<string, string>();

// Keep the native forms useful even when scripts are slow or disabled.
// A preview never puts session data in cached public markup.
function returningVisitor(template: string) {
  return template
    .replace('<input type="hidden" name="start" value="1" />', "")
    .replace(/<button class="flight-sign-in [^<]+<\/button>/g, "")
    .replaceAll(" data-flight-start", "")
    .replace(/data-i18n="(?:nav_start|s4_eyebrow|cta_start)"/g, 'data-i18n="return_short"')
    .replace(/data-i18n="(?:cta_create_profile|c2_btn|hero_start)"/g, 'data-i18n="return_link"')
    .replace('data-i18n="s4_lead"', 'data-i18n="return_lead"');
}

export function localizedFlightMarkup(locale: FlightLocale, returning = false): string {
  const key = returning ? locale + "-return" : locale;
  const cached = markupByLocale.get(key);
  if (cached !== undefined) return cached;

  const copy = flightCopy[locale] as Record<string, string | string[]>;
  const escapeText = (value: string) => value.replace(/[&<>]/g, character =>
    character === "&" ? "&amp;" : character === "<" ? "&lt;" : "&gt;");
  const { overallFit, budgetLabel, matches } = calculateFit(PRESETS.aziza, copy);
  // Render the examples once. Slider changes reuse these nodes, including
  // their focus-independent score bars, without parsing new markup.
  const rows = matches.map(({ name, score, icon, subtitle }) => `
    <div class="match-row match-${icon}">
      <svg class="match-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <use href="#match-${icon}"></use>
      </svg>
      <div class="match-label">
        <span class="match-row__title">${escapeText(name)}</span>
        <span class="match-row__sub"><span>${escapeText(subtitle)}</span><span class="grant-note" data-i18n="match_grant_badge"></span></span>
        <span class="match-track" aria-hidden="true"><span style="transform:scaleX(${score / 100})"></span></span>
      </div>
      <span class="match-badge"><strong>${score}%</strong> <span data-i18n="match_fit_suffix"></span></span>
    </div>`).join("");
  const markup = (returning ? returningVisitor(flightMarkup) : flightMarkup)
    .replace(/class="(lang-btn|lang-card-btn)" data-lang="(uz|en|ru)"/g, (_, name, lang) =>
      `class="${name}${lang === locale ? " is-active" : ""}" data-lang="${lang}" aria-pressed="${lang === locale}"`)
    .replace(/(id="heroRotatingWord">)[^<]*/, (_, opening) => opening + escapeText(copy.rot_words[0]))
    .replace(/(id="(?:liveFitScore|inlineFitText)"[^>]*>)[^<]*/g, (_, opening) => opening + overallFit + "%")
    .replace(/(id="budgetValLabel">)[^<]*/, (_, opening) => opening + escapeText(budgetLabel))
    .replace('id="liveMatchList">', () => 'id="liveMatchList">' + rows)
    .replace(/(data-i18n-(?:aria|alt|placeholder)="([a-z0-9_]+)" (?:aria-label|alt|placeholder)=")[^"]*"/g, (unchanged, opening, key) => {
      const label = copy[key];
      return typeof label === "string" ? opening + escapeText(label).replace(/"/g, "&quot;") + '"' : unchanged;
    })
    .replace(/(data-i18n="([a-z0-9_]+)"[^>]*>)[^<]*(?=<)/g, (unchanged, opening, key) => {
      const label = copy[key];
      return typeof label === "string" ? opening + escapeText(label) : unchanged;
    });
  markupByLocale.set(key, markup);
  return markup;
}
