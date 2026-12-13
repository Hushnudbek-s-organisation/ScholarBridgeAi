"use client";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { Display } from "./tools/Guidance";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { Button } from "./ui/Button";

export function SettingsPanel({
  telegram,
  scholly,
  sessions,
  profileId,
  onLocaleChange,
}: {
  profileId?: number;
  onLocaleChange: (locale: string) => void;
  telegram: ReactNode;
  scholly: ReactNode;
  sessions: ReactNode;
}) {
  const notifyText = useTranslations("hubs");
  const nav = useTranslations("nav");
  const { locale } = useLocaleContext();
  const [selected, setSelected] = useState<"telegram" | "scholly" | "sessions">("telegram");
  const panels = [
    { id: "telegram", label: "Telegram", content: telegram },
    { id: "scholly", label: "Scholly", content: scholly },
    { id: "sessions", label: notifyText("devicesPane"), content: sessions },
  ] as const;
  const current = selected === "scholly" && !scholly ? "telegram" : selected;
  return (
    <div className="min-w-0 space-y-4">
      <section className="rounded-overlay border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">{nav("notifications")}</h1>
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitcher onLocaleChange={onLocaleChange} />
            <ThemeToggle />
          </div>
        </div>
        {profileId && <Display key={profileId} owner={profileId} />}
      </section>
      <h2 className="text-base font-semibold">
        {locale === "uz"
          ? "Bildirishnomalar va xavfsizlik"
          : locale === "ru"
            ? "Уведомления и безопасность"
            : "Notifications and security"}
      </h2>
      <div role="group" aria-label={notifyText("notificationPanes")} className="flex flex-wrap gap-2">
        {panels
          .filter((panel) => panel.content)
          .map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              variant={id === current ? "secondary" : "outline"}
              aria-pressed={id === current}
              onClick={() => setSelected(id)}
            >
              {label}
            </Button>
          ))}
      </div>
      {panels.map(
        ({ id, content }) =>
          content && (
            <div key={id} hidden={id !== current}>
              {content}
            </div>
          ),
      )}
    </div>
  );
}
