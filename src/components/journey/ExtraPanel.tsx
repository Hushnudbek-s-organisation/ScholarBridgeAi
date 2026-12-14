"use client";

import { useLocale } from "next-intl";
import { isLocale } from "@/i18n/config";
import { PanelDialog } from "../ui/PanelDialog";
import { SchollyFriends } from "./SchollyFriends";
import { SchollyRanking } from "./SchollyRanking";
import SchollyDailyQuiz from "./SchollyDailyQuiz";

export default function ExtraPanel({id, title, owner, close}: {
  id: string;
  title: string;
  owner: number;
  close: () => void;
}) {
  const lang = useLocale();
  const locale = isLocale(lang) ? lang : "uz";
  return <PanelDialog title={title} onClose={close} className="max-w-xl">
    {id === "extra:friends" && <SchollyFriends profileId={owner} locale={locale} />}
    {id === "extra:ranking" && <SchollyRanking locale={locale} />}
    {id === "extra:quiz" && <SchollyDailyQuiz profileId={owner} />}
  </PanelDialog>;
}
