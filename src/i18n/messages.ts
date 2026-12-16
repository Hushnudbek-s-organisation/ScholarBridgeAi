import { isLocale, type Locale } from "./config";
import type en from "./messages/en.json";
import bootstrap from "./staged/en-bootstrap.json";
export type Messages=typeof en;
/** Synchronous helper/front-door namespaces only; feature strings arrive with
 * the existing lazy screen boundary, never as missing-key flashes. */
export const englishMessages=bootstrap as unknown as Messages;
export const dictionaries:Record<string,Messages>={en:englishMessages};
export const MESSAGE_LOCALES=["en","uz","ru"] as const;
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
  if (locale === "en") return englishMessages;
  const coreModule = locale === "uz"
    ? await import("./staged/uz-bootstrap.json")
    : await import("./staged/ru-bootstrap.json");
  return coreModule.default as unknown as Messages;
}

async function importMessages(locale: Locale): Promise<Messages> {
  if (locale === "en") return { ...bootstrap, ...(await import("./staged/en-features.json")).default } as Messages;
  const [core, features] = await Promise.all([
    loadBootstrap(locale),
    locale === "uz" ? import("./staged/uz-features.json") : import("./staged/ru-features.json"),
  ]);
  return { ...core, ...features.default } as unknown as Messages;
}

export function registerMessages(locale:string,messages:Messages|null|undefined){
 if(!messages||dictionaries[locale]===messages)return;
 dictionaries[locale]=messages;
}
// The dashboard needs only the synchronous namespaces. A direct link to
// another screen should start its complete dictionary immediately.
export async function loadShellMessages(locale: Locale): Promise<Messages> {
  if (dictionaries[locale]?.university) return dictionaries[locale];
  if (pending.has(locale) || (location.hash && location.hash !== "#dashboard")) return loadMessages(locale);
  const core = await loadBootstrap(locale);
  // A quick navigation can finish a full language request in the meantime.
  return dictionaries[locale]?.university ? dictionaries[locale] : core;
}

async function ensureFeatures(locale: Locale): Promise<void> {
  if (dictionaries[locale]?.university) return;
  const messages = await loadMessages(locale);
  if (dictionaries[locale] === messages) return;
  registerMessages(locale, messages);
  for (const listener of listeners) listener(locale, messages);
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
