"use client";

/**
 * The fourteen destinations, in one place.
 *
 * Every hub is a thin composition layer: page title + one-line explanation +
 * one primary action + tabs (shared shell in `./ui`) and then the EXISTING
 * feature components, unchanged, in the tab that owns them. No feature was
 * rewritten to move it here — panels keep their own APIs, data, permissions
 * and Premium gates, and each one still brings its own loading / empty /
 * error / success states.
 */
import { displayDate } from "@/i18n/displayDate";
import {Shelf} from "../tools/Shelf";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { loadUniversityExplorer, loadScholarshipHub, loadVisaSpeakingAssistant, loadPractice, loadTasks, loadCalendar } from "./loadScreens";
import { withFeatureMessages } from "@/i18n/messages";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, BookOpen, CircleHelp, Files, Globe, LayoutList, Plane, Users, Folder, GraduationCap, MessageSquare, Mic, type LucideIcon } from "lucide-react";
import { Empty } from "@/components/ui/journey";
import { PremiumGate } from "@/components/PremiumGate";
import { HubPage, HubEmpty, PanelSkeleton, usePaneSelection, type HubPaneDef } from "@/components/ui/hubs";
import type { StudentProfile } from "@/components/Navbar";
import { NAV_SECTIONS, NAV_SECTION_LABEL_KEYS, visiblePanes, isWritingTool, showMaterialsCV, materialsEntry } from "@/lib/navSections";
import { Button } from "@/components/ui/Button";
import { fetchJsonWithTimeout } from "@/lib/clientFetch";
import {
  describeApplicationsFailure,
  parseApplicationsResponse,
  type ApplicationSummary,
  type ApplicationsFailure,
  type ApplicationsState,
} from "@/lib/applicationsResponse";
import { notifyApplicationsChanged, onApplicationsChanged } from "@/lib/applicationEvents";

/**
 * The heavy panes are code-split: the visa studio pulls the whole speech
 * SDK, the AI studios pull the model clients, and the mentor marketplace
 * pulls the video player. Opening the explorer therefore downloads the
 * explorer — not every studio in the product.
 */
const panelLoading = () => <PanelSkeleton rows={3} />;

/**
 * Every pane's feature component is its own chunk.
 *
 * The hub file used to import all of them statically, so opening ONE
 * destination downloaded the explorer, the scholarship finder, the deadline
 * centre, the goal planner, the document vault, the arrival plan and the fee
 * waiver studio — in a single chunk — even though the student can only look at
 * one tab. `next/dynamic` splits them: a tab's bundle arrives when the tab is
 * opened, and `PanelSkeleton` covers the gap (the panes already had their own
 * loading states, so nothing new is shown).
 */
const UniversityExplorer = dynamic(loadUniversityExplorer, { loading: panelLoading });
const ScholarshipHub = dynamic(loadScholarshipHub, { loading: panelLoading });
const OpportunitiesPanel = dynamic(() => import("@/components/OpportunitiesPanel").then((m) => m.OpportunitiesPanel), { loading: panelLoading });
const TaskRoadmap = dynamic(loadTasks, { loading: panelLoading });
const DeadlineCenter = dynamic(loadCalendar, { loading: panelLoading });
const ProfileStrengthPanel = dynamic(() => import("@/components/ProfileStrengthPanel").then((m) => m.ProfileStrengthPanel), { loading: panelLoading });
const SimilarProfiles = dynamic(() => import("@/components/SimilarProfiles").then((m) => m.SimilarProfiles), { loading: panelLoading });
const MaterialsHome = dynamic(() => import("./MaterialsHome"), { loading: panelLoading });
const ApplicationCenter = dynamic(() => import("@/components/ApplicationCenter").then((m) => m.ApplicationCenter), { loading: panelLoading });
const FaqSection = dynamic(() => import("@/components/FaqSection").then((m) => m.FaqSection), { loading: panelLoading });
const AnswerVault = dynamic(() => import("@/components/growth/AnswerVault").then((m) => m.AnswerVault), { loading: panelLoading });
const DepartureChecklist = dynamic(() => withFeatureMessages(import("@/components/growth/DepartureChecklist").then((m) => m.DepartureChecklist)), { loading: panelLoading });
const GoalPlanner = dynamic(() => import("@/components/growth/GoalPlanner").then((m) => m.GoalPlanner), { loading: panelLoading });
const ScholarshipAutopilot = dynamic(() => import("@/components/growth/ScholarshipAutopilot").then((m) => m.ScholarshipAutopilot), { loading: panelLoading });
const SuccessStories = dynamic(() => import("@/components/growth/SuccessStories").then((m) => m.SuccessStories), { loading: panelLoading });
const InterviewCenterPanel = dynamic(() => import("@/components/journey/ExplorePanels").then((m) => m.InterviewCenterPanel), { loading: panelLoading });
const VisaCenterPanel = dynamic(() => withFeatureMessages(import("@/components/journey/ExplorePanels").then((m) => m.VisaCenterPanel)), { loading: panelLoading });
const ApostilleReadinessCard = dynamic(() => withFeatureMessages(import("@/components/ApostilleReadinessCard").then((m) => m.ApostilleReadinessCard)), { loading: panelLoading });
const ArrivalPlanPanel = dynamic(() => withFeatureMessages(import("@/components/journey/ArrivalPlanPanel").then((m) => m.ArrivalPlanPanel)), { loading: panelLoading });
const ApplicationWorkspacePanel = dynamic(() => import("@/components/journey/ApplicationWorkspacePanel").then((m) => m.ApplicationWorkspacePanel), { loading: panelLoading });
const ForumSection = dynamic(() => import("@/components/ForumSection").then((m) => m.ForumSection), { loading: panelLoading });
const CoursesSection = dynamic(() => import("@/components/CoursesSection").then((m) => m.CoursesSection), { loading: panelLoading });
const LearningProvidersPanel = dynamic(() => import("@/components/journey/AfterAdmissionPanels").then((m) => m.LearningProvidersPanel), { loading: panelLoading });
const FinancialPlanPanel = dynamic(() => import("@/components/journey/AfterAdmissionPanels").then((m) => m.FinancialPlanPanel), { loading: panelLoading });
const OffersPanel = dynamic(() => import("@/components/journey/AfterAdmissionPanels").then((m) => m.OffersPanel), { loading: panelLoading });
const PostAdmissionOfferMatrix = dynamic(() => import("@/components/journey/AfterAdmissionPanels").then((m) => m.PostAdmissionOfferMatrix), { loading: panelLoading });
const RecommendationManagerPanel = dynamic(() => import("@/components/journey/AfterAdmissionPanels").then((m) => m.RecommendationManagerPanel), { loading: panelLoading });
const ActivityPortfolioPanel = dynamic(() => import("@/components/journey/PreparePanels").then((m) => m.ActivityPortfolioPanel), { loading: panelLoading });
const DocumentVaultPanel = dynamic(() => import("@/components/journey/PreparePanels").then((m) => m.DocumentVaultPanel), { loading: panelLoading });
const StudyPlanPanel = dynamic(() => import("@/components/journey/PreparePanels").then((m) => m.StudyPlanPanel), { loading: panelLoading });
const TestPlannerPanel = dynamic(() => import("@/components/journey/PreparePanels").then((m) => m.TestPlannerPanel), { loading: panelLoading });
const RequirementsBrowser = dynamic(() => import("@/components/journey/RequirementsBrowser").then((m) => m.RequirementsBrowser), { loading: panelLoading });
const DocumentTemplatesCard = dynamic(() => import("@/components/samples/DocumentTemplatesCard").then((m) => m.DocumentTemplatesCard), { loading: panelLoading });
const FeeWaiverStudio = dynamic(() => import("@/components/FeeWaiverStudio").then((m) => m.FeeWaiverStudio), { loading: panelLoading });
const ChancingPanel = dynamic(() => import("@/components/ChancingPanel").then((m) => m.ChancingPanel), { loading: panelLoading });
const RecommendationStudio = dynamic(() => import("@/components/RecommendationStudio").then((m) => m.RecommendationStudio), { loading: panelLoading });
const CountryComparePanel = dynamic(() => import("@/components/CountryComparePanel").then((m) => m.CountryComparePanel), { loading: panelLoading });
const CareerExplorerPanel = dynamic(() => import("@/components/journey/ExplorePanels").then((m) => m.CareerExplorerPanel), { loading: panelLoading });
const PlanningStudio = dynamic(() => import("@/components/PlanningStudio").then((m) => m.PlanningStudio), { loading: panelLoading });
const AiSopStudio = dynamic(() => import("@/components/AiSopStudio").then((m) => m.AiSopStudio), { loading: panelLoading });
const EssayRubricStudio = dynamic(() => import("@/components/EssayRubricStudio").then((m) => m.EssayRubricStudio), { loading: panelLoading });
const ProfessorOutreachStudio = dynamic(() => import("@/components/ProfessorOutreachStudio").then((m) => m.ProfessorOutreachStudio), { loading: panelLoading });
const SpeakingPractice = dynamic(loadPractice, { loading: panelLoading });
const VisaSpeakingAssistant = dynamic(loadVisaSpeakingAssistant, { loading: panelLoading });
const AiChatMentor = dynamic(() => import("@/components/AiChatMentor").then((m) => m.AiChatMentor), { loading: panelLoading });
const AdmissionsAdvisor = dynamic(() => import("@/components/AdmissionsAdvisor").then((m) => m.AdmissionsAdvisor), { loading: panelLoading });
const ConsultingSection = dynamic(() => import("@/components/ConsultingSection").then((m) => m.ConsultingSection), { loading: panelLoading });
const MentorMarketplace = dynamic(() => import("@/components/MentorMarketplace").then((m) => m.MentorMarketplace), { loading: panelLoading });

type Profile = StudentProfile | null;

export interface HubProps {
  profile: Profile;
  /** Active tab, owned by the shell (so Back/Forward and deep links work). */
  pane: string | null;
  setPane: (pane: string) => void;
  /** Navigate anywhere by id (`materials/essays`, `payments`, …). */
  navigate: (id: string) => void;
  /** Ids an admin has turned off in Admin → Navigation. */
  hidden: string[];
  /** The application the workspace/materials are working on. */
  workspaceId?: number | null;
  setWorkspaceId?: (id: number | null) => void;
  /** Saved-university / saved-scholarship id sets, owned by the shell. */
  savedUniIds?: Set<number>;
  savedScholarshipIds?: Set<number>;
  onSaveUniversity?: (uniId: number) => Promise<void>;
  onUnsaveUniversity?: (uniId: number) => Promise<void>;
  onSaveScholarship?: (scholarshipId: number) => Promise<void>;
  onUnsaveScholarship?: (scholarshipId: number) => Promise<void>;
  universityFocus?: import("@/components/UniversityExplorer").UniversityFocus | null;
  /** Record selected in global search; the catalogue applies its own title filter. */
  autoFocusScholarship?: { id: number; title: string; requestId: number; country?: string | null } | null;
  onProfileSaved?: (profile: StudentProfile) => void;
  onOpenProfileModal?: (isNew?: boolean) => void;
}

const interiorPaneIcons: Record<string, LucideIcon> = {
  tracker: LayoutList, workspace: Folder, speaking: Mic, visa: Globe, apostille: Files,
  departure: Plane, mentor: MessageSquare, consulting: Users, faq: CircleHelp, forum: MessageSquare, courses: BookOpen,
};

/** Resolve a destination's panes with their translated labels. */
const compactText = (locale: string, uz: string, en: string, ru: string) =>
  locale === "uz" ? uz : locale === "ru" ? ru : en;

function usePanes(sectionId: string): { panes: HubPaneDef[]; visible: { id: string }[]; label: string } {
  const tn = useTranslations("nav");
  const tp = useTranslations("navPanes");
  const th = useTranslations("hubs");
  const locale = useLocale();
  const section = NAV_SECTIONS.find((s) => s.id === sectionId);
  const interior = section?.group === "applications" || section?.group === "after" || section?.group === "help";
  const panes = useMemo(
    () =>
      // `has` first: a pane whose message key is missing falls back to the
      // English label in navSections.ts instead of taking the hub down
      // (belt and braces next to the provider-level getMessageFallback).
      (section?.panes ?? []).map((p) => ({
        id: p.id,
        label: (sectionId === "universities" && p.id === "search")
          ? (locale === "uz" ? "Katalog" : locale === "ru" ? "Каталог" : "Catalogue")
          : (interior && p.id === "speaking") ? th("speakingPane")
          : (interior && p.id === "consulting") ? th("consultingPane")
          : tp.has(p.id as never) ? tp(p.id as never) : p.label,
        icon: interior ? interiorPaneIcons[p.id] : undefined,
        premium: p.premium,
        // NEW is a badge on a feature, never an extra destination: it travels
        // with the tab into whichever destination the feature now lives in.
        isNew: p.isNew,
      })),
    [section, tp, th, interior, sectionId, locale]
  );
  const label = section
    ? tn.has(NAV_SECTION_LABEL_KEYS[section.id] as never)
      ? tn(NAV_SECTION_LABEL_KEYS[section.id] as never)
      : section.label
    : sectionId;
  const visible = useMemo(() => section?.panes ?? [], [section]);
  return { panes, visible, label };
}

/** The tab the hub should show: the URL's pane, else the first visible one. */
function useActivePane(pane: string | null, visible: { id: string }[], hidden: string[]) {
  const allowed = visible.filter((p) => !hidden.includes(p.id));
  const ids = allowed.map((p) => p.id);
  return ids.includes(pane ?? "") ? (pane as string) : ids[0] ?? "";
}

function MissingProfile() {
  const tMissing = useTranslations("hubs.missingProfile");
  return <Empty title={tMissing("title")} hint={tMissing("hint")} />;
}

/**
 * A quiet pill switcher for panels that used to STACK vertically inside one
 * tab (visa simulator under the requirements wall, four essay studios in a
 * row, vault under answers …). Only the selected tool is mounted, so the
 * first thing the student came for opens at the TOP of the viewport instead
 * of a thousand pixels below a neighbor.
 *
 * Deliberately NOT a nested tablist — the pane tabs above already own the
 * tab semantics; these are toggle buttons (aria-pressed) so assistive tech
 * reads a simple two-choice control.
 */
export function SubPills({
  wrap = false,
  options,
  value,
  onChange,
  ariaLabel,
}: {
  wrap?: boolean;
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}) {
  return (
    <div className={wrap ? "flex flex-wrap gap-2" : "-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"} role="group" aria-label={ariaLabel}>
      {options.map((o) => {
        const isActive = o.id === value;
        return (
          <Button variant="unstyled"
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={isActive}
            className={`min-h-11 shrink-0 rounded-surface border px-3.5 py-2 text-xs font-bold transition-colors ${
              isActive
                ? "border-indigo-600 bg-indigo-600 text-white shadow-sm shadow-indigo-600/20"
                : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10"
            }`}
          >
            {o.label}
          </Button>
        );
      })}
    </div>
  );
}

/** Premium gate wrapper that keeps the existing feature flags and copy. */
function Gated({
  profileId,
  feature,
  title,
  description,
  onUpgrade,
  children,
}: {
  profileId: number | null;
  feature: React.ComponentProps<typeof PremiumGate>["feature"];
  title: string;
  description: string;
  onUpgrade: () => void;
  children: React.ReactNode;
}) {
  return (
    <PremiumGate profileId={profileId} feature={feature} title={title} description={description} onUpgrade={onUpgrade}>
      {children}
    </PremiumGate>
  );
}

/* =========================================================================
 * EXPLORE → Universities & Programs
 * ====================================================================== */
export function UniversitiesHub({
  profile,
  pane,
  setPane,
  navigate,
  hidden,
  savedUniIds,
  onSaveUniversity,
  onUnsaveUniversity,
  universityFocus,
  onProfileSaved,
  onOpenProfileModal,
  setWorkspaceId,
}: HubProps) {
  const t = useTranslations("hubs");
  const tp = useTranslations("navPanes");
  const { panes, visible, label } = usePanes("universities");
  const active = useActivePane(pane, visible, hidden);
  const [detailOpen, setDetailOpen] = useState(false);
  const detailRef = useCallback((node: HTMLDivElement | null) => setDetailOpen(node !== null), []);

  return (
    <HubPage
      title={label}
      intro={t("introUniversities")}
      hideBanner={active === "search" && detailOpen}
      // The CTA only makes sense from another tab: on "search" itself it is a
      // button that does nothing, so it is not rendered there.
      primaryLabel={active !== "search" ? t("primaryUniversities") : undefined}
      onPrimary={active !== "search" ? () => setPane("search") : undefined}
      panes={active === "search" ? undefined : panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
    >
      {active === "search" && (
        <UniversityExplorer
          detailRef={detailRef}
          activeProfile={profile}
          savedUniIds={savedUniIds ?? new Set<number>()}
          onSaveUniversity={onSaveUniversity ?? (async () => undefined)}
          onUnsaveUniversity={onUnsaveUniversity ?? (async () => undefined)}
          universityFocus={universityFocus ?? null}
          onNavigate={navigate}
          onOpenProfileModal={() => onOpenProfileModal?.(false)}
          // Priority 4.1 — "Start Application" on a card opens that university's
          // workspace instead of the list, so the click lands somewhere useful.
          onApplicationStarted={(applicationId) => setWorkspaceId?.(applicationId)}
        />
      )}
      {active === "careers" && (
        <CareerExplorerPanel profileId={profile?.id ?? null} onNavigateTab={() => setPane("search")} />
      )}
      {active === "matches" && <RecommendationStudio activeProfile={profile} onProfileSaved={onProfileSaved} />}
      {active === "outlook" && (
        <div className="space-y-3">
          <p className="rounded-overlay border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            {t("outlookExplain")}
          </p>
          <ChancingPanel activeProfile={profile} />
        </div>
      )}
      {active === "countries" && <CountryComparePanel />}
    </HubPage>
  );
}

/* =========================================================================
 * EXPLORE → Scholarships
 * ====================================================================== */
export function ScholarshipsHub({
  profile,
  pane,
  setPane,
  navigate,
  hidden,
  savedScholarshipIds,
  onSaveScholarship,
  onUnsaveScholarship,
  autoFocusScholarship,
}: HubProps) {
  const t = useTranslations("hubs");
  const { panes, visible, label } = usePanes("scholarships");
  const active = useActivePane(pane, visible, hidden);

  return (
    <HubPage
      title={label}
      intro={t("introScholarships")}
      primaryLabel={active !== "browse" ? t("primaryScholarships") : undefined}
      onPrimary={active !== "browse" ? () => setPane("browse") : undefined}
      panes={active === "browse" ? undefined : panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
    >
      {profile && active === "browse" && <Shelf quiet route="scholarships/browse" profileId={profile.id} />}
      {active === "browse" && (
        <ScholarshipHub
          activeProfile={profile}
          savedScholarshipIds={savedScholarshipIds ?? new Set<number>()}
          onSaveScholarship={onSaveScholarship ?? (async () => undefined)}
          onUnsaveScholarship={onUnsaveScholarship ?? (async () => undefined)}
          autoFocusScholarship={autoFocusScholarship ?? null}
        />
      )}
      {active === "recommended" && (
        <ScholarshipAutopilot activeProfile={profile} onSaveScholarship={onSaveScholarship} onNavigate={navigate} />
      )}
      {active === "opportunities" && <OpportunitiesPanel activeProfile={profile} />}
    </HubPage>
  );
}

/* =========================================================================
 * MY PLAN → Study Plan & Tests
 * ====================================================================== */
export function StudyPlanHub({ profile, pane, setPane, navigate, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const td = useTranslations("disclaimers");
  const { panes, visible, label } = usePanes("study-plan");
  const active = useActivePane(pane, visible, hidden);
  if (!profile) return <MissingProfile />;

  return (
    <HubPage
      title={label}
      intro={t("introStudyPlan")}
      panes={active === "tests" ? undefined : panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "info", text: td("planning") }}
    >
      {active === "plan" && (
        <StudyPlanPanel key={profile.id} profileId={profile.id} onNavigateTab={navigate} profile={profile} />
      )}
      {active === "tests" && <Shelf quiet route="study-plan/tests" profileId={profile.id} />}
      {active === "tests" && <TestPlannerPanel key={profile.id} profileId={profile.id} />}
      {active === "tools" && <PlanningStudio activeProfile={profile} />}
    </HubPage>
  );
}

/* =========================================================================
 * MY PLAN → Tasks & Timeline
 * ====================================================================== */
export function TasksHub({ profile, pane, setPane, navigate, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const locale = useLocale();
  const { panes, visible, label } = usePanes("tasks");
  const active = useActivePane(pane, visible, hidden);
  if (!profile) return <MissingProfile />;

  return (
    <HubPage
      title={label}
      intro={t("introTasks")}
      panes={panes.map(item => ({...item, label:item.id === "tasks"
        ? compactText(locale,"Vazifalar va reja","Tasks & plan","Задачи и план")
        : compactText(locale,"Taqvim","Calendar","Календарь")}))}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
    >
      {active === "tasks" && <TaskRoadmap key={profile.id} activeProfile={profile} />}
      {active === "deadlines" && <DeadlineCenter key={profile.id} profileId={profile.id} onNavigateTab={navigate} />}
    </HubPage>
  );
}

/* =========================================================================
 * MY PLAN → Profile & Goals
 * ====================================================================== */
export function ProfileHub({
  profile,
  pane,
  setPane,
  hidden,
  onOpenProfileModal,
}: HubProps) {
  const t = useTranslations("hubs");
  const { panes, visible, label } = usePanes("profile");
  const active = useActivePane(pane === "similar" ? "stories" : pane, visible, hidden);
  const openProfile = onOpenProfileModal ? () => onOpenProfileModal(false) : undefined;
  if (!profile) return <MissingProfile />;

  return (
    <HubPage
      title={label}
      intro={t("introProfile")}
      panes={active === "stories" ? panes : panes.filter(p=>p.id !== "stories")}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
    >
      {active === "readiness" && <ProfileStrengthPanel key={profile.id} activeProfile={profile} onEditProfile={openProfile} />}
      {active === "goals" && <GoalPlanner key={profile.id} activeProfile={profile} />}
      {active === "activities" && <ActivityPortfolioPanel key={profile.id} profileId={profile.id} />}
      {active === "stories" && (
        <SuccessStories key={profile.id} activeProfile={profile} similar={hidden.includes("similar") ? undefined : {
          active: pane === "similar",
          setActive: (show) => setPane(show ? "similar" : "stories"),
          panel: <SimilarProfiles activeProfile={profile} />,
        }} />
      )}
    </HubPage>
  );
}

/* =========================================================================
 * MY PLAN → Financial Plan
 * ====================================================================== */
export function FundingHub({ profile, navigate, pane, setPane, hidden }: HubProps) {
  const locale = useLocale();
  const t = useTranslations("hubs");
  const td = useTranslations("disclaimers");
  const { label } = usePanes("funding");
  // The three funding tools used to stack into one ~2,500 px wall; one is
  // mounted at a time now, and the plan (the reason the tab exists) leads.
  const deposits = !hidden.includes("post-admission-funding");
  const fundTool = pane === "deposits" && deposits ? "deposits" : pane === "waivers" || pane === "templates" ? "waivers" : "plan";
  if (!profile) return <MissingProfile />;
  return (
    <HubPage
      title={label}
      intro={t("introFunding")}
      primaryLabel={t("primaryScholarships")}
      onPrimary={() => navigate("scholarships")}
      note={fundTool === "plan" ? undefined : { tone: "warn", text: td("money"), compact: true }}
    >
      <SubPills
        ariaLabel={label}
        value={fundTool}
        onChange={(id) => setPane(id)}
        options={[
          { id: "plan", label: t("pillFundingPlan") },
          ...(deposits ? [{id:"deposits",label:compactText(locale,"Taklif va depozitlar","Offers & deposits","Предложения и депозиты")}] : []),
          { id: "waivers", label: compactText(locale,"Imtiyoz va shablonlar","Waivers & templates","Льготы и шаблоны") },
        ]}
      />
      {fundTool === "deposits" && <PostAdmissionOfferMatrix profileId={profile.id} onNavigateTab={navigate} />}
      {fundTool === "plan" && <FinancialPlanPanel profileId={profile.id} onNavigateTab={navigate} />}
      {/* Priority 5.1 — which of the student's universities are free to apply
          to, whether they have a recorded reason to ask for a waiver, and the
          two letters that actually get one granted. */}
      {fundTool === "waivers" && <FeeWaiverStudio profile={profile} />}
      {/* Sponsor affidavit (Homiylik xati) and the funding cover note. */}
      {fundTool === "waivers" && <DocumentTemplatesCard kinds={["affidavit", "coverNote"]} />}
    </HubPage>
  );
}

/* =========================================================================
 * APPLICATIONS → My Applications
 * ====================================================================== */
export function ApplicationsHub({ profile, pane, setPane, navigate, hidden, workspaceId, setWorkspaceId }: HubProps) {
  const locale = useLocale();
  const t = useTranslations("hubs");
  const td = useTranslations("disclaimers");
  const { panes, visible, label } = usePanes("applications");
  const active = useActivePane(pane, visible, hidden);
  if (!profile) return <MissingProfile />;

  const openWorkspace = (id: number) => {
    setWorkspaceId?.(id);
    setPane("workspace");
  };

  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introApplications")}
      primaryLabel={active !== "tracker" ? t("primaryApplications") : undefined}
      onPrimary={active !== "tracker" ? () => setPane("tracker") : undefined}
      panes={active === "tracker" ? undefined : panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "info", text: td("planning") }}
    >
      {active === "tracker" && materialsEntry(hidden) === "materials/essays" && (
        <Button variant="secondary" onClick={() => navigate("materials/essays")}>
          <Files size={17} aria-hidden />
          {compactText(locale, "Esse va tavsiyanomalar", "Essays & recommendations", "Эссе и рекомендации")}
          <ArrowRight size={16} aria-hidden />
        </Button>
      )}
      {active === "tracker" && <Shelf quiet profile={profile} route="applications/tracker" profileId={profile.id} />}
      {active === "tracker" && (
        <div className="space-y-4">
          <ApplicationCenter key={profile.id} activeProfile={profile} onOpenWorkspace={openWorkspace} />
          {/* Priority 5.1 — the waiver studio now lives in the Financial Plan
              destination (tab "Fee waivers"); the tracker stays about
              applications, and this one-line pointer keeps the tool reachable. */}
          <Button variant="unstyled"
            type="button"
            onClick={() => navigate("funding")}
            className="block w-full rounded-surface border border-slate-200 bg-white px-4 py-2.5 text-left text-xs font-bold text-slate-600 transition-colors hover:border-indigo-300 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-300 dark:hover:border-indigo-500/40 dark:hover:text-indigo-200"
          >
            {t("feeWaiverHint")}
          </Button>
        </div>
      )}
      {active === "workspace" && (
        <ApplicationWorkspacePanel
          key={`ws-${profile.id}-${workspaceId ?? "list"}`}
          profileId={profile.id}
          applicationId={workspaceId ?? null}
          onSelect={(id) => setWorkspaceId?.(id || null)}
          onNavigateTab={navigate}
        />
      )}
    </HubPage>
  );
}

/* =========================================================================
 * APPLICATIONS → Application Materials
 * ====================================================================== */

function MaterialToolPicker<T extends string>({ label, value, onChange, tools }: {
  label: string;
  value: T;
  onChange: (id: T) => void;
  tools: { id: T; title: string; hint: string; icon: LucideIcon; badge?: string }[];
}) {
  return (
    <div role="group" aria-label={label} className={`grid gap-2 min-[400px]:grid-cols-2 ${tools.length > 2 ? "xl:grid-cols-4" : ""}`}>
      {tools.map(({ id, title, hint, icon: Icon, badge }) => (
        <Button
          key={id}
          variant="unstyled"
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`flex min-h-16 min-w-0 items-start gap-2.5 rounded-surface border p-3 text-left hover:border-indigo-400 ${value === id
            ? "border-indigo-300 bg-indigo-50 text-indigo-950 dark:border-indigo-400/60 dark:bg-indigo-400/15 dark:text-indigo-100"
            : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}`}
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-control bg-indigo-100 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 break-words">
            <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
              {title}
              {badge && <span className="rounded-control bg-amber-100 px-1.5 text-xs text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">{badge}</span>}
            </span>
            <span className="mt-0.5 block text-xs leading-relaxed opacity-90">{hint}</span>
          </span>
        </Button>
      ))}
    </div>
  );
}

export function MaterialsHub({ profile, pane, setPane, navigate, hidden, workspaceId, setWorkspaceId }: HubProps) {
  const t = useTranslations("hubs");
  const tp = useTranslations("navPanes");
  const tm = useTranslations("materials");
  const tn = useTranslations("nav");
  const locale = useLocale();
  const td = useTranslations("disclaimers");
  const { panes, visible, label } = usePanes("materials");
  const cvAvailable = showMaterialsCV(hidden);
  const canOpenPane = (id: string) => visible.some((item) => item.id === id) && !hidden.includes(id);
  const essayTool = isWritingTool(pane) && canOpenPane("essays") ? pane : null;
  const selectedPane = essayTool ? "essays" : pane;
  const activeMaterial = useActivePane(selectedPane, visible, hidden);
  const active = pane === "cv" && cvAvailable ? "cv" : activeMaterial;
  const overview = active === "essays" && !essayTool;
  const writingLabel = compactText(locale, "Esse va tavsiyanomalar", "Essays & recommendations", "Эссе и рекомендации");
  const materialsPanes: HubPaneDef[] = [
    ...panes.filter(p => p.id === "requirements"),
    {id:"documents",label:compactText(locale,"Fayllar","Files","Файлы")},
    {id:"essays",label:writingLabel},
    ...(cvAvailable ? [{id:"cv",label:"CV"}] : []),
    {id:"interviews",label:compactText(locale,"Suhbat","Interview","Собеседование")},
  ];
  const profileId = profile?.id ?? null;

  // The list of applications the student can attach materials to is a VIEW of
  // the API, never a second source of truth. Loading / empty / error / success
  // are separate states: a 401, 429, 500, timeout or offline device must never
  // be rendered as "you have not started an application yet".
  // The whole payload is keyed by profileId: switching profiles derives a fresh
  // loading state DURING RENDER, so the previous student's rows cannot appear
  // even for one frame (and no setState-in-effect cascade is needed).
  const [appsLoad, setAppsLoad] = useState<{
    profileId: number | null;
    state: ApplicationsState;
    applications: ApplicationSummary[];
    failure: ApplicationsFailure | null;
  }>({ profileId: null, state: "loading", applications: [], failure: null });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const current: typeof appsLoad = appsLoad.profileId === profileId
    ? appsLoad
    : { profileId, state: "loading", applications: [], failure: null };
  // The URL selects the editor, so a previous visit can never override the
  // chosen action in the workspace, command palette or application menu.
  const [docsView, setDocsView] = useState<"vault" | "answers">("vault");
  const [sopNotes, setSopNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!profileId) return;
    let activeController: AbortController | null = null;
    let live = true;

    const load = async () => {
      activeController?.abort();
      const controller = new AbortController();
      activeController = controller;
      setAppsLoad({ profileId, state: "loading", applications: [], failure: null });
      try {
        const payload = await fetchJsonWithTimeout<unknown>(
          `/api/applications?profileId=${profileId}`,
          { signal: controller.signal, timeoutMs: 12_000, fallbackMessage: "Applications could not be loaded." },
        );
        if (!live || controller.signal.aborted) return;
        const parsed = parseApplicationsResponse(payload);
        setAppsLoad({ profileId, state: parsed.length > 0 ? "success" : "empty", applications: parsed, failure: null });
      } catch (error) {
        if (!live || controller.signal.aborted) return;
        setAppsLoad({ profileId, state: "error", applications: [], failure: describeApplicationsFailure(error) });
      }
    };
    // Start in a microtask: the effect body itself must not write state.
    void Promise.resolve().then(load);
    // A create / status change / delete anywhere in the cabinet refreshes this
    // list immediately; the profile filter prevents cross-account leakage.
    const unsubscribe = onApplicationsChanged((detail) => {
      if (detail.profileId == null || detail.profileId === profileId) void load();
    });
    return () => {
      live = false;
      activeController?.abort();
      unsubscribe();
    };
  }, [profileId, loadAttempt]);

  const selectedApplication = workspaceId === undefined
    ? current.applications[0] ?? null
    : current.applications.find((application) => application.id === workspaceId) ?? null;
  const effectiveId = selectedApplication?.id ?? null;
  const draftScope = `${profileId}:${effectiveId ?? "library"}`;
  const scopeReady = current.state === "success" || current.state === "empty";
  const deadline = selectedApplication?.deadline?.slice(0, 10);
  const deadlineDate = deadline ? new Date(`${deadline}T00:00:00Z`) : null;
  const deadlineLabel = deadlineDate && Number.isFinite(deadlineDate.getTime())
    ? displayDate(locale, { dateStyle: "medium", timeZone: "UTC" }).format(deadlineDate)
    : null;
  const openWorkspace = (id: number) => {
    setWorkspaceId?.(id);
    navigate("applications/workspace");
  };
  const openMaterial = (tool: "vault" | "essay" | "sop" | "recommendations") => {
    if (tool === "vault") {
      setDocsView("vault");
      setPane("documents");
    } else {
      navigate("materials/" + tool);
    }
  };

  if (!profile) return <MissingProfile />;
  if (hidden.includes("materials") || !active) return null;

  const failureKey = (() => {
    const kind = current.failure?.kind;
    const map: Record<string, string> = {
      unauthorized: "applicationsErrorUnauthorized",
      forbidden: "applicationsErrorForbidden",
      rate_limited: "applicationsErrorRateLimited",
      server_error: "applicationsErrorServer",
      offline: "applicationsErrorOffline",
      timeout: "applicationsErrorTimeout",
      bad_response: "applicationsErrorBadResponse",
      network: "applicationsErrorNetwork",
    };
    return kind ? map[kind] ?? "applicationsError" : "applicationsError";
  })();

  const context =
    current.state === "loading" ? (
      <div role="status" aria-live="polite" className="rounded-overlay border border-slate-200 bg-white px-4 py-3 dark:border-slate-700 dark:bg-slate-900">
        <p className="text-sm font-bold text-slate-800 dark:text-slate-100">{t("applicationsLoading")}</p>
        <PanelSkeleton rows={2} />
      </div>
    ) : current.state === "error" ? (
      <div role="alert" data-testid="applications-error" className="rounded-overlay border border-rose-300 bg-rose-50 px-4 py-3 dark:border-rose-500/40 dark:bg-rose-500/10">
        <p className="text-sm font-bold text-rose-900 dark:text-rose-100">{t("applicationsErrorTitle")}</p>
        <p className="mt-1 text-sm text-rose-800 dark:text-rose-200">
          {t.has(failureKey as never) ? t(failureKey as never) : t("applicationsError")}
        </p>
        {current.failure?.retryable !== false && (
          <Button variant="primary" size="sm" className="mt-3" onClick={() => setLoadAttempt((n) => n + 1)}>
            {t("applicationsRetry")}
          </Button>
        )}
      </div>
    ) : current.applications.length > 0 ? (
      <div className={overview
        ? "min-w-0 rounded-overlay border border-border bg-surface px-3 py-2 shadow-xs"
        : "grid min-w-0 gap-3 rounded-surface border border-indigo-200/80 bg-white/80 p-3 dark:border-indigo-400/25 dark:bg-white/45 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"}>
        <div className="min-w-0">
          <label htmlFor="materials-app" className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-indigo-100">
            <GraduationCap className="size-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
            {t("selectedApplication")}
          </label>
          <select
            id="materials-app"
            value={effectiveId ?? ""}
            onChange={(e) => setWorkspaceId?.(e.target.value ? Number(e.target.value) : null)}
            className="min-h-11 w-full min-w-0 rounded-control border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
          >
            <option value="">{tm("library")}</option>
            {current.applications.map((a) => (
              <option key={a.id} value={a.id}>
                {a.universityName}{a.programName ? ` — ${a.programName}` : ""}
              </option>
            ))}
          </select>
        </div>
        {!overview && effectiveId && !hidden.includes("applications") && !hidden.includes("workspace") && (
          <Button variant="outline" type="button" onClick={() => openWorkspace(effectiveId)}>
            {t("openWorkspace")} <ArrowRight className="size-4 shrink-0" aria-hidden />
          </Button>
        )}
        {!overview && <p className="break-words text-sm text-slate-600 dark:text-slate-300 sm:col-span-2">
          {effectiveId ? (
            deadlineLabel ? tm("deadline", { date: deadlineLabel }) : tm("deadlineMissing")
          ) : tm("libraryHint")}
        </p>}
      </div>
    ) : (
      <div data-testid="applications-empty" className="rounded-overlay border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        <p className="font-bold text-slate-800 dark:text-slate-100">{t("noApplicationsYet")}</p>
        {!overview && <p className="mt-1">{t("noApplicationsHint")}</p>}
        {!hidden.includes("applications") && !hidden.includes("tracker") && (
          <Button size="sm" className="mt-2" variant="secondary" onClick={() => navigate("applications/tracker")}>
            {tn("myApplications")} <ArrowRight size={15} aria-hidden />
          </Button>
        )}
      </div>
    );

  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introMaterials")}
      panes={materialsPanes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      headerContent={overview || active === "cv" ? undefined : context}
      note={overview ? undefined : { tone: "warn", text: td("ai"), compact: true }}
    >
      {overview && <MaterialsHome profile={profile} context={context} navigate={navigate} hidden={hidden} />}
      {active === "cv" && <PlanningStudio activeProfile={profile} cvOnly />}
      {!overview && !scopeReady && active && active !== "cv" && active !== "interviews" && (
        current.state === "loading" ? <PanelSkeleton rows={3} /> : <HubEmpty title={tm("scopeUnavailable")} />
      )}
      {active === "requirements" && scopeReady && (
        <RequirementsBrowser
          key={`requirements-${profile.id}-${effectiveId ?? "none"}`}
          profileId={profile.id}
          applications={current.applications}
          applicationId={effectiveId}
          onOpenWorkspace={openWorkspace}
          onOpenMaterial={openMaterial}
          canOpenMaterial={(tool) => canOpenPane(tool === "vault" ? "documents" : "essays")}
        />
      )}
      {active === "documents" && <Shelf quiet route="materials/documents" profileId={profile.id} />}
      {active === "documents" && scopeReady && (
        <div className="space-y-4">
          <MaterialToolPicker
            label={tp("documents")}
            value={docsView}
            onChange={setDocsView}
            tools={[
              { id: "vault", title: tm("vault"), hint: tm("vaultHint"), icon: Folder },
              { id: "answers", title: tm("answers"), hint: tm("answersHint"), icon: MessageSquare },
            ]}
          />
          {docsView === "vault" ? (
            <DocumentVaultPanel
              key={`vault-${profile.id}-${effectiveId ?? "none"}`}
              profileId={profile.id}
              applicationId={effectiveId}
              onOpenRequirements={canOpenPane("requirements") ? () => setPane("requirements") : undefined}
            />
          ) : (
            <AnswerVault
              key={profile.id}
              activeProfile={profile}
              onUseInSop={canOpenPane("essays") ? (answer) => {
                setSopNotes((current) => ({ ...current, [draftScope]: [current[draftScope], answer].filter(Boolean).join("\n\n") }));
                openMaterial("sop");
              } : undefined}
            />
          )}
        </div>
      )}
      {active === "essays" && essayTool && scopeReady && (
        <div className="space-y-4">
          <Button variant="ghost" onClick={() => navigate("materials/essays")}>
            <ArrowLeft size={16} aria-hidden /> {writingLabel}
          </Button>
          {(essayTool === "sop" || essayTool === "essay") && (
            <Gated
              profileId={profile.id}
              feature="ai_essay"
              title={t("essayPremiumTitle")}
              description={t("essayPremiumDescription")}
              onUpgrade={() => navigate("payments")}
            >
              {essayTool === "sop" ? (
                <AiSopStudio
                  key={`sop-${profile.id}-${effectiveId ?? "none"}-${selectedApplication?.universityName ?? ""}-${selectedApplication?.programName ?? ""}`}
                  activeProfile={profile}
                  applicationId={effectiveId}
                  universityId={selectedApplication?.universityId ?? null}
                  universityName={selectedApplication?.universityName ?? null}
                  programName={selectedApplication?.programName ?? null}
                  reviewDraft={sopNotes[draftScope]}
                  onReviewDraftChange={(draft) => setSopNotes((current) => ({ ...current, [draftScope]: draft }))}
                />
              ) : (
                <EssayRubricStudio
                  key={`essay-${profile.id}-${effectiveId ?? "none"}`}
                  activeProfile={profile}
                  applicationId={effectiveId}
                  universityId={selectedApplication?.universityId ?? null}
                  universityName={selectedApplication?.universityName ?? null}
                  programName={selectedApplication?.programName ?? null}
                />
              )}
            </Gated>
          )}
          {essayTool === "recommendations" && (
            <RecommendationManagerPanel
              key={`recommendations-${profile.id}-${effectiveId ?? "none"}`}
              availableApplications={current.applications}
              profileId={profile.id}
              applicationId={effectiveId}
              universityName={selectedApplication?.universityName ?? null}
            />
          )}
          {/* Priority 5.2 — the first email to a supervisor, built from the
              paper the student actually read and graded 0–100 on the things that
              decide whether it gets an answer. */}
          {essayTool === "outreach" && (
            <ProfessorOutreachStudio
              key={`outreach-${profile.id}-${effectiveId ?? "none"}`}
              profile={profile}
              defaultUniversityName={selectedApplication?.universityName ?? null}
            />
          )}
        </div>
      )}
      {active === "interviews" && <InterviewCenterPanel onNavigateTab={navigate} />}
    </HubPage>
  );
}

/* =========================================================================
 * AFTER ADMISSION → Offers & Decisions
 * ====================================================================== */
export function OffersHub({ profile, pane, setPane, navigate, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const { panes, visible, label } = usePanes("offers");
  const active = useActivePane(pane, visible, hidden);
  if (!profile) return <MissingProfile />;
  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introOffers")}
      panes={panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "info", text: t("afterAdmissionNote") }}
    >
      <OffersPanel profileId={profile.id} onNavigateTab={navigate} />
    </HubPage>
  );
}

/* =========================================================================
 * AFTER ADMISSION → Funding & Deposits
 * ====================================================================== */
export function PostAdmissionFundingHub({ profile, navigate, workspaceId }: HubProps) {
  const t = useTranslations("hubs");
  const { label } = usePanes("post-admission-funding");
  if (!profile) return <MissingProfile />;
  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introPostAdmissionFunding")}
      primaryLabel={t("primaryPostAdmissionFunding")}
      onPrimary={() => navigate("funding")}
      note={{ tone: "info", text: t("afterAdmissionNote") }}
    >
      <PostAdmissionOfferMatrix
        key={`post-admission-funding-${profile.id}-${workspaceId ?? "profile"}`}
        profileId={profile.id}
        onNavigateTab={navigate}
      />
      {workspaceId != null && (
        <FinancialPlanPanel
          key={`application-funding-${profile.id}-${workspaceId}`}
          profileId={profile.id}
          applicationId={workspaceId ?? null}
          onNavigateTab={navigate}
        />
      )}
    </HubPage>
  );
}

/* =========================================================================
 * AFTER ADMISSION → Visa & Departure
 * ====================================================================== */
export function VisaHub({ profile, pane, setPane, navigate, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const td = useTranslations("disclaimers");
  const { panes, visible, label } = usePanes("visa");
  const active = useActivePane(pane, visible, hidden);
  // The departure pane's two planners switch instead of stacking.
  const [departureView, setDepartureView] = useState<"pre" | "arrival">("pre");
  if (!profile) return <MissingProfile />;

  if (active === "speaking") return (
    <SpeakingPractice
      visa={<VisaSpeakingAssistant activeProfile={profile} />}
      onDocuments={visible.some(p => p.id === "visa") && !hidden.includes("visa") ? () => setPane("visa") : undefined}
    />
  );
  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introVisa")}
      panes={panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "warn", text: td("visa"), compact: true }}
    >
      {active === "visa" && (
        <VisaCenterPanel profileId={profile.id} onNavigateTab={navigate} hideApostille />
      )}
      {active === "apostille" && <ApostilleReadinessCard profileId={profile.id} />}
      {active === "departure" && (
        <div className="space-y-4">
          <SubPills wrap
            ariaLabel={label}
            value={departureView}
            onChange={(id) => setDepartureView(id as "pre" | "arrival")}
            options={[
              { id: "pre", label: t("pillPreDeparture") },
              { id: "arrival", label: t("pillArrivalPlan") },
            ]}
          />
          {departureView === "pre" ? (
            <DepartureChecklist activeProfile={profile} onNavigate={navigate} />
          ) : (
            /* After arrival: the 7/30/90-day and first-year plan (product
               journey §14.3-14.4). Lives here so "after the visa" is one
               place — never a second nav section. */
            <ArrivalPlanPanel profileId={profile.id} onNavigateTab={navigate} />
          )}
        </div>
      )}
    </HubPage>
  );
}

/* =========================================================================
 * HELP & LEARNING → Guidance
 * ====================================================================== */
export function GuidanceHub({ profile, pane, setPane, navigate, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const { panes, visible, label } = usePanes("guidance");
  const active = useActivePane(pane, visible, hidden);
  // AI chat vs the advisor, and booking vs browsing, switch instead of stacking.
  const [mentorTool, setMentorTool] = useState<"chat" | "advisor">("chat");
  const [consultTool, setConsultTool] = useState<"consulting" | "mentors">("consulting");
  if (!profile) return <MissingProfile />;

  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introGuidance")}
      panes={active === "faq" ? panes : panes.filter(p=>p.id !== "faq")}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "warn", text: t("aiDisclaimer"), compact: true }}
    >
      {active === "mentor" &&
        (hidden.includes("advisor") ? (
          <AiChatMentor activeProfile={profile} />
        ) : (
          <div className="space-y-4">
            <SubPills wrap
              ariaLabel={label}
              value={mentorTool}
              onChange={(id) => setMentorTool(id as "chat" | "advisor")}
              options={[
                { id: "chat", label: t("pillChat") },
                { id: "advisor", label: t("pillAdvisor") },
              ]}
            />
            {mentorTool === "chat" ? <AiChatMentor activeProfile={profile} /> : <AdmissionsAdvisor activeProfile={profile} />}
          </div>
        ))}
      {active === "consulting" &&
        (hidden.includes("mentors") ? (
          <ConsultingSection key={profile.id} activeProfile={profile} />
        ) : (
          <div className="space-y-4">
            <SubPills wrap
              ariaLabel={label}
              value={consultTool}
              onChange={(id) => setConsultTool(id as "consulting" | "mentors")}
              options={[
                { id: "consulting", label: t("pillConsulting") },
                { id: "mentors", label: t("pillMentors") },
              ]}
            />
            {consultTool === "consulting" ? (
              <ConsultingSection key={profile.id} activeProfile={profile} />
            ) : (
              <MentorMarketplace key={profile.id} activeProfile={profile} />
            )}
          </div>
        ))}
      {active === "faq" && <FaqSection />}
    </HubPage>
  );
}

/* =========================================================================
 * HELP & LEARNING → Community & Learning
 * ====================================================================== */
export function CommunityHub({ profile, pane, setPane, hidden }: HubProps) {
  const t = useTranslations("hubs");
  const td = useTranslations("disclaimers");
  const locale = useLocale();
  const { panes, visible, label } = usePanes("community");
  const storyAvailable = !hidden.includes("stories") && !hidden.includes("profile");
  const requested = useActivePane(pane, visible, hidden);
  const active = storyAvailable && pane === "stories" ? "stories" : requested;
  const [courseTool, setCourseTool] = useState<"courses" | "providers">("courses");
  if (!profile) return <MissingProfile />;

  return (
    <HubPage
      compactHeader
      title={label}
      intro={t("introCommunity")}
      panes={storyAvailable ? [...panes,{id:"stories",label:compactText(locale,"Talabalar tajribasi","Student stories","Истории студентов")}] : panes}
      activePane={active || undefined}
      onPaneChange={setPane}
      hiddenPanes={hidden}
      note={{ tone: "info", text: td("community") }}
    >
      {active === "stories" && <SuccessStories key={profile.id} activeProfile={profile} />}
      {active === "forum" && <ForumSection activeProfile={profile} isModerator={profile.isAdmin ?? false} />}
      {active === "courses" && (
        <div className="space-y-4">
          <SubPills wrap
            ariaLabel={label}
            value={courseTool}
            onChange={(id) => setCourseTool(id as "courses" | "providers")}
            options={[
              { id: "courses", label: t("pillCourses") },
              { id: "providers", label: t("pillProviders") },
            ]}
          />
          {courseTool === "courses" ? (
            <CoursesSection activeProfile={profile} />
          ) : (
            <LearningProvidersPanel key={`lp-${profile.id}`} profileId={profile.id} />
          )}
        </div>
      )}
    </HubPage>
  );
}

export { HubEmpty, usePaneSelection };
