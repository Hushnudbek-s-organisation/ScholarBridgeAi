import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth";
import { googleClientId } from "@/lib/google/config";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { landingMessagesFor, onboardingMessagesFor } from "@/i18n/messages.server";
import { Home } from "./HomeClient";
import { localizedFlightMarkup } from "@/components/landing/flightMarkup.server";

/**
 * Route entry: decide, on the server, whether this request has a session.
 *
 * The session cookie is HttpOnly, so only the server can tell a returning
 * student from a first-time visitor. With no cookie there is nothing to
 * restore — the client can start straight on the public landing page, which
 * means its full markup is server-rendered (crawlers and social previews see
 * the real content, and the first paint is instant instead of a spinner).
 * The language cookie is resolved here too so the server-rendered page is in
 * the same language as the `<html lang>` the layout already sets.
 */
export default async function Page({
  searchParams,
}: {
  /** `?start=1` — the "start now" link every public page uses. */
  searchParams: Promise<{ start?: string | string[]; save?: string | string[]; preview?: string }>;
}) {
  const params = await searchParams;
  const startParam = Array.isArray(params.start) ? params.start[0] : params.start;
  const startNow = startParam === "1";
  const save = typeof params.save === "string" ? /^(university|scholarship):([1-9]\d{0,9})$/.exec(params.save) : null;
  const saveIntent = save && Number(save[2]) <= 2_147_483_647
    ? { kind: save[1] as "university" | "scholarship", id: Number(save[2]) }
    : null;

  const jar = await cookies();
  const hasSessionCookie = Boolean(jar.get(SESSION_COOKIE)?.value);
  // A shareable public preview does not log students out or read their profile.
  // Explicit onboarding and save actions retain the normal session recovery flow.
  const preview = hasSessionCookie && params.preview === "landing" && !startNow && !saveIntent;
  const stored = jar.get(LOCALE_COOKIE)?.value;
  const initialLocale = stored && isLocale(stored) ? stored : defaultLocale;
  // A session cookie always takes precedence over ?start. The restore view
  // only needs the entry copy, including the fallback for an expired cookie.
  const showWizard = !hasSessionCookie && startNow;
  const initialMessages = showWizard ? onboardingMessagesFor(initialLocale)
    : initialLocale === "en" ? null : landingMessagesFor(initialLocale);
  return (
    <Home
      googleEnabled={Boolean(googleClientId())}
      hasSessionCookie={hasSessionCookie && !preview}
      startNow={startNow}
      saveIntent={saveIntent}
      initialLocale={initialLocale}
      initialMessages={initialMessages}
      flightMarkup={localizedFlightMarkup(initialLocale, preview)}
    />
  );
}
