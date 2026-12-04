"use client";

/**
 * Admin AI Settings — global AI provider configuration (admins only).
 *
 *  - provider cards: encrypted key (only a masked hint comes back), model,
 *    capabilities, enable/disable, health check (quick or deep)
 *  - routing: global default ("auto" = first provider with a key), explicit
 *    fallback (never implicit), per-task mapping with the EFFECTIVE provider
 *  - security: encryption-secret status and re-encryption after a rotation
 *
 * Keys are typed here but NEVER returned by the API.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { ConnectionTestResult, HealthCheckStep } from "@/lib/ai/test";
import { OPENROUTER_MODEL_REGISTRY } from "@/lib/ai/openrouterModelIds";
import {
  AlertTriangle,
  Bot,
  KeyRound,
  Loader2,
  Power,
  RefreshCw,
  Save,
  ShieldCheck,
  Stethoscope,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface AiSettingsManagerProps {
  adminProfileId: number;
}

interface ProviderView {
  provider: string;
  label: string;
  model: string;
  hasKey: boolean;
  hasEnvironmentKey: boolean;
  keySource: "db" | "env" | "none";
  keyHint: string;
  updatedAt: string | null;
  capabilities?: string[];
  protocol?: "openai" | "anthropic" | "live";
  enabled?: boolean;
  baseUrlConfigured?: boolean;
  undecryptable?: boolean;
  needsReencrypt?: boolean;
}

interface TaskView {
  id: string;
  label: string;
  description: string;
  provider: string;
  effectiveProvider: string;
  selection: "admin" | "env" | "auto" | "default";
  ready: boolean;
}

interface SettingsPayload {
  providers: ProviderView[];
  tasks: TaskView[];
  defaults: {
    defaultProvider: string;
    envDefaultProvider: string | null;
    fallbackProvider: string;
    fallbackSource: "admin" | "env" | "none";
    disabled: string[];
    encryption: { explicitSecret: boolean; previousSecrets: number };
  };
}

type Message = { ok: boolean; key: string };
type TestReport = Message & { result?: ConnectionTestResult };

async function send(method: "PUT" | "POST", body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const res = await fetch("/api/admin/ai-settings", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error("AI settings request failed");
  return json;
}

const OPENROUTER_MODEL_STACK = Object.entries(OPENROUTER_MODEL_REGISTRY);

export function AiSettingsManager({ adminProfileId }: AiSettingsManagerProps) {
  const t = useTranslations("admin.aiControl");
  const format = useFormatter();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [messages, setMessages] = useState<Record<string, Message>>({});
  const [testResults, setTestResults] = useState<Record<string, TestReport>>({});
  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({});
  const [defaultDraft, setDefaultDraft] = useState("auto");
  const [fallbackDraft, setFallbackDraft] = useState("none");

  const apply = useCallback((json: SettingsPayload) => {
    setData(json);
    const models: Record<string, string> = {};
    for (const p of json.providers) models[p.provider] = p.model;
    setModelDrafts(models);
    const tasks: Record<string, string> = {};
    for (const t of json.tasks) tasks[t.id] = t.provider;
    setTaskDrafts(tasks);
    setDefaultDraft(json.defaults.defaultProvider);
    setFallbackDraft(json.defaults.fallbackProvider);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const res = await fetch("/api/admin/ai-settings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error("AI settings request failed");
      apply(json as SettingsPayload);
      setKeyDrafts({});
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load, adminProfileId]);

  const run = async (key: string, fn: () => Promise<Record<string, unknown>>, successKey: string) => {
    setBusy((b) => ({ ...b, [key]: true }));
    setMessages((m) => ({ ...m, [key]: { ok: true, key: "saving" } }));
    try {
      const json = await fn();
      if (json.providers) apply(json as unknown as SettingsPayload);
      setMessages((m) => ({ ...m, [key]: { ok: true, key: successKey } }));
      return json;
    } catch {
      setMessages((m) => ({ ...m, [key]: { ok: false, key: "saveFailed" } }));
      return null;
    } finally {
      setBusy((b) => ({ ...b, [key]: false }));
    }
  };

  const saveProvider = (provider: string) => {
    const body: Record<string, unknown> = { provider };
    if (keyDrafts[provider]?.trim()) body.apiKey = keyDrafts[provider].trim();
    if (modelDrafts[provider]?.trim()) body.model = modelDrafts[provider].trim();
    if (!body.apiKey && !body.model) {
      setMessages((m) => ({ ...m, [provider]: { ok: false, key: "nothingToSave" } }));
      return;
    }
    void run(provider, () => send("PUT", body), body.apiKey ? "keySaved" : "modelSaved").then((ok) => {
      if (ok) setKeyDrafts((d) => ({ ...d, [provider]: "" }));
    });
  };

  const clearProviderKey = (provider: string) => {
    if (!window.confirm(t("clearConfirm", { provider: labelOf(provider) }))) return;
    void run(provider, () => send("PUT", { provider, clearKey: true }), "keyRemoved");
  };

  const toggleProvider = (provider: string, enabled: boolean) =>
    void run(provider, () => send("PUT", { provider, enabled }), enabled ? "enabled" : "disabled");

  const routeAllToOpenRouter = () =>
    void run("route-all", () => send("PUT", { routeAllTasks: true, provider: "openrouter" }), "routedAll");

  const testProvider = async (provider: string, deep: boolean, useEnvironmentKey = false) => {
    const key = `test:${provider}`;
    const typedKey = useEnvironmentKey ? "" : keyDrafts[provider]?.trim() ?? "";
    const typedModel = useEnvironmentKey ? "" : modelDrafts[provider]?.trim() ?? "";
    setBusy((b) => ({ ...b, [key]: true }));
    setTestResults((r) => ({ ...r, [provider]: { ok: true, key: deep ? "runningFullCheck" : "testing" } }));
    try {
      const body: Record<string, unknown> = { provider, deep };
      if (useEnvironmentKey) body.keySource = "environment";
      if (typedKey) body.apiKey = typedKey;
      if (typedModel) body.model = typedModel;
      const json = await send("POST", body);
      let typedKeySaved = false;
      if (Boolean(json.ok) && typedKey) {
        const saveBody: Record<string, unknown> = { provider, apiKey: typedKey };
        if (typedModel) saveBody.model = typedModel;
        try {
          const saved = await send("PUT", saveBody);
          if (!Array.isArray(saved.providers)) throw new Error("The save response did not include refreshed settings.");
          apply(saved as unknown as SettingsPayload);
          setKeyDrafts((drafts) => ({ ...drafts, [provider]: "" }));
          typedKeySaved = true;
        } catch {
          setTestResults((results) => ({
            ...results,
            [provider]: { ok: false, key: "testPassedSaveFailed" },
          }));
          return;
        }
      }
      const result = json as unknown as ConnectionTestResult;
      const keyAccepted = result.checks?.some((step) => step.name === "key" && step.status === "ok");
      const statusKey = result.issue ? "issue." + result.issue : result.ok
        ? typedKeySaved ? "stateAcceptedSaved" : keyAccepted ? "stateAccepted" : "statePassed"
        : keyAccepted ? "stateAcceptedFailed" : "testFailed";
      setTestResults((r) => ({ ...r, [provider]: { ok: result.ok, key: statusKey, result } }));
    } catch {
      setTestResults((r) => ({ ...r, [provider]: { ok: false, key: "testFailed" } }));
    } finally {
      setBusy((b) => ({ ...b, [key]: false }));
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-overlay border border-slate-200 bg-white p-8 text-center text-xs font-semibold text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> {t("loading")}
      </div>
    );
  }

  const providerList: ProviderView[] = data?.providers ?? [];
  const chatProviders = providerList.filter((p) => p.protocol !== "live");
  const taskList: TaskView[] = data?.tasks ?? [];
  const labelOf = (id: string) => t.has("provider." + id) ? t("provider." + id) : providerList.find((p) => p.provider === id)?.label ?? id;
  const testSummary = ({ key, result }: TestReport) => {
    if (!result) return t(key);
    const source = result.keySource === "typed" ? "typedKey" : result.keySource === "stored" ? "storedKey" : result.keySource === "environment" ? "environmentKey" : "noKey";
    return t("testSummary", { result: t(key), source: t(source), duration: t("duration", { ms: result.latencyMs }) });
  };
  const stepDetail = (step: HealthCheckStep, model: string) => {
    const status = step.httpStatus ?? 0;
    const code = step.code === "httpError"
      ? status === 429 ? "rateLimited" : status === 401 || status === 403 ? "auth" : status >= 500 ? "unavailable" : "httpError"
      : step.code;
    return t("detail." + code, { status, model });
  };
  const needsReencrypt = providerList.some((p) => p.needsReencrypt);
  const undecryptable = providerList.filter((p) => p.undecryptable);
  const selectCls = "rounded-surface border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-200";
  const msgLine = (k: string) =>
    messages[k] ? <p className={`text-sm font-semibold ${messages[k].ok ? "text-emerald-600" : "text-rose-600"}`}>{t(messages[k].key)}</p> : null;

  return (
    <div className="space-y-4">
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-3">
        <div className="h-9 w-9 rounded-surface bg-slate-900 flex items-center justify-center">
          <KeyRound className="h-5 w-5 text-amber-300" />
        </div>
        <div>
          <h2 className="text-sm font-extrabold text-slate-800">{t("title")}</h2>
          <p className="text-sm text-slate-500">
            {t("intro")}
          </p>
        </div>
        <Button variant="unstyled"
          onClick={() => void load()}
          className="ml-auto flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {t("refresh")}
        </Button>
      </div>

      {loadFailed && (
        <div role="alert" className="rounded-overlay border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
          {t("loadFailed")}
        </div>
      )}

      {undecryptable.length > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-overlay border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <p>
            {t("cannotDecrypt", { providers: undecryptable.map((p) => labelOf(p.provider)).join(", ") })}
          </p>
        </div>
      )}

      {/* --- Routing: default + explicit fallback --- */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-control bg-indigo-50 flex items-center justify-center">
            <Zap className="h-4 w-4 text-indigo-600" />
          </div>
          <h3 className="text-sm font-extrabold text-slate-800">{t("routing")}</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="ai-default" className="block text-sm font-bold uppercase tracking-wide text-slate-500">{t("defaultProvider")}</label>
            <div className="flex gap-2">
              <select id="ai-default" value={defaultDraft} onChange={(e) => setDefaultDraft(e.target.value)} className={`${selectCls} flex-1`}>
                <option value="auto">{data?.defaults.envDefaultProvider ? t("autoServer", { provider: labelOf(data.defaults.envDefaultProvider) }) : t("autoFirst")}</option>
                {chatProviders.map((p) => <option key={p.provider} value={p.provider}>{labelOf(p.provider)}</option>)}
              </select>
              <Button variant="unstyled"
                onClick={() => void run("default", () => send("PUT", { defaultProvider: defaultDraft }), "defaultSaved")}
                disabled={busy.default}
                className="flex items-center gap-1.5 rounded-surface bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {busy.default ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
              </Button>
            </div>
            {msgLine("default")}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="ai-fallback" className="block text-sm font-bold uppercase tracking-wide text-slate-500">{t("fallbackProvider")}</label>
            <div className="flex gap-2">
              <select id="ai-fallback" value={fallbackDraft} onChange={(e) => setFallbackDraft(e.target.value)} className={`${selectCls} flex-1`}>
                <option value="none">{t("fallbackNone")}</option>
                {chatProviders.map((p) => <option key={p.provider} value={p.provider}>{labelOf(p.provider)}</option>)}
              </select>
              <Button variant="unstyled"
                onClick={() => void run("fallback", () => send("PUT", { fallbackProvider: fallbackDraft }), "fallbackSaved")}
                disabled={busy.fallback}
                className="flex items-center gap-1.5 rounded-surface bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {busy.fallback ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
              </Button>
            </div>
            <p className="text-sm text-slate-500">
              {t("fallbackHelp")}
              {data?.defaults.fallbackSource === "env" && <> {t("fallbackFromEnv")}</>}
            </p>
            {msgLine("fallback")}
          </div>
        </div>
      </div>

      {/* --- Provider credentials --- */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {providerList.map((p) => {
          const test = testResults[p.provider];
          const enabled = p.enabled !== false;
          const status = !enabled
            ? { label: t("statusDisabled"), cls: "bg-slate-100 text-slate-500 border-slate-200" }
            : p.keySource === "db"
            ? { label: t("statusPanel"), cls: "bg-emerald-50 text-emerald-700 border-emerald-200" }
            : p.keySource === "env"
            ? { label: t("statusEnv"), cls: "bg-sky-50 text-sky-700 border-sky-200" }
            : { label: t("statusNone"), cls: "bg-slate-100 text-slate-500 border-slate-200" };
          const keyId = `ai-key-${p.provider}`;
          const modelId = `ai-model-${p.provider}`;
          const capabilityBadges = p.provider === "openrouter"
            ? ["text", "structured", "tools", "streaming", "tts", "embeddings", "vision-embed", "decisions", "evaluation"]
            : p.capabilities ?? [];

          return (
            <div key={p.provider} className={`rounded-overlay border border-slate-200 bg-white p-4 shadow-xs space-y-3 ${enabled ? "" : "opacity-75"}`}>
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-control bg-indigo-50 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="font-extrabold text-sm text-slate-800">{labelOf(p.provider)}</div>
                <span className={`ml-auto rounded-full border px-2 py-0.5 text-xs font-bold ${status.cls}`}>{status.label}</span>
                <Button variant="unstyled"
                  onClick={() => toggleProvider(p.provider, !enabled)}
                  disabled={busy[p.provider]}
                  aria-pressed={enabled}
                  aria-label={t(enabled ? "disableProvider" : "enableProvider", { provider: labelOf(p.provider) })}
                  title={t(enabled ? "disableProvider" : "enableProvider", { provider: labelOf(p.provider) })}
                  className={`flex h-7 w-7 items-center justify-center rounded-control border ${enabled ? "border-emerald-200 text-emerald-600 hover:bg-emerald-50" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}
                >
                  <Power className="h-3.5 w-3.5" />
                </Button>
              </div>

              {capabilityBadges.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {capabilityBadges.map((c) => (
                    <span key={c} className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{t.has("capability." + c) ? t("capability." + c) : c}</span>
                  ))}
                  {p.protocol === "live" && <span className="rounded-control bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-700">{t("voiceOnly")}</span>}
                </div>
              )}
              {p.provider === "openrouter" && (
                <section className="rounded-surface border border-indigo-100 bg-indigo-50/60 p-3" aria-label={t("openRouterModels")}>
                  <p className="text-sm font-extrabold text-indigo-950">{t("openRouterStack")}</p>
                  <p className="mt-1 text-sm leading-relaxed text-indigo-900">{t("openRouterCheck")}</p>
                  <ul className="mt-2 space-y-2">
                    {OPENROUTER_MODEL_STACK.map(([id, item]) => (
                      <li key={item.modelId} className="text-sm leading-relaxed">
                        <span className="font-bold text-slate-700">{t("openRouter." + id + ".title")}:</span>{" "}
                        <code className="break-all text-indigo-800">{item.modelId}</code>
                        <span className="block text-slate-600">{t("openRouterEndpoint", { endpoint: item.endpoint })}</span>
                        <span className="block text-amber-800">{t("openRouter." + id + ".note")}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {p.baseUrlConfigured === false && (
                <p className="text-sm font-semibold text-amber-700">{t("customBase")}</p>
              )}
              {p.needsReencrypt && <p className="text-sm font-semibold text-amber-700">{t("previousEncryption")}</p>}

              <div className="space-y-2">
                <div>
                  <label htmlFor={keyId} className="block text-sm font-bold uppercase tracking-wide text-slate-500 mb-1">
                    {t("apiKey")}
                  </label>
                  {p.hasKey && (
                    <div className="mb-2 inline-flex rounded-control border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
                      {t("activeKey", { hint: p.keyHint, source: t(p.keySource === "db" ? "adminPanel" : "server") })}
                    </div>
                  )}
                  <input
                    id={keyId}
                    type="password"
                    value={keyDrafts[p.provider] ?? ""}
                    onChange={(e) => setKeyDrafts((d) => ({ ...d, [p.provider]: e.target.value }))}
                    placeholder={p.hasKey ? t("replaceKey", { hint: p.keyHint }) : t("enterKey")}
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full rounded-surface border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
                <div>
                  <label htmlFor={modelId} className="block text-sm font-bold uppercase tracking-wide text-slate-500 mb-1">{t("model")}</label>
                  <input
                    id={modelId}
                    type="text"
                    value={modelDrafts[p.provider] ?? ""}
                    onChange={(e) => setModelDrafts((d) => ({ ...d, [p.provider]: e.target.value }))}
                    placeholder={t("modelId")}
                    spellCheck={false}
                    className="w-full rounded-surface border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="unstyled"
                  onClick={() => saveProvider(p.provider)}
                  disabled={busy[p.provider]}
                  className="flex items-center gap-1.5 rounded-surface bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {busy[p.provider] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
                </Button>
                <Button variant="unstyled"
                  onClick={() => void testProvider(p.provider, false)}
                  disabled={busy[`test:${p.provider}`]}
                  className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  {busy[`test:${p.provider}`] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />} {t("test")}
                </Button>
                {p.protocol !== "live" && (
                  <Button variant="unstyled"
                    onClick={() => void testProvider(p.provider, true)}
                    disabled={busy[`test:${p.provider}`]}
                    title={t("fullCheckTip")}
                    className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Stethoscope className="h-3.5 w-3.5" /> {t("fullCheck")}
                  </Button>
                )}
                {p.keySource === "db" && p.hasEnvironmentKey && (
                  <Button variant="unstyled"
                    onClick={() => void testProvider(p.provider, p.protocol !== "live", true)}
                    disabled={busy["test:" + p.provider]}
                    title={t("environmentTip")}
                    className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Stethoscope className="h-3.5 w-3.5" /> {t("environmentTest")}
                  </Button>
                )}
                {p.keySource === "db" && (
                  <Button variant="unstyled"
                    onClick={() => clearProviderKey(p.provider)}
                    disabled={busy[p.provider]}
                    className="flex items-center gap-1.5 rounded-surface border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t("clear")}
                  </Button>
                )}
              </div>

              {msgLine(p.provider)}
              {test && (
                <div aria-live="polite" className="space-y-1">
                  <p className={`text-sm font-semibold ${test.ok ? "text-emerald-600" : "text-rose-600"}`}>{testSummary(test)}</p>
                  {Boolean(test.result?.checks?.length) && (
                    <ul className="space-y-0.5">
                      {test.result?.checks?.map((s) => (
                        <li key={s.name} className="text-sm text-slate-500">
                          <span className={s.status === "ok" ? "text-emerald-600" : s.status === "failed" ? "text-rose-600" : "text-slate-500"}>
                            {s.status === "ok" ? "✓" : s.status === "failed" ? "✗" : "–"}
                          </span>{" "}
                          <b>{t("step." + s.name)}</b>: {stepDetail(s, test.result?.model ?? p.model)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {p.updatedAt && <p className="text-sm text-slate-500">{t("updated", { date: format.dateTime(new Date(p.updatedAt), { dateStyle: "medium", timeStyle: "short" }) })}</p>}
            </div>
          );
        })}
      </div>

      {/* --- Task → provider mapping --- */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="h-8 w-8 rounded-control bg-amber-50 flex items-center justify-center">
            <Zap className="h-4 w-4 text-amber-600" />
          </div>
          <h3 className="text-sm font-extrabold text-slate-800">{t("taskRouting")}</h3>
          <Button variant="unstyled"
            type="button"
            onClick={routeAllToOpenRouter}
            disabled={busy["route-all"] || !providerList.some((provider) => provider.provider === "openrouter")}
            className="ml-auto rounded-surface bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy["route-all"] ? t("routingNow") : t("routeAll")}
          </Button>
          {msgLine("route-all")}
        </div>
        <p className="text-sm text-slate-500">
          {t("taskHelp")}
        </p>

        <div className="divide-y divide-slate-100">
          {taskList.map((task) => (
            <div key={task.id} className="flex flex-col sm:flex-row sm:items-center gap-2 py-2.5">
              <div className="flex-1">
                <div className="text-xs font-bold text-slate-700">{t("tasks." + task.id + ".title")}</div>
                <div className="text-xs text-slate-500">{t("tasks." + task.id + ".description")}</div>
                <div className={`text-xs font-semibold ${task.ready ? "text-emerald-600" : "text-amber-700"}`}>
                  {t("taskActive", { provider: labelOf(task.effectiveProvider), selection: t("selection." + task.selection) })}{!task.ready && t("taskNotReady")}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label={t("taskProvider", { task: t("tasks." + task.id + ".title") })}
                  value={taskDrafts[task.id] ?? task.provider}
                  onChange={(e) => setTaskDrafts((d) => ({ ...d, [task.id]: e.target.value }))}
                  className={selectCls}
                >
                  <option value="auto">{t("auto")}</option>
                  {chatProviders.map((p) => <option key={p.provider} value={p.provider}>{labelOf(p.provider)}</option>)}
                </select>
                <Button variant="unstyled"
                  onClick={() => void run(`task:${task.id}`, () => send("PUT", { task: task.id, providerForTask: taskDrafts[task.id] ?? task.provider }), "taskSaved")}
                  disabled={busy[`task:${task.id}`]}
                  className="flex items-center gap-1.5 rounded-surface bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {busy[`task:${task.id}`] ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
                </Button>
              </div>
              {msgLine(`task:${task.id}`)}
            </div>
          ))}
        </div>
      </div>

      {/* --- Security --- */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        <div className="flex-1 text-xs text-slate-500 leading-relaxed space-y-2">
          <p className="font-bold text-slate-600">{t("security")}</p>
          <p>
            {t("securityHelp")}{" "}
            {t(data?.defaults?.encryption?.explicitSecret ? "explicitSecret" : "implicitSecret")}
            {data?.defaults?.encryption?.previousSecrets ? <> {t("previousSecrets", { count: data.defaults.encryption.previousSecrets })}</> : null}
          </p>
          {(needsReencrypt || (data?.defaults?.encryption?.previousSecrets ?? 0) > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="unstyled"
                onClick={() => void run("reencrypt", () => send("POST", { action: "reencrypt" }), "reencrypted")}
                disabled={busy.reencrypt}
                className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {busy.reencrypt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />} {t("reencrypt")}
              </Button>
              {msgLine("reencrypt")}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
