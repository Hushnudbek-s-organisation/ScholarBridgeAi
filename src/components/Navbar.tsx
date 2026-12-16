"use client";

import dynamic from "next/dynamic";
import { useShellNavigation } from "@/lib/navigationLayout";
import {studentTools} from "@/lib/studentTools";
import {Guidance} from "./tools/Guidance";
import {tools, local, toolDestination} from "@/lib/toolIndex";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AnimatePresence, m as Motion } from "framer-motion";
import {
  Activity,
  Award,
  Bot,
  CheckSquare,
  GraduationCap,
  ChevronDown,
  Crown,
  FolderOpen,
  Gift,
  HandCoins,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MessagesSquare,
  Network,
  Pencil,
  Plane,
  Plus,
  Route,
  Search,
  Settings,
  PanelBottom,
  PanelLeft,
  ShieldCheck,
  Target,
  Trophy,
  Users,
  X,
  Archive,
  ArrowLeftRight,
  Briefcase,
  CalendarClock,
  Calculator,
  ClipboardCheck,
  FileText,
  Ellipsis,
  Headset,
  Home,
  Mic,
  PiggyBank,
  Rocket,
  Sparkles,
  Video,
  Globe2,
  Compass,
  Plug,
  Mail,
  PanelsTopLeft,
} from "lucide-react";
import { BrandingImage } from "./BrandingImage";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { NotificationBell } from "./NotificationBell";
import { SchollyStreakChip } from "./SchollyStreakChip";
import { ThemeSwitch, ThemeToggle } from "./ThemeToggle";
import { CommandPalette, type PaletteItem } from "./CommandPalette";
import {
  DEFAULT_HIDDEN_NAV_ITEMS,
  NAV_GROUP_I18N,
  NAV_GROUPS,
  NAV_SECTIONS,
  NAV_UTILITY_SECTIONS,
  groupOfSection,
  isNewBadgeActive,
  parseHiddenNav,
  visiblePanes,
  type NavGroupId,
} from "@/lib/navSections";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { loadBootConfig } from "@/lib/bootConfig";
import { Button } from "@/components/ui/Button";
import { GroupedDock } from "./GroupedDock";
import { setGuidedJourneyHidden, useGuidedJourneyHidden } from "@/lib/guided-journey-visibility";
import { SchollyCompanion } from "./SchollyCompanion";

export interface StudentProfile {
  applicantContext?:import("@/lib/applicantContext").ApplicantContext|null;
  id: number;
  name: string;
  email: string;
  /**
   * NULL = the student has not entered this yet. These columns are nullable on
   * purpose: the UI must be able to say "not provided" instead of printing a
   * default that was never the student's answer.
   */
  degreeLevel: string | null;
  targetMajor: string | null;
  studyInterests?: string | null;
  gpa: number | null;
  gpaScale: number | null;
  ieltsScore?: number | null;
  toeflScore?: number | null;
  satScore?: number | null;
  greScore?: number | null;
  budgetAnnualUsd: number | null;
  preferredCountries: string | null;
  needScholarship: boolean;
  extracurriculars?: string | null;
  workExperienceYears?: number | null;
  researchPublications?: number | null;
  preferredLocale?: string;
  isAdmin?: boolean;
  // Referral system v2
  referralCode?: string | null;
  referredBy?: number | null;
  referralPoints?: number | null;
  isPremium?: boolean | null;
  premiumUntil?: string | null;
  referralRewarded?: boolean | null;
  // Onboarding wizard
  onboardingStep?: number | null;
  onboardingCompleted?: boolean | null;
  // Complete profile (Academic / Personal / Financial / Activities / Goals)
  actScore?: number | null;
  duolingoScore?: number | null;
  apCourses?: string | null;
  ibCourses?: string | null;
  aLevelSubjects?: string | null;
  courseworkNotes?: string | null;
  country?: string | null;
  age?: number | null;
  graduationYear?: number | null;
  familyIncomeUsd?: number | null;
  needsFinancialAid?: boolean | null;
  requiresFullScholarship?: boolean | null;
  leadership?: string | null;
  volunteering?: string | null;
  sports?: string | null;
  clubs?: string | null;
  researchExperience?: string | null;
  projects?: string | null;
  olympiads?: string | null;
  awards?: string | null;
  competitions?: string | null;
  certificates?: string | null;
  targetUniversities?: string | null;
  careerGoal?: string | null;
  dataShareConsent?: boolean | null;
}

interface NavbarProps {
  activeTab: string;
  activePane?: string | null;
  setActiveTab: (tab: string) => void;
  activeProfile: StudentProfile | null;
  activeProfileId?: number | null;
  loadSchollyModel?: boolean;
  onSchollySave?: import("./SchollyChoices").SchollySave;
  onOpenProfileModal: (isNew?: boolean) => void;
  onSwitchProfile?: () => void;
  onStartOnboarding?: () => void;
  onLogout?: () => void;
  onLocaleChange?: (locale: string) => void;
  /**
   * The navigation configuration the shell already fetched.
   *
   * Passing it in removes a SECOND `/api/config/nav` round trip on every page
   * load (the shell needs the same list to hide whole sections). When the
   * prop is absent the navbar fetches it itself, exactly as before.
   */
  hiddenNav?: string[];
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: NavGroupId;
  premium?: boolean;
  isNew?: boolean;
  /** Palette-only rows (panes) never render in the sidebar. */
  pane?: boolean;
  hint?: string;
}

/** Icon per destination id (labels come from i18n, groups from navSections). */
const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  universities: Search,
  scholarships: Award,
  "study-plan": Route,
  tasks: ListChecks,
  profile: Target,
  funding: PiggyBank,
  applications: CheckSquare,
  materials: FolderOpen,
  offers: Trophy,
  "post-admission-funding": HandCoins,
  visa: Plane,
  guidance: Bot,
  community: MessagesSquare,
  // utility / account
  payments: Crown,
  notifications: Settings,
  rewards: Gift,
  "study-map": Network,
  parent: Home,
  admin: ShieldCheck,
  // pane icons (command palette)
  careers: Briefcase,
  matches: Sparkles,
  outlook: Compass,
  countries: Globe2,
  browse: Award,
  recommended: Rocket,
  opportunities: Compass,
  plan: Route,
  tests: ClipboardCheck,
  tools: Calculator,
  deadlines: CalendarClock,
  readiness: Activity,
  goals: Target,
  activities: Users,
  stories: Trophy,
  similar: Users,
  tracker: CheckSquare,
  workspace: PanelsTopLeft,
  requirements: ListChecks,
  documents: Archive,
  essays: FileText,
  interviews: MessagesSquare,
  departure: Plane,
  mentor: Bot,
  consulting: Headset,
  faq: Search,
  forum: MessagesSquare,
  courses: Video,
  learning: Plug,
  recommendations: Mail,
  sop: FileText,
  vault: Archive,
  chat: Sparkles,
  visaPane: Mic,
};

/** i18n key per destination label (source of truth for the wording). */
const LABEL_KEYS: Record<string, string> = {
  dashboard: "dashboard",
  universities: "universities",
  scholarships: "scholarships",
  "study-plan": "studyPlan",
  tasks: "tasks",
  profile: "profileGoals",
  funding: "fundingPlan",
  applications: "myApplications",
  materials: "materials",
  offers: "offers",
  "post-admission-funding": "postAdmissionFunding",
  visa: "visaDeparture",
  guidance: "guidance",
  community: "community",
  payments: "payments",
  notifications: "notifications",
  rewards: "rewards",
  parent: "parent",
  admin: "adminPanel",
};

/** Translation keys for visible search hints; never render source metadata as UI copy. */
const NAV_HINT_KEYS: Record<string, string> = {
  dashboard: "dashboard",
  universities: "universities",
  scholarships: "scholarships",
  "study-plan": "sectionStudyPlan",
  tasks: "tasks",
  profile: "profile",
  funding: "sectionFunding",
  applications: "applications",
  materials: "sectionMaterials",
  offers: "sectionOffers",
  "post-admission-funding": "sectionPostAdmissionFunding",
  visa: "visa",
  guidance: "advisor",
  community: "forum",
  payments: "payments",
  notifications: "notifications",
  rewards: "rewards",
  parent: "parent",
  admin: "admin",
};

/** Legacy names a student may still type ("Answer Vault", "My Chances"…). */
const PANE_KEYWORDS: Record<string, string> = {
  "universities/search":"courses credits compare curriculum campus dormitories libraries programme notes fanlar kreditlar taqqoslash kampus yotoqxona kutubxona qaydlar сравнение курсы кампус общежитие заметки",
  "visa/speaking":"Speaking analysis pronunciation interview IELTS roleplay persona talaffuz suhbat ovoz произношение разговор",
  "universities/careers": "Career & Major Explorer careers majors jobs",
  "universities/matches": "Program Recommender program match recommendations",
  "universities/outlook": "My Assessments programme assessment chancing admission outlook fit probability",
  "universities/countries": "Country Compare compare countries",
  "scholarships/browse": "Scholarship Hub scholarships browse saved",
  "scholarships/recommended": "Scholarship Autopilot autopilot matched queue",
  "scholarships/opportunities": "Opportunities feed competitions summer schools",
  "study-plan/plan": "My Study Plan phases plan",
  "study-plan/tests": "Test Planner IELTS TOEFL SAT ACT GRE TOPIK Duolingo mock exam exams test prep sinov imtihonlari testlar пробные экзамены Scholly Tutor progress analysis mistakes readiness xatolar tahlil ballar ошибки анализ",
  "study-plan/tools": "Cost calculator planning scholarship portfolio CV comparison",
  "tasks/tasks": "Tasks & Roadmap task roadmap todo",
  "tasks/deadlines": "Deadlines deadline center calendar",
  "profile/readiness": "Profile Strength readiness audit improve",
  "profile/goals": "Goal Planner goals",
  "profile/activities": "My Activities extracurricular activities portfolio projects certificates olympiad volunteer loyihalar sertifikat olimpiada volontyor портфолио",
  "profile/stories": "Admission Stories stories admitted students",
  "profile/similar": "Students Like Me similar profiles",
  "applications/tracker": "Applications tracker status Kanban arizalar doskasi board доска",
  "applications/workspace": "Application Workspace workspace per university",
  "materials/requirements": "Application Requirements requirements checklist",
  "materials/documents": "Documents Answer Vault document vault reusable answers hujjatlar ответ",
  "materials/essays": "AI SOP & Essays Recommendation Manager essays SOP recommendation letters versions focus drafts originality esse insho misollar qoralama черновики",
  "materials/interviews": "Interview Center interview practice job internship grant scholarship suhbat intervyu ish amaliyot собеседование",
  "visa/visa": "Visa Center visa speaking case appointment",
  "visa/departure": "Departure Planner checklist flight housing packing",
  "guidance/mentor": "AI Mentor AI Advisor chat admissions advisor",
  "guidance/consulting": "Consulting mentors book a consultant",
  "guidance/faq": "FAQ frequently asked questions help",
  "community/forum": "Community Forum forum discussions",
  "community/courses": "Courses video lessons certificates learning",
};

const LAYOUT_SPRING = { type: "spring" as const, stiffness: 420, damping: 34 };

const GROUP_ICONS_LUCIDE: Record<NavGroupId, React.ComponentType<{ className?: string }>> = {
  home: Home,
  explore: Compass,
  plan: Route,
  applications: FileText,
  after: GraduationCap,
  help: Ellipsis,
};

const ExtraPanel = dynamic(() => import("./journey/ExtraPanel"));

export function Navbar({
  activeTab,
  activePane,
  setActiveTab,
  activeProfile,
  activeProfileId,
  loadSchollyModel,
  onSchollySave,
  onOpenProfileModal,
  onSwitchProfile,
  onStartOnboarding,
  onLogout,
  onLocaleChange,
  hiddenNav,
}: NavbarProps) {
  const locale = useLocale();
  const {layout, pinned, choose, wide} = useShellNavigation(activeProfileId);
  const [extra, setExtra] = useState<{owner:number; id:string} | null>(null);
  const moreLabel = local(locale, "Qo‘shimcha", "More", "Ещё");
  const quizText = useTranslations("schollyQuiz");
  useEffect(() => {
    function startQuiz(event: Event) {
      if (activeProfileId && (event as CustomEvent).detail === activeProfileId) {
        setExtra({owner:activeProfileId, id:"extra:quiz"});
      }
    }
    window.addEventListener("sb:daily-quiz", startQuiz);
    return () => window.removeEventListener("sb:daily-quiz", startQuiz);
  }, [activeProfileId]);
  const t = useTranslations("nav");
  const tm = useTranslations("meta");
  const journey = useTranslations("guidedJourney");
  const journeyHidden = useGuidedJourneyHidden();
  const th = useTranslations("navHints");
  const tp = useTranslations("navPanes");

  // Admin → Navigation: ids hidden for EVERYONE (admin included). Hiding a
  // destination removes it from the sidebar; hiding a pane removes that tab.
  // When the shell already fetched the configuration it hands it over, so the
  // navbar does not ask the server for the same list a second time.
  const [hiddenItems, setHiddenItems] = useState<string[]>([...DEFAULT_HIDDEN_NAV_ITEMS]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKey, setSearchKey] = useState(0);
  // Groups start collapsed and the group holding the active destination opens
  // itself, so the sidebar always shows where the student is without a wall of
  // links. Collapsing another group is remembered for the session.
  const speakingActive = activeTab === "visa" && activePane === "speaking";
  const activeGroup = speakingActive ? "plan" : activeTab === "rewards" ? "help" : activeTab === "study-map" ? "plan" : groupOfSection(activeTab);
  // Default: Home, Explore, My Plan and Applications are open — the core journey
  // a new student needs. Only After and Help start collapsed to avoid a wall.
  const DEFAULT_EXPANDED = new Set<NavGroupId>(["home", "explore"]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    () => Object.fromEntries(NAV_GROUPS.map((group) => [group, !(DEFAULT_EXPANDED.has(group as NavGroupId) || group === activeGroup)]))
  );

  useEffect(() => {
    if (!activeGroup) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening the group that contains the page the student just opened is the point of this hook
    setCollapsedGroups((prev) => (prev[activeGroup] ? { ...prev, [activeGroup]: false } : prev));
  }, [activeGroup]);

  useEffect(() => {
    let alive = true;
    const loadHidden = async () => {
      try {
        // Shared boot payload: one request for branding + nav + guide.
        const config = await loadBootConfig();
        if (alive) {
          // Re-normalize on the client too: legacy configs can otherwise hide
          // a locked destination and the Edit Profile link would bounce back to
          // the dashboard when its target pane is opened.
          setHiddenItems(parseHiddenNav(JSON.stringify(config.nav)));
        }
      } catch {
        // offline / API down — keep the defaults, the sidebar still works.
      }
    };
    // The shell usually provides the configuration already (it needs the same
    // list to hide whole sections) — do not ask the server for it twice.
    if (!hiddenNav) void loadHidden();
    // Fired by Admin → Navigation after a save — updates the open sidebar live.
    const onUpdate = () => void loadHidden();
    window.addEventListener("scholarbridge:nav-updated", onUpdate);
    return () => {
      alive = false;
      window.removeEventListener("scholarbridge:nav-updated", onUpdate);
    };
  }, [hiddenNav]);

  // The shell's configuration arrives asynchronously: adopt it as soon as it
  // lands, so the sidebar never shows a destination the admin has hidden.
  // Adjusted during render (React's documented "derive state from a prop"
  // pattern) rather than in an effect, which would cost an extra render pass.
  const [prevHiddenNav, setPrevHiddenNav] = useState<string[] | undefined>(undefined);
  if (hiddenNav !== prevHiddenNav) {
    setPrevHiddenNav(hiddenNav);
    if (hiddenNav) {
      setHiddenItems(parseHiddenNav(JSON.stringify(hiddenNav)));
    }
  }

  // If the admin hides the destination the user is currently on, land them back
  // on the dashboard instead of leaving a nav-less page.
  useEffect(() => {
    if (activeTab !== "dashboard" && activeTab !== "admin" && hiddenItems.includes(activeTab)) {
      setActiveTab("dashboard");
    }
  }, [hiddenItems, activeTab, setActiveTab]);

  const openSearch = useCallback(() => {
    setDrawerOpen(false);
    setSearchKey((k) => k + 1);
    setSearchOpen(true);
  }, [setDrawerOpen, setSearchKey, setSearchOpen]);

  // Ctrl/⌘ + K opens the section finder from anywhere; Esc closes the drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearch();
      } else if (e.key === "Escape") {
        setDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openSearch]);

  // Lock page scroll behind the open drawer (phones/tablets) and move focus
  // into it, so a keyboard or screen-reader user is never left behind the
  // overlay. Focus returns to the trigger when the drawer closes.
  const drawerRef = useRef<HTMLElement | null>(null);
  const drawerTriggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    drawerTriggerRef.current = previous;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const node = drawerRef.current;
    const focusables = () =>
      [...(node?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter(
        (el) => !el.hasAttribute("disabled") && el.offsetParent !== null
      );
    window.setTimeout(() => focusables()[0]?.focus(), 20);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const list = focusables();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
      drawerTriggerRef.current?.focus?.();
    };
  }, [drawerOpen]);

  const isAdmin = !!activeProfile?.isAdmin;

  const labelFor = useCallback(
    (id: string): string => {
      const key = LABEL_KEYS[id];
      if (key) return t(key);
      const utility = NAV_UTILITY_SECTIONS.find((u) => u.id === id);
      if (utility) return t(id === "admin" ? "adminPanel" : id);
      return id;
    },
    [t]
  );

  const hintFor = useCallback(
    (id: string): string | undefined => {
      if (id === "study-map") return NAV_UTILITY_SECTIONS.find(u => u.id === id)?.description;
      const hintKey = NAV_HINT_KEYS[id];
      return hintKey && th.has?.(hintKey) ? th(hintKey as never) : undefined;
    },
    [th]
  );

  const visibleDestinations = useMemo(
    () =>
      NAV_SECTIONS.filter((s) => !hiddenItems.includes(s.id)).map((s) => ({
        id: s.id,
        label: labelFor(s.id),
        icon: ICONS[s.id] ?? Sparkles,
        group: s.group,
        premium: !!s.premium,
        isNew: !!s.isNew && isNewBadgeActive(),
      })) as NavItem[],
    [hiddenItems, labelFor]
  );

  const utilityItems = useMemo(() => {
    const list: NavItem[] = NAV_UTILITY_SECTIONS.filter((u) => !hiddenItems.includes(u.id) && (!u.adminOnly || isAdmin)).map((u) => ({
      id: u.id,
      label: labelFor(u.id),
      icon: ICONS[u.id] ?? Sparkles,
      group: "home" as NavGroupId, // never grouped in the sidebar; kept for the palette
      premium: !!u.premium,
      isNew: !!u.isNew && isNewBadgeActive(),
      hint: hintFor(u.id),
    }));
    return list;
  }, [hiddenItems, isAdmin, labelFor, hintFor]);

  const extras = useMemo<NavItem[]>(() => !activeProfile?.onboardingCompleted ? [] : [
    {id:"extra:quiz", label:quizText("title"), icon:ClipboardCheck, group:"help", hint:"mini quiz game mini o‘yin viktorina викторина мини игра"},
    {id:"extra:ranking", label:local(locale,"Hududiy reyting","Regional ranking","Региональный рейтинг"), icon:Trophy, group:"help", hint:"reyting leaderboard рейтинг weekly haftalik"},
    {id:"extra:friends", label:local(locale,"Do‘st bilan mashq","Friend streak","Серия с другом"), icon:Users, group:"help", hint:"friends do‘stlar do'st hamkor друзья"},
  ], [locale, quizText, activeProfile?.onboardingCompleted]);
  const openExtra = activeProfileId && extra?.owner === activeProfileId ? extras.find(item=>item.id===extra.id) : undefined;
  const accountItems = utilityItems.filter(item => item.id !== "study-map" && item.id !== "rewards");
  const groups = NAV_GROUPS.map(g => {
    const items = visibleDestinations.filter(item => item.group === g);
    if (g === "plan" && !hiddenItems.includes("visa") && visiblePanes("visa", hiddenItems).some(p => p.id === "speaking")) {
      items.push({ id: "visa/speaking", label: "Speaking", icon: Mic, group: g });
    }
    if (g === "plan") items.push(...utilityItems.filter(item => item.id === "study-map"));
    if (g === "help") items.push(...extras, ...utilityItems.filter(item => item.id === "rewards"));
    return {g, items, label:g==="help" ? moreLabel : t(NAV_GROUP_I18N[g])};
  }).filter(group => group.items.length > 0);

  /* Populated on demand — panes are searchable so "Answer Vault" still lands
     on Application Materials → Documents & saved answers. */
  const paneItems: PaletteItem[] = useMemo(() => {
    const out: PaletteItem[] = [];
    for (const section of NAV_SECTIONS) {
      if (hiddenItems.includes(section.id)) continue;
      for (const pane of visiblePanes(section.id, hiddenItems)) {
        out.push({
          id: `${section.id}/${pane.id}`,
          label: `${labelFor(section.id)} → ${tp(pane.id as never)}`,
          searchTerms: `${pane.description} ${PANE_KEYWORDS[`${section.id}/${pane.id}`] ?? ""}`.trim(),
          group: t(NAV_GROUP_I18N[section.group]),
          icon: ICONS[pane.id] ?? Sparkles,
          premium: !!pane.premium,
        });
        for(const [key,route,uz,en,ru,terms] of tools) if(route===section.id+"/"+pane.id)out.push({id:"tool:"+key,label:local(locale,uz,en,ru),searchTerms:[terms,uz,en,ru].join(" "),group:labelFor(section.id),icon:Sparkles});
      }
    }
    return out;
  }, [hiddenItems, labelFor, tp, t,locale]);

  const paletteItems: PaletteItem[] = useMemo(
    () => [
      ...visibleDestinations.map((i) => ({
        id: i.id,
        label: i.label,
        hint: hintFor(i.id),
        group: t(NAV_GROUP_I18N[i.group]),
        icon: i.icon,
        isNew: i.isNew,
        premium: i.premium,
      })),
      ...extras.map(i => ({id:i.id,label:i.label,searchTerms:i.hint,group:local(locale, "Qo‘shimcha","More","Ещё"),icon:i.icon})),
      ...paneItems,
      ...(activeProfile?.onboardingCompleted?studentTools.map(([id,u,e,r,terms])=>({id:"guide:"+id,label:local(locale,u,e,r),searchTerms:[u,e,r,terms].join(" "),group:"Scholly",icon:Activity})):[]),
      ...utilityItems.map((i) => ({ id: i.id, label: i.label, hint: i.hint, searchTerms: i.id === "notifications" ? "settings sozlamalar настройки sidebar yon menyu pastki panel bottom bar taskbar боковое меню Telegram Scholly language til mavzu theme sessiyalar устройства alerts" : undefined, icon: i.icon, isNew: i.isNew, premium: i.premium })),
    ],
    [extras, visibleDestinations, paneItems, utilityItems, hintFor, t,activeProfile?.onboardingCompleted,locale]
  );

  const guideTopics = useMemo(() => paletteItems.filter(item => !item.premium).map(item => ({
    id: item.id,
    title: item.label,
    hint: item.hint ?? item.searchTerms?.split("  ")[0],
    keywords: item.searchTerms ?? "",
  })), [paletteItems]);

  const go = useCallback(
    (id: string) => {
      setDrawerOpen(false);
      if(id.startsWith("extra:") && activeProfileId) {
        setExtra({owner:activeProfileId,id});
        return;
      }
      if(id.startsWith("guide:")){window.dispatchEvent(new CustomEvent("sb-student",{detail:id.slice(6)}));return}
      setActiveTab(toolDestination(id));
      // New destination → start at the top (especially on phones).
      try {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }
    },
    [setActiveTab, activeProfileId]
  );

  const initials = (activeProfile?.name || "?")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const isDestinationActive = (id: string) => speakingActive ? id === "visa/speaking" : activeTab === id;

  // ---- One nav row (sidebar + drawer) -------------------------------------
  const renderItem = (item: NavItem, layoutId: string) => {
    const Icon = item.icon;
    const isActive = isDestinationActive(item.id);
    const isAdminTab = item.id === "admin";
    const activeBg = item.premium
      ? "bg-gradient-to-r from-amber-400 to-yellow-500"
      : isAdminTab
      ? "bg-slate-900"
      : "bg-indigo-600";
    const stateCls = isActive
      ? item.premium
        ? "text-slate-900 font-bold sb-ink-on-warm"
        : "text-white font-semibold"
      : item.premium
      ? "text-amber-700 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-300 dark:hover:bg-amber-500/10"
      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white";
    return (
      <Button variant="unstyled"
        key={item.id}
        data-sb-destination={item.id}
        onClick={() => go(item.id)}
        aria-current={isActive ? "page" : undefined}
        className={`relative flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-control px-3 py-2 text-left text-sm font-medium transition-colors duration-150 ${stateCls}`}
      >
        {isActive && (
          <Motion.span layoutId={layoutId} className={`absolute inset-0 rounded-control shadow-xs ${activeBg}`} transition={LAYOUT_SPRING} />
        )}
        <Icon className={`relative h-4 w-4 shrink-0 ${isActive ? "" : item.premium ? "text-amber-600 dark:text-amber-400" : "text-slate-500 dark:text-slate-400"}`} />
        <span className="relative min-w-0 flex-1 break-words whitespace-normal">{item.label}</span>
        {item.premium && (
          <span className={`relative rounded-full px-1.5 py-0.5 text-xs font-bold uppercase tracking-wide ${isActive ? "bg-white/20 text-white ring-1 ring-white/30" : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200"}`}>
            {t("proBadge")}
          </span>
        )}
      </Button>
    );
  };

  /**
   * A group heading with its destinations underneath. Home is the one group
   * that is a single direct link (Dashboard) — the spec asks for it to stay a
   * plain row, not a disclosure.
   */
  const renderGroup = (g: NavGroupId, items: NavItem[], layoutId: string) => {
    if (g === "home") {
      return (
        <div key={g} className="space-y-0.5">
          {items.map((item) => renderItem(item, layoutId))}
        </div>
      );
    }
    const open = !collapsedGroups[g];
    return (
      <div key={g}>
        <Button variant="unstyled"
          type="button"
          onClick={() => setCollapsedGroups((prev) => ({ ...prev, [g]: !prev[g] }))}
          aria-expanded={open}
          data-sb-group={g}
          className="mb-1 flex min-h-11 w-full items-center gap-1.5 rounded-control px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wider text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          {(() => { const GIcon = GROUP_ICONS_LUCIDE[g]; return <GIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />; })()}
          {g === "help" ? moreLabel : t(NAV_GROUP_I18N[g])}
          {!open && items.length > 0 && (
            // The badge is a visual hint; the accessible name of the group
            // button stays just the group name ("Explore"), so a screen reader
            // does not announce a bare number before the collapsed state.
            <span aria-hidden="true" className="ml-auto rounded-full bg-slate-100 px-1.5 py-0.5 text-xs font-semibold leading-none text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              {items.length}
            </span>
          )}
          <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </Button>
        {open && <div className="space-y-0.5">{items.map((item) => renderItem(item, layoutId))}</div>}
      </div>
    );
  };

  const renderGroups = (layoutId: string) => (
    <div className="space-y-3">
      {groups.map(({ g, items }) => renderGroup(g, items, layoutId))}
    </div>
  );

  const renderUtility = (layoutId: string, items = accountItems) => items.length > 0 && (
    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
      <p className="mb-1 px-3 text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t("accountCluster")}</p>
      <div className="space-y-0.5">{items.map((item) => renderItem(item, `${layoutId}-utility`))}</div>
    </div>
  );

  const Logo = (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="sb-logo-well h-9 w-9 shrink-0 overflow-hidden rounded-surface border border-slate-200 bg-white shadow-md shadow-indigo-200 dark:shadow-black/40">
        <BrandingImage alt={t("logoAlt")} className="h-9 w-9 object-cover" />
      </div>
      <div className="min-w-0">
        <span className="block break-words text-lg font-bold tracking-tight text-slate-900 dark:text-white">{tm("appName")}</span>
        <p className="break-words text-sm text-slate-500 dark:text-slate-400">{tm("tagline")}</p>
      </div>
    </div>
  );

  const SearchButton = (
    <Button variant="unstyled"
      onClick={openSearch}
      className="flex min-h-11 w-full items-center gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-500 transition-colors hover:border-indigo-200 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      <Search className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 break-words">{t("searchButton")}</span>
      <kbd className="hidden rounded-control border border-slate-200 bg-white px-1.5 py-0.5 font-sans text-xs text-slate-500 dark:border-slate-600 dark:bg-slate-900 xl:inline">Ctrl K</kbd>
    </Button>
  );

  const renderProfileCard = () => (
    <div className="rounded-surface border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1 break-words text-sm font-bold text-slate-900 dark:text-white">
            <span className="min-w-0 break-words">{activeProfile?.name || t("noProfile")}</span>
            {isAdmin && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-300" />}
          </p>
          <p className="break-all text-sm text-slate-500 dark:text-slate-400">
            {activeProfile?.email && !isTelegramPlaceholderEmail(activeProfile.email) ? activeProfile.email : activeProfile?.email ? "Telegram" : t("studentProfile")}
          </p>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <Button variant="unstyled"
          onClick={() => {
            setDrawerOpen(false);
            onOpenProfileModal(false);
          }}
          className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border border-indigo-200 bg-indigo-50 px-0.5 py-1.5 text-xs font-bold leading-tight tracking-tight text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300"
          title={t("editProfile")}
        >
          <Pencil className="h-3.5 w-3.5" /> <span className="max-w-full break-words whitespace-normal">{t("edit")}</span>
        </Button>
        {onSwitchProfile && (
          <Button variant="unstyled"
            onClick={() => {
              setDrawerOpen(false);
              onSwitchProfile();
            }}
            className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border border-slate-200 bg-white px-0.5 py-1.5 text-xs font-bold leading-tight tracking-tight text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            title={t("switchAccountTitle")}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> <span className="max-w-full break-words whitespace-normal">{activeProfile ? t("switch") : t("signIn")}</span>
          </Button>
        )}
        <Button variant="unstyled"
          onClick={() => {
            setDrawerOpen(false);
            (onStartOnboarding ?? (() => onOpenProfileModal(true)))();
          }}
          className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control border border-slate-200 bg-white px-0.5 py-1.5 text-xs font-bold leading-tight tracking-tight text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
          title={t("addNewTitle")}
        >
          <Plus className="h-3.5 w-3.5" /> <span className="max-w-full break-words whitespace-normal">{t("addShort")}</span>
        </Button>
      </div>
    </div>
  );

  const SettingsRow = (
    <div className="space-y-2">
      {journeyHidden && <Button variant="outline" className="w-full" onClick={() => setGuidedJourneyHidden(false)}>{journey("restore")}</Button>}
      <div className="flex items-center justify-between gap-2">
        <LanguageSwitcher onLocaleChange={onLocaleChange} compact />
        <ThemeToggle />
        {onLogout && (
          <Button variant="unstyled"
            onClick={onLogout}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
            title={t("logout")}
            aria-label={t("logout")}
          >
            <LogOut className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );


  const sideLabel = local(locale, "Yon menyuga o‘tish", "Switch to sidebar", "Открыть боковое меню");
  const dockLabel = local(locale, "Dock’ga qaytish", "Switch back to the Dock", "Вернуть нижнюю панель");
  const searchLabel = local(locale, "Universitet, dastur, grant yoki bo‘lim qidiring", "Search universities, programs, grants or sections", "Поиск вузов, программ, стипендий и разделов");
  const heading = activeTab === "dashboard" ? "ScholarBridgeAI" : speakingActive ? "Speaking" : labelFor(activeTab);
  const showSidebar = () => {
    choose("sidebar");
    if (!wide || !activeProfileId) setDrawerOpen(true);
    else document.querySelector<HTMLElement>(".sb-shell-menu")?.focus({ preventScroll: true });
  };
  const showDock = () => {
    setDrawerOpen(false);
    choose("bottom");
    document.querySelector<HTMLElement>(".sb-shell-menu")?.focus({ preventScroll: true });
  };
  const backToDock = (
    <Button variant="unstyled" className="sb-return-dock" onClick={showDock}>
      <PanelBottom size={19} aria-hidden /> {dockLabel}
    </Button>
  );

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        {t("skipToContent")}
      </a>

      <header data-sb-shell-header className="sticky top-0 z-40 w-full border-b border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="sb-shell-bar">
          <Button variant="unstyled" onClick={pinned ? showDock : showSidebar}
            className="sb-shell-menu sb-shell-icon"
            aria-label={pinned ? dockLabel : wide ? sideLabel : t("openMenu")}
            title={pinned ? dockLabel : sideLabel}
            aria-expanded={wide ? pinned : drawerOpen}
            aria-haspopup={wide ? undefined : "dialog"}>
            <Menu size={20} aria-hidden />
          </Button>
          <Button variant="unstyled" className="sb-shell-brand" onClick={() => go("dashboard")} aria-label={labelFor("dashboard")}>
            <span className="sb-logo-well h-8 w-8 shrink-0 overflow-hidden rounded-control border border-slate-200 bg-white shadow-sm">
              <BrandingImage alt={t("logoAlt")} className="h-8 w-8 object-cover" />
            </span>
            <span className="sb-shell-title">{heading}</span>
          </Button>
          <Button variant="unstyled" onClick={openSearch} data-scholly-help="searchSite"
            className="sb-global-search" aria-haspopup="dialog" aria-label={searchLabel}>
            <Search size={19} aria-hidden />
            <span>{searchLabel}</span><kbd>Ctrl K</kbd>
          </Button>
          <div className="sb-shell-actions">
            <div className="sb-home-language"><LanguageSwitcher onLocaleChange={onLocaleChange} compact /></div>
            {activeProfileId && <SchollyStreakChip key={activeProfileId} profileId={activeProfileId} />}
            <NotificationBell profileId={activeProfileId ?? null} />
            {activeTab !== "notifications" && <span className="sb-shell-theme hidden sm:inline-flex"><ThemeSwitch /></span>}
            {!hiddenItems.includes("notifications") && <Button variant="unstyled" className="sb-shell-settings sb-shell-icon" onClick={() => go("notifications")} aria-label={labelFor("notifications")}><Settings size={19} aria-hidden /></Button>}
            <Button variant="unstyled" className="sb-shell-avatar h-9 w-9 rounded-full bg-indigo-600 text-sm font-bold text-white" onClick={() => setDrawerOpen(true)} aria-label={t("dockAccount")} aria-expanded={drawerOpen} aria-haspopup="dialog">{initials}</Button>
          </div>
        </div>
      </header>

      {pinned && <aside className="sb-side-navigation fixed inset-y-0 left-0 z-30 flex flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 print:hidden" data-testid="side-navigation">
        <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3" aria-label={t("mainNav")}>
          {renderGroups("nav-active-side")}
          {renderUtility("nav-active-side",accountItems.filter(item=>item.id!=="notifications"))}
        </nav>
        {accountItems.some(item=>item.id==="notifications") && <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          {accountItems.filter(item=>item.id==="notifications").map(item=>renderItem(item,"side-settings"))}
        </div>}
        <div className="shrink-0 p-3 pt-1">{backToDock}</div>
      </aside>}

      {layout==="bottom" && <GroupedDock
        sidebarSwitch={<Button variant="unstyled" className="sb-dock-switch" onClick={showSidebar} title={sideLabel} aria-label={sideLabel}><PanelLeft size={20} aria-hidden /></Button>}
        dashboardShortLabel={t("tabHome")} dashboardLabel={labelFor("dashboard")} dashboardActive={activeTab === "dashboard"} onDashboard={() => go("dashboard")} moreLabel={t("tabMore")} onMore={() => setDrawerOpen(true)} groups={[
        ...groups.filter(({g})=>g!=="home").map(({g,items,label})=>{
          const Icon = GROUP_ICONS_LUCIDE[g];
          return {id:g,label,shortLabel:g==="help" ? moreLabel : t(`dockShort.${g}` as never),icon:<Icon aria-hidden className="h-5 w-5"/>,active:activeGroup===g,count:items.length,content:items.map(i=>renderItem(i,`dock-${g}`))};
        }),
        {id:"account",label:t("dockAccount"),shortLabel:t("dockShort.account"),icon:<Users aria-hidden className="h-5 w-5"/>,active:accountItems.some(i=>isDestinationActive(i.id)),count:accountItems.length,content:<div className="space-y-3">{accountItems.map(i=>renderItem(i,"dock-account"))}{renderProfileCard()}{SettingsRow}</div>}
      ]}/>}
      {openExtra && activeProfileId && <ExtraPanel key={activeProfileId} owner={activeProfileId} id={openExtra.id} title={openExtra.label} close={()=>setExtra(null)} />}

      {activeProfile?.id&&<Guidance key={activeProfile.id} routes={paneItems.map(p=>p.id)} owner={activeProfile.id} go={go}/>}
      <SchollyCompanion
        hasDock={layout === "bottom"}
        key={activeProfileId ?? activeProfile?.id ?? "guest"}
        loadModel={loadSchollyModel}
        onSaveChoice={onSchollySave}
        activeTab={activeTab}
        activePane={activePane}
        locale={locale}
        profileId={activeProfileId ?? activeProfile?.id ?? null}
        profileName={activeProfile?.name ?? ""}
        profileFacts={[activeProfile?.targetMajor ?? "", activeProfile?.degreeLevel ?? ""]}
        navigate={go}
        topics={guideTopics}
      />

      {/* ================= PHONE / TABLET: SLIDE-IN MENU ================= */}
      <AnimatePresence>
        {drawerOpen && (
          <Motion.div
            className="fixed inset-0 z-[60]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="absolute inset-0 sb-overlay-shade backdrop-blur-[2px]" onClick={() => setDrawerOpen(false)} />
            <Motion.aside
              ref={drawerRef}
              className={`absolute inset-y-0 flex w-[88vw] max-w-sm flex-col overflow-y-auto bg-white shadow-2xl dark:bg-slate-900 ${pinned ? "right-0" : "left-0"}`}
              initial={{ x: pinned ? "100%" : "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: pinned ? "100%" : "-100%" }}
              transition={{ type: "spring", stiffness: 380, damping: 38 }}
              role="dialog"
              aria-modal="true"
              aria-label={pinned ? t("dockAccount") : t("mainNav")}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                {Logo}
                <Button variant="unstyled"
                  onClick={() => setDrawerOpen(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label={t("close")}
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <div className="shrink-0 space-y-2.5 px-3 py-3">
                {renderProfileCard()}
                {!pinned && SearchButton}
              </div>
              {!pinned && <nav className="min-h-24 flex-1 overflow-y-auto overscroll-contain px-3 py-3" aria-label={t("mainNav")}>
                {renderGroups("nav-active-drawer")}
                {renderUtility("nav-active-drawer")}
              </nav>}
              {!pinned && layout === "sidebar" && <div className="shrink-0 px-3 pb-2">{backToDock}</div>}
              <div className="border-t border-slate-100 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-slate-800">{SettingsRow}</div>
            </Motion.aside>
          </Motion.div>
        )}
      </AnimatePresence>

      <CommandPalette
        key={searchKey}
        activeTab={activeTab}
        searchLabel={searchLabel}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        items={paletteItems}
        onSelect={go}
        profileId={activeProfileId}
      />
    </>
  );
}
