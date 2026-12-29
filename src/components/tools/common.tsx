"use client";
import { useLocale } from "next-intl";
import { useState, useEffect } from "react";
import { local, type ToolId } from "@/lib/toolIndex";
export type Props = {
  profile?: {
    name?: string | null;
    targetMajor?: string | null;
    gpa?: number | null;
    ieltsScore?: number | null;
    satScore?: number | null;
  };
  savedIds?:Set<number>;
  id: ToolId;
  profileId: number;
  openSchool: (id: number) => void;
};
export const field = "sb-field w-full min-w-0 rounded-control border px-3 py-2 text-sm";
export const card =
  "rounded-surface border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-surface space-y-3 text-sm";
export const grid = "grid gap-3 sm:grid-cols-2";
export function useText() {
  const lang = useLocale();
  return (uz: string, en: string, ru: string) => local(lang, uz, en, ru);
}
// Keep the stored test identifiers and the exam questions in their original
// language. Section names are shared by the timer, results and calendar.
const sections = {
  Listening: ["Tinglab tushunish", "Аудирование"],
  Reading: ["O‘qish", "Чтение"],
  Writing: ["Yozish", "Письмо"],
  Speaking: ["Gapirish", "Говорение"],
  "Reading & Writing": ["O‘qish va yozish", "Чтение и письмо"],
  Math: ["Matematika", "Математика"],
  Break: ["Tanaffus", "Перерыв"],
} as const;

export function examSection(name: string, text: ReturnType<typeof useText>) {
  const stem = name.replace(/ [12]$/, "");
  if (!Object.hasOwn(sections, stem)) return name;
  const [uz, ru] = sections[stem as keyof typeof sections];
  return text(uz, stem, ru) + name.slice(stem.length);
}

export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export function storeValue(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function useSaved<T>(key: string, initial: T) {
  const [value, set] = useState(() => read(key, initial));
  const [error, fail] = useState(false);
  function save(next: T) {
    set(next);
    fail(!storeValue(key, next));
  }
  return [value, save, error] as const;
}
export async function request<T>(url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    signal,
    cache: "no-store",
    ...(body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!res.ok) throw new Error("Request failed");
  return res.json();
}
export function useData<T>(url: string) {
  const [result, set] = useState<{url:string; data:T | null}>();
  useEffect(() => {
    if (!url) return;
    const c = new AbortController();
    let failed = false;
    function load() {
      failed = false;
      request<T>(url, undefined, c.signal)
        .then((data) => {
          if (!c.signal.aborted) set({url,data});
        })
        .catch(() => {
          if (c.signal.aborted) return;
          failed = true;
          set({url,data:null});
        });
    }
    // Retry failed reads only. Never replay a submission on reconnect.
    const recover = () => { if (failed) load(); };
    window.addEventListener("online", recover);
    load();
    return () => {
      c.abort();
      window.removeEventListener("online", recover);
    };
  }, [url]);
  return result?.url === url ? result.data : undefined;
}
export function download(name: string, blob: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}
export function Status({ failed }: { failed: boolean }) {
  const t = useText();
  return (
    <p role="status">
      {failed
        ? t(
            "Yuklanmadi. Qayta ochib ko‘ring.",
            "Could not load. Reopen to retry.",
            "Не удалось загрузить. Откройте снова.",
          )
        : t("Yuklanmoqda…", "Loading…", "Загрузка…")}
    </p>
  );
}
