"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Gift, Settings2, Loader2, RefreshCw, Save, Upload, Download, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DEFAULT_FEATURE_PLAN, type FeatureKey, type Plan } from "@/lib/featurePlans";
import { REFERRAL_POINTS_REFERRER } from "@/lib/referral-point-rules";

interface ConfigManagerProps {
  adminProfileId: number;
}

interface ConfigRow {
  key: string;
  value: string;
  description: string | null;
}

export function ConfigManager({ adminProfileId }: ConfigManagerProps) {
  const copy = useAdminText();
  const t = useTranslations("admin");
  const [rows, setRows] = useState<ConfigRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [uploading, setUploading] = useState<"logo" | "favicon" | "">("");
  const [branding, setBranding] = useState({ logo: "", favicon: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/config?adminProfileId=${adminProfileId}`);
      const data = await res.json();
      if (res.ok && data.config) {
        setRows(data.config.filter((row: ConfigRow) => row.key !== "referral_points_referrer"));
        setBranding({
          logo: data.config.find((r: ConfigRow) => r.key === "branding_logo_url")?.value || "",
          favicon: data.config.find((r: ConfigRow) => r.key === "branding_favicon_url")?.value || "",
        });
      }
    } catch (err) {
      console.error("Failed to load config:", err);
    } finally {
      setLoading(false);
    }
  }, [adminProfileId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const save = async (key: string, value: string) => {
    setSavingKey(key);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminProfileId, key, value }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setMessage({ ok: true, text: `${key} updated` });
      setRows((prev) => prev.some((row) => row.key === key)
        ? prev.map((row) => row.key === key ? { ...row, value } : row)
        : [...prev, { key, value, description: null }]);
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || "Failed to save" });
    } finally {
      setSavingKey("");
    }
  };

  const uploadBranding = async (kind: "logo" | "favicon", file: File) => {
    setUploading(kind);
    setMessage(null);
    try {
      const form = new FormData();
      form.append("adminProfileId", String(adminProfileId));
      form.append("kind", kind);
      form.append("file", file);
      const res = await fetch("/api/admin/branding/upload", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setBranding((prev) => ({ ...prev, [kind]: data.url }));
      setRows((prev) => prev.map((r) => r.key === `branding_${kind}_url` ? { ...r, value: data.url } : r));
      setMessage({ ok: true, text: copy("{logo} successfully replaced", { logo: copy(kind === "logo" ? "Logo" : "Favicon") }) });
    } catch (err: any) {
      setMessage({ ok: false, text: err.message || "Upload failed" });
    } finally {
      setUploading("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-slate-900 flex items-center justify-center">
          <Settings2 className="h-5 w-5 text-amber-300" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Settings (App Config)")}</h2>
          <p className="text-sm text-slate-500">
            {copy("Manage application prices, limits and schedules.")}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={load}
          className="ml-auto flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {copy("Refresh")}
        </Button>
      </div>

      <div className="rounded-overlay border border-indigo-100 bg-indigo-50/60 p-4">
        <div className="flex items-start gap-3 mb-4">
          <ImageIcon className="h-5 w-5 text-indigo-600 mt-0.5" />
          <div>
            <h3 className="text-sm font-extrabold text-slate-800">{copy("Site images")}</h3>
            <p className="text-sm text-slate-500 mt-0.5">{copy("Replace the logo and browser tab favicon across the platform. PNG, JPG, WEBP or ICO, up to 5 MB.")}</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["logo", "favicon"] as const).map((kind) => (
            <div key={kind} className="flex items-center gap-3 rounded-surface border border-white bg-white p-3 shadow-xs dark:border-slate-700">
              <div className="sb-logo-well h-12 w-12 shrink-0 rounded-control border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden">
                {branding[kind] ? (
                  <Image
                    src={branding[kind]}
                    alt={`${kind} preview`}
                    width={48}
                    height={48}
                    unoptimized
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <ImageIcon className="h-5 w-5 text-slate-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-slate-700">{kind === "logo" ? copy("Site logo") : copy("Favicon")}</p>
                <p className="truncate text-sm text-slate-500">{branding[kind] ? copy("Custom image active") : copy("Default image active")}</p>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-control bg-indigo-600 px-2.5 py-1.5 text-sm font-bold text-white hover:bg-indigo-700 has-[:disabled]:opacity-60">
                  {uploading === kind ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />}
                  {copy("Upload and replace")}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/x-icon" className="sr-only" disabled={uploading !== ""} onChange={(e) => { const file = e.target.files?.[0]; if (file) uploadBranding(kind, file); e.currentTarget.value = ""; }} />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      <ReferralRewardsCard rows={rows} savingKey={savingKey} onSave={save} />

      <details className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs">
        <summary className="cursor-pointer rounded-control text-sm font-bold text-ink-heading">
          {t("featureAccessHeading")}
        </summary>
        <p className="mb-3 mt-2 text-sm text-ink-body">{t("featureAccessHint")}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.entries(DEFAULT_FEATURE_PLAN) as [FeatureKey, Plan][]).map(([feature, defaultPlan]) => {
            const key = "feature_" + feature;
            const stored = rows.find((row) => row.key === key)?.value;
            const value = stored === "free" || stored === "premium" || stored === "admin" ? stored : defaultPlan;
            return (
              <label key={feature} className="grid gap-1 rounded-control border border-slate-200 p-2 text-sm font-medium text-ink-body">
                <span className="capitalize">{feature.replaceAll("_", " ").replace(/^ai /, "AI ")}</span>
                <select value={value} disabled={loading || !!savingKey}
                  className="min-h-11 rounded-control border border-slate-300 bg-canvas px-2 text-ink-heading"
                  onChange={(event) => void save(key, event.target.value)}>
                  <option value="free">{t("featureAccessFree")}</option>
                  <option value="premium">{t("featureAccessPremium")}</option>
                  <option value="admin">{t("featureAccessAdmin")}</option>
                </select>
              </label>
            );
          })}
        </div>
      </details>

      <ConfigTransferCard onApplied={load} />

      {message && (
        <div role={message.ok ? "status" : "alert"} className={`rounded-surface px-4 py-3 text-xs font-semibold ${message.ok ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
          {copy(message.text)}
        </div>
      )}

      <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading…")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-bold">{copy("Key")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Value")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Description")}</th>
                  <th className="px-4 py-3 font-bold text-right">{copy("Action")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.filter((row) => !row.key.startsWith("feature_")).map((r) => (
                  <tr key={r.key} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-700">{r.key}</td>
                    <td className="px-4 py-2.5">
                      <input
                        key={r.key + r.value}
                        defaultValue={r.value}
                        className="w-full max-w-[180px] rounded-control border border-slate-200 px-2.5 py-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">{r.description || "—"}</td>
                    <td className="px-4 py-2.5 text-right">
                      <Button variant="unstyled"
                        onClick={(e) => {
                          const input = (e.currentTarget.closest("tr") as HTMLElement)?.querySelector("input");
                          if (input) save(r.key, input.value);
                        }}
                        disabled={savingKey === r.key}
                        className="inline-flex items-center gap-1 rounded-control bg-indigo-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {savingKey === r.key ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                        {copy("Save")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Referral rewards — the rules students actually see, in human terms.
 *
 * The keys below drive the live engine (src/lib/referrals.ts) and the student
 * card (/api/referral → rules): how many ACTIVATED referrals buy one Premium
 * grant, how many days that grant is worth, the invitee’s existing bonus,
 * and how complete the invited profile must be before a referral counts — so
 * a bare signup cannot be farmed for free Premium.
 *
 * They are the same `app_config` rows listed further down; this card exists
 * because "nechta referalga premium berish" must be answerable without
 * knowing a config key by name.
 */
const REFERRAL_FIELDS: { key: string; labelKey: string; hintKey: string; min: number; max: number }[] = [
  { key: "referral_premium_multiple", labelKey: "refMultipleLabel", hintKey: "refMultipleHint", min: 1, max: 1000 },
  { key: "referral_premium_days", labelKey: "refDaysLabel", hintKey: "refDaysHint", min: 1, max: 3650 },
  { key: "referral_points_referred", labelKey: "refReferredPointsLabel", hintKey: "refReferredPointsHint", min: 0, max: 100000 },
  { key: "referral_activation_completeness", labelKey: "refCompletenessLabel", hintKey: "refCompletenessHint", min: 0, max: 100 },
];

function ReferralRewardsCard({
  rows,
  savingKey,
  onSave,
}: {
  rows: ConfigRow[];
  savingKey: string;
  onSave: (key: string, value: string) => Promise<void> | void;
}) {
  const t = useTranslations("admin");
  const valueOf = (key: string) => rows.find((r) => r.key === key)?.value ?? "";
  const [draft, setDraft] = useState<Record<string, string>>({});

  const numbers = REFERRAL_FIELDS.map((f) => Number(draft[f.key] ?? valueOf(f.key)));
  const [multiple, days, referredPoints, completeness] = numbers;
  const preview = REFERRAL_FIELDS.every((f, i) => Number.isFinite(numbers[i]) && numbers[i] >= f.min && numbers[i] <= f.max);

  return (
    <div className="rounded-overlay border border-violet-200 bg-violet-50/60 p-4">
      <div className="flex items-start gap-3 mb-4">
        <Gift className="h-5 w-5 text-violet-600 mt-0.5" />
        <div>
          <h3 className="text-sm font-extrabold text-slate-800">{t("refTitle")}</h3>
          <p className="text-sm text-slate-500 mt-0.5">{t("refSubtitle")}</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {REFERRAL_FIELDS.map((field) => {
          const stored = valueOf(field.key);
          const current = draft[field.key] ?? stored;
          const dirty = current !== stored;
          const valid = /^\d{1,12}$/.test(current) && Number(current) >= field.min && Number(current) <= field.max;
          return (
            <div key={field.key} className="rounded-surface border border-white bg-white p-3 shadow-xs dark:border-slate-700">
              <label className="text-sm font-extrabold text-slate-700" htmlFor={`cfg-${field.key}`}>
                {t(field.labelKey)}
              </label>
              <p className="mt-0.5 text-sm text-slate-500">{t(field.hintKey)}</p>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id={`cfg-${field.key}`}
                  inputMode="numeric"
                  value={current}
                  onChange={(e) => setDraft((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-24 rounded-control border border-slate-200 px-2.5 py-1.5 text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
                <Button variant="unstyled"
                  onClick={() => dirty && valid && onSave(field.key, current)}
                  disabled={!dirty || !valid || savingKey === field.key}
                  className="inline-flex items-center gap-1 rounded-control bg-violet-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {savingKey === field.key ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                  {t("save")}
                </Button>
              </div>
              {!valid && (
                <p className="mt-1 text-sm font-semibold text-rose-600">
                  {t("refNumberRange", { min: field.min, max: field.max })}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {preview && (
        <p className="mt-3 rounded-surface border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-800">
          {t("refPreview", {
            multiple: multiple || 1,
            days: days || 1,
            referrer: REFERRAL_POINTS_REFERRER,
            referred: referredPoints || 0,
            percent: completeness || 0,
          })}
        </p>
      )}
    </div>
  );
}

interface ImportPlanView {
  changes: { key: string; from: string | null; to: string }[];
  unchanged: string[];
  rejected: { key: string; reason: string }[];
  modelChanges: { provider: string; from: string | null; to: string }[];
}

/**
 * Move NON-SECRET settings between deployments: download an export, upload
 * it on the new host, review the dry run, then apply. Keys/tokens are never
 * part of the file (they stay in env vars / Admin → AI).
 */
function ConfigTransferCard({ onApplied }: { onApplied: () => void }) {
  const copy = useAdminText();
  const [payload, setPayload] = useState<unknown>(null);
  const [plan, setPlan] = useState<ImportPlanView | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const post = async (dryRun: boolean, body: unknown) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/config/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: body, dryRun }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setPlan(json.plan as ImportPlanView);
      if (!dryRun) {
        setMsg({ ok: true, text: `Applied ${json.applied} change(s).` });
        setPayload(null);
        onApplied();
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Import failed" });
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File) => {
    setPlan(null);
    try {
      const parsed = JSON.parse(await file.text());
      setPayload(parsed);
      await post(true, parsed);
    } catch {
      setMsg({ ok: false, text: "The file is not valid JSON." });
    }
  };

  const pending = plan ? plan.changes.length + plan.modelChanges.length : 0;

  return (
    <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs space-y-3">
      <div>
        <h3 className="text-sm font-extrabold text-slate-800">{copy("Export / import settings")}</h3>
        <p className="text-sm text-slate-500 mt-0.5">
          {copy("Copies prices, limits, AI provider choices and models, navigation and guide texts to another deployment. Secrets (API keys, bot token, passwords) are never exported — set them on the new host.")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href="/api/admin/config/export" className="inline-flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">
          <Download className="h-3.5 w-3.5" /> {copy("Export (JSON)")}
        </a>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {copy("Import…")}
          <input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; if (file) void onFile(file); e.currentTarget.value = ""; }} />
        </label>
      </div>
      {plan && (
        <div className="rounded-surface border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600 space-y-1" aria-live="polite">
          <p className="font-bold text-slate-700">
            {pending} {copy("change(s) ·")} {plan.unchanged.length} {copy("unchanged ·")} {plan.rejected.length} {copy("rejected")}
          </p>
          {plan.changes.map((c) => (
            <p key={c.key} className="font-mono break-all">{c.key}: {c.from ?? "(default)"} → {c.to.length > 80 ? c.to.slice(0, 80) + "…" : c.to}</p>
          ))}
          {plan.modelChanges.map((m) => (
            <p key={m.provider} className="font-mono">{copy("model")} {m.provider}: {m.from ?? "(default)"} → {m.to}</p>
          ))}
          {plan.rejected.map((r) => (
            <p key={r.key} className="font-mono text-rose-600">✗ {r.key}: {r.reason}</p>
          ))}
          {payload !== null && pending > 0 && (
            <Button variant="unstyled" onClick={() => void post(false, payload)} disabled={busy} className="mt-2 inline-flex items-center gap-1.5 rounded-control bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
              <Save className="h-3 w-3" /> {copy("Apply")} {pending} {copy("change(s)")}
            </Button>
          )}
        </div>
      )}
      {msg && <p className={`text-sm font-semibold ${msg.ok ? "text-emerald-600" : "text-rose-600"}`}>{copy(msg.text)}</p>}
    </div>
  );
}
