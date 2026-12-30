"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { spokenWords } from "@/lib/spokenWords";
import { WritingTools, readDraft } from "./WritingTools";
import { useLocale, useTranslations } from "next-intl";
import { local } from "@/lib/toolIndex";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Loader2,
  MessageSquare,
  PenLine,
  Save,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { StudentProfile } from "./Navbar";
import { AppNote } from "@/components/AppNote";
import { SampleExemplarBar } from "@/components/samples/SampleExemplarBar";
import type { EssaySample } from "@/lib/samples/exemplars";
import { isUnmodifiedSample } from "@/lib/samples/text";
import { EssayHighlightField } from "./EssayHighlightField";
import { Button } from "@/components/ui/Button";
import { ProgressFill } from "@/components/ui/ProgressBar";
import { announceSchollyPointsChanged } from "@/lib/scholly-points-client";

/**
 * Advanced Essay AI (#8) — the rubric and version-history half.
 *
 * Scores come from the deterministic rubric in src/lib/essay.ts, computed
 * server-side on save. Two readers get the same number, and a student who
 * rewrites a paragraph can see exactly which sub-score moved and why.
 */

interface Scores {
  hook: number;
  structure: number;
  flow: number;
  specificity: number;
  language: number;
  agency: number;
  fit: number;
  total: number;
}

interface Issue {
  code: string;
  message: string;
  severity: "blocker" | "warning" | "info";
  excerpt?: string;
  params?: Record<string, string | number>;
}

interface Feedback {
  scores: Scores;
  wordCount: number;
  issues: Issue[];
  cliches: { phrase: string; count: number }[];
  flowAnalysis: { linkedParagraphs: number; paragraphTransitions: number; transitionExamples: string[]; stageSequence: string[]; backwardJumps: number };
  actionVerbs: {
    activeCount: number;
    weakCount: number;
    ratioPct: number | null;
    activeExcerpts: { verb: string; excerpt: string }[];
    weakExcerpts: { phrase: string; excerpt: string }[];
  };
  promptCoverage: { source: "custom_prompt" | "essay_type"; covered: string[]; missing: string[]; questions: string[] };
  readingTimeSec: number;
}

interface AdvisoryBehaviorSignals {
  available: boolean;
  signals: Record<string, number | null>;
}

function normalizeBehaviorSignals(value: unknown): AdvisoryBehaviorSignals | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!raw.signals || typeof raw.signals !== "object" || Array.isArray(raw.signals)) return null;
  const signals = Object.fromEntries(Object.entries(raw.signals as Record<string, unknown>).map(([key, item]) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [key, null];
    const probability = (item as Record<string, unknown>).probabilityPercent;
    return [key, typeof probability === "number" && Number.isFinite(probability) ? Math.max(0, Math.min(100, Math.round(probability))) : null];
  }));
  return { available: raw.available === true, signals };
}

interface Comparison {
  delta: Partial<Record<keyof Scores, number>>;
  improved: boolean;
  wordDelta: number;
  fixedIssues: string[];
  newIssues: string[];
}

interface Version {
  id: number;
  versionNumber: number;
  title: string;
  essayType: string;
  wordCount: number;
  rubricTotal: number | null;
  createdAt: string;
  content: string;
  universityId: number | null;
  prompt: string | null;
  targetName: string | null;
  wordLimit: number | null;
}

const ESSAY_TYPES = [
  { value: "sop", labelKey: "essayTypeSop" },
  { value: "personal_statement", labelKey: "essayTypePersonal" },
  { value: "why_us", labelKey: "essayTypeWhyUs" },
  { value: "supplemental", labelKey: "essayTypeSupplemental" },
  { value: "scholarship", labelKey: "essayTypeScholarship" },
] as const;

const SUBSCORES: { key: keyof Scores; labelKey: string }[] = [
  { key: "hook", labelKey: "essaySubscoreHook" },
  { key: "structure", labelKey: "essaySubscoreStructure" },
  { key: "flow", labelKey: "essaySubscoreFlow" },
  { key: "specificity", labelKey: "essaySubscoreSpecificity" },
  { key: "language", labelKey: "essaySubscoreLanguage" },
  { key: "agency", labelKey: "essaySubscoreAgency" },
  { key: "fit", labelKey: "essaySubscoreFit" },
];

const ESSAY_ISSUE_CODES = new Set([
  "opening_boilerplate", "long_first_sentence", "cliche_opening", "too_few_paragraphs",
  "paragraph_too_long", "no_conclusion", "run_on_sentences", "no_evidence", "thin_evidence",
  "unsupported_adjective", "cliches", "passive_voice", "monotone_rhythm", "repeated_word",
  "target_not_named", "why_us_generic", "over_limit", "under_limit", "no_forward_look", "too_short",
  "abrupt_paragraph_flow", "repeated_transition", "action_verb_balance", "prompt_coverage_missing",
]);

const SEVERITY_STYLE: Record<Issue["severity"], string> = {
  blocker: "bg-rose-50 text-rose-700 border-rose-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  info: "bg-slate-100 text-slate-600 border-slate-200",
};

const SEVERITY_LABEL_KEY: Record<Issue["severity"], string> = {
  blocker: "essaySeverityBlocker",
  warning: "essaySeverityWarning",
  info: "essaySeverityInfo",
};

interface EssayRubricStudioProps {
  activeProfile: StudentProfile | null;
  applicationId?: number | null;
  universityId?: number | null;
  universityName?: string | null;
  programName?: string | null;
}

export function EssayRubricStudio({
  activeProfile,
  applicationId,
  universityId,
  universityName,
  programName,
}: EssayRubricStudioProps) {
  const t = useTranslations("ai");
  const ts = useTranslations("samples");
  const activeProfileId = activeProfile?.id;
  const locale = useLocale();
  const cacheKey = "sb:draft:" + activeProfileId + ":essay:" + (applicationId ?? "-") + ":" + (universityId ?? "-");
  const [restored] = useState(() => readDraft(cacheKey));
  const [text, setText] = useState(restored?.text ?? "");
  const [essayType, setEssayType] = useState(restored?.type ?? "personal_statement");
  const [targetName, setTargetName] = useState(restored?.target ?? universityName ?? programName ?? "");
  const [wordLimit, setWordLimit] = useState(restored?.limit ?? "");
  const [prompt, setPrompt] = useState(restored?.prompt ?? "");
  const [lastFeedback, setFeedback] = useState<Feedback | null>(null);
  const [reviewedDraft, setReviewedDraft] = useState("");
  const draftKey = JSON.stringify([activeProfileId, text, essayType, targetName, wordLimit, prompt]);
  const feedback = reviewedDraft === draftKey ? lastFeedback : null;
  const historyRequest = useRef<AbortController | null>(null);
  const [behaviorSignals, setBehaviorSignals] = useState<AdvisoryBehaviorSignals | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Gold-standard essay loaded on an explicit click; scored, never auto-saved.
  const [loadedEssay, setLoadedEssay] = useState<EssaySample | null>(null);

  // #18 Scholarship essay adapter — score this essay against saved scholarships
  interface FitMatch {
    scholarshipId: number;
    title: string;
    fit: number;
    matched: string[];
    gaps: string[];
    plan: string[];
  }
  // A language switch only repeats the local rules check. Rewriting is an
  // explicit action, and a late response never belongs to a different draft.
  const [request, setRequest] = useState<{ key: string; text: string } | null>(null);
  const requested = request?.key === draftKey ? request : null;
  const [result, setResult] = useState<{
    input: NonNullable<typeof requested>; language: string; matches: FitMatch[] | null;
  } | null>(null);
  const current = result && result.input === requested && result.language === locale ? result : null;
  const fitMatches = current?.matches;
  const fitBusy = !!requested && !current;
  const [adaptationError, setAdaptationError] = useState("");
  const [adapted, setAdapted] = useState<Record<number, { text: string | null; source: string }>>({});
  const [adaptingId, setAdaptingId] = useState<number | null>(null);
  const fitError = current && !current.matches
    ? local(locale, "Moslikni baholab bo‘lmadi. Qayta urinib ko‘ring.", "Could not score the fit. Please try again.", "Не удалось проверить соответствие. Повторите попытку.")
    : requested && adaptationError === draftKey
      ? local(locale, "Esseni moslab bo‘lmadi. Qayta urinib ko‘ring.", "Could not adapt the essay. Please try again.", "Не удалось адаптировать эссе. Повторите попытку.")
      : "";

  const analyzeFit = () => {
    if (text.trim().length < 50 || adaptingId !== null) return;
    setAdaptationError("");
    setAdapted({});
    setRequest({ key: draftKey, text });
  };

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    const finish = (matches: FitMatch[] | null) => {
      if (!controller.signal.aborted) setResult({ input: requested, language: locale, matches });
    };
    void (async () => {
      try {
        const res = await fetch("/api/essay-adapter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ essayText: requested.text, locale }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (data.code === "no_saved_awards") finish([]);
        else finish(res.ok && Array.isArray(data.matches) ? data.matches : null);
      } catch {
        finish(null);
      }
    })();
    return () => controller.abort();
  }, [requested, locale]);

  const adaptEssay = async (scholarshipId: number) => {
    setAdaptingId(scholarshipId);
    setAdaptationError("");
    try {
      const res = await fetch("/api/essay-adapter/adapt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ essayText: text, scholarshipId, locale }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not adapt the essay");
      setAdapted((prev) => ({ ...prev, [scholarshipId]: { text: data.adapted, source: data.source } }));
    } catch {
      setAdaptationError(draftKey);
    } finally {
      setAdaptingId(null);
    }
  };

  const loadVersions = useCallback(async () => {
    if (!activeProfileId) return;
    historyRequest.current?.abort();
    const request = new AbortController();
    historyRequest.current = request;
    try {
      const params = new URLSearchParams({ profileId: String(activeProfileId), essayType });
      if (applicationId != null) params.set("applicationId", String(applicationId));
      else if (universityId != null) params.set("universityId", String(universityId));
      const res = await fetch(`/api/essays?${params.toString()}`, { cache: "no-store", signal: request.signal });
      const data = await res.json();
      if (res.ok && !request.signal.aborted) {
        const loaded: Version[] = data.versions ?? [];
        setVersions(loaded);
        if (!restored && loaded[0]?.content) setText((current) => current.trim() ? current : loaded[0].content);
      }
    } catch {
      // Version history is a convenience — never block the editor.
    }
  }, [activeProfileId, essayType, applicationId, universityId, restored]);

  useEffect(() => {
    let disposed = false;
    void Promise.resolve().then(() => { if (!disposed) return loadVersions(); });
    return () => { disposed = true; historyRequest.current?.abort(); };
  }, [loadVersions]);

  if (!activeProfile) {
    return (
      <div className="rounded-overlay border border-slate-200 bg-white p-6 text-sm text-slate-500">
        {t("essaySignedOut")}
      </div>
    );
  }

  /** Preview-scores the editor — or explicit values, so a just-loaded sample scores in the same click. */
  const scoreDraft = async (override?: { content: string; essayType: string; targetName: string; wordLimit: string; prompt: string }) => {
    const draft = override ?? { content: text, essayType, targetName, wordLimit, prompt };
    if (!draft.content.trim()) return;
    setBusy(true);
    setError("");
    setBehaviorSignals(null);
    try {
      const res = await fetch("/api/essays", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: draft.content,
          essayType: draft.essayType,
          targetName: draft.targetName || undefined,
          wordLimit: draft.wordLimit ? Number(draft.wordLimit) : undefined,
          prompt: draft.prompt || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not score the essay");
      setReviewedDraft(JSON.stringify([activeProfileId, draft.content, draft.essayType, draft.targetName, draft.wordLimit, draft.prompt]));
      setFeedback(data.feedback);
      setBehaviorSignals(normalizeBehaviorSignals(data.behaviorSignals));
      setComparison(null);
    } catch {
      setError(local(locale, "Esseni baholab bo‘lmadi. Qayta urinib ko‘ring.", "Could not score the essay. Please try again.", "Не удалось оценить эссе. Повторите попытку."));
    } finally {
      setBusy(false);
    }
  };

  const loadEssaySample = (sample: EssaySample) => {
    const draft = {
      content: sample.text,
      essayType: sample.essayType,
      targetName: sample.targetName,
      wordLimit: sample.wordLimit == null ? "" : String(sample.wordLimit),
      prompt: sample.prompt,
    };
    setText(draft.content);
    setEssayType(draft.essayType);
    setTargetName(draft.targetName);
    setWordLimit(draft.wordLimit);
    setPrompt(draft.prompt);
    setFeedback(null);
    setComparison(null);
    setLoadedEssay(sample);
    void scoreDraft(draft);
  };

  // The sample is scored for study, but it is not an essay the student wrote.
  const textHoldsSample = loadedEssay != null && isUnmodifiedSample(text, loadedEssay.text);

  const saveVersion = async () => {
    if (!text.trim() || textHoldsSample) return;
    setBusy(true);
    setError("");
    setBehaviorSignals(null);
    try {
      const res = await fetch("/api/essays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: activeProfile.id,
          applicationId: applicationId ?? undefined,
          universityId: universityId ?? undefined,
          content: text,
          essayType,
          targetName: targetName || undefined,
          wordLimit: wordLimit ? Number(wordLimit) : undefined,
          prompt: prompt || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the version");
      if (data.schollyPointsAwarded) announceSchollyPointsChanged(activeProfile.id, data.schollyPointsAwarded);
      setReviewedDraft(draftKey);
      setFeedback(data.feedback);
      setBehaviorSignals(normalizeBehaviorSignals(data.behaviorSignals));
      setComparison(data.comparison);
      await loadVersions();
    } catch {
      setError(local(locale, "Nusxani saqlab bo‘lmadi. Qayta urinib ko‘ring.", "Could not save the version. Please try again.", "Не удалось сохранить версию. Повторите попытку."));
    } finally {
      setBusy(false);
    }
  };

  const wordCount = spokenWords(text).length;
  const limit = wordLimit ? Number(wordLimit) : null;
  const overLimit = limit !== null && wordCount > limit;
  const localizeIssue = (issue: Issue) => {
    if (!ESSAY_ISSUE_CODES.has(issue.code)) return issue.message;
    if (issue.code === "prompt_coverage_missing") {
      const elementKey = String(issue.params?.element ?? "direct_response");
      const element = t(`essayPromptElements.${elementKey}` as never) as string;
      return t("essayIssues.prompt_coverage_missing" as never, { element } as never) as string;
    }
    const values =
      issue.code === "over_limit" || issue.code === "under_limit"
        ? { words: feedback?.wordCount ?? wordCount, limit: limit ?? 0 }
        : issue.code === "too_short"
          ? { words: feedback?.wordCount ?? wordCount }
          : undefined;
    return t(`essayIssues.${issue.code}` as never, values as never) as string;
  };
  const localizeIssueCode = (code: string) => {
    if (!ESSAY_ISSUE_CODES.has(code)) return code;
    if (code === "prompt_coverage_missing") {
      return t("essayIssues.prompt_coverage_missing" as never, { element: t("essayPromptElements.direct_response") } as never) as string;
    }
    return t(`essayIssues.${code}` as never) as string;
  };

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Sparkles className="h-5 w-5 text-indigo-600" />
          {t("essayStudioTitle")}
        </h2>
        <p className="mt-0.5 text-sm text-slate-500">{t("essayStudioSubtitle")}</p>

        <SampleExemplarBar group="essay" className="mt-3" onLoad={loadEssaySample} loadDisabled={busy} />
        {loadedEssay && (
          <p role="status" className="mt-2 rounded-surface border border-indigo-100 bg-white px-3 py-2 text-sm leading-relaxed text-slate-700 dark:border-indigo-500/20">
            {busy ? ts("essayScoring") : ts("essayLoaded")}
          </p>
        )}

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            className="rounded-control border border-slate-200 px-3 py-2 text-sm"
            aria-label={local(locale, "Esse turi", "Essay type", "Тип эссе")}
            value={essayType}
            onChange={(e) => setEssayType(e.target.value)}
          >
            {ESSAY_TYPES.map((essayType) => (
              <option key={essayType.value} value={essayType.value}>
                {t(essayType.labelKey)}
              </option>
            ))}
          </select>
          <input
            className="rounded-control border border-slate-200 px-3 py-2 text-sm"
            aria-label={t("essayTargetPlaceholder")}
            placeholder={t("essayTargetPlaceholder")}
            value={targetName}
            onChange={(e) => setTargetName(e.target.value)}
          />
          <input
            className="rounded-control border border-slate-200 px-3 py-2 text-sm"
            type="number"
            aria-label={t("essayLimitPlaceholder")}
            min={1} max={5000}
            placeholder={t("essayLimitPlaceholder")}
            value={wordLimit}
            onChange={(e) => setWordLimit(e.target.value)}
          />
          <div className={`rounded-control border px-3 py-2 text-sm font-bold ${overLimit ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600"}`}>
            {t("essayWordCount", { words: wordCount })}{limit ? ` / ${limit}` : ""} · {t("peer.characters", { count: text.length })}
          </div>
        </div>

        <WritingTools cacheKey={cacheKey} draft={{ text, prompt, type:essayType, limit:wordLimit, target:targetName }} change={setText} sample={textHoldsSample} review />
        <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <label className="block text-sm font-semibold text-slate-700">
          {t("essayPromptLabel")}
          <textarea
            maxLength={2000}
            className="mt-1 min-h-[76px] lg:min-h-64 w-full rounded-surface border border-slate-200 p-3 text-sm leading-relaxed text-slate-700 focus:border-indigo-400 focus:outline-none"
            placeholder={t("essayPromptPlaceholder")}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>

        <div className="min-w-0">

        {!text.trim() && versions.length > 0 && <Button variant="unstyled" type="button" onClick={() => setText(versions[0].content)} className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-full border border-indigo-300 bg-indigo-50 px-4 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200">{t("essayLoadLatestSaved")}</Button>}

        {/* Priority 4.3 — the same editor, with a toggleable inline highlight
            layer: red for AI clichés and banned openings, amber for weak
            unquantified construction, emerald for strong verbs and numbers. */}
        <EssayHighlightField
          value={text}
          onChange={setText}
          ariaLabel={t("essayTextPlaceholder")}
          placeholder={t("essayTextPlaceholder")}
        />
        </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="unstyled"
            onClick={() => void scoreDraft()}
            disabled={busy || !text.trim()}
            className="rounded-surface border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {t("essayScoreDraftButton")}
          </Button>
          <Button variant="unstyled"
            onClick={() => void saveVersion()}
            disabled={busy || !text.trim() || textHoldsSample}
            title={textHoldsSample ? ts("unmodified") : undefined}
            className="flex items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {busy ? t("essaySavingVersion") : t("essaySaveVersionButton")}
          </Button>
        </div>
        {textHoldsSample && (
          <p className="mt-2 text-sm leading-relaxed text-violet-800 dark:text-violet-200">{ts("unmodified")}</p>
        )}
      </div>

      {error && (
        <div className="rounded-surface border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
      )}

      {feedback && (
        <div className="rounded-overlay border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("essayRubricTotal")}</div>
              <div
                className={`text-3xl font-extrabold ${
                  feedback.scores.total >= 75 ? "text-emerald-600" : feedback.scores.total >= 50 ? "text-amber-600" : "text-rose-600"
                }`}
              >
                {feedback.scores.total}
                <span className="text-base font-bold text-slate-500">/100</span>
              </div>
              <p className="mt-1 max-w-lg text-sm leading-relaxed text-slate-500">{t("essayRubricDisclaimer")}</p>
            </div>
            {comparison && (
              <div
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                  comparison.improved
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : comparison.delta.total === 0
                      ? "border-slate-200 bg-slate-50 text-slate-600"
                      : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {comparison.improved ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {t("essayPreviousDelta", { score: `${(comparison.delta.total ?? 0) > 0 ? "+" : ""}${comparison.delta.total ?? 0}` })}
              </div>
            )}
          </div>

          {behaviorSignals && (
            <section className="mt-4 rounded-surface border border-indigo-100 bg-indigo-50/50 p-3" aria-label={t("essayBehaviorSignalsTitle")} aria-live="polite">
              <h4 className="text-xs font-bold text-indigo-900">{t("essayBehaviorSignalsTitle")}</h4>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{t("essayBehaviorDisclaimer")}</p>
              {!behaviorSignals.available ? (
                <p className="mt-2 text-sm text-slate-500">{t("essayBehaviorUnavailable")}</p>
              ) : (
                <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                  {Object.entries(behaviorSignals.signals).map(([key, percent]) => (
                    <div key={key} className="rounded-control bg-white px-2.5 py-2">
                      <div className="flex justify-between gap-2 text-xs">
                        <dt className="font-semibold text-slate-700">{t(`essayBehavior_${key}` as never)}</dt>
                        <dd className="font-bold text-indigo-800">{percent === null ? t("essayBehaviorNotScored") : `${percent}%`}</dd>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-slate-500">{t(`essayBehaviorTip_${key}` as never)}</p>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {SUBSCORES.map(({ key, labelKey }) => (
              <div key={key}>
                <div className="flex justify-between text-xs font-semibold text-slate-600">
                  <span>{t(labelKey as never)}</span>
                  <span className="flex items-center gap-1.5">
                    {comparison && typeof comparison.delta[key] === "number" && comparison.delta[key] !== 0 && (
                      <span className={comparison.delta[key]! > 0 ? "text-emerald-600" : "text-rose-600"}>
                        {comparison.delta[key]! > 0 ? "+" : ""}
                        {comparison.delta[key]}
                      </span>
                    )}
                    {feedback.scores[key]}
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <ProgressFill value={feedback.scores[key]} className="h-full rounded-full bg-indigo-500" />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <section className="rounded-surface border border-slate-200 bg-slate-50 p-3">
              <h4 className="text-xs font-bold text-slate-800">{t("essayPromptCoverageTitle")}</h4>
              <p className="mt-0.5 text-sm text-slate-500">{t(`essayPromptCoverageType.${feedback.promptCoverage.source}` as never)}</p>
              {feedback.promptCoverage.covered.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1">
                  {feedback.promptCoverage.covered.map((key) => <li key={key} className="rounded-full bg-emerald-100 px-2 py-0.5 text-sm font-semibold text-emerald-800">{t(`essayPromptElements.${key}` as never)}</li>)}
                </ul>
              )}
              {feedback.promptCoverage.questions.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm leading-relaxed text-amber-800">
                  {feedback.promptCoverage.questions.map((key) => <li key={key}>• {t(`essayPromptQuestions.${key}` as never)}</li>)}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-emerald-700">{t("essayPromptCoverageComplete")}</p>
              )}
            </section>

            <section className="rounded-surface border border-slate-200 bg-slate-50 p-3">
              <h4 className="text-xs font-bold text-slate-800">{t("essayFlowTitle")}</h4>
              <p className="mt-1 text-sm text-slate-600">
                {t("essayFlowSummary", { linked: feedback.flowAnalysis.linkedParagraphs, total: feedback.flowAnalysis.paragraphTransitions })}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-500">
                <span className="font-semibold">{t("essayFlowSequenceLabel")}: </span>
                {feedback.flowAnalysis.stageSequence.length > 0
                  ? feedback.flowAnalysis.stageSequence.map((stage, i) => (
                      <React.Fragment key={`${stage}-${i}`}>
                        {i > 0 ? " → " : ""}{t(`essayFlowStages.${stage}` as never)}
                      </React.Fragment>
                    ))
                  : t("essayFlowSequenceUnknown")}
              </p>
              {feedback.flowAnalysis.backwardJumps > 0 && (
                <p className="mt-1 text-sm font-semibold text-amber-700">{t("essayFlowBacktracking", { count: feedback.flowAnalysis.backwardJumps })}</p>
              )}
              {feedback.flowAnalysis.transitionExamples.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {feedback.flowAnalysis.transitionExamples.map((excerpt, i) => <li key={i} className="break-words rounded-control bg-white px-2 py-1 text-sm leading-relaxed text-slate-600">“{excerpt}”</li>)}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-500">{t("essayFlowNoTransitions")}</p>
              )}
            </section>

            <section className="rounded-surface border border-slate-200 bg-slate-50 p-3">
              <h4 className="text-xs font-bold text-slate-800">{t("essayAgencyTitle")}</h4>
              <p className="mt-1 text-sm text-slate-600">
                {t("essayActionVerbSummary", { active: feedback.actionVerbs.activeCount, weak: feedback.actionVerbs.weakCount, ratio: feedback.actionVerbs.ratioPct == null ? "—" : `${feedback.actionVerbs.ratioPct}%` })}
              </p>
              {feedback.actionVerbs.activeExcerpts.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-bold text-emerald-700">{t("essayActionVerbExamples")}</p>
                  <ul className="mt-1 space-y-1">
                    {feedback.actionVerbs.activeExcerpts.slice(0, 3).map((item, i) => <li key={`active-${i}`} className="break-words rounded-control bg-white px-2 py-1 text-sm leading-relaxed text-slate-600"><b>{item.verb}</b>: “{item.excerpt}”</li>)}
                  </ul>
                </div>
              )}
              {feedback.actionVerbs.weakExcerpts.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm font-bold text-amber-700">{t("essayWeakVerbExamples")}</p>
                  <ul className="mt-1 space-y-1">
                    {feedback.actionVerbs.weakExcerpts.slice(0, 3).map((item, i) => <li key={`weak-${i}`} className="break-words rounded-control bg-white px-2 py-1 text-sm leading-relaxed text-slate-600"><b>{item.phrase}</b>: “{item.excerpt}”</li>)}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {feedback.issues.length > 0 && (
            <ul className="mt-4 space-y-1.5">
              {feedback.issues.map((issue, i) => (
                <li key={`${issue.code}-${i}`} className="flex flex-wrap items-start gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${SEVERITY_STYLE[issue.severity]}`}>
                    {t(SEVERITY_LABEL_KEY[issue.severity] as never)}
                  </span>
                  <span className="min-w-0 flex-1 text-xs text-slate-700">
                    {localizeIssue(issue)}
                    {issue.excerpt && (
                      <span className="mt-1 block break-words rounded-control bg-slate-50 px-2 py-1 text-xs text-slate-600">
                        <span className="font-semibold">{t("essayExcerptLabel")}:</span> “{issue.excerpt}”
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {feedback.cliches.length > 0 && (
            <p className="mt-3 text-sm text-slate-500">
              {t("essayClichesToCut", { items: feedback.cliches.map((c) => `“${c.phrase}” ×${c.count}`).join(", ") })}
            </p>
          )}

          {comparison && (comparison.fixedIssues.length > 0 || comparison.newIssues.length > 0) && (
            <p className="mt-3 text-sm text-slate-500">
              {comparison.fixedIssues.length > 0 && (
                <span className="mr-3 inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  {t("essayFixedIssues", { items: comparison.fixedIssues.map(localizeIssueCode).join(", ") })}
                </span>
              )}
              {comparison.newIssues.length > 0 && (
                <span className="inline-flex items-center gap-1 text-rose-700">
                  <AlertTriangle className="h-3 w-3" />
                  {t("essayNewIssues", { items: comparison.newIssues.map(localizeIssueCode).join(", ") })}
                </span>
              )}
            </p>
          )}
        </div>
      )}

      {/* #18 Scholarship essay adapter — one essay vs. the saved scholarships */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
              <Sparkles className="h-3.5 w-3.5" /> {t("scholarshipFitTitle")}
            </h3>
            <p className="mt-0.5 max-w-xl text-sm text-slate-500">
              {t("scholarshipFitSubtitle")}
            </p>
          </div>
          <Button variant="unstyled"
            onClick={() => void analyzeFit()}
            disabled={fitBusy || adaptingId !== null || text.trim().length < 50 || text.length > 60_000}
            aria-label={t("scholarshipFitAnalyze")} aria-busy={fitBusy}
            className="min-h-11 rounded-control bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {fitBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("scholarshipFitAnalyze")}
          </Button>
        </div>
        {text.trim().length < 50 && (
          <p className="mt-2 text-sm text-slate-500">{t("scholarshipFitNeedLength")}</p>
        )}
        {text.length > 40_000 && <p className="mt-2 text-sm text-slate-500">{local(locale, "Moslikni tekshirish uchun 60 000, AI bilan tahrirlash uchun 40 000 tagacha belgi kiriting.", "The fit check accepts 60,000 characters. AI editing accepts 40,000.", "Для проверки соответствия доступно до 60 000 знаков, для редактирования с ИИ — до 40 000.")}</p>}
        {fitError && <p role="alert" className="mt-2 text-sm font-semibold text-rose-600">{fitError}</p>}

        {fitMatches && (
          <div className="mt-3 space-y-3 [overflow-wrap:anywhere]" aria-live="polite" data-essay-fit="">
            {fitMatches.length > 0 && <p className="text-sm text-slate-500">{local(locale, "Foiz esse va profilning e’londagi mezonlarga mosligini bildiradi. Grant bo‘yicha qarorni tashkilot qabul qiladi.", "This score compares your draft and profile with the listed criteria. Only the provider can confirm eligibility.", "Оценка показывает, насколько эссе и профиль соответствуют указанным критериям. Допуск подтверждает организатор.")}</p>}
            {fitMatches.length === 0 && (
              <p className="text-sm text-slate-500">{t("scholarshipFitNoSaved")}</p>
            )}
            {fitMatches.map((m) => {
              const a = adapted[m.scholarshipId];
              return (
                <div key={m.scholarshipId} className="rounded-surface border border-slate-200 bg-slate-50/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{m.title}</span>
                    <span className="text-sm font-black text-indigo-700">{m.fit}%</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <ProgressFill value={m.fit} className="h-full rounded-full bg-indigo-500" />
                  </div>
                  {m.matched.length > 0 && (
                    <ul className="mt-2 space-y-0.5">
                      {m.matched.map((s, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-sm text-emerald-700">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" /> {s}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.gaps.length > 0 && (
                    <ul className="mt-1.5 space-y-0.5">
                      {m.gaps.map((s, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-sm text-amber-700">
                          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" /> {s}
                        </li>
                      ))}
                    </ul>
                  )}
                  {m.plan.length > 0 && (
                    <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-sm text-slate-600">
                      {m.plan.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  )}
                  <Button variant="unstyled"
                    onClick={() => void adaptEssay(m.scholarshipId)}
                    disabled={adaptingId !== null || text.length > 40_000}
                    aria-label={t("scholarshipFitAdapt")} aria-busy={adaptingId === m.scholarshipId}
                    className="mt-2 min-h-11 rounded-control border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                  >
                    {adaptingId === m.scholarshipId ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      t("scholarshipFitAdapt")
                    )}
                  </Button>
                  {a && (
                    <div className="mt-2">
                      {a.text ? (
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-control bg-slate-900 p-3 text-xs leading-relaxed text-slate-100">
                          {a.text}
                        </pre>
                      ) : (
                        <p className="text-sm font-semibold text-amber-700">
                          {t("scholarshipFitAiUnavailable")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {versions.length > 0 && (
        <div className="rounded-overlay border border-slate-200 bg-white p-4">
          <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
            <History className="h-3.5 w-3.5" /> {t("essayVersionHistory")}
          </h3>
          <ul className="mt-2 divide-y divide-slate-100">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="rounded-control bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">
                  v{v.versionNumber}
                </span>
                <span className="min-w-0 flex-1 break-words text-xs font-semibold text-slate-700">{v.title}</span>
                <span className="text-xs text-slate-500">{t("peer.words", { count: v.wordCount })}</span>
                <span className="text-xs font-extrabold text-indigo-700">{v.rubricTotal ?? "—"}</span>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => {
                    setText(v.content);
                    setPrompt(v.prompt ?? "");
                    setTargetName(v.targetName ?? "");
                    setWordLimit(v.wordLimit == null ? "" : String(v.wordLimit));
                    setEssayType(v.essayType);
                    setFeedback(null);
                    setBehaviorSignals(null);
                    setComparison(null);
                  }}
                  className="min-h-11 shrink-0 rounded-control border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  {t("peer.load")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* #24 — Peer review: open my draft for other students, or review theirs */}
      <PeerReviewSection profileId={activeProfile.id} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// #24 — Peer review
//
// Two halves: (a) the author opens a saved version for review and later sees
// the per-dimension AVERAGES — no single reviewer can move the number; (b)
// any student can review an opened essay with the five rubric dimensions
// plus a total and a comment. Reviewers are shown anonymized ("Student #123")
// and the author can never review their own essay (enforced in the API).

interface PeerVersion {
  id: number;
  title: string;
  versionNumber: number;
  openForReview: boolean;
}

interface PeerReviewRow {
  id: number;
  reviewer: string;
  hook: number | null;
  structure: number | null;
  specificity: number | null;
  language: number | null;
  fit: number | null;
  total: number | null;
  comment: string;
}

interface PeerAggregate {
  count: number;
  avg: {
    hook: number | null;
    structure: number | null;
    specificity: number | null;
    language: number | null;
    fit: number | null;
    total: number | null;
  };
}

interface OpenEssay {
  id: number;
  title: string;
  essayType: string;
  wordCount: number;
  content: string;
  versionNumber: number;
  rubricTotal: number | null;
  author: string;
  reviewCount: number;
}

function PeerScoreCell({ label, v }: { label: string; v: number | null }) {
  return (
    <div className="rounded-control bg-slate-50 px-2 py-1.5 text-center">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-xs font-extrabold text-slate-700">{v == null ? "—" : v}</div>
    </div>
  );
}

const PEER_DIMS = [
  { key: "hook" },
  { key: "structure" },
  { key: "specificity" },
  { key: "language" },
  { key: "fit" },
  { key: "total" },
] as const;

function PeerReviewSection({ profileId }: { profileId: number }) {
  const t = useTranslations("ai");
  const [myVersions, setMyVersions] = useState<PeerVersion[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [reviewResult, setReviewResult] = useState<{
    versionId: number;
    reviews: PeerReviewRow[];
    aggregate: PeerAggregate | null;
  } | null>(null);
  const reviews = reviewResult?.versionId === selectedVersion ? reviewResult.reviews : [];
  const agg = reviewResult?.versionId === selectedVersion ? reviewResult.aggregate : null;
  const [openEssays, setOpenEssays] = useState<OpenEssay[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; key: string } | null>(null);
  const [reviewFor, setReviewFor] = useState<OpenEssay | null>(null);
  const [form, setForm] = useState<Record<string, string>>({
    hook: "",
    structure: "",
    specificity: "",
    language: "",
    fit: "",
    total: "",
    comment: "",
  });

  // My versions + the open list — both are convenience views, never fatal.
  useEffect(() => {
    let live = true;
    fetch(`/api/essays?profileId=${profileId}`, { cache: "no-store" })
      .then((r) => r.json().then((b) => (r.ok ? b : Promise.reject(new Error(b?.error ?? `HTTP ${r.status}`)))))
      .then((b) => {
        if (!live) return;
        const vs: PeerVersion[] = (b.versions ?? []).map((v: PeerVersion) => ({
          id: v.id,
          title: v.title,
          versionNumber: v.versionNumber,
          openForReview: Boolean(v.openForReview),
        }));
        setMyVersions(vs);
        if (vs.length) setSelectedVersion((cur) => cur ?? vs[0].id);
      })
      .catch(() => {});
    fetch("/api/essays/reviews?open=1", { cache: "no-store" })
      .then((r) => r.json().then((b) => (r.ok ? b : Promise.reject(new Error(b?.error ?? `HTTP ${r.status}`)))))
      .then((b) => {
        if (live) setOpenEssays(b.items ?? []);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [profileId]);

  // Reviews + averages for the selected version. Key the result by version so
  // stale data is never shown while the next selection is loading.
  useEffect(() => {
    if (selectedVersion == null) return;
    let live = true;
    fetch(`/api/essays/reviews?essayVersionId=${selectedVersion}`, { cache: "no-store" })
      .then((r) => r.json().then((b) => (r.ok ? b : Promise.reject(new Error(b?.error ?? `HTTP ${r.status}`)))))
      .then((b) => {
        if (!live) return;
        setReviewResult({
          versionId: selectedVersion,
          reviews: b.reviews ?? [],
          aggregate: b.aggregate ?? null,
        });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [selectedVersion]);

  const setFlag = async (flag: boolean) => {
    if (selectedVersion == null) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/essays", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedVersion, openForReview: flag }),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b?.error ?? `HTTP ${res.status}`);
      setMyVersions((vs) => vs.map((v) => (v.id === selectedVersion ? { ...v, openForReview: flag } : v)));
      setNotice({ kind: "ok", key: flag ? "peer.opened" : "peer.closed" });
    } catch {
      setNotice({ kind: "err", key: "peer.updateFailed" });
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async () => {
    if (!reviewFor) return;
    setBusy(true);
    setNotice(null);
    const body: Record<string, unknown> = { essayVersionId: reviewFor.id };
    for (const d of PEER_DIMS) {
      const raw = form[d.key]?.trim();
      body[d.key] = raw === "" ? null : Number(raw);
    }
    body.comment = (form.comment ?? "").trim();
    try {
      const res = await fetch("/api/essays/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const b = await res.json();
      if (!res.ok) throw new Error(b?.error ?? `HTTP ${res.status}`);
      setReviewFor(null);
      setForm({ hook: "", structure: "", specificity: "", language: "", fit: "", total: "", comment: "" });
      setNotice({ kind: "ok", key: "peer.sent" });
      const r = await fetch("/api/essays/reviews?open=1", { cache: "no-store" });
      if (r.ok) {
        const b2 = await r.json();
        setOpenEssays(b2.items ?? []);
      }
    } catch {
      setNotice({ kind: "err", key: "peer.sendFailed" });
    } finally {
      setBusy(false);
    }
  };

  const selected = myVersions.find((v) => v.id === selectedVersion);

  return (
    <div className="rounded-overlay border border-slate-200 bg-white p-4">
      <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
        <MessageSquare className="h-3.5 w-3.5" /> {t("peerReviewTitle")}
      </h3>
      <p className="mt-1 max-w-2xl text-sm text-slate-500">
        {t("peerReviewSubtitle")}
      </p>

      {notice && (
        <p
          className={`mt-2 rounded-control px-3 py-2 text-sm font-semibold ${
            notice.kind === "ok" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
          }`}
        >
          {t(notice.key)}
        </p>
      )}

      <div className="mt-3 grid gap-4 md:grid-cols-2">
        {/* ---- my draft: open / close + incoming averages ------------------ */}
        <div className="rounded-surface border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-extrabold uppercase tracking-wide text-slate-500">{t("peer.draft")}</label>
            {myVersions.length > 0 && (
              <select
                value={selectedVersion ?? ""}
                onChange={(e) => setSelectedVersion(Number(e.target.value))}
                className="rounded-control border border-slate-200 bg-white px-2 py-1 text-sm font-semibold text-slate-700"
              >
                {myVersions.map((v) => (
                  <option key={v.id} value={v.id}>
                    v{v.versionNumber} · {v.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {myVersions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">{t("peer.saveFirst")}</p>
          ) : (
            <>
              <div className="mt-2 flex items-center gap-2">
                <Button variant="unstyled"
                  onClick={() => void setFlag(!selected?.openForReview)}
                  disabled={busy}
                  className={`rounded-control px-3 py-1.5 text-xs font-bold disabled:opacity-60 ${
                    selected?.openForReview
                      ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                      : "bg-indigo-600 text-white hover:bg-indigo-700"
                  }`}
                >
                  {selected?.openForReview ? t("peer.close") : t("peer.open")}
                </Button>
                {selected?.openForReview && (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                    {t("peer.openBadge")}
                  </span>
                )}
              </div>

              {agg && agg.count > 0 ? (
                <div className="mt-3">
                  <p className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
                    {t("peer.average", { count: agg.count })}
                  </p>
                  <div className="mt-1.5 grid grid-cols-6 gap-1.5">
                    <PeerScoreCell label={t("peer.hook")} v={agg.avg.hook} />
                    <PeerScoreCell label={t("peer.structure")} v={agg.avg.structure} />
                    <PeerScoreCell label={t("peer.specificity")} v={agg.avg.specificity} />
                    <PeerScoreCell label={t("peer.language")} v={agg.avg.language} />
                    <PeerScoreCell label={t("peer.fit")} v={agg.avg.fit} />
                    <PeerScoreCell label={t("peer.total")} v={agg.avg.total} />
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {reviews.map((r) => (
                      <li key={r.id} className="rounded-control bg-slate-50 p-2">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                          <span>{r.reviewer}</span>
                          <span className="font-extrabold text-indigo-700">{r.total ?? "—"}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <PeerScoreCell label={t("peer.hook")} v={r.hook} />
                          <PeerScoreCell label={t("peer.structure")} v={r.structure} />
                          <PeerScoreCell label={t("peer.specificity")} v={r.specificity} />
                          <PeerScoreCell label={t("peer.language")} v={r.language} />
                          <PeerScoreCell label={t("peer.fit")} v={r.fit} />
                        </div>
                        {r.comment && <p className="mt-1 text-sm text-slate-600">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  {selected?.openForReview ? t("peer.noReviews") : t("peer.openToCollect")}
                </p>
              )}
            </>
          )}
        </div>

        {/* ---- review someone else's opened essay -------------------------- */}
        <div className="rounded-surface border border-slate-200 p-3">
          <p className="text-sm font-extrabold uppercase tracking-wide text-slate-500">
            {t("peer.available", { count: openEssays.length })}
          </p>
          {openEssays.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              {t("peer.noneAvailable")}
            </p>
          ) : !reviewFor ? (
            <ul className="mt-2 space-y-1.5">
              {openEssays.slice(0, 8).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-2 rounded-control bg-slate-50 p-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-slate-700">
                      v{o.versionNumber} · {o.title}
                    </p>
                    <p className="text-sm text-slate-500">
                      {t("peer.essayCounts", { author: o.author, words: o.wordCount, reviews: o.reviewCount })}
                    </p>
                  </div>
                  <Button variant="unstyled"
                    onClick={() => setReviewFor(o)}
                    className="flex min-h-11 shrink-0 items-center gap-1 rounded-control bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                  >
                    <PenLine className="h-3 w-3" /> {t("peer.review")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-2">
              <div className="flex items-center justify-between gap-2">
                <p className="break-words text-sm font-bold text-slate-700">
                  v{reviewFor.versionNumber} · {reviewFor.title}
                </p>
                <Button variant="unstyled"
                  onClick={() => setReviewFor(null)}
                  className="min-h-11 shrink-0 px-2 text-xs font-bold text-slate-500 hover:text-slate-600"
                >
                  {t("peer.back")}
                </Button>
              </div>
              <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap rounded-control bg-slate-900 p-2 text-xs leading-relaxed text-slate-100">
                {reviewFor.content}
              </pre>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-1.5">
                {PEER_DIMS.map((d) => (
                  <label key={d.key} className="block">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("peer." + d.key)}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      placeholder="0–100"
                      value={form[d.key] ?? ""}
                      onChange={(e) => setForm((f) => ({ ...f, [d.key]: e.target.value }))}
                      className="mt-0.5 w-full rounded-control border border-slate-200 px-2 py-1 text-sm font-semibold text-slate-700"
                    />
                  </label>
                ))}
              </div>
              <textarea
                placeholder={t("peer.comment")}
                rows={3}
                maxLength={2000}
                value={form.comment ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))}
                className="mt-1.5 w-full rounded-control border border-slate-200 px-2 py-1.5 text-sm text-slate-700"
              />
              <Button variant="unstyled"
                onClick={() => void submitReview()}
                disabled={busy}
                className="mt-2 flex items-center gap-1.5 rounded-control bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Send className="h-3 w-3" /> {t("peer.send")}
              </Button>
            </div>
          )}
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1 text-sm text-slate-500">
        <Eye className="h-3 w-3" />
        {t("peer.privacy")}
      </p>
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="ai" className="mt-2" />
    </div>
  );
}
