"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useCallback, useEffect, useState } from "react";
import {
  Award,
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { formatMoney } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { EvidenceNote } from "@/components/EvidenceNote";
import type { PresentedFact } from "@/lib/factPresentation";

interface ScholarshipsManagerProps {
  adminProfileId: number;
}

interface ScholarshipRow {
  id: number;
  title: string;
  provider: string;
  country: string;
  universityId?: number | null;
  coverageType: string;
  amountUsdValue: number | null;
  awardAmount?: number | null;
  awardCurrency?: string | null;
  awardPeriod?: string | null;
  awardBasis?: string | null;
  deadline: string | null;
  degreeLevels: string;
  eligibleMajors: string;
  minGpa: number | null;
  minIelts: number | null;
  financialNeedBased: boolean | null;
  meritBased: boolean | null;
  description: string;
  requirements: string;
  websiteUrl: string;
  // Dynamic lifecycle (spec §4)
  deadlineType?: string;
  deadlineDate?: string | null;
  openingDate?: string | null;
  recurrence?: string;
  expectedDeadlinePeriod?: string | null;
  applicationUrl?: string | null;
  sourceUrl?: string | null;
  verificationStatus?: string;
  eligibleCountries?: string;
  requiredDocuments?: string;
  /** §4 field-level trust envelope; an admin edit must not hide it. */
  evidence?: Record<string, PresentedFact>;
}

type TriState = "unknown" | "yes" | "no";

interface ScholarshipForm {
  title: string;
  provider: string;
  country: string;
  universityId: string;
  coverageType: string;
  amountUsdValue: string;
  awardAmount: string;
  awardCurrency: string;
  awardPeriod: string;
  awardBasis: string;
  deadline: string;
  degreeLevels: string;
  eligibleMajors: string;
  minGpa: string;
  minIelts: string;
  financialNeedBased: TriState;
  meritBased: TriState;
  description: string;
  requirements: string;
  websiteUrl: string;
  // Dynamic lifecycle (spec §4)
  deadlineType: string;
  deadlineDate: string;
  openingDate: string;
  recurrence: string;
  expectedDeadlinePeriod: string;
  applicationUrl: string;
  sourceUrl: string;
  verificationStatus: string;
  eligibleCountries: string;
  requiredDocuments: string;
}

const emptyForm: ScholarshipForm = {
  title: "",
  provider: "",
  country: "",
  universityId: "",
  coverageType: "Unspecified",
  amountUsdValue: "",
  awardAmount: "",
  awardCurrency: "",
  awardPeriod: "",
  awardBasis: "",
  deadline: "",
  degreeLevels: "[]",
  eligibleMajors: "[]",
  minGpa: "",
  minIelts: "",
  financialNeedBased: "unknown",
  meritBased: "unknown",
  description: "",
  requirements: "",
  websiteUrl: "",
  deadlineType: "unknown",
  deadlineDate: "",
  openingDate: "",
  recurrence: "none",
  expectedDeadlinePeriod: "",
  applicationUrl: "",
  sourceUrl: "",
  verificationStatus: "unverified",
  eligibleCountries: "[]",
  requiredDocuments: "[]",
};

const inputCls =
  "w-full rounded-surface border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500";

export function ScholarshipsManager({ adminProfileId }: ScholarshipsManagerProps) {
  const copy = useAdminText();
  const [scholarships, setScholarships] = useState<ScholarshipRow[]>([]);
  const [form, setForm] = useState<ScholarshipForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchScholarships = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/scholarships");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch scholarships");
      setScholarships(data.scholarships || []);
    } catch (err: any) {
      setError(err.message || "Failed to fetch scholarships");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchScholarships);
  }, [fetchScholarships]);

  const setField = <K extends keyof ScholarshipForm>(key: K, value: ScholarshipForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const startEdit = (s: ScholarshipRow) => {
    setEditingId(s.id);
    setForm({
      title: s.title,
      provider: s.provider,
      country: s.country,
      universityId: s.universityId == null ? "" : String(s.universityId),
      coverageType: s.coverageType,
      amountUsdValue: s.amountUsdValue == null ? "" : String(s.amountUsdValue),
      awardAmount: s.awardAmount == null ? "" : String(s.awardAmount),
      awardCurrency: s.awardCurrency || "",
      awardPeriod: s.awardPeriod || "",
      awardBasis: s.awardBasis || "",
      deadline: s.deadline ?? "",
      degreeLevels: s.degreeLevels,
      eligibleMajors: s.eligibleMajors,
      minGpa: s.minGpa == null ? "" : String(s.minGpa),
      minIelts: s.minIelts == null ? "" : String(s.minIelts),
      financialNeedBased: s.financialNeedBased == null ? "unknown" : s.financialNeedBased ? "yes" : "no",
      meritBased: s.meritBased == null ? "unknown" : s.meritBased ? "yes" : "no",
      description: s.description,
      requirements: s.requirements,
      websiteUrl: s.websiteUrl,
      deadlineType: s.deadlineType || "unknown",
      deadlineDate: s.deadlineDate ? String(s.deadlineDate).slice(0, 10) : "",
      openingDate: s.openingDate ? String(s.openingDate).slice(0, 10) : "",
      recurrence: s.recurrence || "none",
      expectedDeadlinePeriod: s.expectedDeadlinePeriod || "",
      applicationUrl: s.applicationUrl || "",
      sourceUrl: s.sourceUrl || "",
      verificationStatus: s.verificationStatus || "unverified",
      eligibleCountries: s.eligibleCountries || "[]",
      requiredDocuments: s.requiredDocuments || "[]",
    });
    setError("");
    setSuccess("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload = {
        adminProfileId,
        scholarship: {
          ...form,
          financialNeedBased: form.financialNeedBased === "unknown" ? null : form.financialNeedBased === "yes",
          meritBased: form.meritBased === "unknown" ? null : form.meritBased === "yes",
        },
      };
      const res = editingId
        ? await fetch("/api/admin/scholarships", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, id: editingId }),
          })
        : await fetch("/api/admin/scholarships", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save scholarship");
      setSuccess(editingId ? "Scholarship updated." : "Scholarship created.");
      cancelEdit();
      await fetchScholarships();
    } catch (err: any) {
      setError(err.message || "Failed to save scholarship");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (s: ScholarshipRow) => {
    if (!window.confirm(copy("Delete \"{title}\"? This cannot be undone.", { title: s.title }))) return;
    setError("");
    try {
      const res = await fetch(
        `/api/admin/scholarships?id=${s.id}&adminProfileId=${adminProfileId}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete scholarship");
      setSuccess("Scholarship deleted.");
      await fetchScholarships();
    } catch (err: any) {
      setError(err.message || "Failed to delete scholarship");
    }
  };

  const textFields: { key: keyof ScholarshipForm; label: string; type?: string; full?: boolean; placeholder?: string }[] = [
    { key: "title", label: copy("Scholarship Title"), full: true },
    { key: "provider", label: copy("Provider") },
    { key: "country", label: copy("Provider / Host Country") },
    { key: "universityId", label: copy("University ID (blank = global award)"), type: "number" },
    { key: "coverageType", label: copy("Coverage Type"), placeholder: "e.g. tuition waiver, stipend, or one-time award" },
    { key: "amountUsdValue", label: copy("Legacy amount (USD, exact only)"), type: "number" },
    { key: "awardAmount", label: copy("Award amount (source currency)"), type: "number" },
    { key: "awardCurrency", label: copy("Award currency (ISO code)"), placeholder: "USD, GBP, EUR" },
    { key: "awardPeriod", label: copy("Award period"), placeholder: "year | month | one_time | total | variable" },
    { key: "awardBasis", label: copy("Award basis"), placeholder: "fixed | range | full_tuition | need_based | variable" },
    { key: "deadline", label: copy("Deadline"), placeholder: "e.g. 2026-12-01; blank if unpublished" },
    { key: "degreeLevels", label: copy("Degree Levels (JSON scope)"), placeholder: '[] = unknown · ["*"] = source says unrestricted · ["Master"] = restricted' },
    { key: "eligibleMajors", label: copy("Eligible Majors (JSON scope)"), placeholder: '[] = unknown · ["*"] = source says unrestricted · ["Computer Science"] = restricted' },
    { key: "minGpa", label: copy("Min GPA (optional)"), type: "number" },
    { key: "minIelts", label: copy("Min IELTS (optional)"), type: "number" },
    { key: "websiteUrl", label: copy("Website URL"), full: true },
    // Dynamic lifecycle (spec §4)
    { key: "deadlineType", label: copy("Deadline Type"), placeholder: "exact | range | rolling | not_announced | recurring | unknown" },
    { key: "deadlineDate", label: copy("Exact Deadline (date)"), type: "date" },
    { key: "openingDate", label: copy("Opening Date (date)"), type: "date" },
    { key: "recurrence", label: copy("Recurrence"), placeholder: "none | annual" },
    { key: "expectedDeadlinePeriod", label: copy("Expected Deadline Period"), placeholder: "e.g. October-December (from previous cycles)" },
    { key: "applicationUrl", label: copy("Application URL"), full: true },
    { key: "sourceUrl", label: copy("Official Source URL"), full: true },
    { key: "verificationStatus", label: copy("Verification Status"), placeholder: "unverified | verified | needs_verification | recently_verified" },
    { key: "eligibleCountries", label: copy("Eligible Countries (JSON scope)"), placeholder: '[] = unknown · ["*"] = source says unrestricted · ["Uzbekistan"] = restricted' },
    { key: "requiredDocuments", label: copy("Required Documents (JSON)"), placeholder: '["transcript","recommendation_letter"]' },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-emerald-50 flex items-center justify-center">
          <Award className="h-5 w-5 text-emerald-600" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Scholarships Manager")}</h2>
          <p className="text-sm text-slate-500">
            {copy(scholarships.length === 1 ? "{count} scholarship on the platform" : "{count} scholarships on the platform", { count: scholarships.length })}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={fetchScholarships}
          className="ml-auto flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {copy("Refresh")}
        </Button>
      </div>

      {error && (
        <div className="rounded-overlay border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {copy(error)}
        </div>
      )}
      {success && (
        <div className="rounded-overlay border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {copy(success)}
        </div>
      )}

      {/* Add / Edit form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center gap-2">
          {editingId ? (
            <Pencil className="h-4 w-4 text-emerald-600" />
          ) : (
            <Plus className="h-4 w-4 text-emerald-600" />
          )}
          <h3 className="text-sm font-extrabold text-slate-800">
            {editingId ? copy("Edit Scholarship") : copy("Add Scholarship")}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {textFields.map((f) => (
            <div key={f.key} className={f.full ? "sm:col-span-2 lg:col-span-3" : ""}>
              <label className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">
                {copy(f.label)}
              </label>
              <input
                type={f.type || "text"}
                step={f.type === "number" ? "any" : undefined}
                value={String(form[f.key] ?? "")}
                placeholder={f.placeholder}
                onChange={(e) => setField(f.key, e.target.value as any)}
                className={inputCls}
              />
            </div>
          ))}

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">
              {copy("Description")}
            </label>
            <textarea
              value={form.description}
              onChange={(e) => setField("description", e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">
              {copy("Requirements")}
            </label>
            <textarea
              value={form.requirements}
              onChange={(e) => setField("requirements", e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>

          <label className="text-sm font-semibold text-slate-700">
            {copy("Financial need based")}
            <select
              value={form.financialNeedBased}
              onChange={(e) => setField("financialNeedBased", e.target.value as TriState)}
              className={`${inputCls} mt-1`}
            >
              <option value="unknown">{copy("Not specified")}</option>
              <option value="yes">{copy("Yes")}</option>
              <option value="no">{copy("No")}</option>
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            {copy("Merit based")}
            <select
              value={form.meritBased}
              onChange={(e) => setField("meritBased", e.target.value as TriState)}
              className={`${inputCls} mt-1`}
            >
              <option value="unknown">{copy("Not specified")}</option>
              <option value="yes">{copy("Yes")}</option>
              <option value="no">{copy("No")}</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <Button variant="unstyled"
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-surface bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editingId ? copy("Save Changes") : copy("Add Scholarship")}
          </Button>
          {editingId && (
            <Button variant="unstyled"
              type="button"
              onClick={cancelEdit}
              className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" /> {copy("Cancel")}
            </Button>
          )}
        </div>
      </form>

      {/* List */}
      <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-8 text-xs font-semibold text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading scholarships…")}
          </div>
        ) : scholarships.length === 0 ? (
          <p className="p-8 text-center text-sm font-semibold text-slate-500">
            {copy("No scholarships yet — add the first one above.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-bold">{copy("Scholarship")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Provider")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Country")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Award")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Deadline")}</th>
                  <th className="px-4 py-3 font-bold text-right">{copy("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {scholarships.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">{s.title}</div>
                      <div className="text-xs text-slate-500">{s.coverageType}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{s.provider}</td>
                    <td className="px-4 py-3 text-slate-600">{s.country}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {s.awardAmount != null
                        ? formatMoney(s.awardAmount, s.awardCurrency, { suffix: s.awardPeriod === "year" ? " / year" : s.awardPeriod === "month" ? " / month" : "" })
                        : s.awardBasis === "need_based"
                          ? "Need-based; varies"
                          : s.awardBasis === "full_tuition"
                            ? "Full tuition"
                            : formatMoney(s.amountUsdValue, "USD")}
                      <EvidenceNote fact={s.evidence?.awardAmount ?? s.evidence?.amountUsdValue} compact />
                      {s.financialNeedBased && <span className="ml-1 text-xs text-emerald-600 font-bold">{copy("NEED")}</span>}
                      {s.meritBased && <span className="ml-1 text-xs text-indigo-600 font-bold">{copy("MERIT")}</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{s.deadline || "Not published"}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button variant="unstyled"
                          onClick={() => startEdit(s)}
                          className="flex items-center gap-1 rounded-control border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-emerald-600 hover:bg-emerald-50"
                        >
                          <Pencil className="h-3 w-3" /> {copy("Edit")}
                        </Button>
                        <Button variant="unstyled"
                          onClick={() => handleDelete(s)}
                          className="flex items-center gap-1 rounded-control border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" /> {copy("Delete")}
                        </Button>
                      </div>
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
