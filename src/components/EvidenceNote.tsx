"use client";

/**
 * §4/§5 — one shared, honest renderer for a typed `evidence` envelope field.
 *
 * Every surface uses the SAME envelope from `legacyEvidence()` / `presentFact()`.
 * This component never upgrades trust: only `official_minimum` may say
 * "minimum", a `recommended` score is never a cutoff, an unknown is never 0,
 * and a missing metadata object still produces a visible "no field-level
 * evidence" note instead of silently disappearing.
 *
 * The long explanation lives in a native <details>/<summary> pair: keyboard
 * and touch can open it, it is not hover-only, and it does not add a big badge
 * next to every number.
 */
import { useLocale,useTranslations } from "next-intl";
import { evidenceText } from "@/i18n/evidenceText";
import { ExternalLink, ShieldCheck, ShieldAlert, Info } from "lucide-react";
import type { PresentedFact } from "@/lib/factPresentation";

/** Only http(s) links are rendered — a DB value must never become javascript:. */
function safeHttpUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch { return null; }
}

/**
 * Static `t()` calls on purpose: scripts/check-i18n.mjs can only verify
 * literal keys, so a computed translation key would let a missing translation
 * ship unnoticed in one of EN/UZ/RU.
 */
function displayLabel(displayAs: PresentedFact["displayAs"], t: (key: string) => string): string {
  switch (displayAs) {
    case "official_minimum": return t("officialMinimum");
    case "recommended": return t("recommended");
    case "unverified_value": return t("legacyUnknown");
    case "observed_value": return t("observed");
    case "estimate": return t("estimate");
    case "computed": return t("computed");
    case "unknown": return t("unknown");
    default: return t("unknown");
  }
}

export interface EvidenceNoteProps {
  fact?: PresentedFact | null;
  /** Human name of the number ("TOEFL minimum", "Monthly stipend"). Falls back
   *  to the envelope label. Keeps number / name / source / note consistent. */
  label?: string;
  /** Compact: inline note is folded into <details>; full: also shows it. */
  compact?: boolean;
  /** Results lists already show the absence of a published score in the row. */
  summarizeMissing?: boolean;
}

export function EvidenceNote({ fact, label, compact = false, summarizeMissing = false }: EvidenceNoteProps) {
  const t = useTranslations("evidence");
  const locale=useLocale();
  // A fact with NO metadata is still an honest, visible state. A caller may
  // know a raw number but have no envelope; we never hide that gap.
  const url = safeHttpUrl(fact?.sourceUrl ?? null);
  const official = fact?.displayAs === "official_minimum";
  const name = label ?? evidenceText(fact?.label ?? t("unnamedValue"), locale);
  const policyLabel=fact?.trust==="official_verified"&&fact.verificationStatus==="verified"
    ?fact.valueType==="not_published"?t("notPublishedConfirmed"):fact.valueType==="not_applicable"?t("notApplicableConfirmed"):fact.valueType==="official_requirement"&&typeof fact.value==="string"?t("officialCriteria"):null
    :null;
  const sourcedObservation = fact?.trust === "observed" && fact.verificationStatus === "verified" && Boolean(url);
  const confirmed = official || Boolean(policyLabel) || sourcedObservation;
  const publishedPolicy = policyLabel && typeof fact?.value === "string" ? fact.value : null;
  const note = publishedPolicy || evidenceText(fact?.note?.trim() ?? "", locale)
    || (fact ? t("noMetadata") : t("noMetadataAtAll"));

  // Keep the missing source visible. Only fold the repeated explanation
  // when no figure, policy, source or date could be hidden by the summary.
  if (summarizeMissing && !confirmed && !url && fact?.value == null &&
    !fact?.admissionCycle && !fact?.verifiedAt && (!fact || fact.displayAs === "unknown")) {
    return (
      <details data-testid="evidence-note" data-evidence-trust={fact?.trust ?? "metadata_missing"}
        data-evidence-display="unknown" data-evidence-source="none">
        <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 rounded-control font-medium text-amber-700">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{name} · {t("noSource")}</span>
          <Info className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden />
        </summary>
        <p className="mb-2 text-slate-600">{t("unknown")}. {note}</p>
      </details>
    );
  }

  return (
    <span
      data-testid="evidence-note"
      data-evidence-trust={fact?.trust ?? "metadata_missing"}
      data-evidence-display={fact?.displayAs ?? "unknown"}
      data-evidence-source={url ? "official_link" : "none"}
      className={`mt-1 block min-w-0 text-xs leading-tight ${official ? "text-emerald-700 dark:text-emerald-400" : confirmed ? "text-slate-600 dark:text-slate-300" : "text-amber-700"}`}
    >
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        {confirmed
          ? <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
          : <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden />}
        <span className="min-w-0 break-words font-semibold">{name}</span>
        <span aria-hidden>·</span>
        <span className="min-w-0 break-words">{policyLabel??displayLabel(fact?.displayAs ?? "unknown", t)}</span>
        {fact?.admissionCycle && (
          <span className="text-slate-500">· {t("cycle")}: {fact.admissionCycle}</span>
        )}
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 font-semibold underline decoration-dotted underline-offset-2 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
          >
            {t("source")} <ExternalLink className="h-2.5 w-2.5" aria-hidden />
          </a>
        ) : (
          <span className="text-slate-500">· {t("noSource")}</span>
        )}
      </span>

      {/* Always present, even in compact mode: a missing envelope must not
          silently drop its caveat. `compact` only decides whether it starts open. */}
      <details open={!compact} className="group mt-0.5 min-w-0 text-slate-500">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-control font-semibold text-slate-600 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700 [&::-webkit-details-marker]:hidden">
            <Info className="h-2.5 w-2.5" aria-hidden /> {t("details")}
          </summary>
          {fact?.verifiedAt&&Number.isFinite(Date.parse(fact.verifiedAt))&&<span className="mt-1 block font-semibold">{locale==="uz"?"Tekshirilgan":locale==="ru"?"Проверено":"Checked"} · <time dateTime={fact.verifiedAt}>{fact.verifiedAt.slice(0,10)}</time></span>}
          <span className="mt-0.5 block max-w-prose break-words">{note}</span>
        </details>
    </span>
  );
}
