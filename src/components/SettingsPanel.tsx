"use client";
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { PanelBottom, PanelLeft } from "lucide-react";
import { useNavigationLayout } from "@/lib/navigationLayout";
import { local } from "@/lib/toolIndex";
import { Display } from "./tools/Guidance";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ThemeToggle } from "./ThemeToggle";
import { Button } from "./ui/Button";

function NavigationChoice({owner}: {owner:number}) {
  const { locale } = useLocaleContext();
  const { layout, choose, sessionOnly } = useNavigationLayout(owner);
  return <fieldset className="mt-4 min-w-0 border-t border-slate-200 pt-3 dark:border-slate-700">
    <legend className="pr-3 text-sm font-bold">{local(locale, "Menyu joylashuvi","Menu position","Расположение меню")}</legend>
    <div className="grid gap-2 sm:max-w-xl sm:grid-cols-2">
      {([
        ["bottom",PanelBottom,local(locale,"Pastki panel","Bottom bar","Нижняя панель")],
        ["sidebar",PanelLeft,local(locale,"Yon menyu","Sidebar","Боковое меню")],
      ] as const).map(([value,Icon,label]) =>
        <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-surface border px-4 py-3 text-sm font-semibold ${layout === value ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-200" : "border-slate-200 dark:border-slate-700"}`}>
          <Icon aria-hidden size={20} />{label}
          <input type="radio" className="ml-auto h-4 w-4 accent-indigo-600" name="navigation-layout" value={value} checked={layout===value} onChange={()=>choose(value)} />
        </label>)}
    </div>
    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
      {local(locale, "Kichik ekranda yon menyuni yuqori chapdagi ☰ tugmasi ochadi.", "On smaller screens, open the sidebar with ☰ at the top left.", "На небольших экранах боковое меню открывается кнопкой ☰ слева вверху.")}
    </p>
    {sessionOnly && <p role="status">{local(locale,"Tanlov faqat shu oynada amal qiladi.","Applies only in this tab.","Выбор действует только в этой вкладке.")}</p>}
  </fieldset>;
}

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
  const [visited, setVisited] = useState(() => new Set<string>(["telegram"]));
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
        {profileId && <NavigationChoice owner={profileId} />}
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
              onClick={() => {setVisited(prev => new Set(prev).add(id)); setSelected(id)}}
            >
              {label}
            </Button>
          ))}
      </div>
      {panels.map(
        ({ id, content }) =>
          content && visited.has(id) && (
            <div key={id} hidden={id !== current}>
              {content}
            </div>
          ),
      )}
    </div>
  );
}
