import React from "react";

/** Lightweight loading UI; do not pull every hub primitive into public routes. */
export function PanelSkeleton({
  rows = 3,
  className = "",
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div className={`space-y-3 ${className}`} aria-hidden="true">
      <div className="h-5 w-1/3 motion-safe:animate-pulse rounded-control bg-slate-200 dark:bg-slate-700" />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex h-20 w-full items-center gap-4 rounded-overlay border border-slate-200 bg-white px-4 motion-safe:animate-pulse dark:border-slate-700 dark:bg-surface">
          <div className="size-11 shrink-0 rounded-surface bg-slate-100 dark:bg-slate-800"/>
          <div className="flex-1 space-y-2"><div className="h-3 w-2/5 rounded-full bg-slate-200 dark:bg-slate-700"/><div className="h-2 w-4/5 rounded-full bg-slate-100 dark:bg-slate-800"/></div>
        </div>
      ))}
    </div>
  );
}
