"use client";

import {rememberPlace,lastPlace} from "@/lib/returnPath";
import React, { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { loadUniversityExplorer, loadScholarshipHub, loadVisaSpeakingAssistant, loadPractice, loadCalendar, loadTasks } from "@/components/hubs/loadScreens";
import { useTranslations } from "next-intl";
import type { StudentProfile } from "@/components/Navbar";
import type { SavedUniversityItem, SavedScholarshipItem } from "@/components/ApplicationTracker";
import { PremiumGate } from "@/components/PremiumGate";
import { FlightLanding } from "@/components/landing/FlightLanding";
// The front-door dialog is small and latency-critical. A first lazy/Suspense
// mount delayed it even after prewarming; keep its code ready, but not mounted.
import { ProfilePicker } from "@/components/ProfilePicker";
import type { GoogleSignup } from "@/lib/google/config";
import { LocaleProvider, useLocaleContext } from "@/i18n/LocaleProvider";
import { defaultLocale, isLocale, type Locale } from "@/i18n/config";
import { englishMessages, loadShellMessages, withFeatureMessages, type Messages } from "@/i18n/messages";
import { getLocaleCookie } from "@/i18n/locale";
import { trackScreen } from "@/lib/tracker";
import { scheduleWhenIdle } from "@/lib/idle";
import { invalidateCatalogSwr } from "@/lib/clientCatalogSwr";
import { invalidateClientCache } from "@/lib/clientCache";
import { profileFromSessionEnvelope } from "@/lib/authenticatedProfile";
import {useResource,getJson} from "@/components/journey/useResource";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { dashboardUrl, datesUrl } from "@/lib/dashboardUrl";
import { loadBootConfig } from "@/lib/bootConfig";
import { announceSchollyPointsChanged } from "@/lib/scholly-points-client";
import { PageTransition } from "@/components/motion";
import {
  DEFAULT_HIDDEN_NAV_ITEMS,
  isProfileEditorTarget,
  parseHiddenNav,
  resolveNavTarget,
  visiblePanes,
} from "@/lib/navSections";
import { AppNote } from "@/components/AppNote";
import styles from "./HomeClient.module.css";
import { TelegramNudge } from "@/components/telegram/TelegramNudge";
import { PanelSkeleton } from "@/components/ui/PanelSkeleton";
import {
  SESSION_RESTORE_MAX_ATTEMPTS,
  sessionRestoreDelayMs,
  shouldRetrySessionRestore,
} from "@/lib/sessionRestore";
import { Button } from "@/components/ui/Button";
import { ChunkErrorBoundary } from "@/components/ChunkErrorBoundary";

/**
 * Every heavy screen is a separate chunk: the admin panel, the payments and
 * rewards areas, the Telegram settings, the session list and the thirteen
 * destination hubs. Opening the landing page therefore downloads the landing
 * page — not the visa studio's speech SDK.
 */
const panelLoading = () => <PanelSkeleton rows={4} />;
// Only authenticated accounts use these panels. Keep the sign-in dialog eager.
const StudentPath = dynamic(() => import("@/components/tools/StudentPath").then((m) => m.StudentPath));
const SettingsPanel = dynamic(() => import("@/components/SettingsPanel").then((m) => m.SettingsPanel), { loading: panelLoading });
const ProfileModal = dynamic(() => import("@/components/ProfileModal").then((m) => m.ProfileModal), { loading: panelLoading });
const loadOnboarding = () => import("@/components/OnboardingWizard");
const OnboardingWizard = dynamic(() => loadOnboarding().then((m) => m.OnboardingWizard), { loading: panelLoading });
const loadDashboard = () => import("@/components/journey/JourneyControlCenter").then((m) => m.JourneyControlCenter);
const JourneyControlCenter = dynamic(loadDashboard, { loading: panelLoading });
const DailyStreakCard = dynamic(() => import("@/components/DailyStreakCard").then(m => m.DailyStreakCard));
const PaymentsSection = dynamic(() => withFeatureMessages(import("@/components/PaymentsSection").then((m) => m.PaymentsSection)), { loading: panelLoading });
const RewardsSection = dynamic(() => withFeatureMessages(import("@/components/RewardsSection").then((m) => m.RewardsSection)), { loading: panelLoading });
const StudyMap = dynamic(() => import("@/components/StudyMap").then((m) => m.StudyMap), { loading: panelLoading });
const ParentDashboard = dynamic(() => withFeatureMessages(import("@/components/ParentDashboard").then((m) => m.ParentDashboard)), { loading: panelLoading });
const loadNavbar = () => import("@/components/Navbar").then((module) => module.Navbar);
const Navbar = dynamic(loadNavbar);

function canSpeculate() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !connection?.saveData && !["slow-2g", "2g"].includes(connection?.effectiveType ?? "");
}
const SectionDirectory = dynamic(() => import("@/components/Navbar").then(m => m.SectionDirectory));
const AdminPanel = dynamic(() => withFeatureMessages(import("@/components/AdminPanel").then((m) => m.AdminPanel)), { loading: panelLoading });
const TelegramSettings = dynamic(() => withFeatureMessages(import("@/components/telegram/TelegramSettings").then((m) => m.TelegramSettings)), { loading: panelLoading });
const SchollySettings = dynamic(() => import("@/components/SchollySettings").then((m) => m.SchollySettings), { loading: panelLoading });
const SessionsPanel = dynamic(() => withFeatureMessages(import("@/components/SessionsPanel").then((m) => m.SessionsPanel)), { loading: panelLoading });

const UniversitiesHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.UniversitiesHub)));
const ScholarshipsHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.ScholarshipsHub)));
const StudyPlanHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.StudyPlanHub)));
const TasksHub = dynamic(() => import("@/components/hubs").then((m) => m.TasksHub), { loading: panelLoading });
const ProfileHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.ProfileHub)));
const FundingHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.FundingHub)));
const ApplicationsHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.ApplicationsHub)));
const MaterialsHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.MaterialsHub)));
const OffersHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.OffersHub)));
const PostAdmissionFundingHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.PostAdmissionFundingHub)));
const VisaHub = dynamic(() => import("@/components/hubs").then((m) => m.VisaHub), { loading: panelLoading });
const GuidanceHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.GuidanceHub)));
const CommunityHub = dynamic(() => withFeatureMessages(import("@/components/hubs").then((m) => m.CommunityHub)));

/**
 * Any destination, pane, legacy section id or utility screen may appear in the
 * URL hash (`#universities`, `#universities/outlook`, `#vault`, `#payments`).
 * Legacy section ids still resolve, and former profile-editor links open the
 * modal instead of navigating to a removed pane.
 */
function targetFromHash(): { section: string; pane: string | null; openProfileEditor?: boolean } | null {
  if (typeof window === "undefined") return null;
  let raw: string;
  try {
    raw = decodeURIComponent(window.location.hash.replace(/^#/, "")).trim();
  } catch {
    // Malformed percent encoding is an unknown deep link, not a shell error.
    return null;
  }
  if (!raw) return null;
  if (raw === "wardrobe") return { section: "dashboard", pane: null };
  if (isProfileEditorTarget(raw)) {
    const profile = resolveNavTarget("profile");
    return profile ? { section: profile.section, pane: profile.pane, openProfileEditor: true } : null;
  }
  const target = resolveNavTarget(raw);
  if (!target) return null;
  return { section: target.section, pane: target.utility ? null : target.pane };
}

const sessionCopy: Record<
  Locale,
  { opening: string; checking: string; noticeTitle: string; noticeBody: string; retry: string; dismiss: string }
> = {
  en: {
    opening: "Opening ScholarBridge…",
    checking: "Checking your secure session.",
    noticeTitle: "Your session could not be checked",
    noticeBody: "The server is briefly unreachable, so you are browsing as a visitor. The site keeps working and your sign-in is kept.",
    retry: "Try again",
    dismiss: "Dismiss",
  },
  uz: {
    opening: "ScholarBridge ochilmoqda…",
    checking: "Xavfsiz seansingiz tekshirilmoqda.",
    noticeTitle: "Seansingizni tekshirib bo‘lmadi",
    noticeBody: "Server bilan aloqa vaqtincha uzildi, shu sababli saytni mehmon sifatida ko‘ryapsiz. Sayt ishlashda davom etadi, kirishingiz saqlanadi.",
    retry: "Qayta urinish",
    dismiss: "Yopish",
  },
  ru: {
    opening: "Открываем ScholarBridge…",
    checking: "Проверяем защищённую сессию.",
    noticeTitle: "Не удалось проверить сессию",
    noticeBody: "Сервер временно недоступен, поэтому вы просматриваете сайт как гость. Сайт продолжает работать, вход сохраняется.",
    retry: "Повторить",
    dismiss: "Закрыть",
  },
};

function SessionRestoreLoader() {
  const { locale } = useLocaleContext();
  const text = sessionCopy[locale];
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 text-center dark:bg-slate-950">
      <div role="status" aria-live="polite" className="space-y-4">
        <span className="mx-auto block h-10 w-10 animate-spin rounded-full border-4 border-indigo-100 border-t-indigo-600" />
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">{text.opening}</p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{text.checking}</p>
        </div>
      </div>
    </main>
  );
}

/**
 * A session that cannot be checked right now is NOT a dead end.
 *
 * The old behaviour replaced the whole app with "Dashboard temporarily
 * unavailable", so a database that was waking up (Supabase unpausing, a pooler
 * restart, a cold Render instance) made the public site unusable for every
 * signed-in visitor. Now the landing page renders as usual and this banner
 * explains the situation, keeps the cookie untouched, and offers a retry.
 */
function SessionNotice({
  message,
  onRetry,
  onDismiss,
}: {
  message: string | null;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const { locale } = useLocaleContext();
  const text = sessionCopy[locale];
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center px-3 pt-3">
      <div
        role="status"
        className="pointer-events-auto flex w-full max-w-2xl flex-wrap items-start gap-3 rounded-overlay border border-amber-300 bg-amber-50 px-4 py-3 text-left shadow-lg dark:border-amber-700 dark:bg-amber-950"
      >
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-amber-900 dark:text-amber-100">{text.noticeTitle}</p>
          <p className="mt-0.5 text-sm text-amber-800 dark:text-amber-200">{message || text.noticeBody}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="unstyled"
            type="button"
            onClick={onRetry}
            className="rounded-control bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-800"
          >
            {text.retry}
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={onDismiss}
            className="rounded-control border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:text-amber-100 dark:hover:bg-amber-900"
          >
            {text.dismiss}
          </Button>
        </div>
      </div>
    </div>
  );
}

function ParentDashboardGate({
  activeProfile,
  onUpgrade,
}: {
  activeProfile: StudentProfile | null;
  onUpgrade: () => void;
}) {
  const t = useTranslations("parentDashboard");
  return (
    <PremiumGate
      profileId={activeProfile?.id ?? null}
      feature="parent_dashboard"
      title={t("premiumTitle")}
      description={t("premiumDescription")}
      onUpgrade={onUpgrade}
    >
      <ParentDashboard key={activeProfile?.id ?? "no-profile"} activeProfile={activeProfile} />
    </PremiumGate>
  );
}

function AppFooter({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const tFooter = useTranslations("common.appFooter");
  return (
  <footer className="sb-dock-clearance border-t border-slate-200 bg-white pt-6  mt-12 text-center text-xs text-slate-500">
    <div className="max-w-screen-2xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <p>© {new Date().getFullYear()} ScholarBridgeAI • {tFooter("mission")}</p>
        <div className="flex items-center gap-3">
          <a href="/terms" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-slate-800 underline underline-offset-4">
            {tFooter("terms")}
          </a>
          <a href="/privacy" className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 hover:text-slate-800 underline underline-offset-4">
            {tFooter("privacy")}
          </a>
        </div>
      </div>
      {/* Real buttons, not clickable spans: these are navigation, so they
          must be reachable with Tab and announced as controls. `flex-wrap`
          keeps the row inside the viewport at 200% zoom. */}
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
        <Button variant="unstyled" type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-1 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" onClick={() => onNavigate("universities")}>
          {tFooter("universities")}
        </Button>
        <Button variant="unstyled" type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-1 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" onClick={() => onNavigate("scholarships")}>
          {tFooter("scholarships")}
        </Button>
        <Button variant="unstyled" type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-1 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" onClick={() => onNavigate("mentor")}>
          {tFooter("mentor")}
        </Button>
      </div>
    </div>
    <AppNote kind="general" variant="inline" className={styles.footerNote} />
  </footer>
  );
}

export function Home({
  googleEnabled = false,
  hasSessionCookie = false,
  startNow = false,
  saveIntent = null,
  initialLocale = defaultLocale,
  initialMessages = null,
  flightMarkup,
}: {
  hasSessionCookie?: boolean;
  googleEnabled?: boolean;
  /**
   * `/?start=1` — the "start now" link the public pages use.
   *
   * A reader arriving from a channel post lands on a scholarship page, not on
   * the landing page, so every public CTA has to open the onboarding directly.
   * The flag is resolved on THE SERVER (see app/page.tsx) and passed in as a
   * prop: reading the query string in an effect meant the wizard only appeared
   * after hydration, and setting state inside an effect is exactly what
   * react-hooks/set-state-in-effect forbids. As a prop, the first paint is
   * already the wizard and hydration matches.
   */
  startNow?: boolean;
  saveIntent?: { kind: "university" | "scholarship"; id: number } | null;
  /** Locale the server resolved from the cookie — keeps SSR and hydration in one language. */
  initialLocale?: Locale;
  /** Just the messages for the initial screen. */
  initialMessages?: Messages | null;
  flightMarkup: string;
}) {
  // The open destination (one of the fourteen) and, inside a multi-tab
  // destination, the open tab. Both live in the URL hash so Back/Forward,
  // bookmarks and Telegram deep links keep working.
  const [activeTab, setActiveTabState] = useState("dashboard");
  const [activePane, setActivePane] = useState<string | null>(null);
  // Ids an admin has turned off (Admin → Navigation). Hubs honour them too, so
  // a hidden tab is never reachable in the middle of a page.
  const [hiddenNav, setHiddenNav] = useState<string[]>([...DEFAULT_HIDDEN_NAV_ITEMS]);
  const hiddenNavRef=useRef(hiddenNav);
  useEffect(()=>{hiddenNavRef.current=hiddenNav;},[hiddenNav]);
  // Fetch only public code for a visible destination. The mounted screen
  // still owns authentication, API calls, permissions and error recovery.
  const prewarmSearch = useCallback((target: { section: string; pane: string | null }) => {
    const { section, pane } = target;
    const hidden = hiddenNavRef.current;
    if (!pane || hidden.includes(section) || !visiblePanes(section, hidden).some(item => item.id === pane)) return;
    let screen: Promise<unknown>;
    if (section === "universities" && pane === "search") screen = loadUniversityExplorer();
    else if (section === "scholarships" && pane === "browse") screen = loadScholarshipHub();
    else if (section === "visa" && pane === "speaking") screen = Promise.all([loadPractice(), loadVisaSpeakingAssistant()]);
    else if (section === "tasks" && pane === "tasks") screen = loadTasks();
    else if (section === "tasks" && pane === "deadlines") screen = loadCalendar();
    else return;
    void screen.catch(() => {});
    const hub = import("@/components/hubs");
    void (section === "tasks" || section === "visa" ? hub : withFeatureMessages(hub)).catch(() => {});
  }, []);
  const onNavigationIntent = useCallback((id: string) => {
    if (!canSpeculate()) return;
    const target = resolveNavTarget(id);
    if (target) prewarmSearch(target);
  }, [prewarmSearch]);
  // "restoring" = checking the HttpOnly session before choosing a screen,
  // "landing"   = visitor with no active session,
  // "wizard"    = step-by-step onboarding for a brand-new user,
  // "app"       = the main app (sidebar navigation).
  // A visitor without a session cookie has nothing to restore: the server
  // already told us so (see app/page.tsx), and starting on the landing page
  // lets it be server-rendered — visible to crawlers and painted instantly.
  // Returning students still start in "restoring" so they never flash the
  // public welcome page while their valid session is being checked.
  const [view, setView] = useState<"restoring" | "landing" | "wizard" | "app">(
    // A signed-in student always starts by restoring; a visitor with `?start=1`
    // goes straight into the wizard.
    hasSessionCookie ? "restoring" : startNow ? "wizard" : "landing"
  );
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Profile management — the app works with ONE signed-in profile per browser.
  // `profiles` is used by the picker to show this device's saved accounts.
  const [profiles, setProfiles] = useState<StudentProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<StudentProfile | null>(null);
  // Give the first dashboard paint priority over Scholly's WebGL startup.
  const [resolvedDashboardProfile, setResolvedDashboardProfile] = useState<number | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isNewProfile, setIsNewProfile] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [wizardEmail, setWizardEmail] = useState("");
  const [wizardIdentity, setWizardIdentity] = useState<GoogleSignup | null>(null);
  const [quickSignup, setQuickSignup] = useState(false);
  const [pickerMessage, setPickerMessage] = useState<"signInToOpenAccount"|"sessionVerifyFailed"|null>(null);
  const pickerRequest = useRef(0);

  const openProfileModal = useCallback((isNew = false) => {
    if (isNew) {
      setQuickSignup(false);
      setWizardIdentity(null);
      setWizardEmail("");
      setView("wizard");
      return;
    }
    setIsNewProfile(isNew);
    setIsProfileModalOpen(true);
  }, []);

  // IDs of the accounts created / signed-in WITHIN THIS BROWSER. Other
  // people's accounts are never shown — only these.
  const [myProfileIds, setMyProfileIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem("scholarbridge_device_profiles");
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map(Number).filter(Boolean) : [];
    } catch {
      return [];
    }
  });

  const rememberProfile = useCallback((id: number) => {
    setMyProfileIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem("scholarbridge_device_profiles", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Only profiles this browser owns — used by the picker.
  const deviceProfiles = profiles.filter((p) => myProfileIds.includes(p.id));

  // Reuse the shared first-render owner mask and latest-read sequence fence.
  // A response authorized for A before a switch must never mark B's catalogue.
  const savedOwnerRef=useRef<number|null>(null);
  const savedOwnerId=activeProfile?.id??null;
  const {data:savedUniversities,reload:reloadSavedUniversities}=useResource(async()=>{
    if(savedOwnerId==null)return [] as SavedUniversityItem[];
    const body=await getJson<{savedUniversities:SavedUniversityItem[]}>(`/api/saved-universities?profileId=${savedOwnerId}`,"Saved universities could not be loaded",{noCache:true});
    if(!Array.isArray(body.savedUniversities))throw new Error("Invalid saved-university response");
    return body.savedUniversities;
  },[savedOwnerId],{initial:[] as SavedUniversityItem[],enabled:savedOwnerId!=null});
  const {data:savedScholarships,reload:reloadSavedScholarships}=useResource(async()=>{
    if(savedOwnerId==null)return [] as SavedScholarshipItem[];
    const body=await getJson<{savedScholarships:SavedScholarshipItem[]}>(`/api/saved-scholarships?profileId=${savedOwnerId}`,"Saved scholarships could not be loaded",{noCache:true});
    if(!Array.isArray(body.savedScholarships))throw new Error("Invalid saved-scholarship response");
    return body.savedScholarships;
  },[savedOwnerId],{initial:[] as SavedScholarshipItem[],enabled:savedOwnerId!=null});
  useEffect(()=>{savedOwnerRef.current=savedOwnerId;},[savedOwnerId]);
  const shellHistoryState = useRef<History["state"]>(null);
  const writeShellHash = useCallback((hash: string, replace = false) => {
    if (window.location.hash === hash) return;
    // Fragment navigation can create an entry with no framework state. Retain
    // the last state for this shell so Next does not enqueue a delayed restore
    // that can overwrite Back or Forward while moving between its panes.
    const state = window.history.state ?? shellHistoryState.current;
    shellHistoryState.current = state;
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    if (replace) window.history.replaceState(state, "", url);
    else window.history.pushState(state, "", url);
  }, []);
  /**
   * The one navigation entry point. It accepts anything the product has ever
   * used as a destination: a section id (`materials`), a pane deep link
   * (`materials/essays`), a bare pane id (`outlook`) or a legacy section id
   * (`vault`, `chancing`, `workspace`, `profile`). Unknown ids are ignored
   * instead of silently dumping the student on the dashboard.
   */
  const handleNavigateTab = useCallback((id: string) => {
    if (isProfileEditorTarget(id)) {
      openProfileModal(false);
      return;
    }
    const target = resolveNavTarget(id);
    if (!target) return;
    prewarmSearch(target);
    setActiveTabState(target.section);
    setActivePane(target.utility ? null : target.pane);
    if (typeof window !== "undefined") {
      // Write the destination IMMEDIATELY, in the same task as the navigation.
      // A late session/profile hydration callback that still holds "dashboard"
      // must not be able to rewrite the URL back after a rapid deep-link change.
      const want = target.utility || !target.pane
        ? `#${target.section}`
        : `#${target.section}/${target.pane}`;
      writeShellHash(want);
      window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }, [openProfileModal, prewarmSearch, writeShellHash]);

  const openPane = useCallback(
    (pane: string) => {
      // An exiting hub can report its pane after a new destination is already
      // in the URL. Never let that stale callback navigate the student back.
      const linked = targetFromHash();
      if (linked && linked.section !== activeTab) return;
      setActivePane(pane);
      if (typeof window !== "undefined") writeShellHash(`#${activeTab}/${pane}`);
    },
    [activeTab, writeShellHash]
  );

  // Admin → Navigation can hide a destination or a single tab. The sidebar
  // announces changes; the shell applies them to the page body as well.
  const needsNavigation = view !== "landing";
  useEffect(() => {
    // The public landing page uses no signed-in navigation or section help.
    if (!needsNavigation) return;
    let alive = true;
    const load = async () => {
      try {
        // One shared boot payload for branding + nav + guide (see lib/bootConfig).
        const config = await loadBootConfig();
        if (alive) setHiddenNav(parseHiddenNav(JSON.stringify(config.nav)));
      } catch {
        // keep the defaults — the shell still works offline
      }
    };
    void load();
    const onUpdate = () => void load();
    window.addEventListener("scholarbridge:nav-updated", onUpdate);
    return () => {
      alive = false;
      window.removeEventListener("scholarbridge:nav-updated", onUpdate);
    };
  }, [needsNavigation]);

  const setActiveTab = handleNavigateTab;

  // Which application the Application Workspace is showing (null = the list).
  const [workspaceId, setWorkspaceId] = useState<number | null>(null);
  useEffect(()=>{
    if(activeProfile?.id&&view==="app")rememberPlace(activeProfile.id,activePane?activeTab+"/"+activePane:activeTab,workspaceId);
  },[activeProfile?.id,view,activeTab,activePane,workspaceId]);
  // Which university the Explorer should open (set by the global search, §34).
  const [universityFocus, setUniversityFocus] = useState<import("@/components/UniversityExplorer").UniversityFocus | null>(null);
  const universityFocusSequence = useRef(0);
  // A scholarship result opens the existing catalogue search and highlights its exact record.
  const [focusScholarship, setFocusScholarship] = useState<{
    id: number;
    title: string;
    requestId: number;
    /** Country-only deep link (e.g. "view grants in this country"). */
    country?: string | null;
  } | null>(null);
  const scholarshipFocusSequence = useRef(0);
  // Catalogue filters have their own memory. Do not reopen a previous detail on return.
  if (universityFocus && (activeTab !== "universities" || (activePane && activePane !== "search"))) {
    setUniversityFocus(null);
  }
  if (focusScholarship && (activeTab !== "scholarships" || (activePane && activePane !== "browse"))) {
    setFocusScholarship(null);
  }

  // Referral system: capture ?ref=CODE from the URL and keep it for up to
  // 48h so a visitor who browses first and registers later is still credited.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref");
      if (ref && ref.trim()) {
        localStorage.setItem(
          "scholarbridge_ref",
          JSON.stringify({ code: ref.trim().toUpperCase(), at: Date.now() })
        );
        // Clean the URL so the code isn't shared accidentally.
        const url = new URL(window.location.href);
        url.searchParams.delete("ref");
        window.history.replaceState({}, "", url.toString());
      }
    } catch {
      // localStorage unavailable — ignore
    }
  }, []);

  // --- Anonymous usage tracking (Admin → Analytics) -------------------------
  // This is a single-page app: switching sections does not change the URL, so
  // every visible section is reported as its own "screen view". The call is
  // fire-and-forget, de-duplicated in `@/lib/tracker` and never throws.
  useEffect(() => {
    const screen = view === "app" ? activeTab : view === "wizard" ? "onboarding" : view === "landing" ? "landing" : "session-restore";
    trackScreen(screen, activeProfile?.id ?? null);
  }, [view, activeTab, activeProfile?.id]);

  const getStoredReferralCode = (): string | null => {
    try {
      const raw = localStorage.getItem("scholarbridge_ref");
      if (!raw) return null;
      const { code, at } = JSON.parse(raw);
      if (!code || !at || Date.now() - at > 48 * 60 * 60 * 1000) {
        localStorage.removeItem("scholarbridge_ref");
        return null;
      }
      return code;
    } catch {
      return null;
    }
  };

  // Stable callbacks keep session restoration independent of owner changes.
  // Initial owner reads are started by useResource after the new scope commits.
  // Late mutation completions may refresh only the currently selected owner;
  // they never apply their old response body or an old local array.
  const fetchSavedUniversities=useCallback(async(profileId:number)=>{
    if(savedOwnerRef.current===profileId)await reloadSavedUniversities();
  },[reloadSavedUniversities]);
  const fetchSavedScholarships=useCallback(async(profileId:number)=>{
    if(savedOwnerRef.current===profileId)await reloadSavedScholarships();
  },[reloadSavedScholarships]);
  const hydrateProfileData=useCallback((profileId:number)=>{
    void fetchSavedUniversities(profileId);void fetchSavedScholarships(profileId);
  },[fetchSavedUniversities,fetchSavedScholarships]);

  // All producers of tasks-updated write tasks only. Their changes affect
  // dates and the task badge, never either saved catalogue list.
  useEffect(() => {
    const onTasksUpdated = (event: Event) => {
      const id = (event as CustomEvent<{ profileId?: number }>).detail?.profileId;
      if (id && id === activeProfile?.id) invalidateClientCache("/api/deadlines?", id);
    };
    window.addEventListener("scholarbridge:tasks-updated", onTasksUpdated);
    return () => window.removeEventListener("scholarbridge:tasks-updated", onTasksUpdated);
  }, [activeProfile?.id]);

  // Overlap the first data read with the dashboard code and locale. Only
  // call this after server authentication and when this is the next screen.
  // The mounted panel reuses the same promise. Failed reads are evicted.
  const dashboardError = initialMessages?.journey?.ccLoadError ?? englishMessages.journey.ccLoadError;
  const startDashboardRead = useCallback((profile: StudentProfile) => {
    if (!profile.onboardingCompleted) return;
    void getJson(dashboardUrl(profile.id, profileMatchFingerprint(profile)), dashboardError).catch(() => {});
  }, [dashboardError]);

  // Only overlap personal data with code after an authenticated student has
  // navigated to a visible calendar. A hover still requests public code only.
  const calendarOwner = view === "app" && activeProfile?.onboardingCompleted &&
    activeTab === "tasks" && activePane === "deadlines" && !hiddenNav.includes("tasks") &&
    visiblePanes("tasks", hiddenNav).some(item => item.id === "deadlines") ? activeProfile.id : null;
  useEffect(() => {
    if (!calendarOwner) return;
    const locale = document.documentElement.lang;
    void getJson(datesUrl(calendarOwner, isLocale(locale) ? locale : initialLocale), dashboardError).catch(() => {});
  }, [calendarOwner, initialLocale, dashboardError]);

  /** Load the full profile list — only used by the profile picker. */
  const loadAllProfiles = useCallback(async () => {
    try {
      const res = await fetch("/api/profiles");
      const data = await res.json();
      if (data.profiles) setProfiles(data.profiles);
    } catch (err) {
      console.error("Error fetching profiles:", err);
    }
  }, []);

  /**
   * On mount, restore the session from the server-signed cookie.
   *
   * The id in localStorage is only a hint: identity comes from
   * GET /api/auth/session, which validates the HttpOnly session cookie. A
   * stale or hand-edited local id therefore can never log anyone in.
   */
  const loadStoredProfile = useCallback(async () => {
    try {
      // A brief DB/network hiccup should not immediately strand a returning
      // student on the outage screen. Retry transient failures before showing
      // the recovery UI; a 401 is definitive and should return to sign-in now.
      let res: Response | null = null;
      let data: { profile?: StudentProfile; error?: string; code?: string } = {};
      const lastAttempt = SESSION_RESTORE_MAX_ATTEMPTS - 1;
      for (let attempt = 0; attempt < SESSION_RESTORE_MAX_ATTEMPTS; attempt++) {
        try {
          res = await fetch("/api/auth/session", { cache: "no-store", priority: "high" });
          data = await res.json().catch(() => ({}));
          if (!shouldRetrySessionRestore(res.status, data.code, attempt)) break;
        } catch (err) {
          if (attempt === lastAttempt) throw err;
        }
        await new Promise((resolve) => window.setTimeout(resolve, sessionRestoreDelayMs(attempt)));
      }
      if (!res) throw new Error("Session check did not return a response.");
      if (res.ok && data.profile) {
        const storedId = Number(data.profile.id);
        setActiveProfile(data.profile);
        rememberProfile(storedId);
        try {
          localStorage.setItem("scholarbridge_active_profile", String(storedId));
        } catch {
          // ignore
        }
        hydrateProfileData(storedId);
        setView("app");
        // Deep link (#universities/outlook, #vault, #payments …) wins over the
        // default destination. Unknown/foreign ids fall back to the dashboard.
        const linked = targetFromHash();
        if (!linked || linked.section === "dashboard") startDashboardRead(data.profile);
        if (linked && (linked.section !== "admin" || data.profile.isAdmin)) {
          prewarmSearch(linked);
          setActiveTabState(linked.section);
          setActivePane(linked.pane);
          if (linked.openProfileEditor) openProfileModal(false);
        }
        // Defer non-critical background sweeps until the browser is idle so they
        // never compete with initial route hydration or catalogue fetches.
        const notifyInbox = () => window.dispatchEvent(new CustomEvent("scholarbridge:notifications-updated", {
          detail: { profileId: storedId },
        }));
        const runDeferredSweeps = () => {
          if (savedOwnerRef.current !== storedId) return;
          try {
            fetch("/api/notifications/sweep", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profileId: storedId }),
            }).then(async res => {
              if (res.ok && (await res.json()).created > 0) notifyInbox();
            }).catch(() => {});
          } catch {
            // ignore
          }
          try {
            fetch("/api/roadmap/generate", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profileId: storedId }),
            }).then(async (res) => {
              if (res.ok) {
                const result = await res.json();
                if (!result.generated) return;
                notifyInbox();
                window.dispatchEvent(new CustomEvent("scholarbridge:tasks-updated", {
                  detail: { profileId: storedId, source: "roadmap-generation" },
                }));
              }
            }).catch(() => {});
          } catch {
            // ignore
          }
        };
        // Idle callbacks can fire while the dashboard request is still in
        // flight. Give the first data and navigation reads a head start.
        scheduleWhenIdle(runDeferredSweeps, 1800, !linked || linked.section === "dashboard" ? 1400 : 350);
        setRestoreError(null);
        return;
      }

      // A 401 means there is no valid session. Any other failure (a database
      // that is waking up, a proxy hiccup) is about the server, not the user:
      // keep the cookie, let the public site render, and explain via the banner
      // instead of replacing the whole app with an error screen.
      if (!res.ok && res.status !== 401) {
        setRestoreError(data.error || "Your session could not be checked. Please try again.");
        setView("landing");
        return;
      }

      // No (or an expired) session — drop the stale local hint so the next
      // load does not pretend an account is active.
      try {
        localStorage.removeItem("scholarbridge_active_profile");
      } catch {
        // ignore
      }
      setRestoreError(null);
    } catch (err) {
      console.error("Error restoring session:", err);
      // Offline or a hard network failure: the landing page is still useful and
      // the retry button is one tap away.
      setRestoreError("We could not reach ScholarBridgeAI. Check your connection and try again.");
      setView("landing");
      return;
    }
    setView("landing");
  }, [hydrateProfileData, openProfileModal, rememberProfile, prewarmSearch, startDashboardRead]);

  // Keep the URL hash in step with the open section so the browser Back
  // button works and a section can be shared/bookmarked (#scholarships).
  const hashSynced = useRef(false);
  useEffect(() => {
    if (view !== "app") return;
    // Admin keeps its own deep link (#admin/channel), so a refresh reopens the
    // section the operator was working in.
    const adminDeepLink = activeTab === "admin" && window.location.hash.startsWith("#admin/");
    const want = activePane ? `#${activeTab}/${activePane}` : adminDeepLink ? window.location.hash : `#${activeTab}`;
    // The URL is the source of truth for both destination and pane. A valid
    // deep link arriving while state settles must not be overwritten by stale
    // state, nor left waiting indefinitely for another hashchange event.
    const linked = targetFromHash();
    if (linked && !adminDeepLink && (linked.section !== activeTab || linked.pane !== activePane)) return;
    if (window.location.hash === want) {
      hashSynced.current = true;
      return;
    }
    writeShellHash(want, !hashSynced.current);
    hashSynced.current = true;
  }, [activeTab, activePane, view, writeShellHash]);

  // Global search (spec §34) asks the page to focus a record it found.
  useEffect(() => {
    const onFocus = (e: Event) => {
      const detail = (e as CustomEvent<{ kind: string; id?: string | number; title?: string; universityId?: number; query?: string; savedOnly?: boolean }>).detail;
      if (!detail) return;
      if (detail.kind === "university" || detail.kind === "program" || detail.kind === "university-filter") {
        const filter = detail.kind === "university-filter";
        const id = Number(detail.kind === "program" ? detail.universityId : detail.id);
        if (!filter && (!Number.isSafeInteger(id) || id <= 0)) return;
        setUniversityFocus({
          id: filter ? null : id, query: filter ? detail.query : undefined, savedOnly: filter && detail.savedOnly,
          programId: detail.kind === "program" ? Number(detail.id) : undefined,
          requestId: ++universityFocusSequence.current,
        });
        handleNavigateTab("universities/search");
      } else if (detail.kind === "application") {
        setWorkspaceId(Number(detail.id) || null);
        handleNavigateTab("applications/workspace");
      } else if (detail.kind === "scholarship-filter") {
        setFocusScholarship({ id: 0, title: detail.query ?? "", requestId: ++scholarshipFocusSequence.current });
        handleNavigateTab("scholarships/browse");
      } else if (detail.kind === "scholarship") {
        const id = Number(detail.id);
        if (!Number.isSafeInteger(id) || id <= 0) return;
        scholarshipFocusSequence.current += 1;
        setFocusScholarship({
          id,
          title: String(detail.title ?? "").trim(),
          requestId: scholarshipFocusSequence.current,
        });
        handleNavigateTab("scholarships/browse");
      } else if (detail.kind === "scholarships") {
        // Country-filtered deep link from a university page: open the grants
        // catalogue pre-filtered to that country (no single record to focus).
        const country = String((detail as { country?: unknown }).country ?? "").trim();
        if (!country) return;
        scholarshipFocusSequence.current += 1;
        setFocusScholarship({
          id: 0,
          title: "",
          requestId: scholarshipFocusSequence.current,
          country,
        });
        handleNavigateTab("scholarships/browse");
      } else {
        handleNavigateTab((detail.kind as string) === "task" ? "tasks" : detail.kind);
      }
    };
    window.addEventListener("scholarbridge:focus-record", onFocus);
    return () => window.removeEventListener("scholarbridge:focus-record", onFocus);
  }, [handleNavigateTab]);

  useEffect(() => {
    shellHistoryState.current = window.history.state ?? shellHistoryState.current;
    const onNav = () => {
      shellHistoryState.current = window.history.state ?? shellHistoryState.current;
      const linked = targetFromHash();
      if (!linked) return;
      prewarmSearch(linked);
      setActiveTabState(linked.section);
      setActivePane(linked.pane);
      if (linked.openProfileEditor) {
        // Normalize this old modal deep link without adding another history entry.
        hashSynced.current = false;
        openProfileModal(false);
      } else {
        setIsProfileModalOpen(false);
      }
    };
    window.addEventListener("popstate", onNav);
    window.addEventListener("hashchange", onNav);
    return () => {
      window.removeEventListener("popstate", onNav);
      window.removeEventListener("hashchange", onNav);
    };
  }, [openProfileModal, prewarmSearch]);

  useEffect(() => {
    // No session cookie → no session to restore: never call the session
    // endpoint and never show the "session unavailable" screen to a visitor
    // who was never signed in.
    if (!hasSessionCookie) return;
    let mounted = true;
    // Queue authentication ahead of optional screen downloads on constrained
    // connections. A discarded Strict Mode mount still sends no second probe.
    queueMicrotask(() => {
      if (!mounted) return;
      void loadStoredProfile();
      void loadNavbar().catch(() => {});
      const linked = targetFromHash();
      if (!linked || linked.section === "dashboard") void loadDashboard().catch(() => {});
      else prewarmSearch(linked);
    });
    return () => { mounted = false; };
  }, [hasSessionCookie, loadStoredProfile, prewarmSearch]);

  /** Open the profile picker for sign-in or switching accounts. */
  const openProfilePicker = useCallback(async () => {
    pickerRequest.current++;
    // The protected profile list is only useful after a valid profile has
    // loaded. Visitors and signed-out users can use the email/Telegram form
    // directly; calling it unauthenticated produced a noisy, expected 401.
    setPickerMessage(null);
    setIsPickerOpen(true);
    if (activeProfile) void loadAllProfiles();
  }, [activeProfile, loadAllProfiles]);

  useEffect(() => {
    if (!isPickerOpen || activeProfile || !canSpeculate()) return;
    // Keep the sign-in form immediate. Warm only the next screen and its
    // locale, leaving unrelated features until the user opens them.
    return scheduleWhenIdle(() => {
      const locale = getLocaleCookie();
      void Promise.all([loadNavbar(), loadDashboard(), loadShellMessages(isLocale(locale) ? locale : initialLocale)])
        .catch(() => {});
    }, 100);
  }, [activeProfile, initialLocale, isPickerOpen]);

  /** Only fresh, successful same-origin auth responses enter this path.
   * Device-history selections must use handlePickProfile below instead. */
  const commitAuthenticatedProfile = (p:StudentProfile) => {
    setWizardIdentity(null);
    pickerRequest.current++;
    setActiveProfile(p);
    setProfiles((prev) => (prev.some((profile) => profile.id === p.id) ? prev : [...prev, p]));
    rememberProfile(p.id);
    try {
      localStorage.setItem("scholarbridge_active_profile", String(p.id));
    } catch {
      // ignore
    }
    hydrateProfileData(p.id);
    if (!p.isAdmin) startDashboardRead(p);
    setIsPickerOpen(false);
    setView("app");
    setActiveTab(p.isAdmin ? "admin" : "dashboard");
  };

  /** Browser account history is NOT authentication or role evidence. Recheck
   * its ID against the server and commit the SERVER profile, not the cached p. */
  const handlePickProfile = async (p: StudentProfile) => {
    const request=++pickerRequest.current;
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if(request!==pickerRequest.current)return;
      const verified=profileFromSessionEnvelope(data);
      if(!res.ok||!verified||verified.id!==p.id){setPickerMessage("signInToOpenAccount");return;}
      commitAuthenticatedProfile(verified);
    } catch {
      if(request===pickerRequest.current)setPickerMessage("sessionVerifyFailed");
    }
  };

  const handleAddNewFromPicker = (email?: string, verified?: GoogleSignup) => {
    pickerRequest.current++;
    // Carry the address the person just typed in the sign-in form: after a
    // failed sign-in the usual cause is that the account does not exist in this
    // database, and retyping the email is a pointless extra step.
    setWizardEmail(email ?? "");
    setWizardIdentity(verified ?? null);
    setQuickSignup(!verified);
    setIsPickerOpen(false);
    setView("wizard");
  };

  /**
   * Logout: drops the active session (the account itself stays in the
   * database — the student gets back in later with email + password via
   * Sign in, from this device or any other).
   */
  const handleLogout = () => {
    setWizardIdentity(null);
    setWizardEmail("");
    try {
      if (activeProfile) {
        sessionStorage.removeItem("scholly:chat:" + activeProfile.id);
        for (const key of Object.keys(sessionStorage)) {
          if (key.startsWith("sb:draft:" + activeProfile.id + ":")) sessionStorage.removeItem(key);
        }
      }
    } catch { /* Session storage may be disabled. */ }
    pickerRequest.current++;
    // Clear the server-side session cookie too — otherwise the browser would
    // still be authenticated after "logging out".
    try {
      fetch("/api/auth/sign-out", { method: "POST" }).catch(() => {});
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem("scholarbridge_active_profile");
    } catch {
      // ignore
    }
    setActiveProfile(null);
    setResolvedDashboardProfile(null);
    invalidateClientCache();
    setActiveTab("dashboard");
    setIsProfileModalOpen(false);
    setIsPickerOpen(false);
    setView("landing");
  };

  const handleSaveProfile = async (formData: Omit<Partial<StudentProfile>, "gpa"> & { gpa?: number | null; password?: string; emailProof?: string }) => {
    // NOTE: errors are intentionally NOT swallowed here — they propagate to
    // ProfileModal so the user sees a clear message instead of a silent fail.
    if (isNewProfile) {
      const res = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          referralCode: getStoredReferralCode(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.profile) {
        throw new Error(data.error || "Profil yaratib bo'lmadi");
      }
      setProfiles((prev) => [data.profile, ...prev]);
      setActiveProfile(data.profile);
      rememberProfile(data.profile.id);
      hydrateProfileData(data.profile.id);
      try {
        localStorage.setItem("scholarbridge_active_profile", String(data.profile.id));
      } catch {
        // ignore
      }
    } else if (activeProfile) {
      const res = await fetch(`/api/profiles/${activeProfile.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, requesterId: activeProfile.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.profile) {
        throw new Error(data.code === "verification_required" ? data.code : data.error || "Profil yangilanmadi");
      }
      announceSchollyPointsChanged(activeProfile.id, data.schollyPointsAwarded);
      setProfiles((prev) => prev.map((p) => (p.id === data.profile.id ? data.profile : p)));
      setActiveProfile(data.profile);
      // A profile edit changes GPA / scores / budget: drop BOTH the explorer
      // slice cache and the shared GET cache used by the dashboard, otherwise
      // the 15-second client TTL keeps showing the previous student's numbers.
      invalidateCatalogSwr();
      invalidateClientCache();
    }
  };

  /**
   * Complete-profile editor writes through PUT /api/profiles/:id itself (it owns
   * the full field set), so here we only fold the returned row back into state —
   * otherwise the chancing engine would keep scoring a stale profile.
   */
  const handleProfileUpdated = (updated: StudentProfile) => {
    setProfiles((prev) => prev.map((profile) => (profile.id === updated.id ? updated : profile)));
    setActiveProfile(updated);
    invalidateCatalogSwr();
    invalidateClientCache();
  };

  // University Handlers
  const handleSaveUniversity = async (universityId: number, strict = false) => {
    if (!activeProfile) return;
    try {
      const res = await fetch("/api/saved-universities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: activeProfile.id, universityId }),
      });
      const data = await res.json();
      if (res.ok) announceSchollyPointsChanged(activeProfile.id, data.schollyPointsAwarded);
      if (!res.ok && strict) throw new Error("University could not be saved");
      fetchSavedUniversities(activeProfile.id);
    } catch (err) {
      if (strict) throw err;
      console.error(err);
    }
  };

  const handleUnsaveUniversity = async (universityId: number) => {
    const item = savedUniversities.find((s) => s.universityId === universityId);
    if (!item) return;
    try {
      const res=await fetch(`/api/saved-universities?id=${item.id}`, { method: "DELETE" });
      if(res.ok&&activeProfile)await fetchSavedUniversities(activeProfile.id);
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateSavedUniStatus = async (id: number, status: string, notes?: string) => {
    try {
      await fetch("/api/saved-universities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, notes }),
      });
      if (activeProfile) fetchSavedUniversities(activeProfile.id);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRemoveSavedUni = async (id: number) => {
    try {
      const res=await fetch(`/api/saved-universities?id=${id}`, { method: "DELETE" });
      if(res.ok&&activeProfile)await fetchSavedUniversities(activeProfile.id);
    } catch (err) {
      console.error(err);
    }
  };

  // Scholarship Handlers
  const handleSaveScholarship = async (scholarshipId: number) => {
    if (!activeProfile) return;
    const profileId = activeProfile.id;
    const res = await fetch("/api/saved-scholarships", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, scholarshipId }),
    });
    if (!res.ok) throw new Error("Scholarship could not be saved");
    await fetchSavedScholarships(profileId);
  };

  const handleUnsaveScholarship = async (scholarshipId: number) => {
    if (!activeProfile) return;
    const item = savedScholarships.find((saved) => saved.scholarshipId === scholarshipId);
    if (!item) return;
    const profileId = activeProfile.id;
    const res = await fetch(`/api/saved-scholarships?id=${item.id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Scholarship could not be removed");
    await fetchSavedScholarships(profileId);
  };

  const handleUpdateSavedScholarshipStatus = async (id: number, status: string, notes?: string) => {
    try {
      await fetch("/api/saved-scholarships", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, notes }),
      });
      if (activeProfile) fetchSavedScholarships(activeProfile.id);
    } catch (err) {
      console.error(err);
    }
  };

  const handleRemoveSavedScholarship = async (id: number) => {
    try {
      const res=await fetch(`/api/saved-scholarships?id=${id}`, { method: "DELETE" });
      if(res.ok&&activeProfile)await fetchSavedScholarships(activeProfile.id);
    } catch (err) {
      console.error(err);
    }
  };

  const savedUniIds = new Set(savedUniversities.map((s) => s.universityId));
  const savedScholarshipIds = new Set(savedScholarships.map((s) => s.scholarshipId));

  // Persist the user's language preference onto the active profile.
  const handleLocaleChange = async (locale: string) => {
    if (!activeProfile?.id) return;
    try {
      await fetch(`/api/profiles/${activeProfile.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredLocale: locale, requesterId: activeProfile.id }),
      });
      setActiveProfile((prev) => (prev ? { ...prev, preferredLocale: locale } : prev));
    } catch (err) {
      console.error(err);
    }
  };

  /**
   * The former profile-details destination is still intercepted by
   * `handleNavigateTab` and `targetFromHash`, so older journey links open the
   * Edit Profile modal without restoring a full-page editor pane.
   */

  // ---- Landing / onboarding flow ----
  const handleWizardCreated = (created: StudentProfile) => {
    setWizardIdentity(null);
    setProfiles((prev) => [created, ...prev]);
    setActiveProfile(created);
    rememberProfile(created.id);
    try {
      localStorage.setItem("scholarbridge_active_profile", String(created.id));
    } catch {
      // ignore
    }
  };

  const handleWizardComplete = (updated: StudentProfile) => {
    setProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
    );
    setActiveProfile((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
    rememberProfile(updated.id);
    try {
      localStorage.setItem("scholarbridge_onboarded", "1");
      localStorage.setItem("scholarbridge_active_profile", String(updated.id));
    } catch {
      // ignore
    }
    hydrateProfileData(updated.id);
    setView("app");
    setActiveTab("dashboard");
  };

  // "Start for free" → step-by-step onboarding wizard.
  const startOnboarding = () => {
    // Start the screen and its localized copy in parallel after the click.
    void loadOnboarding().catch(() => {});
    setQuickSignup(false);
    setWizardIdentity(null);
    setWizardEmail("");
    setView("wizard");
  };

  const confirmCatalogueSave = async () => {
    if (!saveIntent || !activeProfile || saveState === "saving") return;
    setSaveState("saving");
    try {
      const { kind, id } = saveIntent;
      const response = await fetch(`/api/saved-${kind === "university" ? "universities" : "scholarships"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId: activeProfile.id, [`${kind}Id`]: id }),
      });
      if (!response.ok) throw new Error("save_failed");
      setSaveState("saved");
      const url = new URL(location.href);
      url.searchParams.delete("save");
      history.replaceState(history.state, "", url);
      invalidateClientCache();
      hydrateProfileData(activeProfile.id);
    } catch {
      setSaveState("error");
    }
  };
  const saveCopy = {
    en: ["Save selected catalogue item", "Saving…", "Saved to your plan", "Could not save. Try again."],
    uz: ["Tanlangan kartani saqlash", "Saqlanmoqda…", "Rejangizga saqlandi", "Saqlashda xato. Qayta urinib ko‘ring."],
    ru: ["Сохранить выбранную карточку", "Сохранение…", "Добавлено в план", "Не удалось сохранить. Попробуйте ещё раз."],
  }[initialLocale];

  const profilePicker = isPickerOpen ? (
    <ProfilePicker
      key={isPickerOpen ? "open" : "closed"}
      open={isPickerOpen}
      initialEmail={quickSignup ? wizardEmail : ""}
      deviceProfiles={deviceProfiles}
      currentId={activeProfile?.id ?? null}
      onClose={() => {pickerRequest.current++;setIsPickerOpen(false);setWizardEmail("");}}
      onSelect={handlePickProfile}
      onAuthenticated={commitAuthenticatedProfile}
      googleEnabled={googleEnabled}
      onGoogleSignup={identity => handleAddNewFromPicker(identity.email, identity)}
      onAddNew={handleAddNewFromPicker}
      noticeKey={pickerMessage}
    />
  ) : null;

  // ---- Restore a returning student's session before showing the landing page ----
  if (view === "restoring") {
    return <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages} loadFullMessages><SessionRestoreLoader /></LocaleProvider>;
  }

  // ---- First visit: English landing page ----
  if (view === "landing") {
    return (
      <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages} publicView="landing">
        <>
          {restoreError && (
            <SessionNotice
              message={restoreError}
              onRetry={() => {
                setRestoreError(null);
                setView("restoring");
                void loadStoredProfile();
              }}
              onDismiss={() => setRestoreError(null)}
            />
          )}
          <FlightLanding markup={flightMarkup} onStart={startOnboarding} onSignIn={openProfilePicker} />
          {profilePicker}
        </>
      </LocaleProvider>
    );
  }

  // ---- Brand-new visitor: explore before creating a profile ----
  if (view === "wizard") {
    return (
      <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages} publicView="onboarding" loadingFallback={<SessionRestoreLoader />}>
        <div className="min-h-screen bg-slate-50">
          <OnboardingWizard
            profile={null}
            quickSignup={quickSignup}
            onDismiss={() => { setView(activeProfile ? "app" : "landing"); setWizardEmail(""); setWizardIdentity(null); }}
            onSignIn={quickSignup ? email => {
              setWizardEmail(email);
              setWizardIdentity(null);
              setView(activeProfile ? "app" : "landing");
              void openProfilePicker();
            } : undefined}
            googleEnabled={googleEnabled}
            initialGoogle={wizardIdentity}
            onAuthenticated={commitAuthenticatedProfile}
            initialEmail={wizardEmail}
            onCreated={handleWizardCreated}
            onComplete={handleWizardComplete}
          />
        </div>
      </LocaleProvider>
    );
  }

  return (
    <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages} loadFullMessages loadingFallback={<SessionRestoreLoader />}>
      {/* Content responds to the current profile’s navigation preference. */}
      <div data-settings-active={activeTab === "notifications" || undefined} className="min-h-screen bg-slate-50 flex flex-col font-sans">
      <Navbar
        activeTab={activeTab}
        activePane={activePane}
        setActiveTab={setActiveTab}
        activeProfile={activeProfile}
        activeProfileId={activeProfile?.id ?? null}
        loadSchollyModel={activeTab !== "dashboard" || !activeProfile?.onboardingCompleted || resolvedDashboardProfile === activeProfile.id}
        onSchollySave={async (kind, id) => {
          if (!activeProfile) return false;
          if (kind === "university" && !savedUniIds.has(id)) await handleSaveUniversity(id, true);
          if (kind === "scholarship" && !savedScholarshipIds.has(id)) await handleSaveScholarship(id);
          return true;
        }}
        onOpenProfileModal={openProfileModal}
        onNavigationIntent={onNavigationIntent}
        onSwitchProfile={openProfilePicker}
        onStartOnboarding={startOnboarding}
        onLocaleChange={handleLocaleChange}
        onLogout={handleLogout}
        hiddenNav={hiddenNav}
      />

      <div className="sb-shell-body flex-1 min-w-0 flex flex-col">
      <main id="main-content" tabIndex={-1}
        aria-busy={activeTab === "dashboard" && activeProfile?.onboardingCompleted && resolvedDashboardProfile !== activeProfile.id || undefined}
        className="sb-dock-clearance flex-1 w-full px-3 pt-3 aria-busy:min-h-svh sm:px-6 sm:pt-4 lg:px-8">
        <div className="mx-auto w-full max-w-screen-2xl">
        {/*
          The new-account reminder lives in the shell, not in one tab: in the
          first ten days a student may land on any screen, and the point of the
          prompt is that they meet it when they come in. The component asks the
          server for the verdict (account age, link, bot configured) and keeps
          its own "dismissed today" note.
        */}
        {view === "app" && activeProfile && (
          <TelegramNudge
            profileId={activeProfile.id}
            onConnect={() => handleNavigateTab("notifications")}
          />
        )}
        {view==="app" && activeProfile?.onboardingCompleted && activeTab!=="admin" && <StudentPath key={activeProfile.id} profile={activeProfile} section={activeTab} pane={activePane} saved={savedUniversities.length} navigate={handleNavigateTab} hidden={hiddenNav}/>}
        {/* Sections swap with a short cross-fade + lift. The outer profile key
            is also an isolation boundary: unmount every profile-scoped loader,
            checklist and draft immediately when the selected student changes. */}
        <PageTransition
          key={activeProfile?.id ?? "none"}
          transitionKey={
            activeProfile && !activeProfile.onboardingCompleted
              ? "onboarding"
              : activeTab
          }
          distance={14}
        >
          {/* A failed dynamic import (an old tab after a deploy swap) must not
              replace the whole cabinet. This boundary contains it to the
              current destination; the sidebar, session and every other tab
              stay usable. Materials handles pane recovery inside HubPage so
              its selected tools, keyboard focus and scoped notes survive a tab change. */}
          <ChunkErrorBoundary
            resetKey={`${activeProfile?.id ?? "none"}:${activeTab}:${activeTab === "materials" ? "" : activeTab === "profile" && activePane === "similar" ? "stories" : activePane ?? ""}`}
            section={activeTab}
          >

          {activeProfile && saveIntent && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-surface border border-blue-200 p-3 dark:border-blue-800">
              {saveState !== "saved" && <Button type="button" disabled={saveState === "saving"} onClick={() => void confirmCatalogueSave()}>{saveCopy[saveState === "saving" ? 1 : 0]}</Button>}
              <span role="status">{saveState === "saved" ? saveCopy[2] : saveState === "error" ? saveCopy[3] : ""}</span>
            </div>
          )}

          {/* Onboarding wizard — shown for profiles that haven't completed
              the step-by-step setup yet. Resumes from the saved step. */}
          {activeProfile && !activeProfile.onboardingCompleted ? (
            <OnboardingWizard
              profile={activeProfile}
              onComplete={handleWizardComplete}
            />
          ) : activeTab === "dashboard" && (
            <div className="space-y-4">
              {/* Spec §3 — the control center. Journey bar, next steps,
                  deadlines, application progress, readiness, recommendations
                  and the ten study-plan phases, in that order. */}
              <JourneyControlCenter
                showSpeaking={!hiddenNav.includes("visa") && visiblePanes("visa", hiddenNav).some(p => p.id === "speaking")}
                afterOverview={<DailyStreakCard profileId={activeProfile?.id ?? null} compact />}
                profileId={activeProfile?.id ?? null}
                profileVersion={activeProfile ? profileMatchFingerprint(activeProfile) : null}
                onResolved={setResolvedDashboardProfile}
                onNavigateTab={handleNavigateTab}
                onResume={(tab)=>{
                  const last=activeProfile&&lastPlace(activeProfile.id);
                  if(last?.tab===tab&&typeof last.app==="number"&&Number.isSafeInteger(last.app))setWorkspaceId(last.app);
                  handleNavigateTab(tab);
                }}
                onOpenWorkspace={(applicationId) => {
                  setWorkspaceId(applicationId);
                  handleNavigateTab("workspace");
                }}
              />
            </div>
          )}

          {/* ---- EXPLORE ------------------------------------------------ */}
          {activeTab === "universities" && (
            <UniversitiesHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              savedUniIds={savedUniIds}
              onSaveUniversity={handleSaveUniversity}
              onUnsaveUniversity={handleUnsaveUniversity}
              universityFocus={universityFocus}
              onProfileSaved={handleProfileUpdated}
              onOpenProfileModal={openProfileModal}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "scholarships" && (
            <ScholarshipsHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              savedScholarshipIds={savedScholarshipIds}
              onSaveScholarship={handleSaveScholarship}
              onUnsaveScholarship={handleUnsaveScholarship}
              autoFocusScholarship={focusScholarship}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {/* ---- MY PLAN ------------------------------------------------ */}
          {activeTab === "study-plan" && (
            <StudyPlanHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "tasks" && (
            <TasksHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "profile" && (
            <ProfileHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              onOpenProfileModal={openProfileModal}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "funding" && (
            <FundingHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {/* ---- APPLICATIONS ------------------------------------------- */}
          {activeTab === "applications" && (
            <ApplicationsHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "materials" && (
            <MaterialsHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {/* ---- AFTER ADMISSION ---------------------------------------- */}
          {activeTab === "offers" && (
            <OffersHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "post-admission-funding" && (
            <PostAdmissionFundingHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "visa" && (
            <VisaHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {/* ---- HELP & LEARNING ---------------------------------------- */}
          {activeTab === "guidance" && (
            <GuidanceHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {activeTab === "community" && (
            <CommunityHub
              profile={activeProfile}
              pane={activePane}
              setPane={openPane}
              navigate={handleNavigateTab}
              hidden={hiddenNav}
              workspaceId={workspaceId}
              setWorkspaceId={setWorkspaceId}
            />
          )}

          {/* ---- ACCOUNT / UTILITY (not a journey group) ---------------- */}
          {activeTab === "payments" && <PaymentsSection activeProfile={activeProfile} />}

          {activeTab === "rewards" && <RewardsSection activeProfile={activeProfile} />}

          {activeTab === "study-map" && activeProfile && <StudyMap key={activeProfile.id} onNavigate={handleNavigateTab} onLock={handleLogout} />}



          {activeTab === "notifications" && (
            <SettingsPanel
              profileId={activeProfile?.id}
              onLocaleChange={handleLocaleChange}
              telegram={<TelegramSettings activeProfile={activeProfile} onNavigate={handleNavigateTab} />}
              scholly={activeProfile && <SchollySettings key={activeProfile.id} profileId={activeProfile.id} />}
              sessions={<SessionsPanel />}
            />
          )}

          {activeTab === "parent" && (
            <ParentDashboardGate
              activeProfile={activeProfile}
              onUpgrade={() => handleNavigateTab("payments")}
            />
          )}

          {activeTab === "admin" && (
            <AdminPanel activeProfile={activeProfile} onOpenProfileEditor={() => openProfileModal(false)} />
          )}

          {activeTab === "directory" && <SectionDirectory hidden={hiddenNav} navigate={handleNavigateTab} />}
          </ChunkErrorBoundary>
        </PageTransition>
        </div>
      </main>

      <AppFooter onNavigate={setActiveTab} />
      </div>

      {/* Profile Create / Edit Modal */}
      {isProfileModalOpen && <ProfileModal
        isOpen={isProfileModalOpen}
        isNew={isNewProfile}
        onClose={() => setIsProfileModalOpen(false)}
        profile={activeProfile}
        onSave={handleSaveProfile}
      />}

      {/* Profile picker — this device's accounts plus email/password sign-in */}
      {profilePicker}
      </div>
    </LocaleProvider>
  );
}
