"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useEffect, useState } from "react";
import { Menu, Eye, EyeOff, Lock, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DEFAULT_HIDDEN_NAV_ITEMS,
  NAV_GROUPS,
  NAV_SECTIONS,
  NAV_UTILITY_SECTIONS,
  navLabelKey,
  parseHiddenNav,
} from "@/lib/navSections";
import { Button } from "@/components/ui/Button";
import { invalidateBootConfig } from "@/lib/bootConfig";

const GROUP_KEY: Record<string, string> = {
  home: "groupHome",
  explore: "groupExplore",
  plan: "groupPlan",
  applications: "groupApplications",
  after: "groupAfter",
  help: "groupHelp",
};

const studyMap = NAV_UTILITY_SECTIONS.find(section => section.id === "study-map");
const sidebarSettings = studyMap
  ? [...NAV_SECTIONS, { ...studyMap, group: "plan" as const, locked: false }]
  : NAV_SECTIONS;
const accountSettings = NAV_UTILITY_SECTIONS.filter(section => !section.adminOnly && section.id !== "study-map");

interface NavManagerProps {
  adminProfileId: number;
}

/**
 * Admin → Navigation.
 *
 * Turns each sidebar section on/off for ALL users. The value is stored in
 * `app_config.nav_hidden_items` (JSON array of hidden section ids) and read
 * by the Navbar through GET /api/config/nav — changes apply immediately,
 * no deploy needed.
 *
 * Sections hidden by default (AI Advisor, Mentors, Opportunities,
 * Country Compare, Parents) start OFF and can be brought back here at any time.
 */
export function NavManager({ adminProfileId }: NavManagerProps) {
  const copy = useAdminText();
  const tn = useTranslations("nav");
  const tp = useTranslations("navPanes");
  const [hidden, setHidden] = useState<string[]>([...DEFAULT_HIDDEN_NAV_ITEMS]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/config?adminProfileId=${adminProfileId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load navigation settings");
      const row = Array.isArray(data.config)
        ? data.config.find((r: { key: string; value: string }) => r.key === "nav_hidden_items")
        : null;
      setHidden(parseHiddenNav(row?.value));
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to load navigation settings",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- same load-on-mount pattern as every other admin manager
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminProfileId]);

  const persist = async (next: string[], id: string) => {
    setSavingId(id);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminProfileId,
          key: "nav_hidden_items",
          value: JSON.stringify(next),
          description: "Sidebar sections hidden from users (JSON array of ids) — Admin → Navigation",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setHidden(next);
      // The open sidebar re-reads the config on this event — no reload needed.
      invalidateBootConfig();
      window.dispatchEvent(new Event("scholarbridge:nav-updated"));
      setMessage({ ok: true, text: "Sidebar navigation updated — applied immediately." });
    } catch (err) {
      setMessage({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to save",
      });
    } finally {
      setSavingId("");
    }
  };

  const toggle = (id: string) => {
    const next = hidden.includes(id)
      ? hidden.filter((x) => x !== id)
      : [...hidden, id];
    void persist(next, id);
  };

  const visibleCount = sidebarSettings.filter((s) => !hidden.includes(s.id)).length;

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-slate-900 flex items-center justify-center">
          <Menu className="h-5 w-5 text-amber-300" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Sidebar navigation")}</h2>
          <p className="text-sm text-slate-500">
            {copy("{visible} of {total} sections visible to users. Changes apply immediately — no deploy needed.", { visible: visibleCount, total: sidebarSettings.length })}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={load}
          className="ml-auto flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {copy("Refresh")}
        </Button>
      </div>

      {message && (
        <div
          className={`rounded-surface px-4 py-3 text-xs font-semibold ${
            message.ok
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-rose-50 text-rose-700 border border-rose-200"
          }`}
        >
          {copy(message.text)}
        </div>
      )}

      <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading…")}
          </div>
        ) : (
          <div>
          {NAV_GROUPS.map((group) => (
          <div key={group}>
          <p className="border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-sm font-bold uppercase tracking-wider text-slate-500">
            {tn(GROUP_KEY[group])}
          </p>
          <ul className="divide-y divide-slate-100">
            {sidebarSettings.filter((section) => section.group === group).map((section) => {
              const visible = !hidden.includes(section.id);
              const saving = savingId === section.id;
              return (
                <li
                  key={section.id}
                  className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-800">
                        {tn(navLabelKey(section.id))}
                      </span>
                      <code className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-500">
                        {section.id}
                      </code>
                      {section.locked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                          <Lock className="h-2.5 w-2.5" /> {copy("Always on")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-500">
                      {section.description}
                    </p>
                  </div>

                  {section.locked ? (
                    <span className="shrink-0 text-xs font-bold text-emerald-600">
                      {copy("Visible")}
                    </span>
                  ) : (
                    <Button variant="unstyled"
                      onClick={() => toggle(section.id)}
                      disabled={saving || savingId !== ""}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-surface border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
                        visible
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200"
                      }`}
                      title={visible ? copy("Hide from the sidebar") : copy("Show in the sidebar")}
                    >
                      {saving ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : visible ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3" />
                      )}
                      {visible ? copy("Visible") : copy("Hidden")}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          </div>
          ))}
          </div>
        )}
      </div>

      {/* Tabs inside a destination and the account screens are toggleable too:
          hiding one removes that tab (or that utility row) for everyone, which
          is how "Country compare", "Mentors" and "Parents" are off by default. */}
      {!loading && (
        <details className="rounded-overlay border border-slate-200 bg-white shadow-xs">
          <summary className="cursor-pointer px-4 py-3 text-xs font-extrabold text-slate-700">
            {copy("Tabs and account screens (")}{NAV_SECTIONS.reduce((n, s) => n + s.panes.length, 0) + accountSettings.length})
          </summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {NAV_SECTIONS.flatMap((section) =>
              section.panes.map((pane) => ({ id: pane.id, label: `${tn(navLabelKey(section.id))} → ${tp(pane.id as never)}`, description: pane.description }))
            )
              .concat(
                accountSettings.map((u) => ({
                  id: u.id,
                  label: `${tn(navLabelKey(u.id))}`,
                  description: u.description,
                }))
              )
              .map((row) => {
                const visible = !hidden.includes(row.id);
                const saving = savingId === row.id;
                return (
                  <li key={row.id} className="flex items-center gap-4 px-4 py-2.5 hover:bg-slate-50/60">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-700">{row.label}</span>
                        <code className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-500">{row.id}</code>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-slate-500">{row.description}</p>
                    </div>
                    <Button variant="unstyled"
                      onClick={() => toggle(row.id)}
                      disabled={saving || savingId !== ""}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-surface border px-3 py-2 text-xs font-bold transition-colors disabled:opacity-60 ${
                        visible
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200"
                      }`}
                      title={visible ? copy("Hide from the app") : copy("Show in the app")}
                    >
                      {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {visible ? copy("Visible") : copy("Hidden")}
                    </Button>
                  </li>
                );
              })}
          </ul>
        </details>
      )}

      {!loading && (
        <Button variant="unstyled"
          onClick={() => void persist([...DEFAULT_HIDDEN_NAV_ITEMS], "defaults")}
          disabled={savingId !== ""}
          className="inline-flex items-center gap-1.5 rounded-surface border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          {savingId === "defaults" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          {copy("Restore default visibility")}
        </Button>
      )}
    </div>
  );
}
