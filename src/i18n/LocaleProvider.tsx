"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { NextIntlClientProvider } from "next-intl";
import { defaultLocale, isLocale, type Locale } from "./config";
import { dictionaries, englishMessages, loadLandingMessages, loadMessages, loadOnboardingMessages, loadShellMessages, registerMessages, subscribeMessages, type Messages } from "./messages";
import { getLocaleCookie, setLocaleCookie } from "./locale";

interface LocaleContextValue {
  messages: Messages;
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleContextValue>({
  messages: englishMessages,
  locale: defaultLocale,
  setLocale: () => {},
});

export function useLocaleContext() {
  return useContext(LocaleContext);
}

/**
 * The active locale's messages, read synchronously. `dictionaries[locale]` is
 * populated by this provider, so helpers outside React (date labels, the
 * Telegram mini app) can use it right after render.
 */
export function useMessages(): Messages {
  return useLocaleContext().messages;
}

export function LocaleProvider({
  children,
  initialLocale = defaultLocale,
  initialMessages = null,
  loadFullMessages = false,
  publicView,
  loadingFallback,
}: {
  children: React.ReactNode;
  /**
   * The locale the SERVER already resolved from the same cookie. Without it
   * the first HTML paint is always English and the stored language only
   * arrives after hydration — which would make a server-rendered page
   * disagree with its own `<html lang>` (and hide translated content from
   * crawlers). Callers that can read cookies pass it; the rest keep the
   * client-side swap below.
   */
  initialLocale?: Locale;
  /**
   * The messages used for this server render. A public page may supply
   * only the namespaces needed by its own controls.
   */
  initialMessages?: Messages | null;
  loadFullMessages?: boolean;
  publicView?: "landing" | "onboarding";
  loadingFallback?: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const localeRequest = useRef(0);
  const [messages, setMessages] = useState<Messages>(() => {
    if (typeof window !== "undefined" && initialMessages?.dashboard) registerMessages(initialLocale, initialMessages);
    return initialMessages ?? dictionaries[initialLocale] ?? englishMessages;
  });

  useEffect(()=>subscribeMessages((changedLocale,loaded)=>{if(changedLocale===locale)setMessages(loaded);}),[locale]);

  const [failedLocale, setFailedLocale] = useState<Locale | null>(null);
  const needsOnboarding = publicView === "onboarding" && !(messages.onboarding && messages.careerDiscovery && messages.studyInterest);
  const onboardingBase = needsOnboarding ? messages : null;
  useEffect(() => {
    if (!loadFullMessages && !onboardingBase) return;
    let live = true;
    const request = onboardingBase ? loadOnboardingMessages(locale, onboardingBase) : loadShellMessages(locale);
    void request.catch(() => loadMessages(locale)).then((loaded) => {
      if (!live) return;
      if (loaded.dashboard) registerMessages(locale, loaded);
      setMessages(loaded);
      setFailedLocale(null);
    }).catch(() => {
      if (live) setFailedLocale(locale);
    });
    return () => { live = false; };
  }, [loadFullMessages, locale, onboardingBase]);

  const loadForSwitch = useCallback((next: Locale) => {
    if (publicView === "landing") {
      if (next === initialLocale && initialMessages?.picker) return Promise.resolve(initialMessages);
      return loadLandingMessages(next);
    }
    if (publicView === "onboarding") return loadOnboardingMessages(next);
    return loadMessages(next);
  }, [initialLocale, initialMessages, publicView]);

  const readPersistedMessages = useEffectEvent((next: Locale) => loadForSwitch(next));

  // Read the persisted choice on mount (no-op when the server already did) and
  // fetch that language's dictionary if it is not the one we shipped.
  useEffect(() => {
    let live = true;
    const request = localeRequest.current;
    void Promise.resolve().then(async () => {
      const stored = getLocaleCookie();
      const next = isLocale(stored) ? stored : initialLocale;
      if (!live || request !== localeRequest.current || next === initialLocale) return;
      const loaded = await readPersistedMessages(next);
      if (!live || request !== localeRequest.current) return;
      if (loaded.dashboard) registerMessages(next, loaded);
      setLocaleState(next);
      setMessages(loaded);
    }).catch(() => {});
    return () => {
      live = false;
    };
  }, [initialLocale]);

  const setLocale = useCallback((next: Locale) => {
    const request = ++localeRequest.current;
    setLocaleCookie(next);
    // A screen that was opened in Uzbek or Russian may already need the
    // deferred English namespaces. Switch only when those are ready too.
    const ready = dictionaries[next];
    if (ready?.university) {
      setLocaleState(next);
      setMessages(ready);
      return;
    }
    void loadForSwitch(next).then((loaded) => {
      if (request !== localeRequest.current) return;
      if (loaded.dashboard) registerMessages(next, loaded);
      setLocaleState(next);
      setMessages(loaded);
    }).catch(() => {});
  }, [loadForSwitch]);

  // Keep <html lang> truthful when the language changes without a reload:
  // assistive tech re-pronounces the page from the new lang attribute.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const contextValue = useMemo(
    () => ({ locale, setLocale, messages }),
    [locale, setLocale, messages]
  );

  return (
    <LocaleContext.Provider value={contextValue}>
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="Asia/Tashkent"
        // A missing key must degrade to readable text, never to the red
        // "something went wrong" screen: next-intl throws IntlError on absent
        // messages, and one forgotten key in one locale would otherwise crash
        // the whole hub. Dev keeps a console warning; production gets the
        // English value of the same key, or the bare key as the last resort.
        onError={(error) => {
          if (process.env.NODE_ENV !== "production") console.warn("[i18n]", error.message);
        }}
        getMessageFallback={({ namespace, key }) => {
          const path = namespace ? [namespace, ...key.split(".")] : key.split(".");
          let node: unknown = dictionaries.en as unknown;
          for (const part of path) {
            if (node && typeof node === "object") node = (node as Record<string, unknown>)[part];
            else return path[path.length - 1] ?? key;
          }
          return typeof node === "string" ? node : (path[path.length - 1] ?? key);
        }}
      >
        {((loadFullMessages && !messages.dashboard) || needsOnboarding) && failedLocale !== locale && loadingFallback
          ? loadingFallback
          : children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  );
}
