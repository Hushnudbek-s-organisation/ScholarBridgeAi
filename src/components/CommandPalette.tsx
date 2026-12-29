"use client";

import {SchoolMark} from "./UniversitySuggest";
import { hasTerm, searchText as fold } from "@/lib/searchText";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, m as Motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import { NAV_GROUP_I18N, type NavGroupId } from "@/lib/navSections";
import {
  Award,
  BookOpen,
  CheckSquare,
  CornerDownLeft,
  Dumbbell,
  FileText,
  GraduationCap,
  ListChecks,
  PenLine,
  Search,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

export interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  group?: string;
  /** Hidden search synonyms; unlike hint/group, these are never rendered. */
  searchTerms?: string;
  icon: React.ComponentType<{ className?: string }>;
  isNew?: boolean;
  premium?: boolean;
  /**
   * A real record (university, application, document…) rather than a section.
   * Spec §34: searching "Harvard" should find the university, my application
   * for it, and the requirements — not just a sidebar label.
   */
  entity?: {
    kind: string; site?:string; universityId?: number; query?: string;
    /** The tab to open, e.g. "universities". */
    tab: string;
    /** A row inside that tab to focus, when there is one. */
    id?: string | number;
  };
}

interface CommandPaletteProps {
  activeTab?: string;
  searchLabel?: string;
  open: boolean;
  onClose: () => void;
  items: PaletteItem[];
  onSelect: (id: string) => void;
}


const ENTITY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  feature: Sparkles,
  university: GraduationCap,
  program: BookOpen,
  scholarship: Award,
  application: CheckSquare,
  document: FileText,
  story: BookOpen,
  course: Video,
  task: ListChecks,
  activity: Dumbbell,
  essay: PenLine,
};

/**
 * Global command search (spec §34).
 *
 * Newcomers type what they want in their own words ("grant", "viza", "insho")
 * and jump straight there; every result shows a one-line hint. Passing
 * `profileId` turns the same box into a real search over the student's OWN
 * universities, scholarships, applications, documents, stories and courses —
 * records first, sections second.
 */
export function CommandPalette({
  activeTab,
  searchLabel,
  open,
  onClose,
  items,
  onSelect,
  profileId,
}: CommandPaletteProps & { profileId?: number | null }) {
  const t = useTranslations("nav");
  const [query, setQuery] = useState("");
  const common = useTranslations("common");
  const locale = useLocale();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [remote, setRemote] = useState<{ key: string; items: PaletteItem[]; failed?: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const q = query.trim();
  const requestKey = open && profileId && q.length >= 2 ? `${profileId}:${locale}:${attempt}:${q}` : null;
  const response = remote?.key === requestKey ? remote : null;
  const searching = !!requestKey && !response;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useDialogFocusTrap({ open, dialogRef, onEscape: onClose });

  const index = useMemo(() => items.map(it => ({
    it,
    label: fold(it.label),
    hay: fold(`${it.label} ${it.hint ?? ""} ${it.searchTerms ?? ""} ${it.id} ${it.group ?? ""}`),
  })), [items]);

  const results = useMemo(() => {
    const term = fold(q);
    if (!term) return q ? (response?.items ?? []) : items.filter(it=>!it.id.startsWith("tool:")&&!it.id.startsWith("guide:"));
    const words = term.split(/\s+/);
    const local = index
      .filter(({ hay }) => words.every(word => hasTerm(" " + hay + " ", word)))
      .map(({ it, label }) => ({ it, score: label.startsWith(term) ? 0 : label.includes(term) ? 1 : 2 }))
      .sort((a, b) => a.score - b.score)
      .map(({ it }) => it);
    // A record may match a short name or an untranslated field absent from its label.
    const matches = [...(response?.items ?? []), ...local];
    // Enter in a catalogue applies the full query without losing the other filters.
    const catalogues: PaletteItem[] = [
      { id: "filter-universities", icon: GraduationCap,
        label: (locale === "uz" ? "Universitetlarda qidirish" : locale === "ru" ? "Поиск по вузам" : "Search all universities") + " · " + q,
        entity: { kind: "university-filter", tab: "universities/search", query: q } },
      { id: "filter-scholarships", icon: Award,
        label: (locale === "uz" ? "Grantlarda qidirish" : locale === "ru" ? "Поиск по стипендиям" : "Search all scholarships") + " · " + q,
        entity: { kind: "scholarship-filter", tab: "scholarships/browse", query: q } },
    ];
    for (const option of catalogues) {
      if (!items.some(item => item.id === option.entity?.tab)) continue;
      if (option.id === "filter-" + activeTab) matches.unshift(option);
      else matches.push(option);
    }
    return matches;
  }, [items, index, response, q, activeTab, locale]);
  const cursor = Math.max(0, results.findIndex(item => item.id === activeId));

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    let timeout: number | undefined;
    const timer = window.setTimeout(async () => {
      timeout = window.setTimeout(() => {
        controller.abort();
        setRemote({ key: requestKey, items: [], failed: true });
      }, 10000);
      try {
        const res = await fetch(`/api/search?profileId=${profileId}&q=${encodeURIComponent(q)}&locale=${locale}`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!res.ok) throw new Error("Search unavailable");
        const json = await res.json();
        if (!Array.isArray(json.results)) throw new Error("Invalid search response");
        const list: PaletteItem[] = json.results
          .filter((r: { kind: string }) => r.kind !== "feature")
          .map((r: { site?:string; universityId?:number; kind: string; id: string | number; title: string; subtitle: string; group: string; tab: string }) => ({
            id: `${r.kind}-${r.id}`,
            label: r.title,
            hint: r.subtitle,
            group: r.group && NAV_GROUP_I18N[r.group as NavGroupId]
              ? t(NAV_GROUP_I18N[r.group as NavGroupId] as never)
              : undefined,
            icon: ENTITY_ICONS[r.kind] ?? Search,
            entity: { site:r.site, universityId:r.universityId, kind: r.kind, tab: r.tab, id: r.id },
          }));
        if (!controller.signal.aborted) setRemote({ key: requestKey, items: list });
      } catch {
        if (!controller.signal.aborted) setRemote({ key: requestKey, items: [], failed: true });
      } finally {
        window.clearTimeout(timeout);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [requestKey, q, profileId, t, locale]);

  // Focus the input when opened. The parent remounts this component on every
  // open (key), so the query/cursor state always starts fresh.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${cursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  const choose = (id: string) => {
    onSelect(id);
    onClose();
  };

  // Selecting a record navigates to its section, then focuses the row.
  const chooseItem = (it: PaletteItem) => {
    if (it.entity) {
      window.dispatchEvent(
        new CustomEvent("scholarbridge:focus-record", {
          detail: { ...it.entity, title: it.label },
        })
      );
    }
    onSelect(it.entity?.tab ?? it.id);
    onClose();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !results.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveId(results[Math.min(results.length - 1, cursor + 1)].id);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveId(results[Math.max(0, cursor - 1)].id);
    } else if (e.key === "Enter" && results[cursor]) {
      e.preventDefault();
      chooseItem(results[cursor]);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <Motion.div
          ref={dialogRef}
          tabIndex={-1}
          className="fixed inset-0 z-[70] flex items-start justify-center sb-overlay-shade px-3 pt-[10vh] backdrop-blur-sm sm:pt-[14vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          role="dialog"
          aria-modal="true"
          aria-label={t("searchTitle")}
        >
          <Motion.div
            className="w-full max-w-lg overflow-hidden rounded-overlay border border-slate-200 bg-white shadow-2xl"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onKeyDown={onKey}
          >
            <div className="flex items-center gap-2 border-b border-slate-100 px-4">
              <Search className="h-4 w-4 shrink-0 text-slate-500" />
              <input
                ref={inputRef}
                role="combobox"
                aria-controls="command-results"
                aria-expanded={open}
                aria-autocomplete="list"
                aria-activedescendant={results[cursor] ? `command-option-${cursor}` : undefined}
                maxLength={200}
                value={query}
                onChange={(e) => {
                  if (q !== e.target.value.trim()) setRemote(null);
                  setQuery(e.target.value);
                  setActiveId(null);
                }}
                placeholder={searchLabel ?? t("searchPlaceholder")}
                className="h-12 w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
                aria-label={searchLabel ?? t("searchPlaceholder")}
              />
              <Button variant="unstyled"
                onClick={onClose}
                className="rounded-control p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                aria-label={t("close")}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            {response?.failed && (
              <div role="status" className="flex items-center justify-between px-3 py-2 text-sm">
                {common("error")}
                <Button variant="unstyled" onClick={() => {
                  setAttempt(value => value + 1);
                  inputRef.current?.focus();
                }}>{common("sectionError.retry")}</Button>
              </div>
            )}
            <ul id="command-results" ref={listRef} aria-busy={searching} aria-label={t("searchTitle")} className="max-h-[55vh] overflow-y-auto p-2" role="listbox">
              {results.length === 0 && !response?.failed && (
                <li role="presentation" aria-live="polite" className="px-3 py-8 text-center text-sm text-slate-500">
                  {searching ? t("searchLoading") : t("searchEmpty")}
                </li>
              )}
              {results.map((it, idx) => {
                const Icon = it.icon;
                const active = idx === cursor;
                return (
                  <li key={it.id} id={`command-option-${idx}`} data-idx={idx} role="option" aria-selected={active}>
                    <Button variant="unstyled"
                      onClick={() => chooseItem(it)}
                      onMouseMove={() => setActiveId(it.id)}
                      className={`flex w-full items-start gap-3 rounded-surface px-3 py-2.5 text-left transition-colors ${
                        active ? "bg-indigo-50" : "hover:bg-slate-50"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control ${
                          active ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {it.entity?.kind==="university"?<SchoolMark name={it.label} site={it.entity.site}/>:<Icon className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                          {it.label}
                          {it.premium && (
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-xs font-bold uppercase text-amber-700">{t("proBadge")}</span>
                          )}
                        </span>
                        {it.hint && <span className="mt-0.5 block text-xs leading-snug text-slate-500">{it.hint}</span>}
                        {it.group && (
                          <span className="mt-0.5 block text-xs font-bold uppercase tracking-wide text-slate-500">
                            {it.group}
                          </span>
                        )}
                      </span>
                      {active && <CornerDownLeft className="mt-2 h-3.5 w-3.5 shrink-0 text-indigo-400" />}
                    </Button>
                  </li>
                );
              })}
            </ul>
            <div className="hidden items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-500 sm:flex">
              <span>{t("searchKeys")}</span>
              <span>Ctrl / ⌘ + K</span>
            </div>
          </Motion.div>
        </Motion.div>
      )}
    </AnimatePresence>
  );
}
