/**
 * AI provider health check (admin panel "Test connection").
 *
 * Checks, in order, stopping at the first hard failure:
 *   1. key      — an authenticated request with the stored (or just typed)
 *                 key is accepted
 *   2. model    — the configured model is listed by the provider (skipped
 *                 when the provider does not list models)
 *   3. chat     — (deep only) a tiny real completion succeeds
 *   4. structured — (deep only, when the provider supports JSON mode) a JSON
 *                 object comes back and parses
 *
 * Everything runs server-side. The raw key is never returned; provider
 * payload snippets are redacted (known key + key-shaped tokens) before they
 * reach the response.
 */
import { fetchBoundedResponse } from "@/lib/boundedBody";
import {
  AI_PROVIDERS,
  acceptsReasoningEffort,
  providerBaseUrl,
  redactSecrets,
  resolveCredential,
  supportsCapability,
  type AIProviderId,
} from "./settings";
import { resolveProviderCredential } from "./credentials";

export interface HealthCheckStep {
  name: "key" | "model" | "chat" | "structured";
  status: "ok" | "failed" | "skipped";
  detail: string;
  code: "accepted" | "httpError" | "missingModel" | "modelListed" | "modelMissing" | "modelListUnavailable" | "catalogListed" | "catalogUnverified" | "voiceNotTested" | "received" | "empty" | "noJsonMode" | "jsonParsed" | "invalidJson" | "requestFailed";
  httpStatus?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  provider: AIProviderId;
  message: string;
  latencyMs: number;
  /** Identifies which credential was tested without exposing its value. */
  keySource?: "typed" | "stored" | "environment";
  model?: string;
  issue?: "missingKey" | "missingEnvironmentKey" | "missingEndpoint" | "transport";
  checks?: HealthCheckStep[];
}

const TIMEOUT_MS = 10_000;

async function probe(url: string, init: RequestInit): Promise<{ status: number; body: string }> {
  const res = await fetchBoundedResponse(url, init, TIMEOUT_MS, 2 * 1024 * 1024);
  return { status: res.status, body: await res.text() };
}

export function describeProbe(res: { status: number; body: string }, key?: string): string {
  if (res.status === 401 || res.status === 403) {
    return `HTTP ${res.status} — API key rejected (check the key)`;
  }
  if (res.status >= 200 && res.status < 300) {
    return `HTTP ${res.status} — connection OK`;
  }
  const snippet = redactSecrets(res.body.trim().replace(/\s+/g, " "), [key]).slice(0, 120);
  return `HTTP ${res.status}${snippet ? ` — ${snippet}` : ""}`;
}

function keyStep(res: { status: number; body: string }, key: string): HealthCheckStep {
  const accepted = res.status >= 200 && res.status < 300;
  return { name: "key", status: accepted ? "ok" : "failed", detail: describeProbe(res, key), code: accepted ? "accepted" : "httpError", httpStatus: res.status };
}

function failureStep(name: "chat" | "structured", err: unknown, key: string): HealthCheckStep {
  const status = (err as { status?: unknown } | null)?.status;
  const detail = redactSecrets(String((err as Error)?.message ?? err), [key]).slice(0, 160);
  return typeof status === "number"
    ? { name, status: "failed", detail, code: "httpError", httpStatus: status }
    : { name, status: "failed", detail, code: name === "structured" && err instanceof SyntaxError ? "invalidJson" : "requestFailed" };
}

function authHeaders(provider: AIProviderId, key: string): Record<string, string> {
  if (provider === "anthropic") return { "x-api-key": key, "anthropic-version": "2023-06-01" };
  return { Authorization: `Bearer ${key}` };
}

/** Model ids from an OpenAI/Anthropic-style list response (null = not listable). */
function listedModels(body: string): string[] | null {
  try {
    const data = JSON.parse(body) as { data?: { id?: string }[] };
    if (!Array.isArray(data?.data)) return null;
    return data.data.map((m) => String(m.id ?? "")).filter(Boolean);
  } catch {
    return null;
  }
}

/**
 * Test one provider. `apiKey` is optional — when omitted the stored DB key
 * (or env fallback) is used. `deep` also runs a tiny real completion.
 */
export async function testProviderConnection(
  provider: AIProviderId,
  apiKey?: string,
  opts: { deep?: boolean; model?: string; useEnvironmentKey?: boolean } = {}
): Promise<ConnectionTestResult> {
  const started = Date.now();
  const meta = AI_PROVIDERS[provider];
  const checks: HealthCheckStep[] = [];
  let key: string | undefined;
  let keySource: ConnectionTestResult["keySource"];
  const done = (ok: boolean, message: string, model?: string, issue?: ConnectionTestResult["issue"]): ConnectionTestResult => ({
    ok,
    provider,
    message: redactSecrets(message, [key]),
    latencyMs: Date.now() - started,
    ...(keySource ? { keySource } : {}),
    ...(model ? { model } : {}),
    ...(issue ? { issue } : {}),
    checks,
  });

  const cred = opts.useEnvironmentKey ? resolveCredential(provider, null) : await resolveProviderCredential(provider);
  const typedKey = opts.useEnvironmentKey ? undefined : apiKey?.trim();
  key = typedKey || cred.apiKey;
  keySource = typedKey ? "typed" : cred.apiKeySource === "db" ? "stored" : cred.apiKeySource === "env" ? "environment" : undefined;
  const model = opts.model?.trim() || cred.model;
  if (!key) return done(false, "No API key configured for this provider", model, opts.useEnvironmentKey ? "missingEnvironmentKey" : "missingKey");

  if (meta.protocol === "live") {
    // Gemini Live has no REST chat — list models with the key (header auth).
    try {
      const res = await probe("https://generativelanguage.googleapis.com/v1beta/models", {
        method: "GET",
        headers: { "x-goog-api-key": key },
      });
      const ok = res.status >= 200 && res.status < 300;
      checks.push(keyStep(res, key));
      if (ok) checks.push({ name: "model", status: "skipped", code: "voiceNotTested", detail: "Live voice session not tested" });
      return done(ok, describeProbe(res, key), model);
    } catch (err) {
      return done(false, transportMessage(err), model, "transport");
    }
  }

  const base = providerBaseUrl(provider);
  if (!base) {
    return done(false, meta.baseUrlEnvVar ? `${meta.baseUrlEnvVar} is not set on the server` : "Provider base URL missing", model, "missingEndpoint");
  }

  try {
    // 1 + 2: key + model availability via the models list.
    const listUrl = provider === "openrouter" ? `${base}/auth/key` : `${base}/models`;
    const res = await probe(listUrl, { method: "GET", headers: authHeaders(provider, key) });
    const keyOk = res.status >= 200 && res.status < 300;
    checks.push(keyStep(res, key));
    if (!keyOk) return done(false, describeProbe(res, key), model);

    if (!model) {
      checks.push({ name: "model", status: "failed", code: "missingModel", detail: "No model configured" });
      return done(false, "API key OK, but no model is configured", model);
    }
    if (provider === "openrouter") {
      // /auth/key proves credential acceptance only. Check the public model
      // catalog separately, and explicitly avoid claiming that catalog listing
      // proves account access or support for chat/TTS/embeddings/decisions.
      try {
        const catalog = await probe(`${base}/models`, { method: "GET", headers: authHeaders(provider, key) });
        const modelIds = catalog.status >= 200 && catalog.status < 300 ? listedModels(catalog.body) : null;
        if (modelIds?.length) {
          const listed = modelIds.includes(model);
          checks.push({
            name: "model",
            status: listed ? "ok" : "skipped",
            code: listed ? "catalogListed" : "catalogUnverified",
            detail: listed ? `${model} appears in OpenRouter's catalog; endpoint support is not tested` : `${model} was not in the catalog response; account/endpoint availability remains unknown`,
          });
        } else {
          checks.push({ name: "model", status: "skipped", code: "catalogUnverified", detail: "Catalog unavailable or unparseable; model endpoint remains untested" });
        }
      } catch {
        checks.push({ name: "model", status: "skipped", code: "catalogUnverified", detail: "Catalog request failed; model endpoint remains untested" });
      }
    } else {
      const models = listedModels(res.body);
      if (models && models.length) {
        const listed = models.includes(model) || models.includes(`models/${model}`);
        checks.push({ name: "model", status: listed ? "ok" : "failed", code: listed ? "modelListed" : "modelMissing", detail: listed ? `${model} is available` : `${model} is not offered by this key` });
        if (!listed) return done(false, `API key OK, but model "${model}" is not available`, model);
      } else {
        checks.push({ name: "model", status: "skipped", code: "modelListUnavailable", detail: "Provider does not list models for this key" });
      }
    }

    if (!opts.deep) return done(true, provider === "openrouter" ? "API key accepted; model/endpoint not verified" : describeProbe(res, key), model);

    // 3: tiny real completion through the SAME adapter the app uses.
    const { PROVIDERS } = await import("./index");
    const adapter = PROVIDERS[provider as keyof typeof PROVIDERS];
    const reasoning = (provider === "openai" || provider === "google") && acceptsReasoningEffort(provider, model);
    const probeOptions = reasoning ? { maxTokens: 1024, reasoningEffort: "low" as const } : { maxTokens: 256, temperature: 0 };
    try {
      const reply = await adapter.call({ prompt: "Reply with the single word OK.", ...probeOptions }, { apiKey: key, model });
      const ok = Boolean(reply?.text.trim());
      checks.push({ name: "chat", status: ok ? "ok" : "failed", code: ok ? "received" : "empty", detail: ok ? "Completion received" : "Empty completion" });
      if (!ok) return done(false, "Chat request returned an empty reply", model);
    } catch (err) {
      const step = failureStep("chat", err, key);
      checks.push(step);
      return done(false, `Chat request failed: ${step.detail}`, model);
    }

    // 4: structured output, only where the provider supports JSON mode.
    if (!supportsCapability(provider, "structured")) {
      checks.push({ name: "structured", status: "skipped", code: "noJsonMode", detail: "Provider has no JSON response mode" });
      return done(true, "Key, model and chat OK", model);
    }
    try {
      const reply = await adapter.call(
        { prompt: 'Return the JSON object {"ok": true} and nothing else.', ...probeOptions, jsonMode: true },
        { apiKey: key, model }
      );
      const parsed = JSON.parse(String(reply?.text ?? "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "")) as { ok?: unknown };
      const ok = parsed?.ok === true;
      checks.push({ name: "structured", status: ok ? "ok" : "failed", code: ok ? "jsonParsed" : "invalidJson", detail: ok ? "JSON object parsed" : "Unexpected JSON" });
      return done(ok, ok ? "Key, model, chat and structured output OK" : "Structured output check failed", model);
    } catch (err) {
      const step = failureStep("structured", err, key);
      checks.push(step);
      return done(false, `Structured output failed: ${step.detail}`, model);
    }
  } catch (err) {
    return done(false, transportMessage(err), model, "transport");
  }
}

function transportMessage(err: unknown): string {
  return err instanceof Error && err.name === "AbortError"
    ? `Timeout after ${TIMEOUT_MS / 1000}s`
    : `Request failed: ${err instanceof Error ? err.message : String(err)}`;
}

/** Default model labels used in the UI hint. */
export function providerLabel(provider: AIProviderId): string {
  return AI_PROVIDERS[provider].label;
}
