"use client";

/**
 * AFTER ADMISSION phase panels:
 *   - Offers & Decisions          (spec §23)
 *   - Post-Admission Funding      (spec §24)
 *   - Recommendation Manager      (spec §19)
 *   - My Funding Plan             (spec §9)
 *   - External Learning Providers (spec §32 — architecture only, no partner)
 *
 * SPEC §23/§24: an offer is the point where the journey turns from "can I get
 * in" to "can I afford it and when do I have to answer". Everything on this page
 * is the student's own record; the panels only ever state what the student (or
 * an admin-published source) entered.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { local } from "@/lib/toolIndex";
import type { ApplicationSummary } from "@/lib/applicationsResponse";
import { Check, Copy, Mail, Plus, Printer, ShieldCheck, Trash2 } from "lucide-react";
import { getJson, sendJson, useResource } from "./useResource";
import {
  Empty,
  ErrorNote,
  InlineAlert,
  Field,
  JourneyCard,
  Loading,
  Pill,
  ProgressBar,
  SourceTag,
  inputClass,
} from "@/components/ui/journey";
import { AppNote } from "@/components/AppNote";
import { SampleExemplarBar } from "@/components/samples/SampleExemplarBar";
import { formatMoney, formatNumber } from "@/lib/format";
import {
  COUNTRY_COST_BENCHMARKS,
  CURRENCY_RATES_TO_USD,
  formatCurrencyAmount,
} from "@/lib/countryCostBenchmarks";
import { Button } from "@/components/ui/Button";
import { localizeCountry } from "@/lib/catalogLocalizer";
import { fundingText } from "@/i18n/fundingText";
import { AnnualCostChart } from "./AnnualCostChart";
import chart from "./AnnualCostChart.module.css";
import { COST_LINES, knownAnnualCostTotal, parseRecordedFundingUsd, type FundingScenario, type PostAdmissionFunding } from "@/lib/journey/funding";

// ===========================================================================
// OFFERS & DECISIONS (spec §23) + POST-ADMISSION FUNDING (spec §24)
// ===========================================================================

interface OfferRow {
  id: number;
  applicationId: number;
  status: string;
  decidedAt: string | null;
  responseDeadline: string | null;
  offerLetterUrl: string | null;
  offerLetterName: string | null;
  conditions: string | null;
  depositAmount: number | null;
  depositDueDate: string | null;
  tuitionCommitment: number | null;
  notes: string | null;
  application: {
    id: number;
    universityName: string;
    programName: string;
    intakeTerm: string | null;
    postStudyWorkVisaYears: number | null;
  } | null;
  funding: PostAdmissionFunding;
}
interface OffersData {
  offers: OfferRow[];
  summary: { total: number; pending: number; accepted: number; rejected: number };
}

const OFFER_STATUSES = ["pending", "accepted", "rejected", "waitlisted", "deferred"];

export function OffersPanel({ profileId, onNavigateTab }: { profileId: number; onNavigateTab: (t: string) => void }) {
  const t = useTranslations("journey");
  const { data, loading, error, reload } = useResource<OffersData>(
    useCallback(() => getJson<OffersData>(`/api/offers?profileId=${profileId}`, t("opLoadError")), [profileId, t]),
    [profileId],
    { initial: { offers: [], summary: { total: 0, pending: 0, accepted: 0, rejected: 0 } }, errorFallback: t("opLoadError") }
  );
  const [busy, setBusy] = useState(false);
  // Inline failure banner instead of a native alert(): the page keeps working
  // and the student can retry the same action.
  const [actionError, setActionError] = useState("");
  const [applications, setApplications] = useState<{ id: number; universityName: string; programName?: string | null }[]>([]);
  const [offerForm, setOfferForm] = useState({ applicationId: "", status: "pending", decidedAt: "", responseDeadline: "", depositAmount: "", depositDueDate: "", tuitionCommitment: "" });
  useEffect(() => {
    let live = true;
    fetch(`/api/applications?profileId=${profileId}`, { credentials: "include" })
      .then((r) => r.json()).then((d) => { if (live) setApplications(Array.isArray(d.applications) ? d.applications : []); })
      .catch(() => { if (live) setApplications([]); });
    return () => { live = false; };
  }, [profileId]);

  const createOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerForm.applicationId) return;
    setBusy(true);
    setActionError("");
    try {
      await sendJson("/api/offers", { method: "POST", body: JSON.stringify({ profileId, applicationId: Number(offerForm.applicationId), status: offerForm.status, decidedAt: offerForm.decidedAt || null, responseDeadline: offerForm.responseDeadline || null, depositAmount: offerForm.depositAmount || null, depositDueDate: offerForm.depositDueDate || null, tuitionCommitment: offerForm.tuitionCommitment || null }) }, t("opCreateError"));
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : t("opCreateError"));
    } finally {
      setBusy(false);
    }
  };

  const patch = async (payload: Record<string, unknown>) => {
    setBusy(true);
    setActionError("");
    try {
      await sendJson("/api/offers", { method: "PATCH", body: JSON.stringify({ profileId, ...payload }) }, t("opUpdateError"));
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : t("opUpdateError"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    await fetch(`/api/offers?profileId=${profileId}&id=${id}`, { method: "DELETE" });
    await reload();
  };

  if (loading && data.offers.length === 0) return <Loading label={t("opLoading")} />;

  return (
    <div className="space-y-4">
      <JourneyCard
        title={t("opTitle")}
        subtitle={t("opSubtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <Pill tone="slate">{data.summary.total}</Pill>
            {data.summary.pending > 0 && <Pill tone="warn">{t("opPendingSummary", { count: data.summary.pending })}</Pill>}
            {data.summary.accepted > 0 && <Pill tone="good">{t("opAcceptedSummary", { count: data.summary.accepted })}</Pill>}
          </div>
        }
      >
        {error && <ErrorNote message={error} />}
        <InlineAlert message={actionError} onDismiss={() => setActionError("")} className="mb-3" />
        <p className="text-sm text-slate-500 dark:text-slate-400">{t("opCreatedNote")}</p>
        <details className="mt-3 rounded-surface border border-slate-200 p-3 dark:border-slate-700">
          <summary className="cursor-pointer text-sm font-bold text-indigo-700 dark:text-indigo-300">{t("opRecordOffer")}</summary>
          <form onSubmit={createOffer} className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="text-sm font-semibold">{t("opApplication")}<select required className={`${inputClass} mt-1`} value={offerForm.applicationId} onChange={(e) => setOfferForm({ ...offerForm, applicationId: e.target.value })}><option value="">{t("opChooseApplication")}</option>{applications.map((a) => <option key={a.id} value={a.id}>{a.universityName}{a.programName ? ` · ${a.programName}` : ""}</option>)}</select></label>
            <label className="text-sm font-semibold">{t("opStatus")}<select className={`${inputClass} mt-1`} value={offerForm.status} onChange={(e) => setOfferForm({ ...offerForm, status: e.target.value })}>{OFFER_STATUSES.map((s) => <option key={s} value={s}>{t(`opStatus_${s}` as never)}</option>)}</select></label>
            <label className="text-sm font-semibold">{t("opDecidedOn")}<input type="date" className={`${inputClass} mt-1`} value={offerForm.decidedAt} onChange={(e) => setOfferForm({ ...offerForm, decidedAt: e.target.value })} /></label>
            <label className="text-sm font-semibold">{t("opRespondBy")}<input type="date" className={`${inputClass} mt-1`} value={offerForm.responseDeadline} onChange={(e) => setOfferForm({ ...offerForm, responseDeadline: e.target.value })} /></label>
            <label className="text-sm font-semibold">{t("opDepositAmount")}<input type="number" min="0" step="1" className={`${inputClass} mt-1`} value={offerForm.depositAmount} onChange={(e) => setOfferForm({ ...offerForm, depositAmount: e.target.value })} /></label>
            <label className="text-sm font-semibold">{t("opDepositDue")}<input type="date" className={`${inputClass} mt-1`} value={offerForm.depositDueDate} onChange={(e) => setOfferForm({ ...offerForm, depositDueDate: e.target.value })} /></label>
            <label className="text-sm font-semibold sm:col-span-2">{t("opTuitionCommitment")}<input type="number" min="0" step="1" className={`${inputClass} mt-1`} value={offerForm.tuitionCommitment} onChange={(e) => setOfferForm({ ...offerForm, tuitionCommitment: e.target.value })} /></label>
            <Button variant="unstyled" type="submit" disabled={busy || !applications.length} className="min-h-11 rounded-surface bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{t("opSaveOffer")}</Button>
          </form>
        </details>
      </JourneyCard>

      {data.offers.length === 0 ? (
        <Empty title={t("opEmptyTitle")} hint={t("opEmptyHint")} />
      ) : (
        data.offers.map((o) => (
          <JourneyCard
            key={o.id}
            title={o.application?.universityName ?? t("opOfferFallback")}
            subtitle={o.application?.programName ?? undefined}
            action={
              <div className="flex items-center gap-2">
                <select
                  className={`${inputClass} w-auto`}
                  value={o.status}
                  disabled={busy}
                  onChange={(e) => void patch({ id: o.id, status: e.target.value, decidedAt: o.status === "pending" ? new Date().toISOString().slice(0, 10) : o.decidedAt })}
                >
                  {OFFER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {t(`opStatus_${s}` as never)}
                    </option>
                  ))}
                </select>
                <Button size="sm" variant="danger" onClick={() => void remove(o.id)} aria-label={t("opDeleteOffer")}>
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            }
          >
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label={t("opDecidedOn")}>
                    <input type="date" className={inputClass} defaultValue={o.decidedAt ?? ""} onChange={(e) => void patch({ id: o.id, decidedAt: e.target.value })} />
                  </Field>
                  <Field label={t("opRespondBy")}>
                    <input type="date" className={inputClass} defaultValue={o.responseDeadline ?? ""} onChange={(e) => void patch({ id: o.id, responseDeadline: e.target.value })} />
                  </Field>
                  <Field label={t("opDepositDue")}>
                    <input type="date" className={inputClass} defaultValue={o.depositDueDate ?? ""} onChange={(e) => void patch({ id: o.id, depositDueDate: e.target.value })} />
                  </Field>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label={t("opDepositAmount")}>
                    <input
                      type="number"
                      className={inputClass}
                      min={0}
                      step={1}
                      defaultValue={o.depositAmount ?? ""}
                      onBlur={(e) => void patch({ id: o.id, depositAmount: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  </Field>
                  <Field label={t("opTuitionCommitment")} hint={t("opTuitionHint")}>
                    <input
                      type="number"
                      className={inputClass}
                      min={0}
                      step={1}
                      defaultValue={o.tuitionCommitment ?? ""}
                      onBlur={(e) => void patch({ id: o.id, tuitionCommitment: e.target.value === "" ? null : Number(e.target.value) })}
                    />
                  </Field>
                </div>
                <Field label={t("opOfferLetter")}>
                  <input
                    className={inputClass}
                    placeholder={t("opOfferLetterPlaceholder")}
                    defaultValue={o.offerLetterUrl ?? ""}
                    onBlur={(e) => void patch({ id: o.id, offerLetterUrl: e.target.value })}
                  />
                </Field>
                <Field label={t("opConditions")} hint={t("opConditionsHint")}>
                  <textarea
                    className={`${inputClass} h-20`}
                    defaultValue={o.conditions ?? ""}
                    onBlur={(e) => void patch({ id: o.id, conditions: e.target.value })}
                  />
                </Field>
                {o.offerLetterUrl && (
                  <SourceTag url={o.offerLetterUrl} name={o.offerLetterName ?? t("opOfficialLetter")} lastVerified={o.decidedAt} />
                )}
              </div>

              {/* SPEC §24: explicit, itemised funding — never "full funding". */}
              <div data-offer-funding={o.id} data-funding-scenario={o.funding.scenario} data-tuition-remaining={o.funding.tuitionRemaining??"unknown"} className="rounded-surface bg-slate-50 p-3 dark:bg-slate-800/60">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("opFundingTitle")}</h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t(o.funding.tuitionBasis==="published_annual_usd"?"opTuitionBasisAnnual":o.funding.tuitionBasis==="offer_recorded_usd"?"opTuitionBasisRecorded":"opTuitionBasisUnknown")}</p>
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("opFundingNominal")}</p>
                <dl className="mt-2 space-y-1 text-sm">
                  <Line label={t("lineTuition")} value={o.funding.tuition} />
                  <Line label={t("opConfirmedScholarship")} value={o.funding.scholarship} tone="good" />
                  <Line label={t("opConfirmedAid")} value={o.funding.aid} tone="good" />
                  <Line label={t("opOtherConfirmed")} value={o.funding.otherConfirmed} tone="good" />
                  <Line label={t("opTuitionAllocated")} value={o.funding.confirmedAllocatedToTuition} />
                  <Line label={t("opTuitionRemaining")} value={o.funding.tuitionRemaining} tone="warn" />
                  <Line label={t("lineDepositNow")} value={o.funding.payableNow.amount} tone="warn" />
                </dl>
                {o.funding.payableNow.dueDate && <p className="mt-1 text-sm text-slate-500">{t("opDuePayee", { date: o.funding.payableNow.dueDate, payee: o.funding.payableNow.payee })}</p>}
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-sm text-slate-500 dark:text-slate-400">
                  {o.funding.confirmedNotAllocatedToTuition>0&&<li>{t("opFundingRestricted",{amount:formatMoney(o.funding.confirmedNotAllocatedToTuition,"USD")})}</li>}
                  {o.funding.conditionalTotal>0&&<li>{t("opFundingConditional",{amount:formatMoney(o.funding.conditionalTotal,"USD")})}</li>}
                  {o.funding.repayableTotal>0&&<li>{t("fpLoanNote",{amount:formatMoney(o.funding.repayableTotal,"USD")})}</li>}
                  <li>{t("opFundingTiming")}</li>
                </ul>
                {o.status === "accepted" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => onNavigateTab("funding")}>{t("opManageFunding")}</Button>
                    <Button size="sm" variant="outline" onClick={() => onNavigateTab("visa")}>{t("opStartVisa")}</Button>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">{t("opFundingLocked")}</p>
                )}
              </div>
            </div>
          </JourneyCard>
        ))
      )}
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="money" className="mt-2" />
    </div>
  );
}

function Line({ label, value, tone = "slate" }: { label: string; value: number | null; tone?: "slate" | "good" | "warn" }) {
  const t = useTranslations("journey");
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
      <dd
        className={`font-bold tabular-nums ${
          tone === "good" ? "text-emerald-600 dark:text-emerald-400" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-slate-900 dark:text-white"
        }`}
      >
        {formatMoney(value,"USD",{placeholder:t("opAmountUnknown")})}
      </dd>
    </div>
  );
}

// ===========================================================================
// POST-ADMISSION OFFER COMPARISON (spec §24)
// ===========================================================================
export function PostAdmissionOfferMatrix({
  profileId,
  onNavigateTab,
}: {
  profileId: number;
  onNavigateTab: (tab: string) => void;
}) {
  const t = useTranslations("journey");
  const { data, loading, error, reload } = useResource<OffersData>(
    useCallback(() => getJson<OffersData>(`/api/offers?profileId=${profileId}`, t("opLoadError")), [profileId, t]),
    [profileId],
    { initial: { offers: [], summary: { total: 0, pending: 0, accepted: 0, rejected: 0 } }, errorFallback: t("opLoadError") }
  );

  if (loading && data.offers.length === 0) return <Loading label={t("pamLoading")} />;
  const amount = (value: number | null) => formatMoney(value, "USD", { placeholder: t("opAmountUnknown") });
  const visaYears = (value: number | null | undefined) =>
    value == null ? t("opAmountUnknown") : `${formatNumber(value, { placeholder: t("opAmountUnknown") })} ${t(value === 1 ? "pamYear" : "pamYears")}`;

  return (
    <div className="space-y-4">
      <JourneyCard
        title={t("pamTitle")}
        subtitle={t("pamSubtitle")}
        action={<Pill tone="slate">{data.offers.length}</Pill>}
      >
        {error && <ErrorNote message={error} />}
        {data.offers.length === 0 ? (
          <Empty
            title={t("pamEmptyTitle")}
            hint={t("pamEmptyHint")}
            action={<Button size="sm" onClick={() => onNavigateTab("offers")}>{t("pamAddOffer")}</Button>}
          />
        ) : (
          <>
            <details className="mb-3 rounded-surface border border-border bg-well px-3">
              <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-ink-heading">{t("pamMethodTitle")}</summary>
              <p className="pb-3 text-sm leading-relaxed text-ink-secondary">{t("pamMethodNote")}</p>
            </details>
            <div className="overflow-x-auto rounded-surface border border-slate-200 dark:border-slate-700">
              <table className="w-full border-collapse text-left text-xs">
                <caption className="sr-only">{t("pamCaption")}</caption>
                <thead className="bg-slate-50 dark:bg-slate-800">
                  <tr>
                    <th scope="col" className="sticky left-0 z-10 min-w-32 bg-slate-50 px-3 py-3 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{t("pamField")}</th>
                    {data.offers.map((offer) => (
                      <th key={offer.id} scope="col" className="min-w-44 px-3 py-3 align-top font-bold text-slate-800 dark:text-slate-100">
                        <span className="block break-words">{offer.application?.universityName ?? t("opOfferFallback")}</span>
                        {offer.application?.programName && <span className="mt-1 block break-words font-normal text-slate-500 dark:text-slate-400">{offer.application.programName}</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  <MatrixRow label={t("pamStatus")} offers={data.offers} value={(offer) => OFFER_STATUSES.includes(offer.status)?t(`opStatus_${offer.status}` as never):t("opAmountUnknown")} />
                </tbody>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  <tr><th scope="rowgroup" colSpan={data.offers.length + 1} className="bg-well px-3 py-2 text-left text-sm font-bold text-ink-heading">{t("pamCostsGroup")}</th></tr>
                  <MatrixRow label={t("opTuitionBasisLabel")} offers={data.offers} value={offer=>t(offer.funding.tuitionBasis==="published_annual_usd"?"opTuitionBasisAnnual":offer.funding.tuitionBasis==="offer_recorded_usd"?"opTuitionBasisRecorded":"opTuitionBasisUnknown")} />
                  <MatrixRow label={t("pamTuition")} offers={data.offers} value={(offer) => amount(offer.funding.tuition)} numeric />
                  <MatrixRow
                    label={t("pamConfirmedAwards")}
                    offers={data.offers}
                    numeric
                    value={(offer) => amount(offer.funding.scholarship + offer.funding.aid)}
                  />
                  <MatrixRow
                    label={t("pamNetAnnualCost")}
                    offers={data.offers}
                    numeric
                    value={(offer) => amount(offer.funding.tuitionRemaining)}
                  />
                  <MatrixRow label={t("opTuitionAllocated")} offers={data.offers} value={(offer)=>amount(offer.funding.confirmedAllocatedToTuition)} numeric />
                  <MatrixRow label={t("opRepayableLoans")} offers={data.offers} value={(offer)=>amount(offer.funding.repayableTotal)} numeric />
                </tbody>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                  <tr><th scope="rowgroup" colSpan={data.offers.length + 1} className="bg-well px-3 py-2 text-left text-sm font-bold text-ink-heading">{t("pamDatesGroup")}</th></tr>
                  <MatrixRow label={t("pamDeposit")} offers={data.offers} value={(offer) => amount(offer.funding.deposit)} numeric />
                  <MatrixRow label={t("pamDepositDue")} offers={data.offers} value={(offer) => offer.funding.depositDueDate ?? t("opAmountUnknown")} />
                  <MatrixRow label={t("pamResponseDeadline")} offers={data.offers} value={(offer) => offer.responseDeadline ?? t("opAmountUnknown")} />
                </tbody>
                <tbody>
                  <MatrixRow label={t("pamPostStudyWork")} offers={data.offers} value={(offer) => visaYears(offer.application?.postStudyWorkVisaYears)} />
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => onNavigateTab("offers")}>{t("pamManageOffers")}</Button>
          <Button size="sm" variant="ghost" onClick={() => void reload()}>{t("pamRefresh")}</Button>
        </div>
      </JourneyCard>
      <AppNote kind="money" />
    </div>
  );
}

function MatrixRow({
  label,
  offers,
  value,
  numeric = false,
}: {
  label: string;
  offers: OfferRow[];
  value: (offer: OfferRow) => string;
  numeric?: boolean;
}) {
  return (
    <tr>
      <th scope="row" className="sticky left-0 z-[1] min-w-32 bg-white px-3 py-3 font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">{label}</th>
      {offers.map((offer) => (
        <td key={offer.id} className={`min-w-44 break-words px-3 py-3 text-slate-800 dark:text-slate-100 ${numeric ? "tabular-nums font-semibold" : ""}`}>
          {value(offer)}
        </td>
      ))}
    </tr>
  );
}

// ===========================================================================
// RECOMMENDATION MANAGER (spec §19)
// ===========================================================================

interface RecRow {
  id: number;
  applicationId: number;
  recommenderName: string;
  recommenderEmail: string | null;
  relationship: string | null;
  recommenderType: string | null;
  status: string;
  dueDate: string | null;
  instructions: string | null;
  isPrivate: boolean;
  application: { id: number; universityName: string; programName: string; deadline: string | null } | null;
}
interface RecData {
  statuses: readonly string[];
  types: readonly string[];
  requests: RecRow[];
  summary: { total: number; submitted: number; outstanding: number; notRequested: number };
  instructionsTemplate: string;
}

const REC_STATUSES = ["not_requested", "requested", "opened", "submitted"];

export function RecommendationManagerPanel({ profileId, applicationId, universityName, availableApplications = [] }: {
  profileId: number;
  applicationId?: number | null;
  universityName?: string | null;
  availableApplications?: ApplicationSummary[];
}) {
  const locale = useLocale();
  const t = useTranslations("journey");
  const ts = useTranslations("samples");
  const { data, loading, error, reload } = useResource<RecData>(
    useCallback(() => getJson<RecData>(`/api/recommendations?profileId=${profileId}`, t("rmLoadError")), [profileId, t]),
    [profileId],
    { initial: { statuses: REC_STATUSES, types: ["academic", "professional", "personal", "research"], requests: [], summary: { total: 0, submitted: 0, outstanding: 0, notRequested: 0 }, instructionsTemplate: "" }, errorFallback: t("rmLoadError") }
  );
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [actionError, setActionError] = useState("");
  const [form, setForm] = useState(() => ({ applicationId: applicationId == null ? "" : String(applicationId), recommenderName: "", recommenderEmail: "", relationship: "", dueDate: "" }));

  // Each new request needs a real application, even the very first one.
  // In a selected workspace only show its rows, including in the counters.
  const applications = new Map<number, { universityName: string; programName: string | null }>();
  for (const app of availableApplications) applications.set(app.id, app);
  for (const row of data.requests) {
    if (row.application && !applications.has(row.applicationId)) applications.set(row.applicationId, row.application);
  }
  if (applicationId != null && universityName && !applications.has(applicationId)) {
    applications.set(applicationId, { universityName, programName: null });
  }
  const requests = applicationId == null ? data.requests : data.requests.filter(row => row.applicationId === applicationId);
  const submitted = requests.filter(row => row.status === "submitted").length;
  const outstanding = requests.length - submitted;
  const statusLabels: Record<string, string> = {
    not_requested: t("recStatusNotRequested"), requested: t("recStatusRequested"),
    opened: t("recStatusOpened"), submitted: t("recStatusSubmitted"),
  };

  const add = async () => {
    if (!form.applicationId || !form.recommenderName.trim()) return;
    setActionError("");
    setBusy(true);
    try {
      await sendJson(
        "/api/recommendations",
        { method: "POST", body: JSON.stringify({ profileId, ...form, applicationId: Number(form.applicationId) }) },
        t("rmAddError")
      );
      setForm({ applicationId: applicationId == null ? "" : String(applicationId), recommenderName: "", recommenderEmail: "", relationship: "", dueDate: "" });
      setAdding(false);
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : t("rmAddError"));
    } finally {
      setBusy(false);
    }
  };

  const mutate = async (url: string, init: RequestInit) => {
    setActionError("");
    try {
      await sendJson(url, init, t("rmUpdateError"));
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : t("rmUpdateError"));
    }
  };
  const patch = (payload: Record<string, unknown>) =>
    mutate("/api/recommendations", { method: "PATCH", body: JSON.stringify({ profileId, ...payload }) });

  const remove = (id: number) =>
    mutate(`/api/recommendations?profileId=${profileId}&id=${id}`, { method: "DELETE" });

  if (loading && data.requests.length === 0) return <Loading label={t("rmLoading")} />;

  return (
    <div className="space-y-4">
      <JourneyCard
        title={local(locale, "Tavsiyanomalar", "Recommendation letters", "Рекомендательные письма")}
        subtitle={t("rmSubtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <Pill tone="slate">{requests.length}</Pill>
            {outstanding > 0 && <Pill tone="warn">{t("rmOutstandingPill", { n: outstanding })}</Pill>}
            {submitted > 0 && <Pill tone="good">{t("rmSubmittedPill", { n: submitted })}</Pill>}
            {applications.size > 0 && <Button size="sm" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />{t("rmAdd")}</Button>}
          </div>
        }
      >
        {error && <ErrorNote message={error} />}
        <InlineAlert message={actionError} onDismiss={() => setActionError("")} className="mb-3" />

        {adding && (
          <div className="mb-4 grid gap-2 rounded-surface border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-5 dark:border-slate-700">
            <Field label={t("secApplication")}>
              <select disabled={applicationId != null} className={inputClass} value={form.applicationId} onChange={(e) => setForm({ ...form, applicationId: e.target.value })}>
                <option value="">{t("rmChoose")}</option>
                {[...applications.entries()].map(([id, a]) => (
                  <option key={id} value={id}>
                    {a.universityName}{a.programName ? " — " + a.programName : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("rmFieldName")}>
              <input className={inputClass} value={form.recommenderName} onChange={(e) => setForm({ ...form, recommenderName: e.target.value })} />
            </Field>
            <Field label={t("rmFieldEmail")}>
              <input type="email" className={inputClass} value={form.recommenderEmail} onChange={(e) => setForm({ ...form, recommenderEmail: e.target.value })} />
            </Field>
            <Field label={t("rmFieldRelationship")}>
              <input className={inputClass} placeholder={t("rmRelationshipPlaceholder")} value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} />
            </Field>
            <Field label={t("rmFieldDue")} hint={t("rmDueHint")}>
              <input type="date" className={inputClass} value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
            </Field>
            <div className="sm:col-span-2 lg:col-span-5">
              <Button onClick={add} disabled={busy || !form.applicationId || !form.recommenderName.trim()}>{t("rmSave")}</Button>
            </div>
          </div>
        )}

        <p className="flex items-start gap-1.5 text-sm text-slate-500 dark:text-slate-400">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          {local(locale, "Xat avtomatik yuborilmaydi. So‘rovni o‘zingiz yuboring va holatini shu yerda yangilang.",
            "No email is sent automatically. Send the request yourself and update its status here.",
            "Письмо не отправляется автоматически. Отправьте запрос сами и обновите статус здесь.")}
        </p>
      </JourneyCard>

      {/* Copyable request e-mail first, then complete letters to show a recommender. */}
      <details className="rounded-overlay border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 sm:px-5">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control text-sm font-bold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100 dark:ring-indigo-500/25">
            <Mail aria-hidden className="h-4 w-4" />
          </span>
          <span className="min-w-0 break-words">{ts("lorDrawerTitle")}</span>
        </summary>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">{ts("lorDrawerHint")}</p>
        <SampleExemplarBar
          group="lor"
          className="mt-3"
          defaultOpen
          sort={(a, b) => Number(b.kind === "requestEmail") - Number(a.kind === "requestEmail")}
        />
      </details>

      {error && !requests.length ? null : requests.length === 0 ? (
        <Empty title={t("rmEmptyTitle")} hint={t("rmEmptyHint")} />
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {requests.map((r) => (
            <div key={r.id} className="sb-card-hover rounded-surface border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{r.recommenderName}</p>
                  <p className="text-sm text-slate-500">
                    {r.application?.universityName ?? t("secApplication")}
                    {r.relationship && ` · ${r.relationship}`}
                  </p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <select aria-label={r.recommenderName} className={`${inputClass} w-auto max-w-full`} value={r.status} onChange={(e) => void patch({ id: r.id, status: e.target.value })}>
                    {REC_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {statusLabels[s]}
                      </option>
                    ))}
                  </select>
                  <Button size="sm" variant="danger" onClick={() => void remove(r.id)} aria-label={t("rmRemoveAria", { name: r.recommenderName })}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Field label={t("rmFieldDue")}>
                  <input type="date" className={inputClass} defaultValue={r.dueDate ?? ""} onChange={(e) => void patch({ id: r.id, dueDate: e.target.value })} />
                </Field>
                <Field label={t("rmFieldEmail")}>
                  <input type="email" className={inputClass} defaultValue={r.recommenderEmail ?? ""} onBlur={(e) => void patch({ id: r.id, recommenderEmail: e.target.value })} />
                </Field>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                {r.recommenderEmail && (
                  <a
                    href={`mailto:${r.recommenderEmail}?subject=${encodeURIComponent(`Recommendation request — ${r.application?.universityName ?? "my application"}`)}&body=${encodeURIComponent(r.instructions ?? data.instructionsTemplate)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
                  >
                    <Mail className="h-3.5 w-3.5" />{local(locale, "Xatni pochtada ochish", "Open email draft", "Открыть черновик письма")}</a>
                )}
                <Button variant="unstyled"
                  type="button"
                  onClick={() => {
                    if (!navigator.clipboard) {
                      setActionError(local(locale, "Nusxa olish imkoni yo‘q.", "Clipboard unavailable.", "Буфер обмена недоступен."));
                      return;
                    }
                    void navigator.clipboard.writeText(r.instructions ?? data.instructionsTemplate).then(() => {
                      setCopied(r.id);
                      setTimeout(() => setCopied(null), 1500);
                    }).catch(() => setActionError(local(locale, "Matn nusxalanmadi.", "Could not copy the message.", "Не удалось скопировать текст.")));
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:underline"
                >
                  <Copy className="h-3.5 w-3.5" /> {copied === r.id ? t("rmCopied") : t("rmCopyMessage")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void patch({ id: r.id, status: "submitted" })}>
                  <Check className="h-3 w-3" />{t("rmMarkSubmitted")}</Button>
              </div>

              <Field label={t("rmWhatToAsk")} hint={t("rmWhatToAskHint")}>
                <textarea
                  className={`${inputClass} mt-1 h-20 text-sm`}
                  defaultValue={r.instructions ?? ""}
                  placeholder={data.instructionsTemplate}
                  onBlur={(e) => void patch({ id: r.id, instructions: e.target.value })}
                />
              </Field>
            </div>
          ))}
        </div>
      )}
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="ai" className="mt-2" />
    </div>
  );
}

// ===========================================================================
// MY FUNDING PLAN (spec §9)
// ===========================================================================

interface FundingLine {
  key: string;
  label: string;
  cost: number | null;
  covered: number | null;
  gap: number | null;
}
interface FundingData {
  costLines: { key: string; label: string }[];
  oneOffCosts: { key: string; label: string; amountUsd: number | null; estimated: boolean }[];
  application: { id: number; universityName: string; programName: string } | null;
  university: { id: number; name: string; country: string; city: string; sourceUrl: string | null; lastVerifiedAt: string | null } | null;
  annualCost: number | null;
  estimatedLines: string[];
  unknownLines: string[];
  plan: {
    scenario: FundingScenario;
    securedAllocatedTotal: number;
    repayableTotal: number;
    annualCost: number | null;
    currency: string;
    scholarshipTotal: number;
    ownContributionTotal: number;
    securedTotal: number;
    projectedTotal: number;
    fundingGap: number | null;
    securedGap: number | null;
    isCovered: boolean | null;
    byLine: FundingLine[];
    openActions: { name: string; kind: string; amountUsd: number; status: string }[];
  };
  items: { id: number; kind: string; kindLabel: string; name: string; amountUsd: number; status: string; covers: string | null; notes: string | null }[];
  gapActions: { gap: number | null; scholarships: { id: number; title: string; provider: string; amountUsdValue: number; tuitionCoverage: string; deadlineDate: string | null; country: string | null; coversGap: boolean; saved: boolean; annualComparable:boolean;awardAmount:number|null;awardCurrency:string|null;awardPeriod:string|null }[]; tab: string; cta: string };
  benchmarkSource?: { country: string; name: string; url: string; notes: string; defaultCurrency: string };
  countries?: string[];
}

const FUNDING_KINDS = ["scholarship", "aid", "family", "savings", "loan", "other"];
const FUNDING_STATUSES = ["planned", "applied", "awarded", "confirmed", "declined"] as const;
const FUNDING_SCENARIOS = ["confirmed", "optimistic"] as const;
const FUNDING_CURRENCY_CODES = Object.keys(CURRENCY_RATES_TO_USD);
const FUNDING_COUNTRIES = Object.keys(COUNTRY_COST_BENCHMARKS);

export function FinancialPlanPanel({ profileId, applicationId, onNavigateTab }: { profileId: number; applicationId?: number | null; onNavigateTab: (t: string) => void }) {
  const t = useTranslations("journey");
  const locale = useLocale() as "en" | "uz" | "ru";
  const displayCountry = (country: string) => localizeCountry(country, locale);
  const amountDescriptionId = React.useId();
  const formId = React.useId();
  const [countryOverride, setCountryOverride] = useState<string>("");
  const [displayCurrency, setDisplayCurrency] = useState<string>("USD");
  const [scenarioChoice, setScenarioChoice] = useState<{ profileId: number; value: FundingScenario }>({ profileId, value: "confirmed" });
  const scenario = scenarioChoice.profileId === profileId ? scenarioChoice.value : "confirmed";
  const { data, loading, error, reload } = useResource<FundingData>(
    useCallback(() => {
      const params = new URLSearchParams({ profileId: String(profileId) });
      if (applicationId != null) params.set("applicationId", String(applicationId));
      if (countryOverride) params.set("country", countryOverride);
      // The API returns USD amounts. Display conversion is local so changing
      // currency keeps the current figures, chart selection and draft visible.
      params.set("scenario",scenario);
      params.set("locale", locale);
      return getJson<FundingData>(`/api/funding?${params.toString()}`, t("fpLoadError"));
    }, [profileId, applicationId, countryOverride, scenario, locale, t]),
    [profileId, applicationId, countryOverride, scenario, locale],
    {
      initial: {
        costLines: [],
        oneOffCosts: [],
        application: null,
        university: null,
        annualCost: null,
        estimatedLines: [],
        unknownLines: [],
        plan: {
          scenario: "confirmed",
          securedAllocatedTotal: 0,
          repayableTotal: 0,
          annualCost: null,
          currency: "USD",
          scholarshipTotal: 0,
          ownContributionTotal: 0,
          securedTotal: 0,
          projectedTotal: 0,
          fundingGap: null,
          securedGap: null,
          isCovered: null,
          byLine: [],
          openActions: [],
        },
        items: [],
        gapActions: { gap: null, scholarships: [], tab: "scholarships", cta: "" },
      },
      errorFallback: t("fpLoadError"),
    }
  );
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ kind: "scholarship", name: "", amountUsd: "", status: "planned", covers: [] as string[], notes: "" });
  const [gapPicks, setGapPicks] = useState<Record<number, boolean>>({});

  const mutate = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    try {
      await action();
      await reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("fpSaveError"));
    } finally {
      setBusy(false);
    }
  };

  const add = async () => {
    if (!form.name.trim()) return;
    const amount = parseRecordedFundingUsd(form.amountUsd);
    if (amount == null) {
      setActionError(t("fpUsdAmountInvalid"));
      return;
    }
    await mutate(async () => {
      await sendJson(
        "/api/funding",
        { method: "POST", body: JSON.stringify({ profileId, ...form, amountUsd: amount, applicationId: applicationId ?? null }) },
        t("fpSaveError")
      );
      setForm({ kind: "scholarship", name: "", amountUsd: "", status: "planned", covers: [], notes: "" });
      setAddOpen(false);
    });
  };

  const addGapScholarship = async (scholarship: FundingData["gapActions"]["scholarships"][number]) => {
    if (!scholarship.annualComparable) {
      setActionError(t("fpAnnualUnknown"));
      return;
    }
    if (data.items.some((item) => item.kind === "scholarship" && item.name === scholarship.title)) return;
    await mutate(() => sendJson("/api/funding", {
      method: "POST",
      body: JSON.stringify({ profileId, applicationId: applicationId ?? null, kind: "scholarship", name: scholarship.title, amountUsd: scholarship.amountUsdValue, status: "planned", covers: ["tuition"] }),
    }, t("fpSaveError")));
  };

  const remove = async (id: number) => {
    const params = new URLSearchParams({ profileId: String(profileId), id: String(id) });
    if (applicationId != null) params.set("applicationId", String(applicationId));
    await mutate(() => sendJson(`/api/funding?${params}`, { method: "DELETE" }, t("fpUpdateError")));
  };

  const scenarioReady = !loading && data.plan.scenario === scenario && !error;
  const annualCost = data.annualCost;
  const gap = data.plan.fundingGap;
  const trackedScholarships = new Set(data.items.filter((item) => item.kind === "scholarship").map((item) => item.name));
  const previewedAwards = data.gapActions.scholarships.filter((award) => award.annualComparable && gapPicks[award.id] && !trackedScholarships.has(award.title));
  const nominalGap = gap == null ? null : Math.max(0, gap - previewedAwards.reduce((sum, award) => sum + award.amountUsdValue, 0));
  const secured = data.plan.securedAllocatedTotal;
  const covered = annualCost != null && gap != null ? Math.max(0, annualCost - gap) : null;
  const confirmedCoverage = covered == null ? null : Math.min(secured, covered);
  const conditionalCoverage = covered == null ? 0 : Math.max(0, covered - secured);
  const coveragePct = covered != null && annualCost != null && annualCost > 0
    ? Math.round(covered / annualCost * 100)
    : null;
  const activeCountry = countryOverride || data.benchmarkSource?.country || data.university?.country || "United States";
  const money = (value: number | null) => value == null
    ? t("fpAmountUnknown")
    : `${displayCurrency === "USD" ? "" : "≈ "}${formatCurrencyAmount(value, displayCurrency)}`;
  const costLabel = (key: string, fallback: string) => t.has(`fpCosts.${key}` as never) ? t(`fpCosts.${key}` as never) : fallback;
  const kindLabel = (key: string, fallback: string) => t.has(`fpKinds.${key}` as never) ? t(`fpKinds.${key}` as never) : fallback;

  return (
    <div className="space-y-4">
      <InlineAlert message={actionError} onDismiss={() => setActionError("")} />
      <JourneyCard
        tone="hero"
        title={t("fpAnnualBudget")}
        subtitle={data.application
          ? [data.application.universityName, data.application.programName].filter(Boolean).join(" · ")
          : data.university?.name ?? t("fpCountryBasis", { country: displayCountry(activeCountry) })}
        action={
          <Button size="sm" variant="outline" className="min-h-11 print:hidden" onClick={() => window.print()} disabled={!scenarioReady} title={t("fpPrintSummaryHint")}>
            <Printer className="h-4 w-4" aria-hidden />
            {t("fpPrintSummary")}
          </Button>
        }
      >
        <div className={chart.overview}>
          <div>
            <div role="group" aria-label={t("fpScenario")} className="flex flex-wrap gap-2">
              {FUNDING_SCENARIOS.map((value) => (
                <Button
                  key={value}
                  size="sm"
                  variant={scenario === value ? "secondary" : "outline"}
                  className="min-h-11"
                  aria-pressed={scenario === value}
                  data-scenario-choice={value}
                  onClick={() => setScenarioChoice({ profileId, value })}
                >
                  {t(value === "confirmed" ? "fpConfirmedView" : "fpPossibleView")}
                </Button>
              ))}
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {t(scenario === "confirmed" ? "fpConfirmedViewHint" : "fpPossibleViewHint")}
            </p>

            {error && (
              <div className="mt-3 space-y-2">
                <ErrorNote message={error} />
                <Button variant="outline" onClick={() => void reload()}>{t("fpRetry")}</Button>
              </div>
            )}
            {!scenarioReady && !error && <div className="mt-4"><Loading label={t("fpScenarioLoading")} /></div>}

            {scenarioReady && (
              <div className="mt-4 space-y-4" data-funding-scenario={scenario} data-funding-gap={gap ?? "unknown"}>
                <dl className={chart.metrics} data-wide={money(annualCost).length > 11}>
                  <FundingMetric label={t(annualCost != null && data.estimatedLines.length > 0 ? "fpEstimatedYearlyCost" : "fpYearlyCost")} value={money(annualCost)} />
                  <FundingMetric label={t("fpConfirmedCoverage")} value={money(confirmedCoverage)} tone="good" />
                  <FundingMetric
                    label={t(scenario === "confirmed" ? "fpStillNeeded" : "fpPossibleGap")}
                    value={money(gap)}
                    tone={gap == null ? "neutral" : gap > 0 ? "warn" : "good"}
                  />
                </dl>

                {coveragePct != null && annualCost != null && gap != null ? (
                  <div>
                    <div className="flex flex-wrap justify-between gap-x-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                      <span>{t("fpAnnualCoverage")}</span>
                      <span className="tabular-nums">{t("fpCoveragePercent", { pct: coveragePct })}</span>
                    </div>
                    <div aria-hidden="true" className="mt-2 flex h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div className="bg-emerald-600 dark:bg-emerald-500" style={{ width: `${((confirmedCoverage ?? 0) / annualCost) * 100}%` }} />
                      <div className="bg-indigo-500 dark:bg-indigo-400" style={{ width: `${(conditionalCoverage / annualCost) * 100}%` }} />
                      <div className="bg-amber-500 dark:bg-amber-400" style={{ width: `${(gap / annualCost) * 100}%` }} />
                    </div>
                    <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700 dark:text-slate-200">
                      <li><span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-full bg-emerald-600 dark:bg-emerald-500" />{t("fpConfirmedCoverage")}</li>
                      {scenario === "optimistic" && <li><span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />{t("fpPossibleCoverage", { amount: money(conditionalCoverage) })}</li>}
                      <li><span aria-hidden className="mr-1.5 inline-block size-2.5 rounded-full bg-amber-500 dark:bg-amber-400" />{t("fpStillNeeded")}</li>
                    </ul>
                  </div>
                ) : annualCost === 0 ? (
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t("fpZeroCost")}</p>
                ) : (
                  <p className="rounded-control bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {data.unknownLines.length > 0
                      ? t("fpUnknownCostsMessage", { lines: data.plan.byLine.filter((line) => line.cost == null).map((line) => costLabel(line.key, line.label)).join(", ") })
                      : t("fpGapUnavailable")}
                  </p>
                )}
                {Boolean(data.plan.repayableTotal) && <p className="text-sm text-amber-800 dark:text-amber-300">{t("fpLoanNote", { amount: money(data.plan.repayableTotal) })}</p>}
                {displayCurrency !== "USD" && <p className="text-sm text-slate-600 dark:text-slate-300">{t("fpCurrencyEstimate", { currency: displayCurrency })}</p>}
              </div>
            )}
          </div>
          {scenarioReady && annualCost != null && annualCost > 0 && knownAnnualCostTotal(data.plan.byLine) === annualCost && (
            <AnnualCostChart lines={data.plan.byLine} total={annualCost}
              estimated={data.estimatedLines} money={money} />
          )}
        </div>

        <details className="mt-4 border-t border-slate-200 pt-1 dark:border-slate-700">
          <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{t("fpSettingsSources")}</summary>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("fpBenchmarkCountry")}>
              <select className={inputClass} value={activeCountry} onChange={(event) => setCountryOverride(event.target.value)}>
                {!FUNDING_COUNTRIES.includes(activeCountry) && <option value={activeCountry}>{displayCountry(activeCountry)}</option>}
                {(data.countries ?? FUNDING_COUNTRIES).map((country) => (
                  <option key={country} value={country}>{displayCountry(country)} ({COUNTRY_COST_BENCHMARKS[country]?.defaultCurrency ?? "USD"})</option>
                ))}
              </select>
            </Field>
            <Field label={t("fpDisplayCurrency")}>
              <select className={inputClass} value={displayCurrency} onChange={(event) => setDisplayCurrency(event.target.value)}>
                {FUNDING_CURRENCY_CODES.map((code) => <option key={code} value={code}>{fundingText(CURRENCY_RATES_TO_USD[code].label, locale)}</option>)}
              </select>
            </Field>
          </div>
          {scenarioReady && (
            <div className="mt-3 space-y-2 text-sm text-slate-600 dark:text-slate-300">
              {data.university && (
                <p>
                  {t("fpPublishedCosts", { university: data.university.name, city: data.university.city, country: displayCountry(data.university.country) })}{" "}
                  <SourceTag url={data.university.sourceUrl} name={t("fpUnivSource")} lastVerified={data.university.lastVerifiedAt} />
                </p>
              )}
              {data.benchmarkSource && (
                <p>
                  {t("fpOfficialBenchmark", { country: displayCountry(data.benchmarkSource.country) })}{" "}
                  <SourceTag url={data.benchmarkSource.url} name={fundingText(data.benchmarkSource.name, locale)} lastVerified="2026-10-01" />{" "}
                  {data.benchmarkSource.notes}
                </p>
              )}
              {data.estimatedLines.length > 0 && (
                <p>{t("fpBenchmarkDisclaimer", { lines: data.plan.byLine.filter((line) => data.estimatedLines.includes(line.label)).map((line) => costLabel(line.key, line.label)).join(", ") })}</p>
              )}
            </div>
          )}
        </details>
      </JourneyCard>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-4">
          <JourneyCard title={t("fpAnnualBreakdown")} subtitle={t("fpMoneySubtitle")}>
            {scenarioReady ? (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {data.plan.byLine.map((line) => (
                  <li key={line.key} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {costLabel(line.key, line.label)}{" "}
                        {data.estimatedLines.includes(line.label) && <Pill tone="warn">{t("fpEstimated")}</Pill>}
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{money(line.cost)}</span>
                    </div>
                    {line.cost != null && line.covered != null && (
                      <>
                        {line.cost > 0 && <ProgressBar pct={line.covered / line.cost * 100} size="sm" tone={line.gap === 0 ? "good" : "brand"} />}
                        <div className="flex flex-wrap justify-between gap-x-2 text-sm text-slate-600 dark:text-slate-300">
                          <span>{t("fpLineCovered", { amount: money(line.covered) })}</span>
                          {line.gap != null && line.gap > 0 && <span>{t("fpLineRemaining", { amount: money(line.gap) })}</span>}
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-slate-500 dark:text-slate-400">{t(error ? "fpLoadError" : "fpScenarioLoading")}</p>}
          </JourneyCard>
          {scenarioReady && data.oneOffCosts.length > 0 && (
            <JourneyCard title={t("fpOneOffTitle")} subtitle={t("fpOneOffHint")}>
              <dl className="grid gap-2 sm:grid-cols-2">
                {data.oneOffCosts.map((fee) => (
                  <div key={fee.key} className="min-w-0 rounded-control bg-slate-50 p-3 dark:bg-slate-800/70">
                    <dt className="text-sm text-slate-700 dark:text-slate-200">{costLabel(fee.key, fee.label)} {fee.estimated && fee.amountUsd != null && <Pill tone="warn">{t("fpEstimated")}</Pill>}</dt>
                    <dd className="mt-1 font-bold tabular-nums text-slate-900 dark:text-white">{money(fee.amountUsd)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{t("fpUpfrontUnknown")}</p>
            </JourneyCard>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          <JourneyCard
            title={t("fpSourcesTitle")}
            subtitle={t("fpSourcesHint")}
            action={
              <Button size="sm" className="min-h-11 print:hidden" aria-expanded={addOpen} aria-controls={formId} onClick={() => setAddOpen(!addOpen)}>
                <Plus className="h-4 w-4" aria-hidden />{t("fpAddFundingTitle")}
              </Button>
            }
          >
            <form
              id={formId}
              hidden={!addOpen}
              className="mb-4 space-y-3 rounded-surface border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50 print:hidden"
              onSubmit={(event) => { event.preventDefault(); void add(); }}
            >
              <Field label={t("fpFieldName")}>
                <input className={inputClass} value={form.name} required maxLength={200} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={t("fpNamePlaceholder")} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("fpFieldAmount")}>
                  <input className={inputClass} type="number" min="0" max="2147483647" step="any" required
                    aria-label={t("fpFieldAmount")} aria-describedby={amountDescriptionId}
                    value={form.amountUsd} onChange={(event) => setForm({ ...form, amountUsd: event.target.value })}
                    onInvalid={() => setActionError(t("fpUsdAmountInvalid"))} />
                  <span id={amountDescriptionId} className="mt-1 block text-xs text-slate-600 dark:text-slate-300">{t("fpUsdRounding")}</span>
                </Field>
                <Field label={t("fpFieldStatus")}>
                  <select className={inputClass} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                    {FUNDING_STATUSES.map((status) => <option key={status} value={status}>{t(`fpStatus_${status}`)}</option>)}
                  </select>
                </Field>
                <Field label={t("fpFieldKind")}>
                  <select className={inputClass} value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}>
                    {FUNDING_KINDS.map((kind) => <option key={kind} value={kind}>{kindLabel(kind, kind)}</option>)}
                  </select>
                </Field>
                <Field label={t("fpFieldCovers")}>
                  <select className={inputClass} value={form.covers[0] ?? ""} onChange={(event) => setForm({ ...form, covers: event.target.value ? [event.target.value] : [] })}>
                    <option value="">{t("fpEverything")}</option>
                    {(data.costLines.length ? data.costLines : COST_LINES).map((line) => <option key={line.key} value={line.key}>{costLabel(line.key, line.label)}</option>)}
                  </select>
                </Field>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setAddOpen(false)}>{t("fpCancelAdd")}</Button>
                <Button type="submit" disabled={busy || !form.name.trim() || !form.amountUsd}>{t("fpSaveSource")}</Button>
              </div>
            </form>
            {scenarioReady && (data.items.length === 0 ? (
              <p className="rounded-control bg-slate-50 p-3 text-sm text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">{t("fpSourcesEmpty")}</p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {data.items.map((item) => (
                  <li key={item.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
                      <p className="min-w-0 break-words text-sm font-semibold text-slate-800 dark:text-slate-100">{item.name}</p>
                      <p className="min-w-0 break-words text-sm font-bold tabular-nums text-slate-900 dark:text-white">{money(item.amountUsd)}</p>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">{kindLabel(item.kind, item.kindLabel)} · {t(`fpStatus_${item.status}` as never)}</p>
                    <div className="flex items-center gap-2 print:hidden">
                      <select className={inputClass} aria-label={t("fpStatusAria", { name: item.name })} disabled={busy} value={item.status} onChange={(event) => { const status = event.target.value; void mutate(() => sendJson("/api/funding", { method: "PATCH", body: JSON.stringify({ profileId, applicationId: applicationId ?? null, id: item.id, status }) }, t("fpUpdateError"))); }}>
                        {FUNDING_STATUSES.map((status) => <option key={status} value={status}>{t(`fpStatus_${status}`)}</option>)}
                      </select>
                      <Button variant="outline" size="icon" disabled={busy} onClick={() => void remove(item.id)} aria-label={t("fpDeleteAria", { name: item.name })}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
          </JourneyCard>
          {scenarioReady && gap != null && gap > 0 && (
            <JourneyCard title={t("fpGapTitle")}>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t("fpGapShort", { amount: money(gap) })}</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t("fpDiscoveryOnly")}</p>
              {data.gapActions.scholarships.length > 0 ? (
                <>
                  <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-700">
                    {data.gapActions.scholarships.map((award) => {
                      const tracked = trackedScholarships.has(award.title);
                      return (
                        <li key={award.id} className="space-y-2 py-3">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm font-semibold text-slate-800 dark:text-slate-100">
                            <span className="min-w-0 break-words">{award.title}</span>
                            {award.annualComparable && <span className="tabular-nums">{money(award.amountUsdValue)}</span>}
                          </div>
                          <p className="text-sm text-slate-600 dark:text-slate-300">
                            {t("fpAwardOriginal", { amount: award.awardAmount ?? t("fpAmountUnknown"), currency: award.awardCurrency ?? "?", period: award.awardPeriod ?? t("fpAmountUnknown") })}
                            {award.deadlineDate && ` · ${t("fpCloses", { date: award.deadlineDate })}`}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <Pill tone="slate">{t("fpTuitionCoverage", { coverage: award.tuitionCoverage })}</Pill>
                            {award.coversGap && <Pill tone="brand">{t("fpGapCloses")}</Pill>}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 print:hidden">
                            {tracked ? <Pill tone="good">{t("fpAlreadyAdded")}</Pill> : award.annualComparable ? (
                              <>
                                <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                                  <input
                                    type="checkbox"
                                    className="size-4 accent-indigo-600"
                                    checked={Boolean(gapPicks[award.id])}
                                    onChange={(event) => {
                                      const checked = event.target.checked;
                                      setGapPicks((previous) => ({ ...previous, [award.id]: checked }));
                                    }}
                                    aria-label={t("fpGapCheckAria", { title: award.title })}
                                  />
                                  {t("fpPreviewAward")}
                                </label>
                                <Button size="sm" variant="outline" disabled={busy} onClick={() => void addGapScholarship(award)}>{t("fpAddToPlan")}</Button>
                              </>
                            ) : (
                              <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new CustomEvent("scholarbridge:focus-record", { detail: { kind: "scholarship", id: award.id, title: award.title } }))}>
                                {t("fpReviewAwardTerms")}
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {previewedAwards.length > 0 && nominalGap != null && (
                    <div className="rounded-control bg-slate-50 p-3 text-sm dark:bg-slate-800/70">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{nominalGap === 0 ? t("fpGapClosed") : t("fpGapRemaining", { amount: money(nominalGap) })}</p>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{t("fpGapCheckHint")}</p>
                    </div>
                  )}
                </>
              ) : <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t("fpNoScholarshipCloses")}</p>}
              <Button size="sm" variant="outline" className="mt-3 print:hidden" onClick={() => onNavigateTab(data.gapActions.tab)}>{t("fpFindScholarships")}</Button>
            </JourneyCard>
          )}
        </div>
      </div>
      <AppNote kind="money" variant="inline" compact />
    </div>
  );
}

function FundingMetric({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "neutral" | "good" | "warn" }) {
  const tones = {
    neutral: "text-slate-900 dark:text-white",
    good: "text-emerald-700 dark:text-emerald-300",
    warn: "text-amber-800 dark:text-amber-300",
  };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,auto)] items-center gap-x-2 rounded-surface border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 sm:block">
      <dt className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</dt>
      <dd className={`min-w-0 break-words text-lg font-extrabold tabular-nums sm:mt-1 sm:text-2xl ${tones[tone]}`}>{value}</dd>
    </div>
  );
}

// ===========================================================================
// EXTERNAL LEARNING PROVIDERS (spec §32) — architecture only
// ===========================================================================

interface LearningReading {
  metric: string;
  value: number | null;
  measuredAt: string | null;
  sourceName: string;
  lastVerifiedAt: string | null;
}
interface LearningData {
  connected: boolean;
  providers: { providerKey: string; name: string; kind: string; status: string; linked: boolean; externalUserRef: string | null; lastSyncedAt: string | null; meta?: Record<string, string>; metrics: LearningReading[] }[];
  suggestedTargets: { metric: string; value: number; sourceName: string }[];
  metrics: { key: string; label: string; unit?: string }[];
  adapters: { providerKey: string; displayName: string }[];
  notice: string;
}

export function LearningProvidersPanel({ profileId }: { profileId: number }) {
  const t = useTranslations("journey");
  const { data, loading, error } = useResource<LearningData>(
    useCallback(() => getJson<LearningData>(`/api/learning/providers?profileId=${profileId}`, t("lpLoadError")), [profileId, t]),
    [profileId],
    {
      initial: { connected: false, providers: [], suggestedTargets: [], metrics: [], adapters: [], notice: "" },
      errorFallback: t("lpLoadError"),
    }
  );

  return (
    <div className="space-y-4">
      <JourneyCard
        title={t("lpTitle")}
        subtitle={t("lpSubtitle")}
      >
        {error && <ErrorNote message={error} />}
        {loading ? (
          <Loading label={t("lpLoading")} />
        ) : (
          <>
            <p className="rounded-control bg-slate-50 px-3 py-2 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
              {data.notice}
            </p>
            {data.providers.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {data.providers.map((p) => (
                  <li key={p.providerKey} className="sb-card-hover rounded-surface border border-slate-200 p-3 dark:border-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{p.name}</p>
                      <div className="flex items-center gap-1.5">
                        {p.meta?.city && <Pill tone="brand">{p.meta.city}</Pill>}
                        <Pill tone={p.linked ? "good" : "slate"}>{p.status}</Pill>
                      </div>
                    </div>
                    {p.meta?.description && (
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{p.meta.description}</p>
                    )}
                    {p.meta?.url && (
                      <div className="mt-1.5">
                        <SourceTag url={p.meta.url} name={p.name} lastVerified={p.meta.lastVerifiedAt ?? "2026-10-01"} />
                      </div>
                    )}
                    {p.metrics.length > 0 && (
                      <ul className="mt-1 space-y-0.5 text-sm text-slate-500">
                        {p.metrics.map((m) => (
                          <li key={`${p.providerKey}-${m.metric}-${m.measuredAt ?? ""}`}>
                            {m.metric}: {m.value ?? t("uiNotSpecified")} {m.measuredAt ? `· ${m.measuredAt}` : ""} · {t("uiSource", { source: m.sourceName })}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title={t("lpNoProvider")}
                hint={t("lpNoProviderHint")}
              />
            )}
          </>
        )}
      </JourneyCard>
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="thirdParty" className="mt-2" />
    </div>
  );
}
