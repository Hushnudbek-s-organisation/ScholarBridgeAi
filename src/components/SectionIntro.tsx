"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { AnimatePresence, m as Motion, useReducedMotion } from "framer-motion";
import { ChevronDown, HelpCircle, Lightbulb, X } from "lucide-react";
import { HELP_SECTIONS, type HelpSection, type SectionHelpOverride } from "@/lib/growth/defaults";
import { invalidateBootConfig, loadBootConfig } from "@/lib/bootConfig";
import { Button } from "@/components/ui/Button";

// ---------------------------------------------------------------------------
// Admin overrides (GET /api/config/guide) — fetched once per page load and
// shared by every banner.
// ---------------------------------------------------------------------------
let helpCache: Record<string, SectionHelpOverride> | null = null;
let helpPromise: Promise<Record<string, SectionHelpOverride>> | null = null;

function loadHelp(): Promise<Record<string, SectionHelpOverride>> {
  if (helpCache) return Promise.resolve(helpCache);
  if (!helpPromise) {
    // Comes from the shared boot payload — the navbar and the logo ask for the
    // same document, so this is not a fourth request.
    helpPromise = loadBootConfig()
      .then((config) => (helpCache = config.guide))
      .catch(() => (helpCache = {}));
  }
  return helpPromise;
}

/** Admin → Guide & help calls this after saving so open pages update live. */
export function invalidateSectionHelp() {
  helpCache = null;
  helpPromise = null;
  invalidateBootConfig();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("scholarbridge:help-updated"));
}

// ---------------------------------------------------------------------------
// "I want to read this" — the clean-UI pass made help banners opt-IN: the
// full explanation is only ever shown for sections the student explicitly
// opened via the "?" chip (persisted per browser), never by default. First
// paint on every page is the compact chip, so no giant indigo box pushes
// the real content down the screen.
// ---------------------------------------------------------------------------
const OPEN_KEY = "scholarbridge_help_opened";
const listeners = new Set<() => void>();

function readOpened(): string {
  try {
    return localStorage.getItem(OPEN_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function writeOpened(list: string[]) {
  try {
    localStorage.setItem(OPEN_KEY, JSON.stringify(list));
  } catch {
    // storage unavailable — the open state simply does not persist
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function parse(raw: string): string[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isHelpSection(id: string): id is HelpSection {
  return (HELP_SECTIONS as readonly string[]).includes(id);
}

/**
 * Short "What is this page and how do I use it?" explanation, opt-IN by
 * design: every section starts with one quiet "?" chip so no full-width
 * banner pushes content down on first load. Clicking the chip opens the
 * explanation; the student can collapse it back to the chip again, per
 * browser (remembered). Text: translated default, or the admin's custom
 * text; the admin can also switch a section off entirely (Admin → Growth
 * tools → Guide & help).
 */
export function SectionIntro({ section }: { section: string }) {
  const t = useTranslations("help");
  const reduceMotion = useReducedMotion();
  const [overrides, setOverrides] = useState<Record<string, SectionHelpOverride> | null>(helpCache);
  const openedRaw = useSyncExternalStore(subscribe, readOpened, () => "[]");
  const opened = parse(openedRaw);

  useEffect(() => {
    let live = true;
    const load = () =>
      loadHelp().then((h) => {
        if (live) setOverrides(h);
      });
    void load();
    const onUpdate = () => void load();
    window.addEventListener("scholarbridge:help-updated", onUpdate);
    return () => {
      live = false;
      window.removeEventListener("scholarbridge:help-updated", onUpdate);
    };
  }, []);

  if (!isHelpSection(section)) return null;
  const o = overrides?.[section];
  if (o && o.enabled === false) return null;
  const text = o?.text || t(section);
  // Opt-in banner: only shown when this exact section was opened before.
  const isOpen = opened.includes(section);

  const toggle = () => {
    const next = isOpen ? opened.filter((s) => s !== section) : [...opened, section];
    writeOpened(next);
  };

  return (
    <AnimatePresence initial={false} mode="wait">
      {isOpen ? (
        <Motion.div
          key="banner"
          initial={reduceMotion ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          className="mb-4"
        >
          <details className="group rounded-overlay border border-indigo-100 bg-indigo-50 text-indigo-900 dark:border-indigo-900/70 dark:bg-indigo-950/40 dark:text-indigo-100 sm:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-overlay px-4 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 [&::-webkit-details-marker]:hidden">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-white text-indigo-600 shadow-xs dark:bg-indigo-900/70 dark:text-indigo-200">
                <Lightbulb className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 text-xs font-bold">{t("title")}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-indigo-500 transition-transform group-open:rotate-180 dark:text-indigo-300" aria-hidden />
            </summary>
            <div className="border-t border-indigo-100 px-4 pb-3 pl-14 pt-2 dark:border-indigo-900/70">
              <p className="text-sm leading-relaxed text-indigo-800 dark:text-indigo-200">{text}</p>
              <Button variant="unstyled"
                onClick={toggle}
                className="mt-2 inline-flex min-h-11 min-w-11 items-center rounded-control px-2 text-xs font-semibold text-indigo-700 hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-200 dark:hover:bg-white/10"
              >
                {t("hide")}
              </Button>
            </div>
          </details>
          <div
            className="hidden items-start gap-3 rounded-overlay border border-indigo-100 bg-indigo-50 px-4 py-3 text-indigo-900 dark:border-indigo-900/70 dark:bg-indigo-950/40 dark:text-indigo-100 sm:flex"
            role="note"
          >
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-control bg-white text-indigo-600 shadow-xs dark:bg-indigo-900/70 dark:text-indigo-200">
              <Lightbulb className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">{t("title")}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-indigo-800 dark:text-indigo-200">{text}</p>
            </div>
            <Button variant="unstyled"
              onClick={toggle}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-indigo-500 hover:bg-white hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-indigo-300 dark:hover:bg-indigo-900/70 dark:hover:text-white"
              aria-label={t("hide")}
              title={t("hide")}
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        </Motion.div>
      ) : (
        <Motion.div
          key="chip"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          className="mb-3 flex justify-start [[data-sb-hand=left]_&]:justify-end"
        >
          <Button variant="unstyled"
            onClick={toggle}
            aria-expanded={false}
            className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 hover:border-indigo-200 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-indigo-200"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden /> {t("show")}
          </Button>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}
