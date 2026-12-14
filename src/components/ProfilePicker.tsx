"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck, X, LogIn, Loader2, Plus, Mail, Send, Eye, EyeOff } from "lucide-react";
import { StudentProfile } from "./Navbar";
import { TelegramCodeFlow } from "./telegram/TelegramCodeFlow";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import { Button } from "@/components/ui/Button";
import { profileFromSessionEnvelope } from "@/lib/authenticatedProfile";

interface ProfilePickerProps {
  open: boolean;
  /** Only the profiles THIS browser created / signed in with. */
  deviceProfiles: StudentProfile[];
  currentId: number | null;
  onClose: () => void;
  /** Device history: caller must verify the server session before selecting. */
  onSelect: (profile: StudentProfile) => void;
  /** Fresh server-confirmed login response only; never device/local storage. */
  onAuthenticated: (profile:StudentProfile)=>void;
  /** Start a new account, optionally carrying the email already typed. */
  onAddNew: (email?: string) => void;
  /** Server-side hint (e.g. "sign in to open this account"). */
  noticeKey?: "signInToOpenAccount"|"sessionVerifyFailed"|null;
}

interface TelegramPublicConfig {
  configured: boolean;
  botUsername: string | null;
  loginEnabled: boolean;
}

/**
 * Sign-in window: accounts used on this device, then two ways in —
 * a code from the Telegram bot (no password) or email + password.
 * The Telegram tab only appears when an admin has connected the bot.
 */
export function ProfilePicker({ open, deviceProfiles, currentId, onClose, onSelect, onAuthenticated, onAddNew, noticeKey }: ProfilePickerProps) {
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const t = useTranslations("picker");
  const tt = useTranslations("telegram");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signInError, setSignInError] = useState("");
  const [signInBusy, setSignInBusy] = useState(false);
  // Show what was typed: a stray space or a Cyrillic keyboard layout makes a
  // correct password fail with no visible clue.
  const [showPassword, setShowPassword] = useState(false);
  const [tg, setTg] = useState<TelegramPublicConfig | null>(null);
  const [method, setMethod] = useState<"telegram" | "email" | null>(null);

  /**
   * Modal behaviour, the same as the navigation drawer: Escape closes it, the
   * page behind cannot scroll, focus moves INTO the dialog and Tab stays there,
   * and focus returns to the control that opened it. Without this a keyboard or
   * screen-reader user could tab into the page behind the overlay.
   */
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const close = useCallback(() => {
    alive.current=false;
    setSignInError("");
    onClose();
  }, [onClose]);

  useDialogFocusTrap({ open, dialogRef, onEscape: close });

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/config/telegram", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: TelegramPublicConfig | null) => {
        if (alive) setTg(data);
      })
      .catch(() => alive && setTg(null));
    return () => {
      alive = false;
    };
  }, [open]);

  const telegramOn = Boolean(tg?.loginEnabled && tg.botUsername);
  const active = method ?? (telegramOn ? "telegram" : "email");

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signInBusy) return;
    if (!email.trim() || !password.trim()) {
      (!email.trim() ? emailRef : passwordRef).current?.focus();
      setSignInError(t("bothRequired"));
      return;
    }
    setMethod("email");
    setSignInBusy(true);
    setSignInError("");
    try {
      const res = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if(!alive.current)return;
      const authenticated=profileFromSessionEnvelope(data);
      if (!res.ok || !authenticated) {
        throw new Error(res.status === 401 ? t("wrongCredentials") : res.status === 429 ? t("tooMany") : data.error || t("failed"));
      }
      setSignInError("");
      onAuthenticated(authenticated);
    } catch (err: unknown) {
      if (alive.current) {
        setSignInError(err instanceof Error ? err.message : t("failed"));
        passwordRef.current?.focus();
      }
    } finally {
      if(alive.current)setSignInBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-start justify-center overflow-y-auto overscroll-contain sb-overlay-shade px-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur-xs sm:px-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        className="my-auto flex max-h-full min-w-0 w-full max-w-md flex-col overflow-y-auto overscroll-contain [overflow-wrap:anywhere] rounded-overlay border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 bg-gradient-to-r from-indigo-700 via-violet-700 to-indigo-800 px-5 py-4 text-white sm:px-6 sm:py-5">
          <div>
            <h2 id="picker-title" className="text-lg font-extrabold">{t("title")}</h2>
            <p className="mt-0.5 text-sm text-indigo-100">{t("subtitle")}</p>
          </div>
          <Button variant="unstyled" onClick={close} aria-label={t("close")} className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <X aria-hidden className="h-5 w-5" />
          </Button>
        </div>

        <div className="min-h-24 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-5">
          {noticeKey && (
            <div role="status" className="rounded-surface border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t(noticeKey)}</div>
          )}

          {/* ===== Accounts used on THIS device ===== */}
          {deviceProfiles.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">
                {t("deviceAccounts", { count: deviceProfiles.length })}
              </p>
              <div className="space-y-2">
                {deviceProfiles.map((p) => {
                  const isCurrent = p.id === currentId;
                  const isAdmin = !!p.isAdmin;
                  const tgOnly = isTelegramPlaceholderEmail(p.email);
                  return (
                    <Button variant="unstyled"
                      key={p.id}
                      onClick={() => onSelect(p)}
                      disabled={isCurrent || signInBusy}
                      className={`flex min-h-16 w-full items-center gap-3 rounded-overlay border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                        isCurrent ? "cursor-default border-indigo-300 bg-indigo-50" : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50"
                      }`}
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-surface text-sm font-extrabold ${
                          isAdmin ? "bg-slate-900 text-amber-300" : "bg-indigo-100 text-indigo-600"
                        }`}
                      >
                        {p.name
                          .split(" ")
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="min-w-0 break-words text-sm font-bold text-slate-800">{p.name}</span>
                          {isAdmin && (
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-sm font-bold text-white">
                              <ShieldCheck aria-hidden className="h-2.5 w-2.5 text-amber-300" /> ADMIN
                            </span>
                          )}
                        </div>
                        <p className="break-all text-sm text-slate-500">{tgOnly ? t("telegramAccount") : p.email}</p>
                      </div>
                      {isCurrent && <span className="shrink-0 text-sm font-bold text-indigo-600">{t("active")}</span>}
                    </Button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===== Ways to sign in ===== */}
          <div className="rounded-overlay border border-slate-200 bg-slate-50 p-3 sm:p-4">
            {telegramOn && (
              <div role="tablist" aria-label={t("methodLabel")} className="mb-4 grid grid-cols-2 gap-1 rounded-surface bg-white p-1 shadow-xs"
                onKeyDown={(event) => {
                  if (signInBusy || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === "Home" ? "telegram" : event.key === "End" ? "email" : active === "email" ? "telegram" : "email";
                  setMethod(next);
                  event.currentTarget.querySelector<HTMLButtonElement>(`#picker-tab-${next}`)?.focus();
                }}>
                {(
                  [
                    { id: "telegram", label: t("tabTelegram"), icon: Send },
                    { id: "email", label: t("tabEmail"), icon: Mail },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <Button variant="unstyled"
                    key={id}
                    role="tab"
                    id={`picker-tab-${id}`}
                    aria-controls="picker-method"
                    tabIndex={active === id ? 0 : -1}
                    disabled={signInBusy}
                    aria-selected={active === id}
                    onClick={() => setMethod(id)}
                    className={`flex min-h-11 min-w-0 flex-wrap items-center justify-center gap-1.5 rounded-control px-1 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      active === id ? (id === "telegram" ? "bg-sky-500 text-white sb-ink-on-bright" : "bg-indigo-600 text-white") : "text-slate-500 hover:bg-slate-100"
                    }`}
                  >
                    <Icon aria-hidden className="h-3.5 w-3.5" /> {label}
                  </Button>
                ))}
              </div>
            )}

            <div id="picker-method" role={telegramOn ? "tabpanel" : undefined}
              aria-labelledby={telegramOn ? `picker-tab-${active}` : undefined}>
            {active === "telegram" && telegramOn ? (
              <div>
                <p className="text-sm font-extrabold text-slate-800">{tt("loginTitle")}</p>
                <p className="mb-3 mt-0.5 text-sm text-slate-500">{tt("loginSubtitle")}</p>
                <TelegramCodeFlow purpose="login" botUsername={tg?.botUsername} onLoggedIn={(p) => {if(alive.current)onAuthenticated(p);}} />
                <p className="mt-3 text-sm leading-relaxed text-slate-500">{tt("loginLinkedOnly")}</p>
              </div>
            ) : (
              <div>
                <div className="mb-1 flex items-center gap-2">
                  <LogIn aria-hidden className="h-3.5 w-3.5 text-indigo-500" />
                  <p className="text-sm font-extrabold text-slate-800">{t("emailTitle")}</p>
                </div>
                <p className="mb-3 text-sm text-slate-500">{t("emailHint")}</p>
                <form onSubmit={handleSignIn} aria-busy={signInBusy} className="space-y-2.5"
                  onFocus={() => setMethod("email")}
                  onChange={() => setSignInError("")}>
                  <label htmlFor="picker-email" className="block text-sm font-semibold text-slate-800">{t("email")}</label>
                  <input
                    ref={emailRef}
                    id="picker-email"
                    name="email"
                    type="email"
                    inputMode="email"
                    readOnly={signInBusy}
                    aria-describedby={signInError ? "picker-error" : undefined}
                    value={email}
                    onChange={(e) => {setMethod("email");setEmail(e.target.value);}}
                    placeholder="name@example.com…"
                    aria-label={t("email")}
                    className="w-full min-h-11 rounded-surface border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    autoComplete="email"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onBlur={() => setEmail((value) => value.trim().toLowerCase())}
                    required
                  />
                  <label htmlFor="picker-password" className="block text-sm font-semibold text-slate-800">{t("password")}</label>
                  <div className="relative">
                    <input
                      ref={passwordRef}
                      id="picker-password"
                      name="password"
                      readOnly={signInBusy}
                      aria-describedby={signInError ? "picker-error" : undefined}
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {setMethod("email");setPassword(e.target.value);}}
                      aria-label={t("password")}
                      className="w-full min-h-11 rounded-surface border border-slate-200 bg-white px-3.5 py-2.5 pr-12 text-base text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      autoComplete="current-password"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                    />
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
                    </Button>
                  </div>
                  {signInError && (
                    <div role="alert" className="space-y-1.5 rounded-surface border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                      <p id="picker-error">{signInError}</p>
                      {/* The two realistic reasons an otherwise-correct pair
                          fails: the account was created elsewhere (the
                          desktop app keeps its own database), or it never
                          completed. Both are fixed by creating it here. */}
                      <p className="font-medium text-rose-600/90">{t("noAccountHint")}</p>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() => onAddNew(email.trim().toLowerCase() || undefined)}
                        className="min-h-11 w-full rounded-control border border-rose-300 bg-white px-2 py-1.5 text-sm font-bold text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                      >
                        {t("createWithThisEmail")}
                      </Button>
                    </div>
                  )}
                  <Button variant="unstyled"
                    type="submit"
                    disabled={signInBusy}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-surface bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    {signInBusy ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : <LogIn aria-hidden className="h-3.5 w-3.5" />}
                    {signInBusy ? t("signingIn") : t("signIn")}
                  </Button>
                  {/* Phase AG: the only route out of a forgotten password. Plain
                      navigation on purpose — the reset pages are public and must
                      not depend on the session this form could not create. */}
                  <p className="pt-0.5 text-center">
                    <a
                      href="/forgot-password"
                      className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-semibold text-indigo-700 underline-offset-2 hover:text-indigo-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                      {t("forgotPassword")}
                    </a>
                  </p>
                </form>
              </div>
            )}
            </div>
          </div>

          <Button variant="unstyled"
            disabled={signInBusy}
            onClick={() => onAddNew(email.trim().toLowerCase() || undefined)}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-overlay border-2 border-dashed border-indigo-200 px-4 py-2.5 text-sm font-bold text-indigo-600 transition-colors hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <Plus aria-hidden className="h-3.5 w-3.5" /> {t("createAccount")}
          </Button>
        </div>
      </div>
    </div>
  );
}
