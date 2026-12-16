import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import "./globals.css";
import "./workspace.css";
import { SiteTracker } from "@/components/SiteTracker";
import { getBranding } from "@/lib/branding";
import { siteUrlForRequest } from "@/lib/requestAppUrl";
import { ThemeProvider } from "@/components/ThemeProvider";
import { MotionProvider } from "@/components/motion";
import { DEFAULT_THEME, isThemeChoice, themeInitScript, THEME_COOKIE } from "@/lib/theme";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { currentBuildId } from "@/lib/buildId";
import { IdleVersionWatcher } from "@/components/IdleVersionWatcher";

// Self-hosted Inter keeps the brand font available offline and avoids a
// render-blocking third-party font request. Separate subsets let Russian and
// Uzbek text use Inter too, while the browser downloads only the glyphs it needs.
const interLatin = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter-latin",
  // The flight landing uses Barlow. Reserve bandwidth for its own fonts and CSS.
  preload: false,
  display: "swap",
  weight: "100 900",
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const interCyrillic = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-cyrillic-wght-normal.woff2",
  variable: "--font-inter-cyrillic",
  display: "swap",
  weight: "100 900",
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116" }],
});

// The middleware sends a per-request nonce-based CSP. Next.js can only stamp
// that nonce on its <script> tags when the page is rendered per request —
// statically prerendered HTML has no nonce, so the browser blocks every
// script, React never hydrates and no button (Sign in / Get started) works.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const [{ logo, favicon }, SITE_URL, requestHeaders] = await Promise.all([getBranding(), siteUrlForRequest(), headers()]);
  const rawLocale = requestHeaders.get("x-sb-locale");
  const locale = rawLocale === "uz" || rawLocale === "ru" ? rawLocale : "en";
  const localized = {
    uz: { title: "ScholarBridgeAI — Xorijda o‘qish, universitetlar va grantlar", description: "Universitet va grantlarni saralang, rasmiy talablarni tekshiring va ariza rejangizni tuzing.", og: "uz_UZ" },
    ru: { title: "ScholarBridgeAI — университеты и стипендии за рубежом", description: "Найдите университеты и стипендии, проверьте официальные требования и составьте план подачи заявок.", og: "ru_RU" },
    en: { title: "ScholarBridgeAI — Universities and scholarships abroad", description: "Find universities and scholarships, check official requirements and build your application plan.", og: "en_US" },
  }[locale];
  // Search Console ownership token belongs to whoever owns the domain, so it
  // is configuration (GOOGLE_SITE_VERIFICATION), not code.
  const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  return {
  metadataBase: new URL(SITE_URL),
  manifest: "/manifest.json",
  // Google Search Console ownership verification (renders the
  // <meta name="google-site-verification" .../> tag in <head>).
  ...(googleVerification ? { verification: { google: googleVerification } } : {}),
  title: {
    default: localized.title,
    template: "%s | ScholarBridgeAI",
  },
  description:
    localized.description,
  keywords: [
    "xorijda o'qish",
    "grant",
    "stipendiya",
    "universitet tanlash",
    "IELTS",
    "GPA",
    "SOP yozish",
    "magistratura",
    "bakalavriat",
    "DAAD",
    "Chevening",
    "Erasmus Mundus",
    "Fulbright",
    "xalqaro talaba",
    "xorijiy universitetlar",
    "ScholarBridgeAI",
    "ScholarBridge",
  ],
  openGraph: {
    type: "website",
    locale: localized.og,
    url: SITE_URL,
    siteName: "ScholarBridgeAI",
    title: localized.title,
    description:
      localized.description,
    images: [
      {
        url: logo,
        width: 1200,
        height: 630,
        alt: "ScholarBridgeAI logotipi",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: localized.title,
    description:
      localized.description,
    images: [logo],
  },
  robots: {
    index: true,
    follow: true,
  },
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: favicon, sizes: "any" },
      { url: favicon, type: "image/png", sizes: "512x512" },
    ],
    apple: [
      { url: favicon, sizes: "180x180", type: "image/png" },
    ],
    shortcut: favicon,
  },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The middleware generates a fresh CSP nonce per request and forwards it on
  // `x-nonce`. The pre-hydration theme script is inline, so it must carry that
  // nonce or the browser will refuse to run it (and the theme would flash).
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  // Server-side hint so the first render matches what the inline script
  // painted, avoiding a hydration mismatch on the theme toggle. First-time
  // visitors without a cookie receive the dark-first default immediately in
  // SSR HTML (`class="dark"`), preventing any white flash before script parse.
  const stored = (await cookies()).get(THEME_COOKIE)?.value;
  const initialTheme = isThemeChoice(stored) ? stored : DEFAULT_THEME;
  const ssrDark = initialTheme === "dark";

  // Language of the document itself. Screen readers use it to pick a
  // pronunciation dictionary, so it must match the locale the app renders —
  // it is read from the same cookie the LocaleProvider uses, and the provider
  // keeps it in sync when the language is switched without a reload.
  const storedLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const lang = storedLocale && isLocale(storedLocale) ? storedLocale : defaultLocale;

  return (
    <html
      lang={lang}
      className={ssrDark ? "dark" : undefined}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the saved theme before first paint — no light/dark flash. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript() }} />
        {/* Which build rendered THIS document. An old tab compares it with the
            live build id to explain a failed chunk after a deploy swap. The id
            is already public in every /_next/static URL — never a secret. */}
        <meta name="sb-build-id" content={currentBuildId()} />
        {/* Pre-warm DNS + TLS for the two image CDNs the landing page and
            catalogue cards load from, so the first image request is not
            stuck behind a cold connection. */}
        <link rel="preconnect" href="https://upload.wikimedia.org" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
      </head>
      <body className={`${interLatin.variable} ${interCyrillic.variable} sb-canvas-bg bg-slate-50 font-sans text-sm text-slate-900 antialiased`}>
        <ThemeProvider defaultTheme={initialTheme}>
          <MotionProvider>
            {/* Anonymous, first-party traffic counter for Admin → Analytics. */}
            <SiteTracker />
            {children}
            {/* Deferred old-tab / deploy-swap recovery; no first-paint cost. */}
            <IdleVersionWatcher />
          </MotionProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
