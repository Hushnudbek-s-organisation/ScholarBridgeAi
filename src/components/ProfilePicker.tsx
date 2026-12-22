"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck, ArrowRight, LockKeyhole, Loader2, Mail, Send, Eye, EyeOff } from "lucide-react";
import { StudentProfile } from "./Navbar";
import { AccessPanel } from "./auth/AccessPanel";
import { TelegramCodeFlow } from "./telegram/TelegramCodeFlow";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { Button } from "@/components/ui/Button";
import { profileFromSessionEnvelope } from "@/lib/authenticatedProfile";
import dynamic from "next/dynamic";
import type { GoogleSignup } from "@/lib/google/config";

// Keep the provider and its network requests out of the landing page.
const GoogleAccess = dynamic(() => import("./auth/GoogleAccess"), { ssr: false });

interface ProfilePickerProps {
  open: boolean;
  initialEmail?: string;
  /** Only the profiles THIS browser created / signed in with. */
  deviceProfiles: StudentProfile[];
  currentId: number | null;
  onClose: () => void;
  /** Device history: caller must verify the server session before selecting. */
  onSelect: (profile: StudentProfile) => void;
  /** Fresh server-confirmed login response only; never device/local storage. */
  onAuthenticated: (profile:StudentProfile)=>void;
  googleEnabled?: boolean;
  onGoogleSignup?: (identity: GoogleSignup) => void;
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
export function ProfilePicker({ open, initialEmail = "", deviceProfiles, currentId, onClose, onSelect, onAuthenticated, onAddNew, noticeKey, googleEnabled, onGoogleSignup }: ProfilePickerProps) {
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const t = useTranslations("picker");
  const tt = useTranslations("telegram");
  const [email, setEmail] = useState(initialEmail);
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
  const triggerRef = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    alive.current=false;
    setSignInError("");
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    triggerRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = dialogRef.current;
    const focusables = () =>
      [
        ...(node?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], summary, iframe, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []),
      ].filter((el) => el.offsetParent !== null);
    const timer = window.setTimeout(() => node?.focus({ preventScroll: true }), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      triggerRef.current?.focus?.();
    };
  }, [open, close]);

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
  const active = method ?? "email";

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signInBusy) return;
    if (!email.trim() || !password.trim()) {
      setSignInError(t("bothRequired"));
      return;
    }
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
      if(alive.current)setSignInError(err instanceof Error ? err.message : t("failed"));
    } finally {
      if(alive.current)setSignInBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div ref={dialogRef} role="dialog" tabIndex={-1} aria-modal="true" aria-labelledby="picker-title" className="sb-access-dialog">
      <AccessPanel mode="login" titleId="picker-title" title={t("title")} onClose={close}>
          {noticeKey && (
            <div className="rounded-surface border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t(noticeKey)}</div>
          )}

          {/* ===== Accounts used on THIS device ===== */}
          {deviceProfiles.length > 0 && (
            <details className="sb-access-devices" open={!!currentId}>
              <summary>
                {t("deviceAccounts", { count: deviceProfiles.length })}
              </summary>
              <div className="space-y-2">
                {deviceProfiles.map((p) => {
                  const isCurrent = p.id === currentId;
                  const isAdmin = !!p.isAdmin;
                  const tgOnly = isTelegramPlaceholderEmail(p.email);
                  return (
                    <Button variant="unstyled"
                      key={p.id}
                      onClick={() => onSelect(p)}
                      disabled={isCurrent}
                      className={`flex min-h-16 w-full items-center gap-3 rounded-overlay border px-4 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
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
                            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-xs font-bold text-white">
                              <ShieldCheck className="h-2.5 w-2.5 text-amber-300" /> ADMIN
                            </span>
                          )}
                        </div>
                        <p className="break-all text-sm text-slate-500">{tgOnly ? t("telegramAccount") : p.email}</p>
                      </div>
                      {isCurrent && <span className="shrink-0 text-xs font-bold text-indigo-600">{t("active")}</span>}
                    </Button>
                  );
                })}
              </div>
            </details>
          )}

          {/* ===== Ways to sign in ===== */}
          {googleEnabled && onGoogleSignup && (
            <GoogleAccess onAuthenticated={onAuthenticated} onSignup={onGoogleSignup} />
          )}
          <div>
            {telegramOn && (
              <div role="tablist" aria-label={t("methodLabel")} className="sb-access-methods">
                {(
                  [
                    { id: "email", label: t("tabEmail"), icon: Mail },
                    { id: "telegram", label: t("tabTelegram"), icon: Send },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <Button variant="unstyled"
                    key={id}
                    role="tab"
                    aria-selected={active === id}
                    onClick={() => { setMethod(id); setSignInError(""); }}
                  >
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </Button>
                ))}
              </div>
            )}

            {active === "telegram" && telegramOn ? (
              <div>
                <p className="text-sm font-extrabold text-slate-800">{tt("loginTitle")}</p>
                <p className="mb-3 mt-0.5 text-sm text-slate-500">{tt("loginSubtitle")}</p>
                <TelegramCodeFlow purpose="login" botUsername={tg?.botUsername} onLoggedIn={(p) => {if(alive.current)onAuthenticated(p);}} />
                <p className="mt-3 text-sm leading-relaxed text-slate-500">{tt("loginLinkedOnly")}</p>
              </div>
            ) : (
              <form onSubmit={handleSignIn} className="sb-access-fields">
                <div>
                  <label className="sb-access-label" htmlFor="sb-login-email">{t("email")}</label>
                  <div className="sb-access-input">
                    <Mail size={17} aria-hidden />
                    <input id="sb-login-email" name="email" type="email" value={email}
                      onChange={e => { setMethod("email"); setEmail(e.target.value); setSignInError(""); }}
                      placeholder="name@example.com" autoComplete="username" autoCapitalize="off"
                      autoCorrect="off" spellCheck={false} inputMode="email" required
                      onBlur={() => setEmail(value => value.trim().toLowerCase())} />
                  </div>
                </div>
                <div>
                  <div className="sb-access-label">
                    <label htmlFor="sb-login-password">{t("password")}</label>
                    <a href="/forgot-password">{t("forgotPassword")}</a>
                  </div>
                  <div className="sb-access-input">
                    <LockKeyhole size={17} aria-hidden />
                    <input id="sb-login-password" name="password" type={showPassword ? "text" : "password"}
                      value={password} placeholder="••••••••" autoComplete="current-password" required
                      autoCapitalize="off" autoCorrect="off" spellCheck={false}
                      onChange={e => { setMethod("email"); setPassword(e.target.value); setSignInError(""); }} />
                    <Button variant="unstyled" type="button" className="sb-access-reveal"
                      onClick={() => setShowPassword(v => !v)}
                      aria-label={showPassword ? t("hidePassword") : t("showPassword")} aria-pressed={showPassword}>
                      {showPassword ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                    </Button>
                  </div>
                </div>
                {signInError && (
                  <div role="alert" className="sb-access-error">
                    <p>{signInError}</p>
                    {signInError === t("wrongCredentials") && (
                      <Button variant="unstyled" type="button" className="sb-access-link"
                        onClick={() => onAddNew(email.trim().toLowerCase() || undefined)}>
                        {t("createWithThisEmail")}
                      </Button>
                    )}
                  </div>
                )}
                <Button variant="unstyled" type="submit" disabled={signInBusy} className="sb-access-primary">
                  {signInBusy ? t("signingIn") : t("signIn")}
                  {signInBusy ? <Loader2 className="motion-safe:animate-spin" size={17} aria-hidden /> : <ArrowRight size={17} aria-hidden />}
                </Button>
              </form>
            )}
          </div>
          <p className="sb-access-switch">
            {t("newHere")}{" "}
            <Button variant="unstyled" type="button" className="sb-access-link"
              onClick={() => onAddNew(email.trim().toLowerCase() || undefined)}>
              {t("createAccount")}
            </Button>
          </p>
      </AccessPanel>
    </div>
  );
}
