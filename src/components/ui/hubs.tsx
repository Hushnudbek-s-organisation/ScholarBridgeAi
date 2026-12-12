"use client";

/**
 * The shared shape of every destination page (spec §4 "shared destination-page
 * design"):
 *
 *   1. clear page title
 *   2. one short explanation of what the destination helps the student do
 *   3. one primary action when there is a useful next action
 *   4. the tabs/sections of the destination
 *   5. existing feature components and data underneath
 *   6. clear loading / empty / error / success states (the panels bring those)
 *
 * Tabs WRAP on phones instead of scrolling sideways: a student on a 320px
 * screen sees every section of the page without discovering a hidden strip.
 * The same markup is a `tablist` for assistive tech, with arrow-key support.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { m as Motion, useReducedMotion } from "framer-motion";
import { ChunkErrorBoundary } from "@/components/ChunkErrorBoundary";
import { ArrowRight, ChevronDown, ChevronRight, ChevronUp, TriangleAlert } from "lucide-react";
import { JourneyCard } from "@/components/ui/journey";
import { Button } from "@/components/ui/Button";

export interface HubPaneDef {
  id: string;
  label: string;
  premium?: boolean;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  description?: string;
  /** Feature launched recently — badge only, never a destination of its own. */
  isNew?: boolean;
}

function warmPane(id:string){
 const network=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;
 if(network?.saveData||network?.effectiveType?.includes("2g")||!navigator.onLine)return;
 const load=id==="tests"?import("../journey/PreparePanels"):id==="essays"?import("../EssayRubricStudio"):
 id==="workspace"?import("../journey/ApplicationWorkspacePanel"):id==="search"?import("../UniversityExplorer"):
 id==="browse"?import("../ScholarshipHub"):undefined;
 void load?.catch(()=>undefined);
}
export function HubTabs({
  panes,
  active,
  onChange,
  hidden = [],
  ariaLabel,
}: {
  panes: HubPaneDef[];
  active: string;
  onChange: (id: string) => void;
  /** Pane ids the admin has hidden — never rendered, never selected. */
  hidden?: string[];
  ariaLabel: string;
}) {
  const tn = useTranslations("nav");
  const list = panes.filter((p) => !hidden.includes(p.id));
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, id: string) => {
      const ids = list.map((p) => p.id);
      const index = ids.indexOf(id);
      if (index < 0) return;
      let next = -1;
      if (e.key === "ArrowRight") next = (index + 1) % ids.length;
      else if (e.key === "ArrowLeft") next = (index - 1 + ids.length) % ids.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = ids.length - 1;
      if (next < 0) return;
      e.preventDefault();
      const id2 = ids[next];
      onChange(id2);
      refs.current[id2]?.focus();
    },
    [list, onChange]
  );

  if (list.length < 2) return null;
  const cards = list.some((pane) => pane.description);

  return (
    <div role="tablist" aria-label={ariaLabel} className={cards ? "grid grid-cols-1 gap-2 min-[400px]:grid-cols-2 lg:grid-cols-4" : "flex flex-wrap gap-1.5"}>
      {list.map((pane) => {
        const isActive = pane.id === active;
        return (
          <Button variant="unstyled"
            key={pane.id}
            ref={(el) => {
              refs.current[pane.id] = el;
            }}
            role="tab"
            id={`hub-tab-${pane.id}`}
            aria-label={cards ? pane.label : undefined}
            aria-selected={isActive}
            aria-controls={`hub-panel-${pane.id}`}
            tabIndex={isActive ? 0 : -1}
            onPointerEnter={e=>{if(e.pointerType==="mouse"&&!isActive)warmPane(pane.id)}}
            onFocus={()=>{if(!isActive)warmPane(pane.id)}}
            onClick={() => onChange(pane.id)}
            onKeyDown={(e) => onKeyDown(e, pane.id)}
            className={`inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-surface px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${cards ? "min-w-0 items-start gap-2.5 p-3 text-left" : ""} ${
              // Active = royal indigo in BOTH themes, so the selected tab reads
              // as part of the indigo hero instead of a dead-black pill (light)
              // or a washed-out grey one (dark).
              isActive && cards
                ? "border border-indigo-300 bg-indigo-50 text-indigo-950 dark:border-indigo-400/60 dark:bg-indigo-400/15 dark:text-indigo-100"
                : isActive
                ? "sb-btn-primary border border-indigo-600 bg-indigo-600 text-white"
                : "border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10"
            }`}
          >
            {pane.icon && (
              <span className="grid size-8 shrink-0 place-items-center rounded-control bg-indigo-100 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200">
                <pane.icon className="size-4" aria-hidden />
              </span>
            )}
            <span className="min-w-0 break-words">
              {pane.label}
              {pane.description && <span className="mt-0.5 block text-xs font-normal leading-relaxed opacity-90">{pane.description}</span>}
            </span>
            {pane.premium && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                  isActive ? "bg-white/20 text-white" : "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                }`}
              >
                {tn("proBadge")}
              </span>
            )}
          </Button>
        );
      })}
    </div>
  );
}

/**
 * The shared "long list → curated preview" footer control.
 *
 * Every list that used to dump dozens of rows (dashboard next steps,
 * deadlines, study-plan phases, detail pages, feeds) now renders a short
 * initial slice followed by this one quiet pill: `Show more (+N)` /
 * `Show less`, localized in en/uz/ru through the shared `common` namespace.
 * It renders nothing when everything already fits on screen — so the
 * controls never appear unless they actually do something.
 */
export function ShowMoreToggle({
  totalCount,
  visibleCount,
  expanded,
  onToggle,
  className = "",
}: {
  totalCount: number;
  visibleCount: number;
  expanded: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const tc = useTranslations("common");
  const hiddenCount = Math.max(0, totalCount - visibleCount);
  // Nothing to reveal AND not expanded → no control. While expanded the pill
  // stays (it is the only way back to the compact preview).
  if (hiddenCount <= 0 && !expanded) return null;
  return (
    <div className={`flex justify-center ${className}`}>
      <Button variant="unstyled"
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        {expanded ? tc("showLess") : tc("showMoreCount", { count: hiddenCount })}
        {expanded ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
      </Button>
    </div>
  );
}

export function HubPanel({
  id,
  active,
  children,
}: {
  id: string;
  active: string;
  children: React.ReactNode;
}) {
  const isActive = id === active;
  return (
    <div
      role="tabpanel"
      id={`hub-panel-${id}`}
      aria-labelledby={`hub-tab-${id}`}
      tabIndex={isActive ? -1 : undefined}
      hidden={!isActive}
      className="focus:outline-none"
    >
      {isActive ? children : null}
    </div>
  );
}

/**
 * The destination header: title, one-line explanation, primary action and the
 * option tabs. `onPrimary` is optional — a destination with nothing useful to
 * do right now shows no button rather than a button that goes nowhere.
 */
export function HubPage({
  title,
  intro,
  compactHeader = false,
  hideBanner = false,
  primaryLabel,
  onPrimary,
  panes,
  activePane,
  onPaneChange,
  hiddenPanes = [],
  tabListLabel,
  headerContent,
  note,
  children,
}: {
  title: string;
  intro: string;
  compactHeader?: boolean;
  hideBanner?: boolean;
  primaryLabel?: string;
  onPrimary?: () => void;
  panes?: HubPaneDef[];
  activePane?: string;
  onPaneChange?: (id: string) => void;
  hiddenPanes?: string[];
  tabListLabel?: string;
  headerContent?: React.ReactNode;
  note?: { tone: "info" | "warn"; text: string; compact?: boolean };
  children: React.ReactNode;
}) {
  const t = useTranslations("hubs");
  const nav = useTranslations("nav");
  const reduceMotion = useReducedMotion();
  const visibleTabPanes = panes?.filter((pane) => !hiddenPanes.includes(pane.id)) ?? [];
  const hasTabPanels = visibleTabPanes.length > 1 && Boolean(activePane);
  // A pane that throws on render (bad data, a missing library, a stale chunk
  // after a deploy swap) must take down only itself. ChunkErrorBoundary adds a
  // BOUNDED retry, chunk-specific copy, uz/ru/en text and a guarded manual
  // refresh; the old boundary here allowed unlimited retries and treated a
  // missing chunk like an ordinary render crash.
  const animatedContent = (
    <ChunkErrorBoundary
      resetKey={`pane-${activePane ?? "single"}`}
      section={`pane:${activePane ?? "single"}`}
    >
      <Motion.div
        key={activePane ?? "single"}
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="space-y-4"
      >
        {children}
      </Motion.div>
    </ChunkErrorBoundary>
  );
  return (
    <div className="sb-hub-shell space-y-4">
      <nav aria-label={t("breadcrumbLabel")} className="print:hidden px-1">
        <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <li>
            <Link href="/" className="rounded-control font-semibold text-slate-600 underline-offset-2 hover:text-indigo-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-300 dark:hover:text-indigo-300">
              {nav("dashboard")}
            </Link>
          </li>
          <li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5 text-slate-500" /></li>
          <li aria-current="page" className="min-w-0 break-words font-bold text-slate-900 dark:text-white">{title}</li>
        </ol>
      </nav>
      {!hideBanner && <div className={hasTabPanels ? "sb-hub-banner sb-hub-tabbed" : "sb-hub-banner"}>
      <JourneyCard tone={compactHeader ? "plain" : "hero"}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="sb-type-h1 text-slate-900 dark:text-white">{title}</h1>
            <p className="sb-hub-intro mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{intro}</p>
          </div>
          {primaryLabel && onPrimary && (
            <Button variant="unstyled"
              type="button"
              onClick={onPrimary}
              className="sb-btn-primary inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-surface bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 sm:w-auto"
            >
              {primaryLabel}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>

        {headerContent && <div className="mt-4">{headerContent}</div>}

        {panes && panes.length > 1 && activePane && onPaneChange && (
          <div className="mt-2 border-t border-slate-200/70 pt-2 dark:border-slate-700/60">
            <HubTabs panes={panes} active={activePane} onChange={onPaneChange} hidden={hiddenPanes} ariaLabel={tabListLabel ?? t("tabListLabel")} />
          </div>
        )}
      </JourneyCard>
      </div>}

      {hasTabPanels ? (
        <div className="space-y-4">
          {visibleTabPanes.map((pane) => (
            <HubPanel key={pane.id} id={pane.id} active={activePane ?? ""}>
              {pane.id === activePane ? animatedContent : null}
            </HubPanel>
          ))}
        </div>
      ) : (
        animatedContent
      )}

      {/* The standing disclaimer stays honest but gets quiet: a compact
          11px footnote BELOW the section content (it used to be a banner
          stacked above the explorer — three of these on one screen). */}
      {note?.compact && (
        <p role="note" className="mt-8 max-w-3xl px-1 pb-2 text-[0.6875rem] leading-relaxed text-slate-600 dark:text-slate-400">{note.text}</p>
      )}
      {note && !note.compact && (
        <div
          className={`mt-6 flex items-start gap-1.5 rounded-surface border px-3 py-2 text-xs leading-relaxed ${
            note.tone === "warn"
              ? "border-amber-200/70 bg-amber-50/60 text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/5 dark:text-amber-300"
              : "border-slate-200/70 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400"
          }`}
          role="note"
        >
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
          <p className="min-w-0 break-words">{note.text}</p>
        </div>
      )}
    </div>
  );
}

/**
 * "Which application am I looking at?" — the selected application stays
 * visible inside Application Materials (spec §3), and can be changed without
 * leaving the page.
 */
export function ApplicationContextBar({
  applications,
  selectedId,
  onSelect,
}: {
  applications: { id: number; universityName: string; programName?: string | null }[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}) {
  const t = useTranslations("hubs");
  const selected = applications.find((a) => a.id === selectedId) ?? null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-overlay border border-slate-200 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900">
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t("selectedApplication")}</span>
      {applications.length > 0 ? (
        <select
          value={selectedId ?? ""}
          onChange={(e) => onSelect(e.target.value ? Number(e.target.value) : null)}
          aria-label={t("changeApplication")}
          className="min-h-10 min-w-0 flex-1 rounded-control border border-slate-200 bg-white px-2 py-1.5 text-sm font-semibold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 sm:max-w-md"
        >
          <option value="">{t("noApplication")}</option>
          {applications.map((a) => (
            <option key={a.id} value={a.id}>
              {a.universityName}
              {a.programName ? ` — ${a.programName}` : ""}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t("noApplication")}</span>
      )}
      {selected && (
        <span className="w-full text-xs text-slate-500 dark:text-slate-400 sm:w-auto">
          {selected.universityName}
          {selected.programName ? ` — ${selected.programName}` : ""}
        </span>
      )}
    </div>
  );
}

/** Shared empty state for a hub pane that has nothing to show yet. */
export function HubEmpty({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="rounded-overlay border border-dashed border-slate-300 bg-white px-5 py-8 text-center dark:border-slate-700 dark:bg-slate-900">
      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{title}</p>
      {hint && <p className="mx-auto mt-1.5 max-w-xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">{hint}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

/**
 * Tracks the visible pane in the URL-free parts of a hub: panes are owned by
 * the app shell, but each hub needs to know when a deep link moved the tab.
 */
export function usePaneSelection(pane: string | null, fallback: string, onChange: (pane: string) => void) {
  const [local, setLocal] = useState(pane ?? fallback);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors the pane the shell owns (deep link, Back/Forward) into the hub
    setLocal(pane ?? fallback);
  }, [pane, fallback]);
  return [
    local,
    (next: string) => {
      setLocal(next);
      onChange(next);
    },
  ] as const;
}

/**
 * A horizontally scrollable region that keyboard users can actually reach.
 *
 * Chrome does not put `overflow-x: auto` containers in the tab order, so a
 * keyboard-only student cannot scroll to the columns hidden off-screen
 * (WCAG 2.1.1 Keyboard). This adds `tabindex="0"` + a label ONLY while the
 * content actually overflows — so an ordinary table costs no extra tab stop.
 */
export function ScrollRegion({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollWidth > el.clientWidth + 4);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [children]);

  return (
    <div
      ref={ref}
      className={className}
      tabIndex={overflows ? 0 : undefined}
      role={overflows ? "region" : undefined}
      aria-label={overflows ? label : undefined}
      data-scroll-region={overflows ? "scrollable" : undefined}
    >
      {children}
    </div>
  );
}

export { PanelSkeleton } from "./PanelSkeleton";
