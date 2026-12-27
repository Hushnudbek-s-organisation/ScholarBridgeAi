import type { Locale } from "@/i18n/config";
export function mountFlightLanding(
  root: HTMLElement,
  initialLocale: Locale,
  authLabels: Record<Locale, { menu: string; signIn: string }>,
  onMotionChange: (paused: boolean) => void,
): { setLanguage: (locale: Locale) => void; dispose: () => void };
