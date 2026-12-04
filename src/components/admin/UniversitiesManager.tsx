"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Plus,
  Pencil,
  Trash2,
  Save,
  X,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { formatMoney, formatPercent } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import type { SourcedQsRanking } from "@/lib/universityRank";

interface UniversitiesManagerProps {
  adminProfileId: number;
}

interface UniversityRow {
  id: number;
  name: string;
  country: string;
  city: string;
  flagEmoji: string;
  qsRanking?: SourcedQsRanking | null;
  isActive: boolean;
  degreeLevel: string;
  programMajor: string;
  annualTuitionUsd: number | null;
  annualLivingEstUsd: number | null;
  minGpa: number | null;
  minIelts: number | null;
  minSat: number | null;
  acceptanceRate: number | null;
  postStudyWorkVisaYears: number | null;
  description: string;
  highlights: string;
  websiteUrl: string;
  imageUrl: string;
}

interface UniversityForm {
  name: string;
  country: string;
  city: string;
  flagEmoji: string;
  qsLabel: string;
  qsEdition: string;
  qsSource: string;
  degreeLevel: string;
  programMajor: string;
  annualTuitionUsd: string;
  annualLivingEstUsd: string;
  minGpa: string;
  minIelts: string;
  minSat: string;
  acceptanceRate: string;
  postStudyWorkVisaYears: string;
  description: string;
  highlights: string;
  websiteUrl: string;
  imageUrl: string;
}

const emptyForm: UniversityForm = {
  name: "",
  country: "",
  city: "",
  flagEmoji: "🌐",
  qsLabel: "",
  qsEdition: "",
  qsSource: "",
  degreeLevel: "All",
  programMajor: "",
  annualTuitionUsd: "",
  annualLivingEstUsd: "",
  minGpa: "",
  minIelts: "",
  minSat: "",
  acceptanceRate: "",
  postStudyWorkVisaYears: "",
  description: "",
  highlights: "[]",
  websiteUrl: "",
  imageUrl: "",
};

const inputCls =
  "w-full rounded-surface border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500";

export function UniversitiesManager({ adminProfileId }: UniversitiesManagerProps) {
  const copy = useAdminText();
  const [universities, setUniversities] = useState<UniversityRow[]>([]);
  const [form, setForm] = useState<UniversityForm>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchUniversities = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/universities", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch universities");
      setUniversities(data.universities || []);
    } catch (err: any) {
      setError(err.message || "Failed to fetch universities");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchUniversities);
  }, [fetchUniversities]);

  const setField = (key: keyof UniversityForm, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const startEdit = (u: UniversityRow) => {
    setEditingId(u.id);
    setForm({
      name: u.name,
      country: u.country,
      city: u.city ?? "",
      flagEmoji: u.flagEmoji,
      qsLabel: u.qsRanking?.label ?? "",
      qsEdition: u.qsRanking ? String(u.qsRanking.year) : "",
      qsSource: u.qsRanking?.sourceUrl ?? "",
      degreeLevel: u.degreeLevel,
      programMajor: u.programMajor ?? "",
      annualTuitionUsd: u.annualTuitionUsd == null ? "" : String(u.annualTuitionUsd),
      annualLivingEstUsd: u.annualLivingEstUsd == null ? "" : String(u.annualLivingEstUsd),
      minGpa: u.minGpa == null ? "" : String(u.minGpa),
      minIelts: u.minIelts == null ? "" : String(u.minIelts),
      minSat: u.minSat == null ? "" : String(u.minSat),
      acceptanceRate: u.acceptanceRate == null ? "" : String(u.acceptanceRate),
      postStudyWorkVisaYears: u.postStudyWorkVisaYears == null ? "" : String(u.postStudyWorkVisaYears),
      description: u.description,
      highlights: u.highlights,
      websiteUrl: u.websiteUrl,
      imageUrl: u.imageUrl ?? "",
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
      const { qsLabel, qsEdition, qsSource, ...university } = form;
      const previous = universities.find((row) => row.id === editingId)?.qsRanking;
      const editedRanking = Boolean(qsLabel || qsEdition || qsSource) &&
        (qsLabel !== previous?.label || qsEdition !== String(previous?.year) || qsSource !== previous?.sourceUrl);
      const qsRanking = editedRanking ? { label: qsLabel, year: qsEdition, sourceUrl: qsSource } : undefined;
      const payload = { adminProfileId, university, qsRanking };
      const res = editingId
        ? await fetch("/api/admin/universities", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...payload, id: editingId }),
          })
        : await fetch("/api/admin/universities", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save university");
      setSuccess(editingId ? "University updated." : "University created.");
      cancelEdit();
      await fetchUniversities();
    } catch (err: any) {
      setError(err.message || "Failed to save university");
    } finally {
      setSaving(false);
    }
  };

  const handlePublication = async (u: UniversityRow) => {
    if (u.isActive && !window.confirm(copy("Archive {name}? It can be restored from this list.", { name: u.name }))) return;
    setError("");
    try {
      const res = u.isActive
        ? await fetch("/api/admin/universities?id=" + u.id, { method: "DELETE" })
        : await fetch("/api/admin/universities", {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: u.id, university: { isActive: true } }),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update catalogue visibility");
      setSuccess(u.isActive ? "University archived." : "University restored.");
      await fetchUniversities();
    } catch (err: any) {
      setError(err.message || "Failed to update catalogue visibility");
    }
  };

  const fields: { key: keyof UniversityForm; label: string; type?: string; full?: boolean; placeholder?: string }[] = [
    { key: "name", label: copy("University Name"), full: true },
    { key: "country", label: copy("Country") },
    { key: "city", label: copy("City") },
    { key: "flagEmoji", label: copy("Flag Emoji"), placeholder: "🇺🇸" },
    { key: "qsLabel", label: copy("Published QS rank"), placeholder: "#=120 or 801–850" },
    { key: "qsEdition", label: copy("QS edition"), type: "number" },
    { key: "qsSource", label: copy("Official QS source"), type: "url", full: true },
    { key: "degreeLevel", label: copy("Degree Level"), placeholder: "All / Bachelor / Master / PhD" },
    { key: "programMajor", label: copy("Program / Major"), full: true },
    { key: "annualTuitionUsd", label: copy("Annual Tuition (USD)"), type: "number" },
    { key: "annualLivingEstUsd", label: copy("Annual Living Est. (USD)"), type: "number" },
    { key: "minGpa", label: copy("Min GPA"), type: "number", placeholder: "3.0" },
    { key: "minIelts", label: copy("Min IELTS"), type: "number", placeholder: "6.5" },
    { key: "minSat", label: copy("Min SAT (optional)"), type: "number" },
    { key: "acceptanceRate", label: copy("Acceptance Rate (%)"), type: "number" },
    { key: "postStudyWorkVisaYears", label: copy("Post-Study Work Visa (years)"), type: "number" },
    { key: "highlights", label: copy("Highlights (JSON array)"), full: true, placeholder: '["Research intensive", "Top 100"]' },
    { key: "websiteUrl", label: copy("Website URL"), full: true },
    { key: "imageUrl", label: copy("Image URL"), full: true },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-indigo-50 flex items-center justify-center">
          <Building2 className="h-5 w-5 text-indigo-600" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Universities Manager")}</h2>
          <p className="text-sm text-slate-500">
            {copy(universities.length === 1 ? "{count} university on the platform" : "{count} universities on the platform", { count: universities.length })}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={fetchUniversities}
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
            <Pencil className="h-4 w-4 text-indigo-600" />
          ) : (
            <Plus className="h-4 w-4 text-indigo-600" />
          )}
          <h3 className="text-sm font-extrabold text-slate-800">
            {editingId ? copy("Edit University") : copy("Add University")}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {fields.map((f) => (
            <div key={f.key} className={f.full ? "sm:col-span-2 lg:col-span-3" : ""}>
              <label htmlFor={"university-" + f.key} className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1">
                {copy(f.label)}
              </label>
              <input
                type={f.type || "text"}
                id={"university-" + f.key}
                value={form[f.key]}
                placeholder={f.placeholder}
                onChange={(e) => setField(f.key, e.target.value)}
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
              rows={3}
              className={inputCls}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <Button variant="unstyled"
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {editingId ? copy("Save Changes") : copy("Add University")}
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
            <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading universities…")}
          </div>
        ) : universities.length === 0 ? (
          <p className="p-8 text-center text-sm font-semibold text-slate-500">
            {copy("No universities yet — add the first one above.")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3 font-bold">{copy("University")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Country")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Ranking")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Tuition (USD)")}</th>
                  <th className="px-4 py-3 font-bold">{copy("Acceptance")}</th>
                  <th className="px-4 py-3 font-bold text-right">{copy("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {universities.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-800">
                        {u.flagEmoji} {u.name}{!u.isActive && <span className="ml-2 text-xs text-ink-muted">{copy("Archived")}</span>}
                      </div>
                      <div className="text-xs text-slate-500">{u.city} · {u.programMajor}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{u.country}</td>
                    <td className="px-4 py-3 text-slate-600">{u.qsRanking ? u.qsRanking.year + " " + u.qsRanking.label : "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{formatMoney(u.annualTuitionUsd, "USD")}</td>
                    <td className="px-4 py-3 text-slate-600">{formatPercent(u.acceptanceRate)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button variant="unstyled"
                          onClick={() => startEdit(u)}
                          className="flex items-center gap-1 rounded-control border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50"
                        >
                          <Pencil className="h-3 w-3" /> {copy("Edit")}
                        </Button>
                        <Button variant="unstyled"
                          onClick={() => handlePublication(u)}
                          className="flex items-center gap-1 rounded-control border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3 w-3" /> {u.isActive ? copy("Archive") : copy("Restore")}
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
