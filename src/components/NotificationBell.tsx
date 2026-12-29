"use client";

import { displayDate } from "@/i18n/displayDate";
import React, { useEffect, useState, useRef, useCallback, useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Bell, ChevronRight, Loader2, Settings2 } from "lucide-react";
import { scheduleWhenIdle } from "@/lib/idle";
import { followTaskReminder } from "@/lib/taskReminder";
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

// Notifications store both route fragments and the sweep's internal keys.
// Never treat database-provided text as an arbitrary navigation URL.
function destination(link: string | null) {
  if (!link) return null;
  if (/^#[a-z-]+(?:\/[a-z-]+)?$/.test(link)) return link;
  const routes: Record<string, string> = {
    "/scholarships": "#scholarships/browse", "/tasks": "#tasks/tasks",
    "/profile": "#profile", "/sop": "#materials/sop", "/payments": "#payments",
  };
  return link.startsWith("/") ? routes[link.split("?")[0]] ?? null : null;
}

export function NotificationBell(props: NotificationBellProps) {
  return <Inbox key={props.profileId} {...props} />;
}

function Inbox({ profileId, placement = "down" }: NotificationBellProps) {
  const locale = useLocale();
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const version = useRef(0);
  const badgeVersion = useRef(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [marked, setMarked] = useState(false);
  const [failure, setFailure] = useState<"read" | "load" | null>(null);
  const copy = locale === "uz"
    ? { read: "O‘qilgan deb belgilab bo‘lmadi.", load: "Bildirishnomalar yuklanmadi.", retry: "Qayta urinish" }
    : locale === "ru"
      ? { read: "Не удалось отметить как прочитанные.", load: "Не удалось загрузить уведомления.", retry: "Повторить" }
      : { read: "Couldn’t mark as read.", load: "Couldn’t load notifications.", retry: "Try again" };
  const t = useTranslations("bell");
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

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    const refresh = () => {
      const revision = version.current;
      const request = ++badgeVersion.current;
      void fetch(`/api/notifications?profileId=${profileId}&view=badge`, { signal: controller.signal })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (!controller.signal.aborted && badgeVersion.current === request && version.current === revision && Number.isInteger(data?.unread)) setUnreadCount(data.unread);
        }).catch(() => {});
    };
    const cancel = scheduleWhenIdle(() => {
      if (!version.current && !badgeVersion.current) refresh();
    }, 1200, 400);
    const changed = (event: Event) => {
      if ((event as CustomEvent).detail?.profileId === profileId) refresh();
    };
    const resume = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("scholarbridge:notifications-updated", changed);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancel(); controller.abort();
      window.removeEventListener("scholarbridge:notifications-updated", changed);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [profileId]);

  const close = useCallback(() => {
    version.current++;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (e.target instanceof Node && !ref.current?.contains(e.target)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") { close(); button.current?.focus(); }
    };
    window.addEventListener("resize", computePanel);
    window.addEventListener("hashchange", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", computePanel);
      window.removeEventListener("hashchange", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, computePanel, close]);

  async function openInbox() {
    if (!profileId) return;
    const current = ++version.current;
    computePanel();
    setOpen(true);
    setLoading(true);
    setFailure(null);
    try {
      const res = await fetch(`/api/notifications?profileId=${profileId}&limit=20&view=inbox`);
      if (!res.ok) throw new Error("inbox");
      const data = await res.json();
      if (!Array.isArray(data.notifications) || !Number.isInteger(data.unread)) throw new Error("inbox");
      if (!ref.current) return;
      if (version.current !== current) {
        // A quick dismissal may precede the first badge read.
        if (version.current === current + 1 && !badgeVersion.current) setUnreadCount(data.unread);
        return;
      }
      setItems(data.notifications);
      setMarked(false);
      setUnreadCount(data.unread);
      setLoading(false);
      if (!data.unread || !data.throughId) return;
      try {
        const saved = await fetch("/api/notifications", {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profileId, all: true, throughId: data.throughId }),
        });
        const result = await saved.json();
        if (!saved.ok || !result.success) throw new Error("read");
        // Drop the unread indicators without reordering links under the pointer.
        if (current === version.current || current + 1 === version.current) {
          // A background badge read started before this write may arrive later.
          badgeVersion.current++;
          setUnreadCount(result.unread ?? 0);
          setMarked(true);
        }
      } catch {
        if (current === version.current) setFailure("read");
      }
    } catch {
      if (version.current !== current) return;
      setFailure("load");
      setLoading(false);
    }
  }

  const groups=new Map<string,NotificationItem & {count:number}>();
  for(const n of open ? items : []){
   const key=JSON.stringify([n.type,n.title.trim(),n.body.trim(),n.link,n.createdAt.slice(0,10)]);
   const old=groups.get(key);
   if(old){old.count++;old.isRead=old.isRead&&n.isRead}
   else groups.set(key,{...n,count:1});
  }
  const priority=(n:NotificationItem)=>Number(!n.isRead)*2+Number(/urgent|deadline|security|payment|due/i.test(n.type));
  const grouped=[...groups.values()].sort((a,b)=>priority(b)-priority(a)||b.createdAt.localeCompare(a.createdAt));
  const dateFormat = open ? displayDate(locale,
    { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <div className="relative" ref={ref}>
      <Button variant="unstyled"
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => open ? close() : void openInbox()}
        className="relative grid min-h-11 min-w-11 place-items-center text-slate-600 hover:text-indigo-600 hover:bg-slate-100 rounded-control transition-colors"
        title={t("title")}
        aria-label={t("title")} data-scholly-help="notifications"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span data-notification-badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-0.5 rounded-full bg-rose-600 text-white text-xs font-bold flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </Button>

      {open && (
        <div
          id={panelId}
          data-notification-panel
          role="region"
          aria-label={t("title")}
          // Vertical: opens above the bell when it sits near the bottom of the
          // screen (desktop sidebar footer) and below it in a top header —
          // `computePanel` picks the direction with enough room and clamps the
          // height, so the panel is always fully on screen.
          // Horizontal: `left-0` / `right-0` chosen by `computePanel` from the
          // bell's viewport position, so the panel stays fully on screen.
          className={`absolute motion-safe:animate-[sb-inbox-in_160ms_ease-out] ${
            openUp ? "bottom-full mb-2" : "top-full mt-1"
          } ${anchor === "left" ? "left-0" : "right-0"} w-80 max-h-96 overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 dark:border-slate-700 rounded-overlay border border-slate-200 shadow-xl z-50`}
          style={{
            ...(panelWidth ? { width: panelWidth } : null),
            ...(maxHeight ? { maxHeight: maxHeight } : null),
          }}
        >
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-1 border-b border-slate-100 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{t("title")}</p>
            <div className="flex items-center gap-3">
              {/* Telegram & notification settings (hash deep-link → tab) */}
              <a
                href="#notifications"
                onClick={close}
                className="flex items-center gap-1 text-xs font-bold text-sky-600 hover:text-sky-800"
                title={t("settings")}
              >
                <Settings2 className="h-3 w-3" /> {t("settings")}
              </a>
            </div>
          </div>

          {failure && <div role="alert" className="px-4 py-2 text-sm text-rose-700 dark:text-rose-300">
            {copy[failure]} <Button variant="unstyled" type="button" className="min-h-10 font-semibold underline" onClick={() => void openInbox()}>{copy.retry}</Button>
          </div>}
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-6 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> {t("loading")}
            </div>
          ) : failure === "load" ? null : items.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm text-slate-500">{t("empty")}</p>
              <a href="#notifications" onClick={close} className="mt-2 inline-block text-xs font-bold text-sky-600 hover:text-sky-800">
                {t("emptyTelegram")}
              </a>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {grouped.map(n => {
                const href = destination(n.link);
                const content = <>
                  <div className="min-w-0 flex-1 break-words">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{n.title} {n.count > 1 && <span className="ml-1 text-xs">×{n.count}</span>}</p>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{n.body}</p>
                    <time dateTime={n.createdAt} className="mt-1 block text-xs tabular-nums text-slate-500 dark:text-slate-400">{dateFormat?.format(new Date(n.createdAt))}</time>
                  </div>
                  {!n.isRead && !marked && <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-indigo-500" />}
                  {href && <ChevronRight aria-hidden size={15} className="mt-1 shrink-0 text-slate-500" />}
                </>;
                const row = "flex items-start gap-2 px-4 py-3 motion-safe:transition-colors " + (n.isRead || marked ? "" : "bg-indigo-50 dark:bg-indigo-500/10");
                return href
                  ? <a key={n.id} className={row + " hover:bg-slate-100 dark:hover:bg-slate-800"} onClick={event => {
                      if (profileId && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) followTaskReminder(profileId, n.link);
                      close();
                    }} href={href}>{content}</a>
                  : <div className={row} key={n.id}>{content}</div>;
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
