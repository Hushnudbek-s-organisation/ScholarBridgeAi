"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, ShieldCheck } from "lucide-react";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { Button } from "@/components/ui/Button";
import { profileFromSessionEnvelope } from "@/lib/authenticatedProfile";
import type { GoogleSignup } from "@/lib/google/config";
import type { StudentProfile } from "@/components/Navbar";

type IdentityApi = {
  initialize: (settings: {
    client_id: string; nonce: string; auto_select: false; ux_mode: "popup";
    callback: (result: { credential?: string }) => void;
  }) => void;
  renderButton: (target: HTMLElement, options: Record<string, string | number>) => void;
};
type IdentityWindow = Window & { google?: { accounts?: { id?: IdentityApi } } };

let loading: Promise<IdentityApi> | undefined;
function identityApi() {
  const current = () => (window as IdentityWindow).google?.accounts?.id;
  if (current()) return Promise.resolve(current()!);
  if (loading) return loading;
  loading = new Promise<IdentityApi>((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => {
      window.clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(new Error("Google could not load"));
    };
    const timer = window.setTimeout(failed, 12_000);
    script.async = true;
    script.src = "https://accounts.google.com/gsi/client";
    script.referrerPolicy = "strict-origin-when-cross-origin";
    script.onerror = failed;
    script.onload = () => {
      const api = current();
      if (!api) return failed();
      window.clearTimeout(timer);
      resolve(api);
    };
    document.head.appendChild(script);
  });
  return loading;
}

interface Props {
  onAuthenticated: (profile: StudentProfile) => void;
  onSignup: (verified: GoogleSignup) => void;
}

export default function GoogleAccess({ onAuthenticated, onSignup }: Props) {
  const { locale } = useLocaleContext();
  const t = useTranslations("picker");
  const button = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [stage, setStage] = useState<"loading" | "ready" | "checking" | "error" | "link">("loading");
  const [failure, setFailure] = useState("");
  const [link, setLink] = useState<GoogleSignup | null>(null);
  const [password, setPassword] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const handlers = useRef({ onAuthenticated, onSignup });
  const linkRequest = useRef<AbortController | null>(null);
  useEffect(() => { handlers.current = { onAuthenticated, onSignup }; }, [onAuthenticated, onSignup]);
  useEffect(() => () => linkRequest.current?.abort(), []);

  useEffect(() => {
    const container = button.current;
    if (!container || link) return;
    let used = false;
    const controller = new AbortController();
    const { signal } = controller;
    const fail = (message: string) => {
      if (signal.aborted) return;
      setFailure(message);
      setStage("error");
    };
    const post = (body: object) => fetch("/api/auth/google", {
      method: "POST", headers: { "Content-Type": "application/json" },
      cache: "no-store", body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    });
    async function verify({ credential }: { credential?: string }) {
      if (signal.aborted || used || !credential) return;
      used = true;
      setStage("checking");
      try {
        const response = await post({ action: "verify", credential });
        const data = await response.json();
        if (signal.aborted) return;
        if (!response.ok) {
          return fail(response.status === 429 ? t("tooMany") :
            data.code === "google_unverified" ? t("googleUnverified") :
            data.code === "google_expired" ? t("googleExpired") : t("googleUnavailable"));
        }
        const profile = profileFromSessionEnvelope(data);
        if (profile) return handlers.current.onAuthenticated(profile);
        if (typeof data.proof !== "string" || !data.email) return fail(t("googleUnavailable"));
        const verified = { proof: data.proof, email: data.email, name: data.name || "" };
        if (data.kind === "signup") return handlers.current.onSignup(verified);
        if (data.kind !== "link") return fail(t("googleUnavailable"));
        setLink(verified);
        setStage("link");
      } catch { fail(t("googleUnavailable")); }
    }
    async function setup(target: HTMLDivElement) {
      if (signal.aborted) return;
      try {
        const [api, response] = await Promise.all([identityApi(), post({ action: "begin" })]);
        if (!response.ok) return fail(response.status === 429 ? t("tooMany") : t("googleUnavailable"));
        const { clientId, nonce } = await response.json();
        if (signal.aborted) return;
        api.initialize({ client_id: clientId, nonce, callback: verify, ux_mode: "popup", auto_select: false });
        api.renderButton(target, {
          type: "standard", theme: document.documentElement.classList.contains("dark") ? "filled_black" : "outline",
          size: "large", text: "continue_with", shape: "rectangular", locale,
          width: Math.min(Math.floor(target.getBoundingClientRect().width), 400),
        });
        setStage("ready");
      } catch { fail(t("googleUnavailable")); }
    }
    queueMicrotask(() => { void setup(container); });
    return () => { controller.abort(); container.replaceChildren(); };
  }, [attempt, link, locale, t]);

  function restart() {
    linkRequest.current?.abort();
    setPassword("");
    setLink(null);
    setLinkBusy(false);
    setStage("loading");
    setFailure("");
    setAttempt(a => a + 1);
  }

  async function confirmLink() {
    if (!link || !password.trim() || linkBusy) return;
    const controller = new AbortController();
    linkRequest.current = controller;
    setLinkBusy(true);
    setFailure("");
    try {
      const response = await fetch("/api/auth/google", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "link", email: link.email, proof: link.proof, password }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
      });
      const profile = profileFromSessionEnvelope(await response.json());
      if (controller.signal.aborted) return;
      if (response.ok && profile) return onAuthenticated(profile);
      setFailure(response.status === 429 ? t("tooMany") : response.status === 409 ?
        t("googleConflict") : response.status === 401 ? t("googlePasswordError") : t("googleUnavailable"));
    } catch { if (!controller.signal.aborted) setFailure(t("googleUnavailable")); }
    finally { if (!controller.signal.aborted) { setLinkBusy(false); setPassword(""); } }
  }

  return (
    <div className="min-w-0 space-y-2" data-google-access="">
      {!link && (
        <div className="relative mx-auto max-w-[400px]">
          <div ref={button} className={stage === "ready" ? "flex min-h-10 justify-center" : "invisible h-0 overflow-hidden"} />
          {(stage === "loading" || stage === "checking") && (
            <div role="status" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold">
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />
              {stage === "loading" ? t("googleLoading") : t("signingIn")}
            </div>
          )}
        </div>
      )}
      {link && (
        <div className="space-y-2 rounded-surface border border-indigo-200 bg-indigo-50/70 p-3 text-sm dark:border-indigo-800 dark:bg-indigo-950/40">
          <p className="flex items-center gap-2 font-bold"><ShieldCheck className="h-4 w-4" aria-hidden />{t("googleLinkTitle")}</p>
          <p className="break-words text-sm">{t("googleLinkDescription", { email: link.email })}</p>
          <label className="block font-medium" htmlFor="google-link-password">{t("password")}</label>
          <input type="password" id="google-link-password" autoComplete="current-password" value={password}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void confirmLink(); } }}
            onChange={e => setPassword(e.target.value)}
            className="sb-field min-h-11 w-full rounded-control border px-3 py-2" />
          <Button variant="unstyled" type="button" onClick={confirmLink} disabled={!password.trim() || linkBusy}
            className="min-h-11 w-full rounded-control bg-indigo-600 px-3 py-2 font-bold text-white disabled:opacity-60">
            {linkBusy ? t("signingIn") : t("googleLink")}
          </Button>
          <a href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold underline">{t("forgotPassword")}</a>
        </div>
      )}
      {failure && <p role="alert" className="text-sm font-medium text-rose-700 dark:text-rose-300">{failure}</p>}
      {(link || stage === "error") && (
        <Button variant="unstyled" type="button" onClick={restart} className="min-h-11 w-full rounded-control border border-slate-300 px-3 text-sm font-semibold dark:border-slate-700">
          {link ? t("googleSwitch") : t("googleRetry")}
        </Button>
      )}
      <div className="flex items-center gap-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />{t("otherMethods")}
        <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
      </div>
    </div>
  );
}
