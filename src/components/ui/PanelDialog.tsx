"use client";

import { useEffect, useId, useRef, type KeyboardEventHandler, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "./Button";
import { ErrorNote } from "./journey";

export function PanelDialog({
  title,
  fullscreen = false,
  busy = false,
  error,
  onClose,
  onKeyDown,
  children,
  className = "",
}: {
  title: string;
  busy?: boolean;
  fullscreen?: boolean;
  error?: string;
  className?: string;
  onClose: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
  children: ReactNode;
}) {
  const tc = useTranslations("common");
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    document.documentElement.classList.add("sb-dialog-open");
    return () => {
      if (dialog.open) dialog.close();
      if (!document.querySelector("dialog[data-panel][open]"))
        document.documentElement.classList.remove("sb-dialog-open");
    };
  }, []);
  const close = () => {
    // Close while the dialog is still mounted so the browser can restore focus.
    dialogRef.current?.close();
    onClose();
  };

  return (
    <dialog
      data-panel=""
      ref={dialogRef}
      aria-labelledby={id}
      onKeyDown={onKeyDown}
      onKeyDownCapture={(event) => {
        if (
          fullscreen &&
          event.key === "Escape" &&
          !busy &&
          event.target instanceof HTMLInputElement &&
          event.target.type === "search"
        ) {
          event.preventDefault();
          close();
        }
      }}
      data-fullscreen={fullscreen || undefined}
      className={
        fullscreen
          ? "sb-tool-window m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain border-0 bg-canvas p-0 text-slate-900 dark:text-slate-100"
          : `m-auto max-h-[90dvh] w-[calc(100%-1.5rem)] overflow-y-auto rounded-overlay border border-slate-200 bg-white p-4 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:p-6 ${className || "max-w-lg"}`
      }
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <header
        className={
          fullscreen
            ? "sticky top-0 z-[1100] flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-700 dark:bg-surface sm:px-6"
            : "mb-4 flex items-start justify-between gap-3"
        }
      >
        <h2 id={id} className="break-words text-lg font-bold">
          {title}
        </h2>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="min-h-11 min-w-11 shrink-0 gap-1.5"
          disabled={busy}
          onClick={close}
          aria-label={tc("close")}
        >
          <X aria-hidden size={19} />
          <span className="hidden sm:inline">{tc("close")}</span>
        </Button>
      </header>
      {error && (
        <div className="mb-3">
          <ErrorNote message={error} />
        </div>
      )}
      {fullscreen ? (
        <div className={className || "mx-auto w-full max-w-4xl p-4 pb-10 sm:p-6"}>{children}</div>
      ) : (
        children
      )}
    </dialog>
  );
}
