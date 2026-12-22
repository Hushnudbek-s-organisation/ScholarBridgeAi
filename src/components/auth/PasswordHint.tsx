"use client";
import { useTranslations } from "next-intl";
import { isCommonPassword, MIN_PASSWORD_LENGTH } from "@/lib/passwordPolicy";

export function PasswordHint({ password }: { password: string }) {
  const t = useTranslations("onboarding");
  const value = password.trim();
  const tooCommon = isCommonPassword(value);
  const tooLong = value.length > 200;
  const short = value.length < MIN_PASSWORD_LENGTH;
  const repeated = new Set(value.toLowerCase()).size < 4 || /^(.{1,5})\1+$/u.test(value);
  // Local guidance only. The server remains responsible for password policy.
  const level = !value ? 0 : short || tooCommon || repeated || tooLong ? 1 :
    value.length < 12 ? 2 : value.length < 16 ? 3 : 4;
  const hint = tooCommon ? t("passwordTooCommon") : tooLong ? t("passwordTooLong") :
    short ? t("passwordMinimum", { minimum: MIN_PASSWORD_LENGTH }) :
    repeated ? t("passwordRepeated") : level === 2 ? t("passwordMore") :
    level === 3 ? t("passwordBetter") : t("passwordLong");
  return (
    <div id="ob-password-help" className="sb-password-note">
      <span role="status" className={tooCommon || tooLong ? "sb-access-error" : undefined}>{hint}</span>
      <div className="sb-password-gauge" aria-hidden data-level={level}>
        {[1, 2, 3, 4].map(n => <span key={n} data-lit={n <= level || undefined} />)}
      </div>
    </div>
  );
}
