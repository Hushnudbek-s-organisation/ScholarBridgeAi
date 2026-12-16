"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

export type Layout = "bottom" | "sidebar";
const temporary = new Map<string, Layout>();
const changed = "sb:navigation-change";

function subscribe(notify: () => void) {
  window.addEventListener(changed, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(changed, notify);
    window.removeEventListener("storage", notify);
  };
}

const query = "(min-width: 1100px)";
function observeWidth(listener: () => void) {
  const media = matchMedia(query);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export function useShellNavigation(owner?: number | null) {
  const { layout, choose } = useNavigationLayout(owner);
  const wide = useSyncExternalStore(observeWidth, () => matchMedia(query).matches, () => false);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.sbNavigation = layout;
    if (layout !== "sidebar") return () => {delete root.dataset.sbNavigation};
    const header = document.querySelector("[data-sb-shell-header]");
    const measure = () => {
      if (header) root.style.setProperty("--sb-header-height", Math.ceil(header.getBoundingClientRect().height) + "px");
      const view = window.visualViewport;
      root.style.setProperty("--sb-keyboard-offset", (view ? Math.max(0, innerHeight - view.height - view.offsetTop) : 0) + "px");
    };
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    window.visualViewport?.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", measure);
      root.style.removeProperty("--sb-keyboard-offset");
      root.style.removeProperty("--sb-header-height");
      delete root.dataset.sbNavigation;
    };
  }, [layout]);
  return { pinned: layout === "sidebar" && wide, layout, choose, wide };
}

function read(key: string): Layout {
  const fallback = temporary.get(key);
  if (fallback) return fallback;
  try {
    if (localStorage.getItem(key) === "sidebar") return "sidebar";
  } catch { /* storage may be blocked in a webview */ }
  return "bottom";
}

export function useNavigationLayout(owner?: number | null) {
  const key = "sb:navigation:v1:" + owner;
  const layout = useSyncExternalStore(subscribe, () => owner ? read(key) : "bottom", () => "bottom" as const);
  function choose(value: Layout) {
    if (!owner) return;
    try {
      localStorage.setItem(key, value);
      temporary.delete(key);
    } catch {
      temporary.set(key, value);
    }
    window.dispatchEvent(new Event(changed));
  }
  return { layout, choose, sessionOnly: temporary.has(key) };
}
