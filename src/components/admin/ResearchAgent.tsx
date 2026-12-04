"use client";

import { useAdminText } from "@/i18n/useAdminText";

import React, { useEffect, useState } from "react";
import {
  Bot,
  Loader2,
  Play,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  FlaskConical,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ResearchAgentProps {
  adminProfileId: number;
}

interface UniOption {
  id: number;
  name: string;
  country: string;
}

interface RunProgress {
  runId: string;
  universityId: number | null;
  state: string;
  progress: string[];
  error?: string;
  report: any | null;
}

const SCOPES = [
  "university",
  "programs",
  "requirements",
  "tuition",
  "living_costs",
  "application_cycles",
  "scholarships",
  "sources",
];

export function ResearchAgent({ adminProfileId }: ResearchAgentProps) {
  const copy = useAdminText();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UniOption[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedName, setSelectedName] = useState("");
  const [scopes, setScopes] = useState<string[]>([...SCOPES]);
  const [dryRun, setDryRun] = useState(true);
  const [running, setRunning] = useState(false);
  const [run, setRun] = useState<RunProgress | null>(null);
  const [error, setError] = useState("");

  const searchUnis = async (q: string) => {
    setQuery(q);
    if (!q.trim()) {
      setResults([]);
      return;
    }
    try {
      const res = await fetch(`/api/universities?search=${encodeURIComponent(q)}&sort=name_asc`);
      const data = await res.json();
      if (res.ok && data.universities) setResults(data.universities.slice(0, 10));
    } catch (err) {
      console.error(err);
    }
  };

  const toggleScope = (s: string) => {
    setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  };

  const runResearch = async () => {
    if (!selected) {
      setError("Select a university first");
      return;
    }
    setError("");
    setRunning(true);
    setRun(null);
    try {
      const res = await fetch("/api/admin/research-agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adminProfileId, universityId: selected, scopes, dryRun }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start");
      pollRun(data.runId);
    } catch (err: any) {
      setError(err.message || "Failed to start");
      setRunning(false);
    }
  };

  const pollRun = (runId: string) => {
    const tick = async () => {
      try {
        const res = await fetch(`/api/admin/research-agent/status?adminProfileId=${adminProfileId}&runId=${runId}`);
        const data = await res.json();
        if (res.ok && data.run) {
          setRun(data.run);
          if (data.run.state === "running") {
            setTimeout(tick, 1500);
          } else {
            setRunning(false);
          }
        } else {
          setRunning(false);
        }
      } catch (err) {
        console.error(err);
        setRunning(false);
      }
    };
    tick();
  };

  const report = run?.report;
  const updatedCount = report?.updatedFields?.length ?? 0;
  const insertedCount =
    (report?.insertedPrograms?.length ?? 0) +
    (report?.insertedCycles?.length ?? 0) +
    (report?.insertedScholarships?.length ?? 0);
  const skippedCount = report?.skippedFields?.length ?? 0;
  const reviewCount = report?.reviewRequired?.length ?? 0;
  const rejectedCount = report?.rejectedSources?.length ?? 0;
  const discoveryOnlyCount = report?.discoveryOnly?.length ?? 0;
  const errorCount = report?.errors?.length ?? 0;

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-slate-900 flex items-center justify-center">
          <Bot className="h-5 w-5 text-amber-300" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{copy("Research Agent")}</h2>
          <p className="text-sm text-slate-500">
            {copy("Researches universities from official web sources and enriches the database — safe, evidence-based, never overwrites verified data.")}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-surface border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">{copy(error)}</div>
      )}

      {/* Controls */}
      <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div>
          <label className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1.5">{copy("University")}</label>
          <div className="relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => searchUnis(e.target.value)}
              placeholder={copy("Search university by name… (e.g. MIT)")}
              className="w-full rounded-surface border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          {results.length > 0 && (
            <div className="mt-2 rounded-surface border border-slate-200 bg-white overflow-hidden">
              {results.map((u) => (
                <Button variant="unstyled"
                  key={u.id}
                  onClick={() => {
                    setSelected(u.id);
                    setSelectedName(u.name);
                    setResults([]);
                    setQuery(u.name);
                  }}
                  className={`w-full text-left px-4 py-2.5 text-xs hover:bg-indigo-50 transition-colors ${selected === u.id ? "bg-indigo-50 font-bold text-indigo-700" : "text-slate-700"}`}
                >
                  {u.name} <span className="text-slate-500">· {u.country}</span>
                </Button>
              ))}
            </div>
          )}
          {selectedName && (
            <p className="mt-1.5 text-sm font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3 inline mr-1" /> {copy("Selected:")} {selectedName} (id {selected})
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-bold text-slate-500 uppercase tracking-wide mb-1.5">{copy("Scopes")}</label>
          <div className="flex flex-wrap gap-2">
            {SCOPES.map((s) => (
              <Button variant="unstyled"
                key={s}
                onClick={() => toggleScope(s)}
                className={`rounded-control px-3 py-1.5 text-xs font-bold border transition-colors ${
                  scopes.includes(s)
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {s.replace(/_/g, " ")}
              </Button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
            className="h-4 w-4 rounded-control border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <FlaskConical className="h-3.5 w-3.5 text-indigo-500" />
          {copy("Dry run (report only — no database writes)")}
        </label>

        <Button variant="unstyled"
          onClick={runResearch}
          disabled={running || !selected}
          className="flex items-center gap-2 rounded-surface bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
          {running ? copy("Researching…") : copy("Run Research")}
        </Button>
      </div>

      {/* Live progress */}
      {run && (
        <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500 flex items-center gap-2">
            <RefreshCw className={`h-3.5 w-3.5 ${run.state === "running" ? "animate-spin" : ""}`} />
            {copy("Live Progress")}
            {run.state === "complete" && <span className="text-emerald-600">{copy("· Complete")}</span>}
            {run.state === "error" && <span className="text-rose-600">{copy("· Error")}</span>}
          </div>
          <div className="p-4 space-y-1 max-h-56 overflow-y-auto">
            {run.progress.map((p, i) => (
              <p key={i} className="text-sm text-slate-600 flex items-center gap-1.5">
                {p.includes("Error") ? (
                  <XCircle className="h-3 w-3 text-rose-500 shrink-0" />
                ) : p.includes("WARNING") || p.includes("review") ? (
                  <AlertTriangle className="h-3 w-3 text-amber-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                )}
                {p}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Final report */}
      {report && (
        <div className="rounded-overlay border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-slate-500">
            {copy("Audit Report —")} {report.universityName} {report.dryRun ? "(dry run)" : ""}
          </div>
          <div className="p-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              {[
                { label: copy("Updated"), value: updatedCount, cls: "text-indigo-700" },
                { label: copy("Inserted"), value: insertedCount, cls: "text-emerald-700" },
                { label: copy("Skipped"), value: skippedCount, cls: "text-slate-500" },
                { label: copy("Review req."), value: reviewCount, cls: "text-amber-700" },
                { label: copy("Rejected"), value: rejectedCount, cls: "text-rose-700" },
                { label: copy("Discovery-only"), value: discoveryOnlyCount, cls: "text-slate-500" },
                { label: copy("Errors"), value: errorCount, cls: "text-rose-700" },
              ].map((s) => (
                <div key={s.label} className="rounded-surface bg-slate-50 border border-slate-100 p-3 text-center">
                  <p className={`text-xl font-extrabold ${s.cls}`}>{s.value}</p>
                  <p className="text-sm font-bold text-slate-500 uppercase">{s.label}</p>
                </div>
              ))}
            </div>

            {report.updatedFields.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Updated fields (")}{report.updatedFields.length})</p>
                <div className="space-y-1.5">
                  {report.updatedFields.map((f: any, i: number) => (
                    <div key={i} className="rounded-control border border-indigo-100 bg-indigo-50/50 px-2.5 py-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-indigo-700">{f.entity ? `${f.entity}.` : ""}{f.field}</span>
                        <span className="text-xs font-black uppercase tracking-wide text-indigo-500">{f.action}</span>
                        {f.confidence != null && (
                          <span className="ml-auto text-xs text-slate-500">{copy("confidence")} {(Number(f.confidence) * 100).toFixed(0)}%</span>
                        )}
                      </div>
                      <p className="text-slate-600 mt-0.5">
                        {String(f.dbValue ?? "NULL")}{f.currency ? ` ${f.currency}` : ""} → {String(f.newValue ?? "NULL")}{f.currency ? ` ${f.currency}` : ""}
                      </p>
                      {f.sourceUrl && (
                        <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer" className="block text-indigo-600 hover:underline truncate mt-0.5">
                          {f.sourceTitle || f.sourceUrl}
                        </a>
                      )}
                      {f.reason && <p className="text-slate-500 mt-0.5">{f.reason}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {report.skippedFields.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Skipped / unchanged (")}{report.skippedFields.length})</p>
                <div className="space-y-1">
                  {report.skippedFields.map((s: any, i: number) => (
                    <p key={i} className="text-sm text-slate-500">
                      {typeof s === "string" ? s : (
                        <>
                          <b className="text-slate-600">{s.entity ? `${s.entity}.` : ""}{s.field}</b>{" "}
                          {String(s.dbValue ?? "NULL")}{s.currency ? ` ${s.currency}` : ""} → {String(s.newValue ?? "NULL")}{s.currency ? ` ${s.currency}` : ""} — {s.reason}
                        </>
                      )}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {report.insertedPrograms.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Programs")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {report.insertedPrograms.map((p: string) => (
                    <span key={p} className="rounded-control bg-emerald-50 text-emerald-700 px-2 py-0.5 text-xs font-bold">{p}</span>
                  ))}
                </div>
              </div>
            )}
            {report.insertedEntities?.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Proposed inserts (")}{report.insertedEntities.length}{copy(") — fully explained")}</p>
                <div className="space-y-1.5">
                  {report.insertedEntities.slice(0, 15).map((e: any, i: number) => (
                    <div key={i} className="rounded-control border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-emerald-700">{e.entity}: {e.name}</span>
                        <span className="text-xs font-black uppercase tracking-wide text-emerald-500">{copy("INSERT")}</span>
                        {e.confidence != null && (
                          <span className="ml-auto text-xs text-slate-500">{copy("confidence")} {(Number(e.confidence) * 100).toFixed(0)}%</span>
                        )}
                      </div>
                      {e.fields?.length > 0 && <p className="text-slate-600 mt-0.5">{copy("fields:")} {e.fields.join(", ")}</p>}
                      {e.sourceUrl && (
                        <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="block text-indigo-600 hover:underline truncate mt-0.5">
                          {e.sourceTitle || e.sourceUrl}
                        </a>
                      )}
                      {e.reason && <p className="text-slate-500 mt-0.5">{e.reason}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {report.reviewRequired.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Review required")}</p>
                {report.reviewRequired.map((r: any, i: number) => (
                  <p key={i} className="text-sm text-amber-700">
                    <AlertTriangle className="h-3 w-3 inline mr-1" />
                    {typeof r === "string" ? r : `${r.field} — ${r.reason || "manual check needed"}`}
                  </p>
                ))}
              </div>
            )}
            {report.rejectedSources?.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Rejected sources (")}{report.rejectedSources.length})</p>
                <div className="max-h-28 overflow-y-auto space-y-0.5">
                  {report.rejectedSources.slice(0, 30).map((s: any, i: number) => (
                    <p key={i} className="text-sm text-rose-500 truncate">
                      <XCircle className="h-3 w-3 inline mr-1" />{s.url} <span className="text-rose-300">({s.reason})</span>
                    </p>
                  ))}
                </div>
              </div>
            )}
            {report.newSources.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Persisted sources (")}{report.newSources.length})</p>
                {report.newSources.slice(0, 15).map((s: any) => (
                  <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="block text-xs text-indigo-600 hover:underline truncate">
                    {s.title || s.url}
                  </a>
                ))}
              </div>
            )}
            {report.discoveryOnly?.length > 0 && (
              <div className="mb-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1">{copy("Discovery-only pages (")}{report.discoveryOnly.length}{copy(") — crawled, NOT persisted")}</p>
                <div className="max-h-24 overflow-y-auto space-y-0.5">
                  {report.discoveryOnly.slice(0, 20).map((s: any, i: number) => (
                    <p key={i} className="text-sm text-slate-500 truncate">
                      {s.url} <span className="text-slate-300">({s.reason})</span>
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* AI provider status (spec §22) */}
            {report.debug?.ai && (
              <div className="mb-3 rounded-surface border border-amber-200 bg-amber-50 p-3">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`inline-block h-2 w-2 rounded-full ${report.debug.ai.status === "available" ? "bg-emerald-500" : "bg-rose-400"}`} />
                  <p className="text-sm font-bold text-slate-600 uppercase">{copy("AI Provider:")} {report.debug.ai.provider}</p>
                  <p className="text-sm text-slate-500">{copy("Model:")} {report.debug.ai.model}</p>
                  <p className="text-sm text-slate-500">{copy("Status:")} {report.debug.ai.status}</p>
                  <p className="text-sm text-slate-500 ml-auto">{copy("calls")} {report.debug.ai.calls} {copy("· fallbacks")} {report.debug.ai.fallbacks}</p>
                </div>
                <p className="text-sm text-amber-700 font-semibold">
                  {copy("⚠ AI-generated extraction is never trusted without source/evidence validation.")}
                </p>
              </div>
            )}

            {/* Extraction pipeline debug (spec §21) */}
            {report.debug && (
              <div className="mb-3 rounded-surface bg-slate-50 border border-slate-100 p-3">
                <p className="text-sm font-bold text-slate-500 uppercase mb-1.5">{copy("Extraction pipeline — fetched")} {report.debug.fetchedPages} {copy("pages")}</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-2">
                  {Object.entries(report.debug.classifiedCounts || {}).map(([cat, n]) => (
                    <span key={cat} className="text-xs text-slate-500">
                      <b className="text-slate-700">{cat}</b>: {String(n)}
                    </span>
                  ))}
                </div>
                {Object.keys(report.debug.extractionCounts || {}).length > 0 && (
                  <p className="text-sm text-slate-500 mb-1.5">
                    {copy("Candidates:")} {Object.entries(report.debug.extractionCounts).map(([f, n]) => `${f} ${n}`).join(" · ")}
                  </p>
                )}
                {(report.debug.classifications || []).length > 0 && (
                  <div className="max-h-40 overflow-y-auto space-y-1 mb-2">
                    {report.debug.classifications.slice(0, 20).map((c: any, i: number) => (
                      <div key={i} className="text-xs">
                        <p className={`truncate ${c.category === "other" ? "text-slate-500" : "text-emerald-700 font-bold"}`}>
                          [{c.category}{copy("] conf=")}{(Number(c.confidence) * 100).toFixed(0)}% {c.url}
                          <span className="text-slate-500 font-normal">
                            {" "}{copy("· det:")} {c.detCategory} {(Number(c.detConfidence ?? 0) * 100).toFixed(0)}%
                            {c.aiCategory ? ` · ai: ${c.aiCategory} ${(Number(c.aiConfidence ?? 0) * 100).toFixed(0)}%` : ""}
                            {c.aiUsed ? " · AI" : ""}
                            {c.fallbackUsed ? " · fallback" : ""}
                          </span>
                        </p>
                        {c.reason && <p className="text-slate-500 truncate">{c.reason}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {(report.debug.pageNotes || []).length > 0 && (
                  <div className="max-h-36 overflow-y-auto space-y-0.5">
                    {report.debug.pageNotes.slice(0, 25).map((n: any, i: number) => (
                      <p key={i} className={`text-sm truncate ${n.extracted > 0 ? "text-slate-500" : "text-amber-600"}`}>
                        [{n.category}] {n.url} · {n.textLength} {copy("chars ·")} {n.extracted} {copy("extracted")}
                        {n.reason ? ` — ${n.reason}` : ""}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
