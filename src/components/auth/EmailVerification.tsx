"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { Button } from "@/components/ui/Button";
import "./code.css";

export interface EmailProof { email: string; proof: string }

interface Props {
  email: string;
  purpose: "signup" | "change";
  verified: boolean;
  onVerified: (value: EmailProof | null) => void;
}

export default function EmailVerification({ email, purpose, verified, onVerified }: Props) {
  const t = useTranslations("onboarding");
  const { locale } = useLocaleContext();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const [requestId, setRequestId] = useState("");
  const [editDetails, setEditDetails] = useState(false);
  const [code, setCode] = useState("");
  const [caret, setCaret] = useState(0);
  const [busy, setBusy] = useState<"send" | "verify" | null>(null);
  const [error, setError] = useState("");
  const [resendAt, setResendAt] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => () => { inFlight.current?.abort(); }, []);
  useEffect(() => {
    if (!resendAt || verified) return;
    function tick() {
      const left = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSeconds(left);
      if (!left) window.clearInterval(timer);
    }
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt, verified]);
  useEffect(() => { if (requestId && !verified) input.current?.focus(); }, [requestId, verified]);

  function wait(seconds: number) {
    setResendAt(Date.now() + seconds * 1000);
    setSeconds(seconds);
  }

  async function submit(action: "send" | "verify", digits = "") {
    if (inFlight.current || (action === "send" && seconds > 0)) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setBusy(action);
    setError("");
    try {
      const response = await fetch("/api/auth/email-code", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, purpose, email, locale, requestId, code: digits }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25_000)]),
      });
      const result = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 429) {
          if (action === "send") wait(Math.max(1, Number(result.retryAfter) || 60));
          setError(t("codeLimit"));
        } else if (result.code === "invalid_code") {
          setError(t("codeInvalid"));
          input.current?.select();
        } else if (result.code === "mail_unavailable") setError(t("codeUnsent"));
        else setError(result.code === "invalid_email" ? t("errorEmailInvalid") : t("codeFailed"));
        return;
      }
      if (action === "send" && result.requestId) {
        setEditDetails(false);
        setCode("");
        setRequestId(result.requestId);
        wait(result.resendIn || 60);
      } else if (action === "verify" && result.proof && result.email === email) {
        setCode("");
        setRequestId("");
        wait(0);
        onVerified({ proof: result.proof, email });
      } else setError(t("codeFailed"));
    } catch {
      if (!controller.signal.aborted) setError(t("codeFailed"));
    } finally {
      if (!controller.signal.aborted) { inFlight.current = null; setBusy(null); }
    }
  }

  if (verified) return (
    <p role="status" className="sb-code-done mt-2 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
      <CheckCircle2 aria-hidden className="h-4 w-4" />{t("emailVerified")}
    </p>
  );
  const canSend = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  return (
    <div className="mt-3 space-y-2 text-sm" data-email-verification="">
      {requestId && (
        <div className="sb-code-entry" data-focus-code={purpose === "signup" && !editDetails || undefined}>
          <label className="block font-bold" htmlFor={id}>{t("codeLabel")}</label>
          <p role="status" id={id + "-help"}>{t("codeSent", { email })}</p>
          <div className="sb-code-slots" data-error={!!error || undefined}>
          {/* One native field supports password managers, SMS/email autofill,
              screen readers and ordinary selection/paste across all digits. */}
          <input id={id} ref={input} type="text" autoComplete="one-time-code" inputMode="numeric"
            aria-describedby={id + "-help " + id + "-tip"} aria-invalid={!!error} maxLength={6} readOnly={!!busy}
            value={code} spellCheck={false}
            onFocus={e => setCaret(e.currentTarget.selectionStart ?? code.length)}
            onSelect={e => setCaret(e.currentTarget.selectionStart ?? code.length)}
            onClick={e => {
              const bounds = e.currentTarget.getBoundingClientRect();
              const index = Math.max(0, Math.min(code.length, Math.floor(6 * (e.clientX - bounds.left) / bounds.width)));
              e.currentTarget.setSelectionRange(index, index);
              setCaret(index);
            }}
            onChange={e => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCaret(Math.min(e.target.selectionStart ?? digits.length, digits.length));
              setCode(digits); setError("");
              if (digits.length === 6) void submit("verify", digits);
            }}
            onPaste={event => {
              const digits = event.clipboardData.getData("text").replace(/[\s-]/g, "");
              if (/^[0-9]{6}$/.test(digits)) {
                event.preventDefault(); setCode(digits); setCaret(6); void submit("verify", digits);
              }
            }}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); if (code.length === 6) void submit("verify", code); }
            }} />
          {[0, 1, 2, 3, 4, 5].map(n => <span key={n} aria-hidden data-caret={n === Math.min(caret, 5) || undefined}>{code[n]}</span>)}
          </div>
          <p id={id + "-tip"} role="status">{busy === "verify" ? t("codeVerifying") : t("verifyHelp")}</p>
          {purpose === "signup" && !editDetails && (
            <Button variant="unstyled" type="button" className="sb-access-link min-h-10" onClick={() => {
              setEditDetails(true);
              requestAnimationFrame(() => document.getElementById("ob-email")?.focus());
            }}>{t("editDetails")}</Button>
          )}
          {error && code.length === 6 && (
            <Button variant="unstyled" type="button" disabled={!!busy} onClick={() => submit("verify", code)}
              className="min-h-11 w-full rounded-control bg-indigo-600 px-3 py-2 font-bold text-white">{t("codeCheck")}</Button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>}
      <Button variant="unstyled" type="button" id={purpose === "signup" ? "signup-email-code" : "change-email-code"}
        data-resend={!!requestId || undefined}
        onClick={() => submit("send")} disabled={!!busy || seconds > 0 || !canSend}
        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control border border-indigo-200 px-3 py-2 font-bold text-indigo-700 transition-colors hover:bg-indigo-50 disabled:opacity-60 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950">
        {busy === "send" ? <Loader2 aria-hidden className="h-4 w-4 motion-safe:animate-spin" /> : <Mail aria-hidden className="h-4 w-4" />}
        {busy === "send" ? t("codeSending") : seconds ? t("codeWait", { seconds }) : requestId ? t("codeResend") : t("codeSend")}
      </Button>
    </div>
  );
}
