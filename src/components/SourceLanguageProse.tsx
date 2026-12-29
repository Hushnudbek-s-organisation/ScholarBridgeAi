import { Languages } from "lucide-react";

import type { Locale } from "@/i18n/config";

/** The original stays readable if a complete translation is unavailable. */
interface SourceLanguageProseProps {
  text: string;
  showLabel: boolean;
  label: string;
  className?: string;
  textClassName?: string;
}

const DEFAULT_TEXT_CLASS =
  "whitespace-pre-line break-words text-sm leading-relaxed text-slate-700";

export function SourceLanguageProse({
  text,
  showLabel,
  label,
  className,
  textClassName = DEFAULT_TEXT_CLASS,
}: SourceLanguageProseProps) {
  if (!text || !text.trim()) return null;
  return (
    <div className={className}>
      {showLabel && (
        <p className="mb-1.5 inline-flex items-center gap-1 rounded-control bg-slate-100 px-1.5 py-0.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset">
          <Languages className="h-3 w-3 shrink-0" aria-hidden />
          <span>{label}</span>
        </p>
      )}
      <p className={textClassName} lang={showLabel ? "en" : undefined}>
        {text}
      </p>
    </div>
  );
}

const translationCopy = {
  en: { summary: "Automatic translation · Show original", note: "Check the original text before applying." },
  uz: { summary: "Avtomatik tarjima · Asl matnni ko‘rish", note: "Ariza topshirishdan oldin asl matnni tekshiring." },
  ru: { summary: "Автоматический перевод · Показать оригинал", note: "Перед подачей заявки сверьтесь с оригиналом." },
} as const;

const originalCopy = { en: "Show original", uz: "Asl matnni ko‘rish", ru: "Показать оригинал" } as const;
export function CatalogueOriginal({ locale, values, automatic = true }: {
  automatic?: boolean;
  locale: Locale;
  values: (string | null | undefined)[];
}) {
  const texts = [...new Set(values.filter((v): v is string => !!v?.trim()))];
  if (!texts.length) return null;
  return <details className="mt-3 rounded-surface border border-slate-200 px-3 py-1 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">
    <summary className="cursor-pointer py-2 font-medium text-blue-700 dark:text-blue-300">
      <Languages className="me-1.5 inline size-4" aria-hidden />
      {automatic ? translationCopy[locale].summary : originalCopy[locale]}
    </summary>
    <p className="mb-2 text-sm">{translationCopy[locale].note}</p>
    {texts.map((text, i) => <p className="mb-2 whitespace-pre-line break-words leading-relaxed" key={i} dir="auto">{text}</p>)}
  </details>;
}
