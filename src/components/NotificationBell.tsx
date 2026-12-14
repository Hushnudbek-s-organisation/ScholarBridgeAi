"use client";

import React, { useEffect, useState, useRef, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Bell, CheckCheck, Loader2, Settings2 } from "lucide-react";
import { computePanelGeometry } from "@/lib/panelPlacement";
import { Button } from "@/components/ui/Button";

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

interface NotificationBellProps {
  profileId: number | null;
  /**
   * Which way the dropdown opens. Use "up" when the bell sits at the BOTTOM
   * of the screen (desktop sidebar footer) so the panel isn't clipped by the
   * viewport edge; "down" (default) for top headers.
   */
  placement?: "up" | "down";
}

export function NotificationBell({ profileId, placement = "down" }: NotificationBellProps) {
  const t = useTranslations("bell");
  const common = useTranslations("common");
  const locale = useLocale();
  const panelId = React.useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [marking, setMarking] = useState(false);
  const [failure, setFailure] = useState<"load" | "mark" | null>(null);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Horizontal anchor + optional width clamp, derived from the bell's viewport
  // position so the panel is never pushed off-screen on either side.
  // (e.g. the desktop sidebar bell sits near the LEFT edge, so the panel must
  // open to the right of it instead of 320px to the left of it.)
  const [anchor, setAnchor] = useState<"left" | "right">(placement === "up" ? "left" : "right");
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  // Vertical: which way the panel actually opens (may differ from the requested
  // `placement` when that side does not have room) and how tall it may be.
  const [openUp, setOpenUp] = useState(placement === "up");
  const [maxHeight, setMaxHeight] = useState<number | null>(null);

  // The geometry is a pure function (src/lib/panelPlacement.ts) so the
  // placement rules are unit-testable without a browser.
  const computePanel = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const g = computePanelGeometry(
      { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
      { width: window.innerWidth, height: window.innerHeight },
      placement === "up"
    );
    setAnchor(g.anchor);
    setOpenUp(g.openUp);
    setPanelWidth(g.width);
    setMaxHeight(g.maxHeight);
  }, [placement]);

  const toggle = () => {
    if (!open) computePanel(); // anchor before first paint of the panel
    setOpen((o) => !o);
  };

  // Re-measure while open so window resizes / orientation changes stay in view.
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", computePanel);
    return () => window.removeEventListener("resize", computePanel);
  }, [open, computePanel]);

  const load = useCallback(async (unreadOnly = false) => {
    if (!profileId) return;
    setFailure(null);
    setLoading(true);
    try {
      const res = await fetch(
        `/api/notifications?profileId=${profileId}&limit=20${unreadOnly ? "&unreadOnly=true" : ""}`
      );
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.notifications)) {
        setFailure("load");
        return;
      }
      setItems(data.notifications);
    } catch (err) {
      setFailure("load");
      console.error("Failed to load notifications:", err);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    if (profileId) void Promise.resolve().then(() => load());
  }, [profileId, load]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const markAllRead = async () => {
    if (!profileId || marking) return;
    setFailure(null);
    setMarking(true);
    try {
      const res = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, all: true }),
      });
      if (!res.ok || (await res.json()).success !== true) {
        setFailure("mark");
        return;
      }
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      setFailure("mark");
    } finally {
      setMarking(false);
    }
  };

  const groups=new Map<string,NotificationItem & {count:number}>();
  for(const n of items){
   const key=JSON.stringify([n.type,n.title.trim(),n.body.trim(),n.link,n.createdAt.slice(0,10)]);
   const old=groups.get(key);
   if(old){old.count++;old.isRead=old.isRead&&n.isRead}
   else groups.set(key,{...n,count:1});
  }
  const priority=(n:NotificationItem)=>Number(!n.isRead)*2+Number(/urgent|deadline|security|payment|due/i.test(n.type));
  const grouped=[...groups.values()].sort((a,b)=>priority(b)-priority(a)||b.createdAt.localeCompare(a.createdAt));
  const unreadCount = grouped.filter((n) => !n.isRead).length;

  return (
    <div className="relative" ref={ref}>
      <Button variant="unstyled"
        ref={trigger}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className="relative grid min-h-11 min-w-11 place-items-center text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-control transition-colors"
        title={t("title")}
        aria-label={t("title")} data-scholly-help="notifications"
      >
        <Bell aria-hidden className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-0.5 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label={t("title")}
          // Vertical: opens above the bell when it sits near the bottom of the
          // screen (desktop sidebar footer) and below it in a top header —
          // `computePanel` picks the direction with enough room and clamps the
          // height, so the panel is always fully on screen.
          // Horizontal: `left-0` / `right-0` chosen by `computePanel` from the
          // bell's viewport position, so the panel stays fully on screen.
          className={`absolute ${
            openUp ? "bottom-full mb-2" : "top-full mt-1"
          } ${anchor === "left" ? "left-0" : "right-0"} w-80 max-h-96 overflow-y-auto overscroll-contain [overflow-wrap:anywhere] bg-white rounded-overlay border border-slate-200 shadow-xl z-50`}
          style={{
            ...(panelWidth ? { width: panelWidth } : null),
            ...(maxHeight ? { maxHeight: maxHeight } : null),
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-slate-100 px-3 py-2">
            <p className="text-sm font-extrabold text-slate-800">{t("title")}</p>
            <div className="flex w-full flex-wrap items-center justify-between gap-x-2">
              {unreadCount > 0 && (
                <Button variant="unstyled"
                  onClick={markAllRead}
                  disabled={marking}
                  aria-busy={marking}
                  className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-control px-1 text-sm font-semibold text-indigo-700 hover:text-indigo-800"
                >
                  {marking ? <Loader2 aria-hidden className="h-4 w-4 shrink-0 animate-spin" /> : <CheckCheck aria-hidden className="h-4 w-4 shrink-0" />} {t("markAll")}
                </Button>
              )}
              {/* Telegram & notification settings (hash deep-link → tab) */}
              <a
                href="#notifications"
                onClick={() => setOpen(false)}
                className="inline-flex min-h-11 min-w-0 items-center gap-1 rounded-control px-1 text-sm font-semibold text-sky-700 hover:text-sky-800"
                title={t("settings")}
              >
                <Settings2 aria-hidden className="h-4 w-4 shrink-0" /> {t("settings")}
              </a>
            </div>
          </div>

          {failure && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-x-2 bg-rose-50 px-4 py-2 text-sm text-rose-800">
              {common("error")}
              <Button size="sm" variant="outline" onClick={() => void (failure === "load" ? load() : markAllRead())}>
                {common("sectionError.retry")}
              </Button>
            </div>
          )}
          {loading ? (
            <div role="status" className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> {t("loading")}
            </div>
          ) : failure === "load" ? null : items.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-500">{t("empty")}</p>
              <a href="#notifications" onClick={() => setOpen(false)} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-sky-700 hover:text-sky-800">
                {t("emptyTelegram")}
              </a>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {grouped.map((n) => (
                <div key={n.id} className={`px-4 py-3 ${n.isRead ? "" : "bg-indigo-50"}`}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-800">{n.title} {n.count>1&&<span className="ml-1 text-xs">×{n.count}</span>}</p>
                      <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">{n.body}</p>
                      <p className="text-sm text-slate-500 mt-1">
                        {new Date(n.createdAt).toLocaleString(locale)}
                      </p>
                    </div>
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-indigo-500 shrink-0 mt-1.5" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
