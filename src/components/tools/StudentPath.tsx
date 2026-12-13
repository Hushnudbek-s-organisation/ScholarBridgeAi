"use client";
import { Button } from "../ui/Button";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronRight, Compass, Minimize2, Maximize2 } from "lucide-react";
import type { StudentProfile } from "../Navbar";
import { studentTools, forSection, type StudentTool } from "@/lib/studentTools";
import { PanelDialog } from "../ui/PanelDialog";
import { useText } from "./common";
const Desk = dynamic(() => import("./StudentDesk"), {
  loading: () => (
    <div role="status" className="h-40 animate-pulse rounded-surface bg-well" />
  ),
});
export function StudentPath({
  profile,
  section,
  pane,
  saved,
  navigate,
  hidden,
}: {
  profile: StudentProfile;
  section: string;
  pane: string | null;
  saved: number;
  navigate: (dest: string) => void;
  hidden: string[];
}) {
  const t = useText(),
    [open, set] = useState<StudentTool>(),
    [focus, only] = useState(false),
    [offline, network] = useState(false);
  const home = section === "dashboard",
    current = pane === "essays" ? "story" : (forSection[section] ?? "strategy");
  const goal = home
    ? profile.budgetAnnualUsd == null || (profile.needScholarship && !saved)
      ? "cost"
      : "strategy"
    : current;
  const tool = studentTools.find((item) => item[0] === (open ?? goal))!;
  useEffect(() => {
    const start = (event: Event) => {
      const id = (event as CustomEvent).detail;
      if (studentTools.some((x) => x[0] === id)) set(id);
    };
    const status = () => network(!navigator.onLine);
    status();
    window.addEventListener("sb-student", start);
    window.addEventListener("offline", status);
    window.addEventListener("online", status);
    return () => {
      window.removeEventListener("sb-student", start);
      window.removeEventListener("offline", status);
      window.removeEventListener("online", status);
    };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-sb-focus-mode", focus);
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        only(false);
    };
    window.addEventListener("keydown", esc);
    return () => {
      root.removeAttribute("data-sb-focus-mode");
      window.removeEventListener("keydown", esc);
    };
  }, [focus]);
  const study = [
    "materials",
    "study-plan",
    "applications",
    "tasks",
    "visa",
    "guidance",
    "study-map",
  ].includes(section);
  return (
    <>
      {offline && (
        <p
          role="status"
          className="rounded-control bg-amber-100 p-2 text-sm text-amber-950"
        >
          {t(
            "Internet uzildi. Yuborishdan oldin ulanishni kuting.",
            "Offline. Wait for reconnection before submitting.",
            "Нет сети. Дождитесь подключения перед отправкой.",
          )}
        </p>
      )}
      {(home || study || focus) && (
        <div
          className="mb-2 flex items-center justify-between gap-2 text-sm print:hidden"
          data-path-tools=""
        >
          <Button
            variant="unstyled"
            className="inline-flex min-h-10 items-center gap-2 rounded-control px-2 font-semibold text-indigo-700 hover:bg-indigo-50 dark:text-indigo-200 dark:hover:bg-indigo-950"
            type="button"
            onClick={() => set(goal)}
          >
            <Compass size={18} />
            {home
              ? t(
                  "Nimadan boshlayman?",
                  "Where should I start?",
                  "С чего начать?",
                )
              : t(tool[1], tool[2], tool[3])}
            <ChevronRight size={14} />
          </Button>
          {(study || focus) && (
            <Button
              variant="unstyled"
              className="inline-flex min-h-10 items-center gap-2 px-2"
              type="button"
              aria-pressed={focus}
              onClick={() => only(!focus)}
            >
              {focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              {focus
                ? t("Chiqish", "Exit focus", "Выйти")
                : t("Diqqat", "Focus", "Фокус")}
            </Button>
          )}
        </div>
      )}
      {open && (
        <PanelDialog
          title={t(tool[1], tool[2], tool[3])}
          onClose={() => set(undefined)}
        >
          <Desk
            profile={profile}
            hidden={hidden}
            saved={saved}
            tool={open}
            choose={set}
            go={(id) => {
              set(undefined);
              navigate(id);
            }}
          />
        </PanelDialog>
      )}
    </>
  );
}
