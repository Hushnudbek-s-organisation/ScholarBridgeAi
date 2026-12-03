"use client";

import React, { useEffect, useState, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, Crown, Sparkles, Users, Infinity as InfinityIcon, FileText, MessageSquare, Plane } from "lucide-react";
import { StudentProfile } from "./Navbar";
import { SubscriptionStatusBadge } from "./SubscriptionStatusBadge";
import { PaymentHistory, PaymentItem } from "./PaymentHistory";
import { CheckoutModal } from "./CheckoutModal";
import { AppNote } from "@/components/AppNote";
import { Button } from "@/components/ui/Button";

interface PaymentsSectionProps {
  activeProfile: StudentProfile | null;
}

interface PlanPackage {
  id: "monthly" | "season" | "yearly";
  label: string;
  labelUz?: string;
  priceUzs: number;
  days: number;
  currency: string;
  badge?: string;
}

// Feature rows are icon + message key — every locale renders its own wording
// (the pricing page was Uzbek-only before).
const FREE_FEATURES = [
  { icon: Sparkles, key: "free1" },
  { icon: Check, key: "free2" },
  { icon: Check, key: "free3" },
  { icon: Check, key: "free4" },
  { icon: Check, key: "free5" },
  { icon: MessageSquare, key: "free6" },
  { icon: Check, key: "free7" },
  { icon: Check, key: "free8" },
] as const;

const PRO_FEATURES = [
  { icon: FileText, key: "pro1" },
  { icon: Sparkles, key: "pro2" },
  { icon: InfinityIcon, key: "pro3" },
  { icon: Check, key: "pro4" },
  { icon: Plane, key: "pro5" },
  { icon: MessageSquare, key: "pro6" },
  { icon: FileText, key: "pro7" },
  { icon: Users, key: "pro8" },
  { icon: Check, key: "pro9" },
] as const;

function formatUzs(n: number, locale: string) {
  try {
    return `${n.toLocaleString(locale)} so'm`;
  } catch {
    return `${n.toLocaleString("uz-UZ")} so'm`;
  }
}

export function PaymentsSection({ activeProfile }: PaymentsSectionProps) {
  const t = useTranslations("payments");
  const locale = useLocale();
  const profileId = activeProfile?.id;
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [isPremium, setIsPremium] = useState(false);
  const [packages, setPackages] = useState<PlanPackage[]>([]);
  const [selectedPackage, setSelectedPackage] = useState<PlanPackage["id"]>("season");
  const [showCheckout, setShowCheckout] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    try {
      const [payRes, statusRes] = await Promise.all([
        fetch(`/api/payments?profileId=${profileId}`),
        fetch(`/api/premium/status?profileId=${profileId}`),
      ]);
      const payData = await payRes.json();
      const statusData = await statusRes.json();
      if (payData.payments) setPayments(payData.payments);
      setIsPremium(!!(payData.isPremium || statusData.isPremium));
      if (Array.isArray(statusData.packages) && statusData.packages.length) {
        setPackages(statusData.packages);
        // Prefer season package for applicants (seasonal need).
        if (statusData.packages.some((p: PlanPackage) => p.id === "season")) {
          setSelectedPackage("season");
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData]);

  if (!activeProfile) {
    return (
      <div className="bg-white rounded-overlay border border-slate-200 shadow-xs p-8 text-center">
        <p className="text-sm text-slate-500">{t("noSubscription")}</p>
      </div>
    );
  }

  const selected = packages.find((p) => p.id === selectedPackage) ?? packages[0];

  return (
    <div className="space-y-6">
      {/* The one hero on this screen: the shared indigo journey surface with a
          gold crown accent — not a neon banner competing with the whole app. */}
      <div className="sb-journey-hero relative overflow-hidden rounded-overlay border p-6 shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-surface bg-amber-500/15 ring-1 ring-amber-500/30">
              <Crown className="h-6 w-6 text-amber-600 dark:text-amber-300" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">{t("title")}</h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                {t("heroTagline")}
              </p>
            </div>
          </div>
          <SubscriptionStatusBadge isPremium={isPremium} />
        </div>
      </div>

      {/* Free vs Pro comparison */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-slate-900">{t("freeTitle")}</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">{t("freePrice")}</span>
          </div>
          <p className="mt-1 text-sm text-slate-500 break-words">{t("freeSubtitle")}</p>
          <ul className="mt-4 space-y-2.5">
            {FREE_FEATURES.map((f) => (
              <li key={f.key} className="flex items-start gap-2 text-sm text-slate-700">
                <f.icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <span className="min-w-0 break-words">{t(f.key)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-overlay border border-indigo-300 bg-surface p-5 shadow-xs dark:border-indigo-500/50">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-base font-extrabold text-slate-900">
              <Crown className="h-4 w-4 text-amber-500" /> {t("proTitle")}
            </h2>
            <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-white sb-ink-on-warm">{t("proBadge")}</span>
          </div>
          <p className="mt-3 text-xl font-extrabold leading-tight text-slate-900">{t("proHeadline")}</p>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-700 break-words">{t("proSubtitle")}</p>
          <ul className="mt-4 space-y-2.5">
            {PRO_FEATURES.map((f) => (
              <li key={f.key} className="flex items-start gap-2 text-sm text-slate-800">
                <f.icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span className="min-w-0 break-words">{t(f.key)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {!isPremium && (
        <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">{t("choosePlanTitle")}</h3>
            <p className="text-sm text-slate-500 mt-0.5 break-words">
              {t("choosePlanSubtitle")}
            </p>
          </div>

          {/* Prices come only from /api/premium/status (app_config). No fallback
              prices are shown: if the server gives none, nothing can be bought. */}
          {packages.length === 0 && (
            <p className="rounded-surface bg-slate-50 px-4 py-3 text-sm text-slate-600 break-words">
              {t("pricesUnavailable")}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            {packages.map((pack) => {
              const active = selected?.id === pack.id;
              return (
                <Button variant="unstyled"
                  key={pack.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedPackage(pack.id)}
                  className={`relative rounded-surface border-2 p-4 text-left transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50 shadow-sm dark:bg-indigo-500/15"
                      : "border-border bg-surface hover:border-indigo-300"
                  }`}
                >
                  {pack.badge && (
                    <span className="absolute -top-2 right-3 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-bold text-white sb-ink-on-warm">
                      {pack.badge}
                    </span>
                  )}
                  <p className="text-sm font-bold uppercase tracking-wide text-slate-500">
                    {pack.label || pack.labelUz}
                  </p>
                  <p className="mt-1 text-lg font-extrabold text-slate-900">{formatUzs(pack.priceUzs, locale)}</p>
                  <p className="text-sm text-slate-500">{t("perDays", { days: pack.days })}</p>
                </Button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-surface bg-slate-50 px-4 py-3">
            <div>
              <p className="text-sm font-bold text-slate-900">
                {selected ? formatUzs(selected.priceUzs, locale) : "—"}{" "}
                <span className="text-xs font-medium text-slate-500">
                  {t("perDayUnit", { days: selected?.days ?? 30 })}
                </span>
              </p>
              <p className="text-sm text-slate-500 break-words">{t("parentPayNote")}</p>
            </div>
            <Button variant="unstyled"
              onClick={() => setShowCheckout(true)}
              disabled={!selected}
              className="px-5 py-2.5 disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white sb-ink-on-warm font-bold rounded-surface text-xs shadow-md transition-colors"
            >
              {t("upgrade")}
            </Button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-overlay border border-slate-200 shadow-xs p-10 text-center">
          <p className="text-sm text-slate-500">{t("loading")}</p>
        </div>
      ) : (
        <PaymentHistory payments={payments} />
      )}

      <CheckoutModal
        isOpen={showCheckout}
        onClose={() => setShowCheckout(false)}
        profileId={activeProfile.id}
        packageId={selected?.id ?? selectedPackage}
        packageMeta={selected}
        onPaid={() => {
          setShowCheckout(false);
          loadData();
        }}
      />
      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="thirdParty" className="mt-2" />
    </div>
  );
}
