import { NextRequest, NextResponse } from "next/server";
import { defaultLocale, isLocale, locales } from "@/i18n/config";
import { googleClientId } from "@/lib/google/config";
import {
  frameAncestors,
  isCrossSiteApiWrite,
  isMiniAppPath,
  isOversizedApiJsonBody,
  miniAppFrameAncestors,
  strictTransportSecurity,
  upgradesInsecureRequests,
  xFrameOptions,
} from "@/lib/security";

/**
 * Cryptographically random nonce using Web Crypto, keeping the Proxy entry
 * portable and independent of Node-only APIs.
 */
function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Proxy (formerly middleware — Next 16 renamed the file convention):
 * locale routing + security response headers.
 *
 * Two jobs:
 *  1. Locale routing — /uz, /ru, /en paths are rewritten to the locale-agnostic
 *     route and the choice is persisted in a cookie.
 *  2. Security headers for every HTML response, including a Content-Security-
 *     Policy with a per-request nonce. The policy is also placed on the
 *     forwarded request headers: the App Router parses the nonce back out of
 *     the request CSP header and stamps it on the inline scripts it emits, so
 *     the app keeps working while injected scripts stay blocked.
 */

const LOCALE_COOKIE = "scholarbridge_locale";

/**
 * Build the CSP. Nonce-based script-src means an attacker who manages to
 * inject a <script> tag gets nothing executed.
 *
 * Set CSP_REPORT_ONLY=1 to ship the same policy in report-only mode while
 * watching for breakage in the browser console.
 */
export function contentSecurityPolicy(nonce: string, opts: { miniApp?: boolean; google?: boolean } = {}): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // 'strict-dynamic' lets the app's own (nonced) bundles load what they need
    // while still refusing any script an attacker injects. React needs
    // 'unsafe-eval' in development only (dev error overlays) — it is not
    // required in production, so it is never shipped there.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(opts.google ? ["https://accounts.google.com/gsi/client"] : []),
      ...(process.env.NODE_ENV === "production" ? [] : ["'unsafe-eval'"]),
    ],
    // Tailwind/React write inline style attributes — 'unsafe-inline' is
    // required for styles, but it cannot execute code.
    "style-src": ["'self'", "'unsafe-inline'", ...(opts.google ? ["https://accounts.google.com/gsi/style"] : [])],
    // University/logo imagery comes from CDNs and Supabase Storage.
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", "https:"],
    "media-src": ["'self'", "https:", "blob:"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    // No plugins, no embedding this site in a frame (clickjacking), no
    // relative-base-tag hijacking.
    "object-src": ["'none'"],
    // Production: nobody may embed the app. Development: only the known
    // preview hosts, so the app can be shown inside the IDE preview.
    // The Telegram Mini App page (/tg) may additionally be framed by
    // Telegram Web — and nothing else.
    "frame-ancestors": opts.miniApp ? miniAppFrameAncestors() : frameAncestors(),
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-src": ["'self'", ...(opts.google ? ["https://accounts.google.com/gsi/"] : [])],
    // Skipped for the plain-HTTP desktop/LAN deployment: there it would
    // rewrite the app's own asset URLs to https:// and the page would load
    // without styles or scripts (see `plainHttpDeployment`).
    ...(upgradesInsecureRequests() ? { "upgrade-insecure-requests": [] } : {}),
  };

  return Object.entries(directives)
    .map(([name, values]) => (values.length ? `${name} ${values.join(" ")}` : name))
    .join("; ");
}

/** Static hardening headers applied to every response. */
function applySecurityHeaders(response: NextResponse, csp: string, miniApp = false): NextResponse {
  const headers = response.headers;
  const headerName = process.env.CSP_REPORT_ONLY === "1"
    ? "Content-Security-Policy-Report-Only"
    : "Content-Security-Policy";
  headers.set(headerName, csp);
  headers.set("X-Content-Type-Options", "nosniff");
  // DENY everywhere except under `next dev` (see src/lib/security.ts).
  // X-Frame-Options cannot allow a specific host, so the Mini App page relies
  // on the CSP frame-ancestors allowlist instead.
  const frameOptions = miniApp ? null : xFrameOptions();
  if (frameOptions) headers.set("X-Frame-Options", frameOptions);
  else headers.delete("X-Frame-Options");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Cross-Origin-Opener-Policy", csp.includes("https://accounts.google.com/gsi/client") ? "same-origin-allow-popups" : "same-origin");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("X-DNS-Prefetch-Control", "off");
  // `microphone=(self)` on purpose: the visa interview asks the student to
  // SPEAK. An empty allowlist disabled the mic inside the app itself.
  headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=(), payment=(), usb=()");
  // Only meaningful over HTTPS; browsers ignore it otherwise.
  const hsts = strictTransportSecurity();
  if (hsts) headers.set("Strict-Transport-Security", hsts);
  return response;
}

/**
 * Public, session-independent API reads whose route handler sets its own
 * `Cache-Control` (see `src/lib/apiResponse.ts` → `publicCacheJson`). Every
 * entry is a reviewed public read with no student data.
 */
export const PUBLIC_CACHEABLE_API: ReadonlySet<string> = new Set([
  "/api/config/boot",
  "/api/config/branding",
  "/api/config/nav",
  "/api/config/guide",
]);

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API: the CSRF and body-size gates run here, before any route code — routes
  // set their own responses otherwise.
  if (pathname.startsWith("/api/")) {
    const crossSite = isCrossSiteApiWrite({
      method: request.method,
      pathname,
      origin: request.headers.get("origin"),
      host: request.headers.get("host"),
      forwardedHost: request.headers.get("x-forwarded-host"),
    });
    if (crossSite) {
      return NextResponse.json(
        { error: "Cross-site request refused.", code: "cross_site_request" },
        { status: 403 }
      );
    }

    // Refuse an oversized JSON body before the route parses it. Routes that use
    // readJsonBody() also enforce their own, smaller cap.
    if (
      isOversizedApiJsonBody({
        method: request.method,
        pathname,
        contentType: request.headers.get("content-type"),
        contentLength: request.headers.get("content-length"),
      })
    ) {
      return NextResponse.json(
        { error: "Payload too large.", code: "payload_too_large" },
        { status: 413 }
      );
    }

    const apiResponse = NextResponse.next();
    // Privacy: an API response can contain one student's data (journey plans,
    // documents, essays) and is frequently authorized by a cookie or a Telegram
    // bearer token. Never let a shared cache or an intermediary store it.
    //
    // The one exception is the reviewed, session-independent configuration
    // endpoints below: they carry UI settings and nothing else, they are asked
    // for on every app boot, and they are worth caching. Their route handlers set
    // the policy (`publicCacheJson`), so the middleware must not overwrite it —
    // a header set here wins over the one the route sets.
    if (!PUBLIC_CACHEABLE_API.has(pathname)) {
      apiResponse.headers.set("Cache-Control", "no-store, private");
    }
    return apiResponse;
  }

  const nonce = randomNonce();
  const miniApp = isMiniAppPath(pathname);
  const google = /^\/(?:(?:en|uz|ru|login|signup)\/?)?$/.test(pathname) && Boolean(googleClientId());
  const csp = contentSecurityPolicy(nonce, { miniApp, google });

  // Hand the policy to Next.js: the App Router reads the nonce out of the
  // *request* Content-Security-Policy header (see
  // next/dist/server/app-render/get-script-nonce-from-header.js) and stamps it
  // on the inline scripts it emits. Without this, dynamically rendered pages
  // would inline flight data with no nonce and the browser would block it.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(
    process.env.CSP_REPORT_ONLY === "1"
      ? "Content-Security-Policy-Report-Only"
      : "Content-Security-Policy",
    csp
  );

  const hasLocalePrefix = locales.some(
    (loc) => pathname === `/${loc}` || pathname.startsWith(`/${loc}/`)
  );

  if (hasLocalePrefix) {
    const segment = pathname.split("/")[1];
    const locale = isLocale(segment) ? segment : defaultLocale;
    const rest = pathname.slice(locale.length + 1) || "/";

    const url = request.nextUrl.clone();
    url.pathname = rest;
    request.cookies.set(LOCALE_COOKIE, locale);
    requestHeaders.set("cookie", request.headers.get("cookie") ?? "");
    requestHeaders.set("x-sb-locale", locale);
    const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    response.cookies.set(LOCALE_COOKIE, locale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
    return withPrivateNoStore(request, applySecurityHeaders(response, csp, miniApp));
  }

  // For unprefixed requests, seed the default locale cookie if it is missing.
  const existing = request.cookies.get(LOCALE_COOKIE)?.value;
  requestHeaders.set("x-sb-locale", existing && isLocale(existing) ? existing : defaultLocale);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  if (!existing) {
    response.cookies.set(LOCALE_COOKIE, defaultLocale, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  }
  return withPrivateNoStore(request, applySecurityHeaders(response, csp, miniApp));
}

/**
 * An HTML response for a visitor who already carries cookies (a session, a
 * locale, a referral) must not be stored by a shared proxy. This used to be a
 * `headers()` rule in next.config.ts keyed on `has: cookie`, but Next applied it
 * to every response regardless of the condition — including the public config
 * endpoints, whose own `Cache-Control` it then overwrote. Keeping the rule here
 * makes it exact and testable (`npm run test:security`).
 */
export function withPrivateNoStore(request: NextRequest, response: NextResponse): NextResponse {
  if (request.headers.get("cookie")) {
    response.headers.set("Cache-Control", "no-store, private");
  }
  return response;
}

export const config = {
  // Pages (locale + security headers) and API writes (CSRF check only).
  matcher: ["/((?!api|_next|.*\\..*).*)", "/api/:path*"],
};
