"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight, ChevronRight, ContactRound, FolderOpen, Lightbulb, ListChecks,
  Mail, Mic, ScrollText, Send, type LucideIcon,
} from "lucide-react";
import type { StudentProfile } from "@/components/Navbar";
import { Button } from "@/components/ui/Button";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { PanelSkeleton } from "@/components/ui/hubs";
import { local } from "@/lib/toolIndex";
import { showMaterialsCV } from "@/lib/navSections";
import styles from "./MaterialsHome.module.css";

const Story = dynamic(() => import("@/components/tools/StudentReader"), { loading: () => <PanelSkeleton rows={3} /> });
const RequestExample = dynamic(() => import("@/components/samples/SampleExemplarBar").then(({ SampleExemplarBar }) =>
  function RequestEmail() {
    return <SampleExemplarBar group="lor" defaultOpen filter={sample => sample.kind === "requestEmail"} />;
  }
), { loading: () => <PanelSkeleton rows={3} /> });

interface Props {
  profile: StudentProfile;
  context: ReactNode;
  navigate: (target: string) => void;
  hidden: string[];
}

export default function MaterialsHome({ profile, context, navigate, hidden }: Props) {
  const locale = useLocale();
  const t = (uz: string, en: string, ru: string) => local(locale, uz, en, ru);
  const tm = useTranslations("materials");
  const tn = useTranslations("nav");
  const [dialog, setDialog] = useState<"story" | "letter" | null>(null);
  const idea = t("G‘oya topish", "Find an idea", "Найти идею");
  const letter = t("So‘rov xati namunasi", "Sample request email", "Пример запроса");
  const extras: { id: string; icon: LucideIcon; title: string; hint: string; pro?: boolean }[] = [
    { id: "sop", icon: ScrollText, title: tm("sop"), pro: true,
      hint: t("Yo‘nalish tanlovi va maqsadlaringiz", "Your motivation and goals", "Выбор программы и ваши цели") },
    { id: "outreach", icon: Send, title: t("Professorga xat", "Email a professor", "Письмо профессору"), hint: tm("outreachHint") },
    { id: "cv", icon: ContactRound, title: t("Rezyume (CV)", "CV / résumé", "Резюме (CV)"),
      hint: t("Ta’lim, tajriba va yutuqlar", "Education, experience and achievements", "Образование, опыт и достижения") },
    { id: "interviews", icon: Mic, title: t("Suhbatga tayyorgarlik", "Interview practice", "Подготовка к интервью"), hint: tm("interviewsHint") },
    { id: "documents", icon: FolderOpen, title: t("Fayllar va javoblar", "Files and answers", "Файлы и ответы"), hint: tm("documentsHint") },
  ];
  const pro = <span className={styles.pro}>{tn("proBadge")}</span>;
  return (
    <div className={styles.home} data-testid="materials-home">
      <div className={styles.top}>
        <div>
          <div className={styles.trail}>
            {!hidden.includes("applications") && !hidden.includes("tracker") && (
              <><Button variant="unstyled" onClick={() => navigate("applications/tracker")}>{tn("groupApplications")}</Button>
                <ChevronRight size={15} aria-hidden /></>
            )}
            {tn("materials")}
          </div>
          <h1>{t("Esse va tavsiyanomalar", "Essays & recommendations", "Эссе и рекомендации")}</h1>
        </div>
        <div className={styles.context}>{context}</div>
      </div>
      <div className={styles.grid}>
        <section className={styles.card}>
          <Image src="/materials/essay.svg" width={240} height={195} alt="" unoptimized className={styles.art} />
          <h2>{t("Esse", "Essay", "Эссе")} {pro}</h2>
          <p>{t("Shaxsiy yoki qo‘shimcha esse yozing va so‘zlar sonini tekshiring.",
            "Draft a personal statement or supplemental essay and check the word count.",
            "Напишите личное или дополнительное эссе и проверьте объём.")}</p>
          <Button variant="unstyled" className={styles.primary} onClick={() => navigate("materials/essay")}>
            {t("Esse yozish", "Write an essay", "Написать эссе")} <ArrowRight size={17} aria-hidden />
          </Button>
          <div className={styles.foot}>
            <Button variant="unstyled" onClick={() => setDialog("story")}><Lightbulb size={17} aria-hidden />{idea}</Button>
          </div>
        </section>
        <section className={styles.card + " " + styles.mint}>
          <Image src="/materials/letter.svg" width={240} height={195} alt="" unoptimized className={styles.art} />
          <h2>{t("Tavsiyanomalar", "Recommendations", "Рекомендации")}</h2>
          <p>{t("Ustozingizni qo‘shing, so‘rov holati va muddatini kuzating.",
            "Add a recommender and track each request and due date.",
            "Добавьте рекомендателя и следите за статусом запроса и сроками.")}</p>
          <Button variant="unstyled" className={styles.primary} onClick={() => navigate("materials/recommendations")}>
            {t("So‘rovlarim", "My requests", "Мои запросы")} <ArrowRight size={17} aria-hidden />
          </Button>
          <div className={styles.foot}>
            <Button variant="unstyled" onClick={() => setDialog("letter")}><Mail size={17} aria-hidden />{letter}</Button>
          </div>
        </section>
      </div>
      <div className={styles.more}>
        <h2>{t("Boshqa materiallar", "Other materials", "Другие материалы")}</h2>
        {!hidden.includes("requirements") && (
          <Button variant="unstyled" onClick={() => navigate("materials/requirements")}>
            <ListChecks size={17} aria-hidden />{t("Ariza talablari", "Requirements", "Требования")}<ChevronRight size={15} aria-hidden />
          </Button>
        )}
      </div>
      <div className={styles.grid}>
        {extras.filter(({id}) => id === "cv" ? showMaterialsCV(hidden) : !hidden.includes(id)).map(({id, icon: Icon, title, hint, pro: paid}) => (
          <Button key={id} variant="unstyled" className={styles.row} data-material={id} onClick={() => navigate("materials/" + id)}>
            <span className={styles.badge}><Icon size={22} aria-hidden /></span>
            <span className={styles.info}><strong>{title} {paid && pro}</strong><small>{hint}</small></span>
            <ChevronRight size={18} aria-hidden />
          </Button>
        ))}
      </div>
      {dialog && (
        <PanelDialog title={dialog === "story" ? idea : letter} onClose={() => setDialog(null)}>
          {dialog === "story" ? (
            <Story mode="story" profile={profile} button={(id, label) =>
              id.split("/").some(part => hidden.includes(part)) ? null : (
                <Button variant="outline" onClick={() => { setDialog(null); navigate(id); }}>{label}</Button>
              )} />
          ) : <RequestExample />}
        </PanelDialog>
      )}
    </div>
  );
}
