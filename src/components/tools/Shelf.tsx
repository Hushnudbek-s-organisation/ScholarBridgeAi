"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import {
  MapPinned,
  Calculator,
  FolderHeart,
  CalendarDays,
  BookOpen,
  Users,
  ScanText,
  Archive,
  ClipboardCheck,
  PenLine,
  FlaskConical,
  Timer,
  ChevronDown,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { tools, takeTool, type ToolId } from "@/lib/toolIndex";
import { startMap } from "./atlasData";
import { useText } from "./common";
const Schools = dynamic(() => import("./Schools"));
const Study = dynamic(() => import("./Study"));
const Files = dynamic(() => import("./Files"));
const Simulation = dynamic(() => import("./Simulation"));
const icons = {
  atlas: MapPinned,
  whatIf: FlaskConical,
  folders: FolderHeart,
  aid: Calculator,
  calendar: CalendarDays,
  vocab: BookOpen,
  simulator: Timer,
  duel: Users,
  scan: ScanText,
  pack: Archive,
  check: ClipboardCheck,
  writing: PenLine,
};
export function Shelf({
  route,
  profileId,
  profile,
  quiet = false,
  savedIds,
}: {
  profile?: import("./common").Props["profile"];
  route: string;
  profileId: number;
  quiet?: boolean;
  savedIds?:Set<number>;
}) {
  const t = useText(),
    [id, open] = useState<ToolId>();
  useEffect(() => {
    function show() {
      const tool = takeTool(route);
      if (tool === "atlas") startMap(true);
      if (tool) open(tool);
    }
    window.addEventListener("sb-tool", show);
    const frame = requestAnimationFrame(show);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("sb-tool", show);
    };
  }, [route]);
  const list = tools.filter((tool) => tool[1] === route),
    tool = list.find((item) => item[0] === id);
  const View =
    id === "simulator"
      ? Simulation
      : route.startsWith("study-")
        ? Study
        : route.startsWith("materials") || id === "check"
          ? Files
          : Schools;
  const explorer = route === "universities/search";
  const buttons = list.map(([key, , uz, en, ru]) => {
    const Icon = icons[key];
    return (
      <Button
        key={key}
        variant={explorer ? "unstyled" : "outline"}
        className={explorer ? "sb-discover-tool" : undefined}
        aria-haspopup="dialog"
        data-tool={key}
        data-scholly-help={
          key === "simulator"
            ? "exam"
            : key === "scan" || key === "pack"
              ? "documents"
              : key === "whatIf"
                ? "fit"
                : key === "aid"
                  ? "fees"
                  : undefined
        }
        size={explorer ? "unstyled" : "sm"}
        onClick={() => {
          if (key === "atlas") startMap(true);
          open(key);
        }}
      >
        {explorer ? (
          <>
            <span className="grid size-10 shrink-0 place-items-center rounded-surface">
              <Icon size={21} aria-hidden />
            </span>
            <span className="min-w-0 flex-1 break-words">{t(uz, en, ru)}</span>
            <ArrowUpRight className="shrink-0" size={17} aria-hidden />
          </>
        ) : (
          <>
            <Icon size={16} />
            {t(uz, en, ru)}
          </>
        )}
      </Button>
    );
  });
  return (
    <>
      <div data-guide={route} hidden={quiet}>
        {!quiet &&
          (list.length > 3 ? (
            <details className="group rounded-surface border border-slate-200 px-4 py-3 dark:border-slate-700">
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                <BookOpen size={17} />
                {t(
                  "Imtihon, lug‘at va mashq vositalari",
                  "Exam, vocabulary & practice tools",
                  "Экзамены, словарь и тренировки",
                )}
                <ChevronDown className="ms-auto group-open:rotate-180" size={16} />
              </summary>
              <div className="mt-3 flex flex-wrap gap-2">{buttons}</div>
            </details>
          ) : (
            <div className={explorer ? "grid gap-2 md:grid-cols-3" : "flex flex-wrap gap-2"}>{buttons}</div>
          ))}
      </div>
      {tool && id && (
        <PanelDialog
          fullscreen
          title={t(tool[2], tool[3], tool[4])}
          onClose={() => open(undefined)}
          className={id === "atlas" ? "flex min-h-0 flex-1 flex-col" : undefined}
        >
          <div className={id === "atlas" ? "flex min-h-0 flex-1 flex-col text-sm" : "space-y-4 text-sm"}>
            <View
              profile={profile}
              savedIds={savedIds}
              key={id + profileId}
              id={id}
              profileId={profileId}
              openSchool={(school) => {
                open(undefined);
                window.dispatchEvent(new CustomEvent("sb-atlas-school", { detail: school }));
              }}
            />
          </div>
        </PanelDialog>
      )}
    </>
  );
}
