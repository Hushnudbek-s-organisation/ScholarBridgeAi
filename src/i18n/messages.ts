import { isLocale, type Locale } from "./config";
import type en from "./messages/en.json";
import entry from "./staged/en-entry.json";
export type Messages=typeof en;
/** Synchronous helper/front-door namespaces only; feature strings arrive with
 * the existing lazy screen boundary, never as missing-key flashes. */
export const englishMessages = entry as unknown as Messages;
export const dictionaries:Record<string,Messages>={en:englishMessages};
export const MESSAGE_LOCALES=["en","uz","ru"] as const;

/** A public language switch should not load the dashboard or authenticated
 * tools. Leave partial copies local to the provider so a later sign-in can
 * still request the full set of messages for the destination. */
export async function loadLandingMessages(locale: Locale): Promise<Messages> {
  const ready = dictionaries[locale];
  if (ready?.picker) return ready;
  if (locale === "en") return englishMessages;
  const entry = locale === "uz" ? await import("./staged/uz-entry.json") : await import("./staged/ru-entry.json");
  return entry.default as unknown as Messages;
}

export async function loadOnboardingMessages(locale: Locale, current?: Messages): Promise<Messages> {
  const [base, wizard] = await Promise.all([
    current ?? loadLandingMessages(locale),
    locale === "uz" ? import("./staged/uz-onboarding.json") :
      locale === "ru" ? import("./staged/ru-onboarding.json") : import("./staged/en-onboarding.json"),
  ]);
  return { ...base, ...wizard.default, journey: { ...base.journey, ...wizard.default.journey } } as Messages;
}

const listeners=new Set<(locale:string,messages:Messages)=>void>();
export function subscribeMessages(listener:(locale:string,messages:Messages)=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
// Share the import and the merged dictionary across intent, locale changes
// and lazy screens. Keep rejected imports retryable and the cache bounded.
const pending = new Map<string, Promise<Messages>>();
export function loadMessages(locale: string): Promise<Messages> {
  const key = locale === "uz" || locale === "ru" ? locale : "en";
  const cached = pending.get(key);
  if (cached) return cached;
  const request = importMessages(key).catch(error => {
    pending.delete(key);
    throw error;
  });
  pending.set(key, request);
  return request;
}
async function loadBootstrap(locale: Locale): Promise<Messages> {
  if (locale === "en") return (await import("./staged/en-bootstrap.json")).default as unknown as Messages;
  const coreModule = locale === "uz"
    ? await import("./staged/uz-bootstrap.json")
    : await import("./staged/ru-bootstrap.json");
  return coreModule.default as unknown as Messages;
}

async function loadPracticeCopy(locale: Locale) {
  const copy = await (locale === "en" ? import("./staged/en-practice.json")
    : locale === "uz" ? import("./staged/uz-practice.json") : import("./staged/ru-practice.json"));
  return copy.default;
}

async function importMessages(locale: Locale): Promise<Messages> {
  const [core, practice, features] = await Promise.all([
    loadBootstrap(locale), loadPracticeCopy(locale),
    locale === "en" ? import("./staged/en-features.json")
      : locale === "uz" ? import("./staged/uz-features.json") : import("./staged/ru-features.json"),
  ]);
  return { ...core, ...practice, ...features.default } as unknown as Messages;
}

export function registerMessages(locale:string,messages:Messages|null|undefined){
 if(!messages||dictionaries[locale]===messages)return;
 dictionaries[locale]=messages;
}
// Tasks and dates already use the dashboard copy. Speaking has a small
// additional dictionary. The other deep links can start the full import.
export async function loadShellMessages(locale: Locale): Promise<Messages> {
  if (dictionaries[locale]?.university) return dictionaries[locale];
  const shellRoute = /^#(?:dashboard|tasks(?:\/(?:tasks|deadlines))?|visa\/speaking)$/;
  if (pending.has(locale) || (location.hash && !shellRoute.test(location.hash))) return loadMessages(locale);
  const core = await loadBootstrap(locale);
  // A quick navigation can finish a full language request in the meantime.
  return dictionaries[locale]?.dashboard && (dictionaries[locale].university || dictionaries[locale].visa)
    ? dictionaries[locale] : core;
}

async function ensureFeatures(locale: Locale): Promise<void> {
  if (dictionaries[locale]?.university) return;
  const messages = await loadMessages(locale);
  if (dictionaries[locale] === messages) return;
  registerMessages(locale, messages);
  for (const listener of listeners) listener(locale, messages);
}

async function ensurePractice(locale: Locale) {
  if (dictionaries[locale]?.dashboard && dictionaries[locale].visa && dictionaries[locale].samples) return;
  if (pending.has(locale)) return ensureFeatures(locale);
  const [core, practice] = await Promise.all([loadBootstrap(locale), loadPracticeCopy(locale)]);
  // An intervening navigation may have registered the complete dictionary.
  if (dictionaries[locale]?.dashboard && dictionaries[locale].visa && dictionaries[locale].samples) return;
  const messages = { ...core, ...practice } as Messages;
  registerMessages(locale, messages);
  for (const listener of listeners) listener(locale, messages);
}

export async function withPracticeMessages<T>(module: Promise<T>): Promise<T> {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang;
  const [loaded] = await Promise.all([module, ensurePractice(isLocale(lang) ? lang : "en")]);
  return loaded;
}

export function ensureEnglishFeatures() {
  return ensureFeatures("en");
}

/** Resolve translations before the existing lazy feature can render. */
export async function withFeatureMessages<T>(module: Promise<T>): Promise<T> {
  const lang = typeof document === "undefined" ? "en" : document.documentElement.lang;
  const [loaded] = await Promise.all([module, ensureFeatures(isLocale(lang) ? lang : "en")]);
  return loaded;
}
