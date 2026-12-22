"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent,
} from "react";
import { House, LayoutGrid, X } from "lucide-react";
import { createPortal } from "react-dom";
import { Button } from "./ui/Button";
import "./dock.css";

export interface DockGroup {
  id: string;
  label: string;
  shortLabel?: string;
  icon: ReactNode;
  active: boolean;
  count?: number;
  content: ReactNode;
}
const focusable = 'a[href],button:not([disabled]),[tabindex="0"]';

// Bounding boxes include CSS zoom, fixed offsets inside the page do not.
function pageScale() {
  return parseFloat(getComputedStyle(document.body).zoom) || 1;
}

const narrowDock = "(max-width: 799px)";
function watchDockWidth(notify: () => void) {
  const media = window.matchMedia(narrowDock);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export function useNarrowDock() {
  return useSyncExternalStore(watchDockWidth, () => window.matchMedia(narrowDock).matches, () => false);
}

// Animate just the artwork. The targets and the popover anchor never move.
// Cache a single batch of measurements per pass across the dock. There are
// no React updates or geometry reads on subsequent pointer frames.
function followDockPointer(dock: HTMLElement) {
  const motion = matchMedia("(any-hover: hover) and (prefers-reduced-motion: no-preference)");
  let icons: { button: HTMLElement; center: number; radius: number; lift: number }[] = [];
  let frame = 0;
  let x = 0;
  const reset = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    for (const icon of icons) icon.button.style.removeProperty("--sb-proximity");
    icons = [];
  };
  const draw = () => {
    frame = 0;
    if (!icons.length) {
      icons = Array.from(dock.querySelectorAll<HTMLElement>(".sb-dock-trigger, .sb-dock-switch"), button => {
        const { left, width } = button.getBoundingClientRect();
        return { button, center: left + width / 2, radius: Math.max(70, width * 1.5), lift: 0 };
      });
    }
    for (const icon of icons) {
      const distance = Math.min(1, Math.abs(x - icon.center) / icon.radius);
      const lift = Math.round(50 * (1 + Math.cos(Math.PI * distance)));
      if (lift === icon.lift) continue;
      icon.lift = lift;
      icon.button.style.setProperty("--sb-proximity", String(lift / 100));
    }
  };
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || !motion.matches || document.documentElement.hasAttribute("data-sb-still")) {
      if (icons.length || frame) reset();
      return;
    }
    x = event.clientX;
    if (!frame) frame = requestAnimationFrame(draw);
  };
  dock.addEventListener("pointermove", move, { passive: true });
  dock.addEventListener("pointerleave", reset);
  dock.addEventListener("pointercancel", reset);
  window.addEventListener("blur", reset);
  motion.addEventListener("change", reset);
  return {
    reset,
    destroy() {
      reset();
      dock.removeEventListener("pointermove", move);
      dock.removeEventListener("pointerleave", reset);
      dock.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
      motion.removeEventListener("change", reset);
    },
  };
}

/** Anchored disclosure navigation (not a menu). Bridge portal focus into dock order. */
export function GroupedDock({
  narrow,
  sidebarSwitch,
  closeLabel,
  groups,
  dashboardLabel,
  dashboardShortLabel,
  dashboardActive,
  onDashboard,
  moreLabel,
  directoryLink,
  moreTitle,
}: {
  narrow: boolean;
  closeLabel: string;
  sidebarSwitch?: ReactNode;
  groups: DockGroup[];
  dashboardLabel: string;
  dashboardShortLabel?: string;
  dashboardActive: boolean;
  onDashboard: () => void;
  moreLabel: string;
  directoryLink: ReactNode;
  moreTitle: string;
}) {
  const essentials = groups.filter(({id}) => id === "explore" || id === "plan");
  const overflow = groups.filter(group => !essentials.includes(group));
  const visibleGroups: DockGroup[] = narrow ? [...essentials, {
    id: "more",
    label: moreTitle,
    shortLabel: moreLabel,
    icon: <LayoutGrid aria-hidden className="h-5 w-5" />,
    active: !dashboardActive && !essentials.some(group => group.active),
    content: <>
      {overflow.map(group => <section key={group.id} data-sb-group={group.id}>
        <h3>{group.label}</h3>
        {group.content}
      </section>)}
      {directoryLink}
    </>,
  }] : groups;
  const [open, setOpen] = useState<string | null>(null);
  const [box, setBox] = useState({
    left: 0,
    bottom: 100,
    width: 340,
    maxHeight: 500,
    "--sb-dock-pivot": "50%",
  });
  const nav = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const focusOnOpen = useRef(false);

  // Keep a mouse preview alive when crossing the gap into the portalled panel.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const preview = useRef(false);
  const cancelTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);


  const close = useCallback((restore = false) => {
    cancelTimer();
    preview.current = false;
    focusOnOpen.current = false;
    const trigger = open ? triggers.current.get(open) : null;
    setOpen(null);
    if (restore) trigger?.focus();
  }, [open, cancelTimer]);

  function leave(pointerType: string) {
    if (pointerType !== "mouse") return;
    cancelTimer();
    if (preview.current) timer.current = setTimeout(() => {
      if (!preview.current || panel.current?.matches(":hover") ||
          panel.current?.contains(document.activeElement)) return;
      close();
    }, 230);
  }
  function panelItems() {
    return Array.from(
      panel.current?.querySelectorAll<HTMLElement>(focusable) ?? [],
    ).filter((el) => el.getClientRects().length);
  }
  function triggerKey(event: KeyboardEvent<HTMLButtonElement>, id: string) {
    cancelTimer();
    preview.current = false;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (open === id) panelItems()[0]?.focus();
      else {
        focusOnOpen.current = true;
        setOpen(id);
      }
    } else if (
      event.key === "Tab" &&
      !event.shiftKey &&
      open === id &&
      panelItems().length
    ) {
      event.preventDefault();
      panelItems()[0].focus();
    }
  }

  useLayoutEffect(() => {
    const root = document.documentElement;
    const element = nav.current;
    const header = document.querySelector("[data-sb-shell-header]");
    const viewport = window.visualViewport;
    if (!element) return;
    const magnification = followDockPointer(element);
    let frame = 0;
    const keyboardInset = () => viewport
      ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
    const positionKeyboard = () => {
      const inset = keyboardInset();
      root.style.setProperty("--sb-keyboard-offset", inset ? `${inset / pageScale()}px` : "0px");
    };
    const measure = () => {
      // Read the complete geometry before changing any inherited properties.
      // Interleaving these reads and writes forces layout across the whole app.
      const scale = pageScale();
      const headerBox = header?.getBoundingClientRect();
      const dockBox = element.getBoundingClientRect();
      const sideSpace = Math.floor((root.clientWidth - dockBox.right) / scale);
      const offset = keyboardInset() / scale;

      magnification.reset();
      if (headerBox) root.style.setProperty("--sb-header-height", `${Math.ceil(headerBox.height / scale)}px`);
      root.style.setProperty("--sb-dock-height", `${Math.ceil(dockBox.height / scale)}px`);
      root.style.setProperty("--sb-keyboard-offset", `${offset}px`);
      root.style.setProperty("--scholly-docked-right", `max(var(--scholly-edge), calc(${sideSpace}px - var(--scholly-slot)))`);
      // Keep even the largest companion clear of the dock at custom zoom levels.
      root.toggleAttribute("data-wide-dock-margin", sideSpace >= 176);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // The first notification runs after layout and before paint. Reuse it
    // instead of forcing an extra layout during React's initial commit.
    const observer = new ResizeObserver(measure);
    const positionObserver = new MutationObserver(schedule);
    positionObserver.observe(root, { attributes: true, attributeFilter: ["data-scholly-docked"] });
    observer.observe(element);
    if (header) observer.observe(header);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", positionKeyboard);
    viewport?.addEventListener("scroll", positionKeyboard);
    return ()=>{
      magnification.destroy();
      observer.disconnect();
      positionObserver.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      root.style.removeProperty("--scholly-docked-right");
      root.removeAttribute("data-wide-dock-margin");
      viewport?.removeEventListener("resize", positionKeyboard);
      viewport?.removeEventListener("scroll", positionKeyboard);
      root.style.removeProperty("--sb-dock-height");
      root.style.removeProperty("--sb-header-height");
      root.style.removeProperty("--sb-keyboard-offset");
    };
  },[]);

  useLayoutEffect(() => {
    if (!open) return;
    function update() {
      const trigger = triggers.current.get(open!);
      if (!trigger?.offsetWidth) {
        close();
        return;
      }
      const rect = trigger.getBoundingClientRect();
      const viewport=window.visualViewport;
      const scale = pageScale();
      const leftEdge = (viewport?.offsetLeft ?? 0) / scale;
      const viewportWidth = (viewport?.width ?? innerWidth) / scale;
      const width = Math.min(345, viewportWidth - 24);
      const bottom = (innerHeight - rect.top) / scale + 10;
      const center = (rect.left + rect.width / 2) / scale;
      const left = Math.max(leftEdge + 12, Math.min(leftEdge + viewportWidth - width - 12, center - width / 2));
      setBox({
        left,
        "--sb-dock-pivot": `${center - left}px`,
        bottom,
        width,
        maxHeight: Math.max(44, (rect.top - (viewport?.offsetTop??0)) / scale - 24),
      });
    }
    update();
    const observer = new ResizeObserver(update);
    if (nav.current) observer.observe(nav.current);
    if (focusOnOpen.current) {
      panelItems()[0]?.focus();
      focusOnOpen.current = false;
    }
    window.visualViewport?.addEventListener("resize",update);
    window.visualViewport?.addEventListener("scroll",update);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize",update);
      window.visualViewport?.removeEventListener("scroll",update);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
    };
  }, [open, narrow, close]);

  // Also cancel a pending hover when Escape, blur or an outside press
  // happens before the panel mounts. Hover never takes keyboard focus.
  useEffect(() => {
    const outside = (event: PointerEvent | FocusEvent) => {
      if (!open && timer.current === null) return;
      const target = event.target as Node;
      if (panel.current?.contains(target)) return;
      if (nav.current?.contains(target) && (event.type === "pointerdown" ||
          !open || triggers.current.get(open)?.contains(target))) return;
      close();
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape" || (!open && timer.current === null)) return;
      if (open) event.preventDefault();
      close(!preview.current);
    };
    const blur = () => {
      cancelTimer();
      if (preview.current) close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    document.addEventListener("focusin", outside);
    window.addEventListener("blur", blur);
    return () => {
      cancelTimer();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("blur", blur);
    };
  }, [open, close, cancelTimer]);

  const current = visibleGroups.find((group) => group.id === open);
  const selected = current ?? (!dashboardActive ? visibleGroups.find(group => group.active) : undefined);
  const slot = selected ? visibleGroups.indexOf(selected) + 1 : dashboardActive ? 0 : -1;
  return (
    <>
      <nav
        ref={nav}
        data-testid="grouped-dock"
        data-scholly-help="dock"
        aria-label={dashboardLabel}
        className="sb-grouped-dock print:hidden"
      >
        {sidebarSwitch}
        <div className="sb-dock-rail" data-selected={slot >= 0 || undefined}
          style={{ "--sb-slots": visibleGroups.length + 1, "--sb-slot": Math.max(0,slot) } as CSSProperties}>
          <a
            href="#dashboard"
            onClick={(event) => {
              event.preventDefault();
              close();
              onDashboard();
            }}
            aria-label={dashboardLabel}
            aria-current={dashboardActive ? "page" : undefined}
            data-scholly-help="dashboard"
            className="sb-dock-trigger"
          >
            <House aria-hidden className="h-5 w-5"/>
            <span>{dashboardShortLabel??dashboardLabel}</span>
          </a>
          {visibleGroups.map((group) => (
            <Button
              key={group.id}
              ref={(element) => {
                if (element) triggers.current.set(group.id, element);
                else triggers.current.delete(group.id);
              }}
              variant="unstyled"
              aria-label={group.label}
              aria-expanded={open === group.id}
              aria-controls={`dock-panel-${group.id}`}
              data-scholly-help="dock"
              data-active={group.active || undefined}
              onKeyDown={(event) => triggerKey(event, group.id)}
              onPointerEnter={event => {
                if (event.pointerType !== "mouse" || event.buttons) return;
                cancelTimer();
                if (open === group.id || panel.current?.contains(document.activeElement)) return;
                const trigger = event.currentTarget;
                timer.current = setTimeout(() => {
                  timer.current = null;
                  if (!trigger.isConnected || !trigger.offsetWidth || !trigger.matches(":hover") ||
                      document.querySelector("dialog[open], [aria-modal=true]")) return;
                  preview.current = true;
                  setOpen(group.id);
                }, 85);
              }}
              onPointerLeave={event => leave(event.pointerType)}
              onPointerDown={cancelTimer}
              onClick={() => {
                cancelTimer();
                const dismiss = open === group.id && !preview.current;
                preview.current = false;
                setOpen(dismiss ? null : group.id);
              }}
              className="sb-dock-trigger"
            >
              {group.icon}
              <span>{group.shortLabel??group.label}</span>
              {group.count !== undefined && <span aria-hidden className="sb-dock-count tabular-nums">
                {group.count}
              </span>}
            </Button>
          ))}
        </div>
      </nav>
      {current &&
        createPortal(
          <div
            id={`dock-panel-${current.id}`}
            ref={panel}
            onPointerEnter={cancelTimer}
            onPointerLeave={event => leave(event.pointerType)}
            onFocus={() => { cancelTimer(); preview.current = false; }}
            role="region"
            aria-label={current.label}
            style={{ position: "fixed", ...box }}
            className="sb-dock-anchor print:hidden"
            onKeyDown={(event) => {
              if (event.key !== "Tab") return;
              const items = panelItems();
              if (event.shiftKey && document.activeElement === items[0]) {
                event.preventDefault();
                triggers.current.get(current.id)?.focus();
              } else if (
                !event.shiftKey &&
                document.activeElement === items.at(-1)
              ) {
                const navItems = Array.from(
                  nav.current?.querySelectorAll<HTMLElement>(focusable) ?? [],
                ).filter((el) => el.getClientRects().length);
                const index = navItems.indexOf(
                  triggers.current.get(current.id)!,
                );
                if (navItems[index + 1]) {
                  event.preventDefault();
                  close();
                  navItems[index + 1].focus();
                } else {
                  // Let the browser leave the final portal item normally.
                  // Returning to its trigger would create an endless Tab loop.
                  close();
                }
              }
            }}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("button,a")) close();
            }}
          >
            <div key={current.id} className="sb-dock-popover">
              <h2>{current.label}</h2>
              <div className="sb-dock-links">{current.content}</div>
              <Button variant="unstyled" aria-label={closeLabel} className="absolute right-2 top-1 grid size-11 place-items-center rounded-control" onClick={() => close(true)}><X size={18} aria-hidden /></Button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
