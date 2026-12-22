/**
 * Server-only translation access: **all** locales, synchronously.
 *
 * Route handlers and Server Components resolve a locale per request and read
 * it directly (`dictionaries[locale].journey.daysToday`), which a lazily
 * registered client dictionary cannot offer. Importing this file from a
 * `"use client"` module would put every language back into the browser bundle,
 * which is exactly what `src/i18n/messages.ts` exists to prevent — so client
 * code must use that module (or `useTranslations`) instead.
 */
import en from "./messages/en.json";
import ru from "./messages/ru.json";
import uz from "./messages/uz.json";
import type { Messages } from "./messages";

export type { Messages };

export const dictionaries: Record<string, Messages> = { en, uz, ru };

export const MESSAGE_LOCALES = ["en", "uz", "ru"] as const;

export function messagesFor(locale: string | null | undefined): Messages {
  return (locale && dictionaries[locale]) || en;
}

/** Routes that need the complete dictionary during server rendering. */
export function clientMessagesFor(locale: string | null | undefined): Messages | null {
  const code = locale && dictionaries[locale] ? locale : "en";
  return dictionaries[code];
}

/** Keep the same translation tiers that rendered /?start=1 before splitting
 * the entry bundle. English used the bootstrap tier, whereas the other
 * locales also received the optional feature namespaces. */
export function onboardingMessagesFor(locale: string): Messages {
  const {
    common, countryNames, degrees, onboarding, profile, studyInterest,
    careerDiscovery, careers, journey,
  } = messagesFor(locale);
  return {
    ...landingMessagesFor(locale),
    common, countryNames, degrees, onboarding, profile,
    ...(locale === "en" ? {} : { studyInterest, careerDiscovery, careers }),
    journey: Object.fromEntries(Object.entries(journey).filter(([key]) =>
      /^(careerTitle|careerBlurb|ui|ccLoadError)/.test(key))),
  } as Messages;
}

/** These routes render their content on the server. Only their client controls need messages. */
export function publicMessagesFor(locale: string, ...extra: (keyof Messages)[]): Messages {
  const dictionary = messagesFor(locale);
  const namespaces: (keyof Messages)[] = ["meta", "nav", "publicCatalog", "publicFeatures", "pagination", "theme", "language", "common", ...extra];
  return Object.fromEntries(namespaces.map((key) => [key, dictionary[key]])) as Messages;
}

export function landingMessagesFor(locale: string): Messages {
  const { landing, picker, telegram, theme, appError, journey } = messagesFor(locale);
  return {
    landing: { navAria: landing.navAria, signIn: landing.signIn },
    picker, telegram, theme, appError, journey: { ccLoadError: journey.ccLoadError },
  } as Messages;
}
