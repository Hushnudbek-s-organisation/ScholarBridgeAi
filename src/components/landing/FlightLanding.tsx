"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/Button";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { isLocale, type Locale } from "@/i18n/config";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { useTheme } from "@/components/ThemeProvider";
import "./flight-landing.css";

const SchollyModel = dynamic(() => import("@/components/SchollyModel").then((module) => module.SchollyModel));
type AuthLabels = Record<Locale, { menu: string; signIn: string }>;

export function FlightLanding({ markup, onStart, onSignIn }: {
  markup: string;
  onStart: () => void;
  onSignIn: () => void;
}) {
  const { locale, setLocale } = useLocaleContext();
  const t = useTranslations("landing");
  const themeLabels = useTranslations("theme");
  const { resolvedTheme, toggleTheme } = useTheme();
  const root = useRef<HTMLDivElement>(null);
  const [html] = useState(() => ({ __html: markup
    .replace('aria-label="Open navigation menu"', `aria-label="${locale === "uz" ? "Sahifa bo‘limlari" : locale === "ru" ? "Разделы страницы" : "Page sections"}"`)
    .replaceAll(">Sign in</button>", `>${locale === "uz" ? "Kirish" : locale === "ru" ? "Войти" : "Sign in"}</button>`),
  }));
  const authLabels = useRef<AuthLabels>({
    en: { menu: "Open navigation menu", signIn: "Sign in" },
    uz: { menu: "Navigatsiya menyusini ochish", signIn: "Kirish" },
    ru: { menu: "Открыть меню навигации", signIn: "Войти" },
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [mascot, setMascot] = useState<Element | null>(null);
  const [showModel, setShowModel] = useState(false);
  const [waving, setWaving] = useState(false);
  const waveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const target = root.current?.querySelector("[data-flight-scholly]");
    if (!target) return;
    const frame = requestAnimationFrame(() => setMascot(target));
    const show = () => setShowModel(true);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        show();
        observer?.disconnect();
      }
    });
    if (observer) observer.observe(target);
    else show();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      if (waveTimer.current) clearTimeout(waveTimer.current);
    };
  }, []);
  function wave() {
    setShowModel(true);
    setWaving(true);
    if (waveTimer.current) clearTimeout(waveTimer.current);
    waveTimer.current = setTimeout(() => setWaving(false), 1100);
  }
  const activeLocale = useRef(locale);
  useEffect(() => {
    if (!menuOpen) return;
    const trigger = root.current?.querySelector<HTMLButtonElement>("[data-flight-menu]");
    function close() {
      trigger?.setAttribute("aria-expanded", "false");
      setMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        close();
        trigger?.focus();
      }
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest("#flight-page-sections,[data-flight-menu]")) close();
    }
    document.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside);
    };
  }, [menuOpen]);
  const interactions = useRef<ReturnType<typeof import("./flight-interactions").mountFlightLanding> | null>(null);
  useEffect(() => {
    root.current?.querySelector("[data-flight-theme]")?.setAttribute(
      "aria-label", themeLabels(resolvedTheme === "dark" ? "switchToLight" : "switchToDark"),
    );
  }, [resolvedTheme, themeLabels]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    authLabels.current[locale] = { menu: t("navAria"), signIn: t("signIn") };
    activeLocale.current = locale;
    interactions.current?.setLanguage(locale);
  }, [locale, t]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    let disposed = false;
    void import("./flight-interactions").then(({ mountFlightLanding }) => {
      if (!disposed) interactions.current = mountFlightLanding(element, activeLocale.current, authLabels.current);
    }).catch(error => console.error("Landing interactions unavailable", error));
    return () => {
      disposed = true;
      interactions.current?.dispose();
      interactions.current = null;
    };
  }, []);

  // Sign-in and onboarding use Inter. Request it on intent without delaying
  // the public page's own fonts or loading protected data.
  const requestedFont = useRef(false);
  function prepareForm(target: EventTarget) {
    if (requestedFont.current || !document.fonts || !(target instanceof Element)) return;
    if (!target.closest("[data-flight-start],[data-flight-sign-in],[data-flight-menu]")) return;
    requestedFont.current = true;
    const family = getComputedStyle(document.body).fontFamily;
    void document.fonts.load("500 14px " + family).catch(() => { requestedFont.current = false; });
  }

  function activate(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const language = event.target.closest("[data-lang]")?.getAttribute("data-lang");
    if (language && isLocale(language)) {
      setLocale(language);
      return;
    }
    const actions = event.target.closest("[data-flight-start],[data-flight-sign-in],[data-flight-menu],[data-flight-theme]");
    if (!actions) {
      if (menuOpen && event.target.closest("#flight-page-sections a")) {
        root.current?.querySelector("[data-flight-menu]")?.setAttribute("aria-expanded", "false");
        setMenuOpen(false);
      }
      return;
    }
    if (actions.hasAttribute("data-flight-start")) {
      // The wizard replaces the landing in the same document, even from the footer.
      window.scrollTo({ top: 0, behavior: "instant" });
      onStart();
    }
    if (actions.hasAttribute("data-flight-sign-in")) onSignIn();
    if (actions.hasAttribute("data-flight-theme")) toggleTheme();
    if (actions.hasAttribute("data-flight-menu")) {
      actions.setAttribute("aria-expanded", String(!menuOpen));
      setMenuOpen(!menuOpen);
    }
  }

  // Build-owned markup from the supplied design. Incoming content never enters this HTML.
  return <>
    {/* These are the headline and lead fonts, discovered a stylesheet and a
        layout pass late otherwise. Only the public landing needs them. */}
    <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="/landing/flight/barlow-normal-400-latin.woff2" />
    <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="/landing/flight/barlow-normal-600-latin.woff2" />
    {locale !== "ru" && <link rel="preload" as="font" type="font/woff2" crossOrigin="anonymous" href="/landing/flight/instrument-serif-italic-400-latin.woff2" />}
    <div ref={root} className="sb-flight-landing" data-flight-actions={menuOpen}
      onFocus={event => prepareForm(event.target)}
      onPointerOver={event => prepareForm(event.target)}
      onClick={activate} dangerouslySetInnerHTML={html} />
    {mascot && createPortal(
      <Button variant="unstyled" type="button" className="flight-scholly-wave" onClick={wave} onFocus={() => setShowModel(true)}
        aria-label={locale === "uz" ? "Scholly bilan salomlashish" : locale === "ru" ? "Помахать Scholly" : "Wave to Scholly"}>
        {showModel && <SchollyModel motion={waving ? "wave" : "idle"} />}
      </Button>, mascot)}
  </>;
}
