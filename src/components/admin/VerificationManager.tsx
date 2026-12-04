"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Loader2, RefreshCw, ExternalLink, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface VerificationManagerProps {
  adminProfileId: number;
}

interface VerifyRow {
  id: number;
  title: string;
  provider?: string;
  country?: string;
  sourceUrl: string | null;
  websiteUrl: string | null;
  lastVerifiedAt: string | null;
  verificationStatus: string;
}

export function VerificationManager({ adminProfileId }: VerificationManagerProps) {
  const copy = useAdminText();
  const [scholarships, setScholarships] = useState<VerifyRow[]>([]);
  const [universities, setUniversities] = useState<VerifyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("unverified");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/verify?adminProfileId=${adminProfileId}&status=${status}`);
      const data = await res.json();
      if (res.ok) {
        setScholarships(data.scholarships || []);
        setUniversities(data.universities || []);
      }
    } catch (err) {
      console.error("Failed to load verification queue:", err);
    } finally {
      setLoading(false);
    }
  }, [adminProfileId, status]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const verify = async (entityType: "scholarship" | "university", id: number, sourceUrl: string) => {
    setBusyId(`${entityType}-${id}`);
    try {
      const res = await fetch("/api/admin/verify", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminProfileId, entityType, id, sourceUrl: sourceUrl || null }),
      });
      if (res.ok) {
        if (entityType === "scholarship") setScholarships((prev) => prev.filter((r) => r.id !== id));
        else setUniversities((prev) => prev.filter((r) => r.id !== id));
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBusyId(null);
    }
  };

  const renderRow = (r: VerifyRow, entityType: "scholarship" | "university") => {
    const source = r.sourceUrl || r.websiteUrl;
    return (
      <li key={`${entityType}-${r.id}`} className="border-b border-slate-100 last:border-0 px-4 py-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-800">{r.title}</p>
            <p className="text-sm text-slate-500">
              {r.provider || r.country || ""} · #{r.id}
            </p>
            {source && (
              <a
                href={source}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:underline mt-0.5"
              >
                <ExternalLink className="h-2.5 w-2.5" /> {source.slice(0, 60)}…
              </a>
            )}
          </div>
          <Button variant="unstyled"
            onClick={() => verify(entityType, r.id, source || "")}
            disabled={busyId === `${entityType}-${r.id}`}
            className="inline-flex items-center gap-1.5 rounded-control bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {busyId === `${entityType}-${r.id}` ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3 w-3" />
            )}
            {copy("Mark verified")}
          </Button>
        </div>
      </li>
    );
  };

  const total = scholarships.length + universities.length;

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-slate-900 flex items-center justify-center">
          <ShieldCheck className="h-5 w-5 text-amber-300" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Source Verification")}</h2>
          <p className="text-sm text-slate-500">
            {copy("Review unverified records and mark them verified with their official source. Never present unverified data as verified.")}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-surface border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"
          >
            <option value="unverified">{copy("Unverified (")}{total})</option>
            <option value="needs_verification">{copy("Needs verification")}</option>
            <option value="verified">{copy("Verified")}</option>
            <option value="recently_verified">{copy("Recently verified")}</option>
          </select>
          <Button variant="unstyled"
            onClick={load}
            className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> {copy("Refresh")}
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-overlay border border-slate-200 bg-white p-8 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading…")}
        </div>
      ) : total === 0 ? (
        <div className="rounded-overlay border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-500">
            {status === "unverified"
              ? copy("No unverified records — everything has been reviewed.")
              : copy("No records with status \"{status}\".", { status: status.replaceAll('_', ' ') })}
          </p>
        </div>
      ) : (
        <>
          {universities.length > 0 && (
            <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                {copy("Universities")} ({universities.length})
              </div>
              <ul>{universities.map((r) => renderRow(r, "university"))}</ul>
            </div>
          )}
          {scholarships.length > 0 && (
            <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                {copy("Scholarships")} ({scholarships.length})
              </div>
              <ul>{scholarships.map((r) => renderRow(r, "scholarship"))}</ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
