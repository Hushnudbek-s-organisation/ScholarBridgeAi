import { randomUUID } from "node:crypto";
import type { MailResult } from "./mail";

export type ScriptMailConfig = { url: string; secret: string };
const endpoint = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{40,256}\/exec$/;
const secretShape = /^[A-Za-z0-9_-]{43}$/;

/** null means SMTP was selected. An empty list means the script is ready. */
export function scriptConfigIssues(env: Record<string, string | undefined>): string[] | null {
  const url = env.MAIL_SCRIPT_URL?.trim();
  const secret = env.MAIL_SCRIPT_SECRET?.trim();
  if (!url && !secret) return null;
  const issues: string[] = [];
  if (!url || !endpoint.test(url)) issues.push("MAIL_SCRIPT_URL");
  if (!secret || !secretShape.test(secret)) issues.push("MAIL_SCRIPT_SECRET");
  return issues;
}

/** A one-shot POST. Never follow a redirect with the credential, message or
 * recipient. Apps Script ContentService serves its receipt via a separate GET. */
export async function sendScriptMail(
  message: { to: string; subject: string; text: string },
  config: ScriptMailConfig,
  request: typeof fetch = fetch,
): Promise<MailResult> {
  if (!endpoint.test(config.url) || !secretShape.test(config.secret)) return { ok: false, reason: "not_configured" };
  if (!/^[^\s,;<>@]+@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(message.to) || message.to.length > 254) {
    return { ok: false, reason: "bad_recipient" };
  }
  const signal = AbortSignal.timeout(18_000);
  const options = { redirect: "manual", cache: "no-store", credentials: "omit", signal } as const;
  const id = randomUUID();
  const failure = { ok: false, reason: "delivery_failed" } as const;
  try {
    let response = await request(config.url, {
      ...options, method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, at: Date.now(), key: config.secret, to: message.to, subject: message.subject, text: message.text }),
    });
    if (response.status === 302 || response.status === 303) {
      const next = new URL(response.headers.get("location") ?? "");
      if (next.origin !== "https://script.googleusercontent.com" || next.username || next.password ||
          next.pathname !== "/macros/echo") return failure;
      response = await request(next, { ...options, method: "GET" });
    }
    if (response.status !== 200 || !/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) return failure;
    const receipt = await response.json();
    if (receipt?.id !== id) return failure;
    if (receipt.status === "sent") return { ok: true };
    return receipt.status === "quota" ? { ok: false, reason: "quota_exhausted" } : failure;
  } catch {
    // Provider exceptions may contain an entire request. Never log them.
    return signal.aborted ? { ok: false, reason: "timeout" } : failure;
  }
}
