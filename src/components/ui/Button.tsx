"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

export const BUTTON_VARIANTS = {
  primary:
    "sb-btn-primary border border-indigo-600 bg-indigo-600 text-white hover:border-indigo-700 hover:bg-indigo-700",
  accent:
    "bg-indigo-700 text-white hover:bg-indigo-800",
  secondary:
    "border border-indigo-200 bg-indigo-50 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25",
  success:
    "border border-emerald-700 bg-emerald-700 text-white shadow-sm hover:border-emerald-800 hover:bg-emerald-800",
  danger:
    "border border-rose-600 bg-rose-600 text-white shadow-sm hover:border-rose-700 hover:bg-rose-700",
  outline:
    "border border-slate-300 bg-white text-slate-700 shadow-xs hover:border-indigo-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800",
  ghost:
    "border border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100",
  /** Migrated/feature-specific artwork keeps its own layout and colour classes. */
  unstyled: "",
  /** Controls with their own focus and press styles retain the native treatment. */
  native: "",
} as const;

export const BUTTON_SIZES = {
  sm: "min-h-11 gap-1.5 rounded-control px-3 py-2 text-xs font-semibold sm:min-h-9",
  md: "min-h-11 gap-2 rounded-control px-4 py-2.5 text-sm font-semibold",
  lg: "min-h-12 gap-2 rounded-surface px-5 py-3 text-sm font-semibold",
  icon: "min-h-11 min-w-11 rounded-control p-2.5",
  unstyled: "",
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANTS;
export type ButtonSize = keyof typeof BUTTON_SIZES;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/**
 * The only native-button wrapper in the product.
 *
 * Feature code must use this component rather than creating another button
 * primitive. `unstyled` supplies the shared focus, press, disabled and touch
 * behavior from `.sb-button`. `native` keeps the browser and caller styles.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { children, className, variant = "primary", size, type = "button", ...props },
  ref,
) {
  const native = variant === "native";
  const resolvedSize = size ?? (native || variant === "unstyled" ? "unstyled" : "md");
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        !native && "sb-button touch-manipulation disabled:cursor-not-allowed disabled:opacity-60",
        resolvedSize !== "unstyled" && variant !== "unstyled" && !native && "inline-flex items-center justify-center",
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[resolvedSize],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});
