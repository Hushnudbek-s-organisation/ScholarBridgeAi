"use client";

import { useLocale } from "next-intl";
import { displayDate } from "@/i18n/displayDate";
import { useAdminText } from "@/i18n/useAdminText";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Trash2, CheckCircle2, XCircle, RefreshCw, Loader2, Flag, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ReportsManagerProps {
  adminProfileId: number;
}

interface ReportRow {
  id: number;
  reporterId: number;
  targetType: "thread" | "reply";
  targetId: number;
  reason: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  reporterName: string | null;
}

/**
 * Admin Reports manager — every report submitted from the community shows
 * here. New (open) reports are highlighted; admins can resolve, dismiss or
 * delete the reported content directly.
 */
export function ReportsManager({ adminProfileId }: ReportsManagerProps) {
  const locale = useLocale();
  const copy = useAdminText();
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [statusFilter, setStatusFilter] = useState<"open" | "resolved" | "dismissed">("open");

  const fetchReports = async (status = statusFilter) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/forum/reports?status=${status}&adminProfileId=${adminProfileId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load reports");
      setReports(data.reports || []);
    } catch (err: any) {
      setError(err.message || "Failed to load reports");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminProfileId]);

  const handleStatus = async (reportId: number, status: "resolved" | "dismissed") => {
    setError("");
    setSuccess("");
    try {
      const res = await fetch(`/api/forum/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, adminProfileId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update report");
      setSuccess(status === "resolved" ? "Report resolved." : "Report dismissed.");
      await fetchReports();
    } catch (err: any) {
      setError(err.message || "Failed to update report");
    }
  };

  const handleDeleteTarget = async (targetType: "thread" | "reply", targetId: number) => {
    if (!window.confirm(copy("Delete the reported {type} #{id}? This cannot be undone.", { type: copy(targetType === "thread" ? "Thread" : "Reply"), id: targetId }))) return;
    setError("");
    setSuccess("");
    try {
      const res = await fetch(
        targetType === "thread"
          ? `/api/forum/threads/${targetId}?requesterId=${adminProfileId}`
          : `/api/forum/replies/${targetId}?requesterId=${adminProfileId}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete target");
      setSuccess(`Reported ${targetType} deleted.`);
      await fetchReports();
    } catch (err: any) {
      setError(err.message || "Failed to delete target");
    }
  };

  const openCount = reports.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-rose-50 flex items-center justify-center">
          <Flag className="h-5 w-5 text-rose-500" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Community Reports")}</h2>
          <p className="text-sm text-slate-500">
            {copy(openCount === 1 ? "{count} open report — shown to admins as notifications" : "{count} open reports — shown to admins as notifications", { count: openCount })}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={() => fetchReports()}
          disabled={loading}
          className="ml-auto flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> {copy("Refresh")}
        </Button>
      </div>

      {/* Status filter */}
      <div className="flex gap-2">
        {(["open", "resolved", "dismissed"] as const).map((s) => (
          <Button variant="unstyled"
            key={s}
            onClick={() => {
              setStatusFilter(s);
              fetchReports(s);
            }}
            className={`px-3 py-1.5 rounded-surface text-xs font-bold capitalize transition-colors ${
              statusFilter === s
                ? "bg-slate-900 text-white"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {s} ({s === "open" ? openCount : ""})
          </Button>
        ))}
      </div>

      {error && (
        <div className="rounded-overlay border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {copy(error)}
        </div>
      )}
      {success && (
        <div className="rounded-overlay border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-700">
          {copy(success)}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 p-8 text-xs font-semibold text-slate-500 rounded-overlay border border-slate-200 bg-white">
          <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading reports…")}
        </div>
      ) : reports.length === 0 ? (
        <div className="bg-white rounded-overlay border border-slate-200 shadow-xs p-8 text-center">
          <ShieldCheck className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">{copy("No {status} reports", { status: copy(statusFilter[0].toUpperCase() + statusFilter.slice(1)) })}</p>
          <p className="text-sm text-slate-500 mt-1">
            {copy("New reports from the community appear here and in the admins' notification bell.")}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <div
              key={r.id}
              className={`rounded-overlay border bg-white p-4 shadow-xs ${
                r.status === "open" ? "border-rose-200" : "border-slate-200"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase ${
                    r.status === "open" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-500"
                  }`}>
                    {copy(r.status)}
                  </span>
                  <span className="font-bold text-slate-700">
                    {r.targetType === "thread" ? copy("Thread") : copy("Reply")} #{r.targetId}
                  </span>
                  <span>{copy("· by")} {r.reporterName || `#${r.reporterId}`}</span>
                  <span>· {displayDate(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(r.createdAt))}</span>
                </div>
              </div>
              <p className="text-sm text-slate-700 mt-2 bg-rose-50/60 border border-rose-100 rounded-control px-3 py-2">
                “{r.reason}”
              </p>
              {r.status === "open" && (
                <div className="flex items-center gap-2 mt-3">
                  <Button variant="unstyled"
                    onClick={() => handleDeleteTarget(r.targetType, r.targetId)}
                    className="flex items-center gap-1 rounded-control border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3 w-3" /> {copy("Delete")} {r.targetType}
                  </Button>
                  <Button variant="unstyled"
                    onClick={() => handleStatus(r.id, "resolved")}
                    className="flex items-center gap-1 rounded-control border border-emerald-200 px-2.5 py-1.5 text-xs font-bold text-emerald-600 hover:bg-emerald-50"
                  >
                    <CheckCircle2 className="h-3 w-3" /> {copy("Resolve")}
                  </Button>
                  <Button variant="unstyled"
                    onClick={() => handleStatus(r.id, "dismissed")}
                    className="flex items-center gap-1 rounded-control border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    <XCircle className="h-3 w-3" /> {copy("Dismiss")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
