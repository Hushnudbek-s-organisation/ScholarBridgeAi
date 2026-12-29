"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/config";
import { dictionaries } from "@/i18n/messages";
import { Button } from "@/components/ui/Button";

/**
 * The fallback reads checked-in message files directly, not next-intl hooks:
 * if a crash happened inside the provider, the boundary must still be able to
 * render without that provider. The locale comes from `<html lang>` with an
 * English server-rendering fallback.
 */

function currentLocale(): Locale {
  const lang = document.documentElement.lang?.slice(0, 2).toLowerCase();
  return lang === "uz" || lang === "ru" ? lang : "en";
}

/** `<html lang>` does not change while an error screen is up, so there is nothing to subscribe to. */
const neverChanges = () => () => {};
const serverLocale = (): Locale => "en";

/**
 * Shared fallback for `app/error.tsx` and `app/global-error.tsx`.
 *
 * Before this existed the student app had no route-level boundary at all (only
 * the Admin panel wrapped its sections), so a render error in ANY hub replaced
 * the whole single-page app with a blank white screen and no way back.
 *
 * The raw message is kept behind a <details> disclosure: it must never be
 * silently swallowed (that is how a real bug hides), but it also should not be
 * the first thing a student reads.
 */
export function AppErrorFallback({
  error,
  reset,
  fullPage = false,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** global-error.tsx replaces the whole document, so it needs full-page chrome. */
  fullPage?: boolean;
}) {
  // useSyncExternalStore (not useState-in-effect): the server render and the
  // first client render must agree, and the value is read from the DOM rather
  // than mirrored into state.
  const locale = useSyncExternalStore(neverChanges, currentLocale, serverLocale);
  // The dictionary for a non-English locale is loaded on demand, and an error
  // screen can render outside the provider — so it must never index blindly.
  const t = (dictionaries[locale] ?? dictionaries.en).appError;

  // Log with the digest Next.js attaches so a production report can be matched
  // against the server log without putting the stack in front of the student.
  useEffect(() => {
    console.error("[app-error]", error?.digest ?? "", error);
  }, [error]);

  const card = (
    <div className="w-full max-w-md rounded-overlay border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <span
        role="img"
        aria-hidden="true"
        className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-overlay bg-amber-50 text-2xl dark:bg-amber-500/10"
      >
        ⚠️
      </span>
      <h1 className="text-lg font-bold text-slate-900 dark:text-white">{t.title}</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{t.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button variant="unstyled"
          type="button"
          onClick={reset}
          className="min-h-11 rounded-surface bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          {t.retry}
        </Button>
        <Button variant="unstyled"
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-surface border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          {t.reload}
        </Button>
      </div>
      {error?.message ? (
        <details className="mt-5 text-left">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-slate-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-slate-400">
            {t.details}
          </summary>
          <p className="mt-2 break-words text-sm text-slate-500 dark:text-slate-400">{error.message}</p>
          {error.digest ? (
            <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-500">{locale === "uz" ? "Xato kodi" : locale === "ru" ? "Код ошибки" : "Error ID"} · {error.digest}</p>
          ) : null}
        </details>
      ) : null}
    </div>
  );

  if (!fullPage) {
    return (
      <main role="alert" className="grid min-h-screen place-items-center bg-slate-50 px-4 dark:bg-slate-950">
        {card}
      </main>
    );
  }
  return (
    <html lang={locale}>
      <body className="bg-slate-50 text-slate-900 antialiased">
        <main role="alert" className="grid min-h-screen place-items-center px-4">
          {card}
        </main>
      </body>
    </html>
  );
}
