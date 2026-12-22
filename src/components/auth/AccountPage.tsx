import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { LOCALE_COOKIE, defaultLocale, isLocale } from "@/i18n/config";
import { onboardingMessagesFor } from "@/i18n/messages.server";
import { SESSION_COOKIE } from "@/lib/auth";
import { googleClientId } from "@/lib/google/config";
import AccountEntry from "./AccountEntry";

export default async function AccountPage({ mode }: { mode: "login" | "signup" }) {
  const jar = await cookies();
  if (jar.get(SESSION_COOKIE)?.value) redirect("/");
  const language = jar.get(LOCALE_COOKIE)?.value;
  const locale = language && isLocale(language) ? language : defaultLocale;
  return (
    <LocaleProvider initialLocale={locale} initialMessages={onboardingMessagesFor(locale)}>
      <main>
        <AccountEntry mode={mode} googleEnabled={Boolean(googleClientId())} />
      </main>
    </LocaleProvider>
  );
}
