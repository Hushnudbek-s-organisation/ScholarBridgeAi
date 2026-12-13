"use client";
function compareTone(values:(number|null|undefined)[],cost?:number|null){
 const known=values.filter((x):x is number=>x!=null);
 return cost==null||new Set(known).size<2?"text-slate-900 dark:text-slate-100":cost===Math.min(...known)?"bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200":"bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200";
}
import {UniversitySuggest,type SchoolHit} from "./UniversitySuggest";
import {EvidenceNote} from "./EvidenceNote";
import type {ResolvedAcademicDecisionInput} from "@/lib/academicDecision";

import { Shelf } from "./tools/Shelf";
import React, { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { StudentProfile } from "./Navbar";
import {countryTranslationKey, qsCountryOption, withQsTop200Countries, resolveCountryCode} from "@/lib/countries";
import { getCatalogSwr, setCatalogSwr, invalidateCatalogSwr } from "@/lib/clientCatalogSwr";
import { campusPhotoSrc, onWikimediaThumbError } from "@/lib/wikimediaThumb";
import { localizeCity, localizeCountry, localizeMajorOrField } from "@/lib/catalogLocalizer";
import { CountryFlag } from "@/components/CountryFlag";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { DEFAULT_PERSONAL_UNIVERSITY_SORT, type PersonalUniversitySort } from "@/lib/universitySort";
import { notifyApplicationsChanged } from "@/lib/applicationEvents";
import { withFeatureMessages } from "@/i18n/messages";

const UniversityDetail = dynamic(
  () => withFeatureMessages(import("./UniversityDetail")).then((m) => m.UniversityDetail),
  {
    loading: () => (
      <div className="h-96 animate-pulse rounded-overlay border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-surface" />
    ),
  },
);
import { DegreeLevelLabel } from "./DegreeLevelLabel";
import { formatDegreeLevel } from "@/lib/degreeLevels";
import { MatchBreakdownStrip } from "./MatchBreakdownStrip";
import { DecisionPillStrip } from "./DecisionPillStrip";
import { MatchEvidenceBadge } from "./MatchEvidenceBadge";
import type { MatchBreakdown } from "@/lib/matching";
import type { UniversityCardSummary } from "@/lib/universityCardSummary";
import type { SourcedQsRanking } from "@/lib/universityRank";
import { normalizeDegreeLevel } from "@/lib/degreeLevels";
import { Pagination } from "./Pagination";
import { useResponsivePerPage } from "@/hooks/useResponsivePerPage";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { formatMoney, formatNumber, formatPercent } from "@/lib/format";
import { fitBadgeClass } from "@/lib/fitBadge";
import { ScrollRegion } from "@/components/ui/hubs";
import { AppNote } from "./AppNote";
import {
  Search,
  Globe,
  GraduationCap,
  DollarSign,
  Award,
  Filter,
  Check,
  ChevronDown,
  Plus,
  Columns,
  ExternalLink,
  Briefcase,
  Star,
  BookOpen,
  Sparkles,
  Languages,
  X,
  CheckCircle2,
  CalendarDays,
  AlertCircle,
  Eye,
  RefreshCw,
  Zap,
  Loader2
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { BottomSheet } from "@/components/ui/BottomSheet";

export interface University {
  id: number;
  academicRequirements?:ResolvedAcademicDecisionInput;
  name: string;
  country: string;
  city: string;
  flagEmoji: string;
  worldRanking: number | null;
  qsRanking?: SourcedQsRanking | null;
  cardSummary?: UniversityCardSummary;
  estimatedChance?: { percentage: null; reason: "profile_required" | "insufficient_validated_outcomes" };
  degreeLevel: string | null;
  programMajor: string;
  annualTuitionUsd: number | null;
  annualLivingEstUsd: number | null;
  minGpa: number | null;
  minIelts: number | null;
  minSat?: number | null;
  acceptanceRate: number | null;
  postStudyWorkVisaYears: number | null;
  /**
   * Published application fee. The USD mirror is resolved server-side by
   * `resolvedUsdUniversityCosts`; a fee in another currency without a mirror
   * stays NULL and is never shown as $0 (spec §14).
   */
  applicationFee?: number | null;
  applicationFeeCurrency?: string | null;
  applicationFeeUsd?: number | null;
  description: string | null;
  highlights: string | null;
  /** Set by the API when the prose could not be translated (Phase Z rule). */
  descriptionSourceLanguage?: "en" | null;
  highlightsSourceLanguage?: "en" | null;
  websiteUrl: string | null;
  imageUrl: string | null;
  matchScore?: number | null;
  matchReasons?: string[];
  matchIssues?: string[];
  /** Unclamped total before the display clamp (one decimal). */
  matchRawScore?: number | null;
  programmeDiscovery?:{status:string;programmeCount:number;selectedProgrammeId:number|null;selectedProgrammeName:string|null};
  /**
   * The exact arithmetic behind the score: the unrounded total, one component
   * per scoring dimension (2-dp points), and how many dimensions had data.
   * Null for anonymous visitors (there is no profile to compare against).
   */
  matchBreakdown?: MatchBreakdown | null;
  sourceUrl?: string | null;
  sourceTitle?: string | null;
  sourceLastVerifiedAt?: string | null;
  universityType?: string | null;
}

const MAX_ANNUAL_TUITION_USD = 150_000;

const UNIVERSITY_FILTER_COUNTRIES = withQsTop200Countries([
  "United States",
  "United Kingdom",
  "Canada",
  "Germany",
  "Singapore",
  "Australia",
  "Switzerland",
  "Netherlands",
  "Japan",
  "Israel",
]);

interface UniversityExplorerProps {
  activeProfile: StudentProfile | null;
  savedUniIds: Set<number>;
  onSaveUniversity: (uniId: number) => Promise<void>;
  onUnsaveUniversity: (uniId: number) => Promise<void>;
  /**
   * Spec §34 — the global search (Ctrl+K) can ask the explorer to open one
   * specific university. It broadcasts a window event rather than threading a
   * prop through the page, so the palette and the explorer stay decoupled.
   */
  autoOpenUniversityId?: number | null;
  detailRef?: (element: HTMLDivElement | null) => void;
  /**
   * Priority 4.1 — "Start Application" posts to /api/applications and then
   * opens the workspace. The hub owns navigation, so the explorer stays usable
   * on its own (both props are optional and the button simply reports success
   * inline when no navigator is wired up).
   */
  onNavigate?: (id: string) => void;
  onApplicationStarted?: (applicationId: number, universityName: string) => void;
  /**
   * Pillar 5.1 — the score-booster micro-pill opens the profile editor so a
   * missing GPA/IELTS is one click from fixing (never a dead-end hint).
   */
  onOpenProfileModal?: () => void;
}

export function UniversityExplorer({
  activeProfile,
  savedUniIds,
  onSaveUniversity,
  onUnsaveUniversity,
  autoOpenUniversityId,
  detailRef,
  onNavigate,
  onApplicationStarted,
  onOpenProfileModal,
}: UniversityExplorerProps) {
  const t = useTranslations("university");
  const tCommon = useTranslations("common");
  const tDegrees = useTranslations("degrees");
  const tCountry = useTranslations("countryNames");
  const { locale } = useLocaleContext();

  const [universities, setUniversities] = useState<University[]>([]);
  const [fetchError, setFetchError] = useState("");
  // `loading` is the FIRST load (skeleton cards); `refreshing` is every later
  // filter/page change, where the current cards stay on screen — the grid must
  // not collapse and reflow the page on every click.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState("");
  /**
   * Priority 4.1 — one-click application launcher. Which card is mid-request
   * (so its button shows a spinner and cannot be double-clicked) and whether
   * the last attempt failed. Both are per-card, never global: a student starts
   * one application at a time but must see the outcome on the card they clicked.
   */
  const [startingUniId, setStartingUniId] = useState<number | null>(null);
  const [startError, setStartError] = useState("");

  const memoryKey="sb:explore:v2:"+(activeProfile?.id??"guest");
  const [initial]=useState(()=>{
    try{
      const r=JSON.parse(sessionStorage.getItem(memoryKey)||"{}");
      if(!r||typeof r.q!=="string"||Date.now()-r.time>3600000||!["match_desc","chance_desc","best_desc"].includes(r.order))return null;
      return r as {q:string;country:string;type:string;level:string;cap:number;rank:number|null;ielts:number|null;page:number;order:PersonalUniversitySort};
    }catch{return null}
  });
  const [lite,setLite]=useState(()=>typeof document!=="undefined"&&document.documentElement.hasAttribute("data-sb-lite"));
  const [images,allow]=useState<number[]>([]);
  useEffect(()=>{
    const sync=()=>setLite(document.documentElement.hasAttribute("data-sb-lite"));
    const ob=new MutationObserver(sync);ob.observe(document.documentElement,{attributes:true,attributeFilter:["data-sb-lite"]});
    const frame=requestAnimationFrame(sync);
    return ()=>{ob.disconnect();cancelAnimationFrame(frame)};
  },[]);
  const restoreY=useRef<number|null>(null);
  const [search, setSearch] = useState(initial?.q??"");
  // Only the text box is debounced (220 ms). Dropdowns, chips, page clicks and
  // the committed slider value fire immediately — the old 300 ms setTimeout on
  // EVERY fetch was a constant, needless lag on initial open and pagination.
  const [suggestions,setSuggestions]=useState<{key:string;rows:SchoolHit[]}>();
  const [debouncedSearch, setDebouncedSearch] = useState(initial?.q??"");
  const [selectedCountry, setSelectedCountry] = useState(initial?.country??"All");
  const [selectedType, setSelectedType] = useState(initial?.type??"All");
  const [selectedLevel, setSelectedLevel] = useState(initial?.level??"All");
  // `maxTuition` drives the live label; `committedMaxTuition` is what the
  // request uses, so dragging the slider doesn't fire a request per pixel.
  const [maxTuition, setMaxTuition] = useState<number>(initial?.cap??MAX_ANNUAL_TUITION_USD);
  const [committedMaxTuition, setCommittedMaxTuition] = useState<number>(initial?.cap??MAX_ANNUAL_TUITION_USD);
  // Quick-filter chips that map onto existing API filters.
  const [maxRank, setMaxRank] = useState<number | null>(initial?.rank??null);
  const [ieltsMax, setIeltsMax] = useState<number | null>(initial?.ielts??null);

  // Compare List
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  // Detail view + sorting
  const [selectedUniId, setSelectedUniId] = useState<number | null>(null);

  // Global search → deep-open this university. The prop changes, so the
  // selection is adjusted during render (React's documented "derive state from
  // a prop" pattern) rather than in an effect, which would cost an extra
  // render pass for every keystroke of the command palette.
  const [lastAutoOpenId, setLastAutoOpenId] = useState<number | null>(null);
  useEffect(()=>{const show=(event:Event)=>{const id=(event as CustomEvent<number>).detail;if(Number.isSafeInteger(id)&&id>0)setSelectedUniId(id)};window.addEventListener("sb-atlas-school",show);return()=>window.removeEventListener("sb-atlas-school",show)},[]);
  if (autoOpenUniversityId != null && autoOpenUniversityId !== lastAutoOpenId) {
    setLastAutoOpenId(autoOpenUniversityId);
    setSelectedUniId(autoOpenUniversityId);
  }
  const [sortBy, setSortBy] = useState<PersonalUniversitySort>(initial?.order??DEFAULT_PERSONAL_UNIVERSITY_SORT);
  const [admissionDataUnavailable, setAdmissionDataUnavailable] = useState(false);

  // Pagination: exactly 8 rows per page on every screen. The grid below is
  // `grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3`, so 8 / 16 / 24 cards.
  const perPage = useResponsivePerPage({ base: 1, lg: 2, "2xl": 3 });
  const [page, setPage] = useState(initial?.page??1);
  useEffect(()=>{
    try{sessionStorage.setItem(memoryKey,JSON.stringify({q:debouncedSearch,country:selectedCountry,type:selectedType,level:selectedLevel,cap:committedMaxTuition,rank:maxRank,ielts:ieltsMax,order:sortBy,page,time:Date.now()}))}catch{}
  },[memoryKey,debouncedSearch,selectedCountry,selectedType,selectedLevel,committedMaxTuition,maxRank,ieltsMax,sortBy,page]);
  useEffect(()=>{
    if(selectedUniId!=null||loading||restoreY.current===null)return;
    const frame=requestAnimationFrame(()=>{window.scrollTo(0,restoreY.current??0);restoreY.current=null});
    return()=>cancelAnimationFrame(frame);
  },[selectedUniId,loading]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const resultsTopRef = useRef<HTMLDivElement>(null);

  // Compare selections may span multiple pages - the modal loads the full
  // filtered list on open so every selected university appears in the table.
  const [comparePool, setComparePool] = useState<University[] | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  // Debouncing lives in the INPUT HANDLERS, not in an effect: typing schedules
  // one commit 220 ms later, dragging the slider schedules one 200 ms later,
  // and releasing the handle commits immediately. The state writes therefore
  // happen in response to a user action (React's own rule for effects), while
  // the network request still fires exactly once per settled value.
  const searchDebounceRef = useRef<number | null>(null);
  const tuitionDebounceRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current);
      if (tuitionDebounceRef.current !== null) window.clearTimeout(tuitionDebounceRef.current);
    },
    [],
  );

  const onSearchInput = (value: string, immediate = false) => {
    setSearch(value);
    if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current);
    if (immediate || !value.trim()) {
      searchDebounceRef.current = null;
      setDebouncedSearch(value);
      return;
    }
    searchDebounceRef.current = window.setTimeout(() => {
      searchDebounceRef.current = null;
      setDebouncedSearch(value);
    }, 220);
  };

  const onTuitionInput = (value: number) => {
    // The label follows the handle immediately; only the request waits.
    setMaxTuition(value);
    if (tuitionDebounceRef.current !== null) window.clearTimeout(tuitionDebounceRef.current);
    tuitionDebounceRef.current = window.setTimeout(() => {
      tuitionDebounceRef.current = null;
      setCommittedMaxTuition(value);
    }, 200);
  };

  const commitTuition = (value: number) => {
    if (tuitionDebounceRef.current !== null) {
      window.clearTimeout(tuitionDebounceRef.current);
      tuitionDebounceRef.current = null;
    }
    setMaxTuition(value);
    setCommittedMaxTuition(value);
  };

  // Restart numbering from page 1 whenever the result-set identity changes
  // (filters, search, sort, profile, or page size). Adjusted during render
  // (the React-endorsed alternative to a reset effect), so the fetch below
  // always fires once - already with the correct page.
  const resultKey = [
    activeProfile?.id,
    activeProfile?.degreeLevel,
    selectedCountry,
    selectedType,
    selectedLevel,
    committedMaxTuition,
    debouncedSearch,
    sortBy,
    maxRank,
    ieltsMax,
    perPage,
    // Switching en↔uz↔ru refetches: the response language follows the request.
    locale,
    // Any score-relevant profile edit (GPA, IELTS, major, budget, …) forms a
    // new result set identity, so every card re-scores immediately.
    profileMatchFingerprint(activeProfile),
  ].join("|");
  const [prevResultKey, setPrevResultKey] = useState(resultKey);
  if (resultKey !== prevResultKey) {
    setPrevResultKey(resultKey);
    setPage(1);
  }

  // Shared filter params (no pagination) - reused by the compare modal so it
  // loads the same filtered list the grid is paginating through.
  const buildFilterParams = () => {
    const params = new URLSearchParams({ view: "expanded" });
    if (activeProfile?.id) params.set("profileId", activeProfile.id.toString());
    if (selectedCountry !== "All") params.set("country", selectedCountry);
    if (selectedType !== "All") params.set("type", selectedType);
    // For an active student, the catalogue is always locked to the degree
    // selected in their profile. Guests may still use the level filter.
    const effectiveLevel = activeProfile?.degreeLevel || selectedLevel;
    if (effectiveLevel !== "All") params.set("degreeLevel", effectiveLevel);
    if (committedMaxTuition < MAX_ANNUAL_TUITION_USD) params.set("maxTuition", committedMaxTuition.toString());
    if (debouncedSearch.trim()){
      params.set("search",debouncedSearch.trim());
      params.set("includeSuggestions","1");
    }
    // ALWAYS send the selected order. Omitting the default let the API apply
    // "personal match" whenever a profile existed, which silently overrode QS.
    params.set("sort", activeProfile ? sortBy : "rank_asc");
    if (maxRank != null) params.set("maxRank", maxRank.toString());
    if (ieltsMax != null) params.set("ielts", ieltsMax.toString());
    // Explicit locale: the API localizes the response AND the SWR cache key
    // (params.toString()) splits per language, so cached rows never mix.
    params.set("locale", locale);
    return params;
  };

  // True once a response has been rendered — from then on the existing cards
  // stay mounted during a refresh instead of being replaced by a placeholder.
  const hasLoadedRef = useRef(false);
  const fetchEpochRef = useRef(0);

  // Profile edits must re-score what is on screen. Cached slices were computed
  // from the OLD profile data, so drop them before the fingerprint refetch —
  // placed before the fetch effect on purpose (effects run in order).
  const profileFingerprint = profileMatchFingerprint(activeProfile);
  const prevFingerprintRef = useRef(profileFingerprint);
  useEffect(() => {
    if (prevFingerprintRef.current !== profileFingerprint) {
      prevFingerprintRef.current = profileFingerprint;
      invalidateCatalogSwr();
    }
  }, [profileFingerprint]);

  const fetchUniversities = async (signal?: AbortSignal) => {
    // StrictMode may clean up before its queued microtask starts. Such a call
    // must not supersede a live request or write loading/cache state.
    if (signal?.aborted) return;
    const epoch = ++fetchEpochRef.current;
    const isCurrent = () => epoch === fetchEpochRef.current && !signal?.aborted;
    const params = buildFilterParams();
    params.set("page", page.toString());
    params.set("perPage", perPage.toString());
    const queryKey = params.toString();

    const cached = getCatalogSwr<{
      universities: University[]; suggestions?:SchoolHit[];
      total: number;
      totalPages: number;
      page?: number;
      admissionDataUnavailable?: boolean;
    }>("universities", queryKey);

    if (cached) {
      hasLoadedRef.current = true;
      setUniversities(cached.data.universities);
      setSuggestions({key:debouncedSearch.trim(),rows:cached.data.suggestions??[]});
      setAdmissionDataUnavailable(cached.data.admissionDataUnavailable === true);
      setTotalCount(cached.data.total);
      setTotalPages(cached.data.totalPages);
      setLoading(false);
      setRefreshing(false);
      setFetchError("");
      // Fresh enough (< 15 s): render it and skip the request entirely.
      // Older: render it instantly and refresh in the background.
      if (!cached.shouldRevalidate) return;
    } else if (hasLoadedRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setFetchError("");
    try {
      const res = await fetch(`/api/universities?${queryKey}`, { signal });
      const data = await res.json();
      if (!isCurrent()) return;
      hasLoadedRef.current = true;
      if (!res.ok) {
        // Show the real server error instead of a misleading empty message.
        if (data?.error?.includes("does not exist") || data?.error?.includes("column") || data?.error?.includes("out of date")) {
          setFetchError(t("exSchemaError"));
        } else {
          setFetchError(data?.error || t("exLoadError"));
        }
        setUniversities([]);
        setSuggestions(undefined);
        return;
      }
      if (data.universities) {
        const nextTotal =
          typeof data.total === "number" ? data.total : data.universities.length;
        const nextTotalPages =
          typeof data.totalPages === "number" ? Math.max(1, data.totalPages) : 1;
        const missingAdmissionData = data.admissionDataUnavailable === true;
        setUniversities(data.universities);
        setSuggestions({key:debouncedSearch.trim(),rows:data.suggestions??[]});
        setAdmissionDataUnavailable(missingAdmissionData);
        setTotalCount(nextTotal);
        setTotalPages(nextTotalPages);
        setCatalogSwr("universities", queryKey, {
          universities: data.universities, suggestions:data.suggestions,
          total: nextTotal,
          totalPages: nextTotalPages,
          page: data.page,
          admissionDataUnavailable: missingAdmissionData,
        });
        // The server clamps out-of-range pages - sync so the UI numbering
        // always matches the returned slice.
        if (typeof data.page === "number" && data.page !== page) {
          setPage(data.page);
        }
      }
    } catch (err: unknown) {
      if (!isCurrent()) return;
      // An aborted request is a superseded request, not a failure: the newer
      // one is already in flight and will render the correct slice.
      if (err instanceof Error && err.name === "AbortError") return;
      console.error("Error fetching universities:", err);
      if (!cached) {
        setFetchError(err instanceof Error ? err.message : t("exLoadError"));
      }
    } finally {
      // In particular, an old AbortError must not hide a newer request's
      // loading indicator or publish an apparently settled empty catalogue.
      if (isCurrent()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  // Fire immediately on every committed change; the previous in-flight request
  // is aborted so a slow response can never overwrite a newer one.
  useEffect(() => {
    const controller = new AbortController();
    // Started in a microtask: the effect body itself must not call setState
    // synchronously (React's rule for effects — the first state write is the
    // "refreshing" flag at the top of the fetch).
    void Promise.resolve().then(() => fetchUniversities(controller.signal));
    const refresh=()=>{if(!controller.signal.aborted)void fetchUniversities(controller.signal)};
    window.addEventListener("online",refresh);
    return () => { window.removeEventListener("online",refresh);controller.abort(); fetchEpochRef.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeProfile?.id,
    activeProfile?.degreeLevel,
    selectedCountry,
    selectedType,
    selectedLevel,
    committedMaxTuition,
    debouncedSearch,
    sortBy,
    maxRank,
    ieltsMax,
    page,
    perPage,
    locale,
    // GPA / IELTS / SAT / major / countries / budget edits change the score,
    // so the cards must be fetched again — not just the SWR cache cleared.
    profileFingerprint,
  ]);

  const filteredUniversities = universities;

  /**
   * Priority 4.1 — "Start Application": create the application row, then hand
   * the workspace to the hub. The POST is the same one the tracker uses, so the
   * new row arrives with its checklist seeded by the requirements engine on the
   * server rather than by a client-side guess.
   */
  const startApplication = async (uni: University) => {
    if (!activeProfile) {
      setStartError(t("startAppNeedsProfile"));
      return;
    }
    if (startingUniId != null) return; // one request at a time
    setStartingUniId(uni.id);
    setStartError("");
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: activeProfile.id,
          universityId: uni.id,
          universityName: uni.name,
          programName: uni.programMajor || undefined,
          status: "preparing",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        // A free-plan cap or a duplicate is a real answer, not a crash: show it
        // inline on the card the student clicked.
        setStartError(
          typeof data?.error === "string" && data.error.trim() ? data.error : t("startAppFailed")
        );
        return;
      }
      notifyApplicationsChanged(activeProfile.id);
      const applicationId = Number(data?.application?.id);
      setNotice(t("startAppDone", { name: uni.name }));
      if (Number.isInteger(applicationId) && applicationId > 0) {
        onApplicationStarted?.(applicationId, uni.name);
        onNavigate?.("applications/workspace");
      }
    } catch {
      setStartError(t("startAppFailed"));
    } finally {
      setStartingUniId(null);
    }
  };

  const toggleCompare = (id: number) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      } else {
        if (prev.length >= 4) {
          // No native alert(): an inline, dismissible banner tells the student
          // the same thing without freezing the page.
          setNotice(t("exCompareLimit"));
          return prev;
        }
        return [...prev, id];
      }
    });
  };

  // Quick-filter chips -------------------------------------------------------
  const quickFiltersActive =
    maxRank != null ||
    ieltsMax != null ||
    committedMaxTuition !== MAX_ANNUAL_TUITION_USD ||
    selectedCountry !== "All" ||
    selectedType !== "All" ||
    selectedLevel !== "All" ||
    debouncedSearch.trim() !== "" ||
    sortBy !== DEFAULT_PERSONAL_UNIVERSITY_SORT;

  /**
   * Phone (< 640px): the six filter controls used to stack above the first
   * university card, pushing it ~550px down the screen. The search box and
   * the quick chips stay visible; the secondary controls collapse behind one
   * button that reports how many filters are active.
   */
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const activeFilterCount =
    (selectedCountry !== "All" ? 1 : 0) +
    (selectedType !== "All" ? 1 : 0) +
    (selectedLevel !== "All" ? 1 : 0) +
    (committedMaxTuition !== MAX_ANNUAL_TUITION_USD ? 1 : 0) +
    (maxRank != null ? 1 : 0) +
    (ieltsMax != null ? 1 : 0);

  const resetFilters = () => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    commitTuition(MAX_ANNUAL_TUITION_USD);
    setSearch("");
    setDebouncedSearch("");
    setSelectedCountry("All");
    setSelectedType("All");
    setSelectedLevel("All");
    setMaxRank(null);
    setIeltsMax(null);
    setSortBy(DEFAULT_PERSONAL_UNIVERSITY_SORT);
    setNotice("");
  };

  const setLowTuition = () => {
    commitTuition(5000);
    setMaxRank(null);
  };

  // Auto-dismiss the compare notice so it never lingers over the results.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(id);
  }, [notice]);

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openCompareModal = async () => {
    setShowCompareModal(true);
    // Compare the selected records directly, including selections from prior pages.
    setCompareLoading(true);
    try {
      const params = new URLSearchParams({ ids: compareIds.join(","), perPage: "4", view: "expanded" });
      if (activeProfile?.id) params.set("profileId", String(activeProfile.id));
      const res = await fetch(`/api/universities?${params}`);
      const data = await res.json();
      setComparePool(res.ok && Array.isArray(data.universities) ? data.universities : universities);
    } catch {
      setComparePool(universities);
    } finally {
      setCompareLoading(false);
    }
  };

  const comparedUniversities = (comparePool ?? universities).filter((u) =>
    compareIds.includes(u.id),
  );

  // Canonicalise aliases only for the control's selected value; requests and
  // API records keep their original labels. Unknown is never changed to All.
  const lockedLevel = normalizeDegreeLevel(activeProfile?.degreeLevel) ?? activeProfile?.degreeLevel;
  const activeLevel = activeProfile?.degreeLevel || (selectedLevel !== "All" ? selectedLevel : null);

  function renderUniversityFilters(idPrefix: string) {
    return (
      <>
{/* Country Filter */}
          <div>
            <select
              value={selectedCountry}
              onChange={(e) => setSelectedCountry(e.target.value)}
              aria-label={t("exCountryAll")}
              data-scholly-help="country"
              className="min-h-11 w-full rounded-surface border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:text-sm"
            >
              <option value="All">{t("exCountryAll")}</option>
              {UNIVERSITY_FILTER_COUNTRIES.map((country) => {
                const countryKey = countryTranslationKey(country);
                const countryOption = qsCountryOption(country);
                return (
                  <option key={country} value={country}>
                    {countryOption ? `${countryOption.flag} ` : ""}{countryKey ? tCountry(countryKey) : country}
                  </option>
                );
              })}
            </select>
          </div>

          {/* University type — unknown catalogue types remain visible only in All. */}
          <div>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              aria-label={t("uniType")}
              data-scholly-help="universityType"
              className="min-h-11 w-full rounded-surface border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 sm:text-sm"
            >
              <option value="All">{t("exTypeAll")}</option>
              <option value="Public">{t("exTypePublic")}</option>
              <option value="Private">{t("exTypePrivate")}</option>
            </select>
          </div>

          {/* Level Filter */}
          <div>
            <select
              value={lockedLevel || selectedLevel}
              onChange={(e) => setSelectedLevel(e.target.value)}
              disabled={Boolean(lockedLevel)}
              aria-label={t("exLevelAria")}
              data-scholly-help="degree"
              className="min-h-11 w-full rounded-surface border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 sm:text-sm"
            >
              {(!lockedLevel || lockedLevel === "All") && <option value="All">{t("exLevelAll")}</option>}
              <option value="Bachelor">🎓 <DegreeLevelLabel value="Bachelor" /></option>
              <option value="Master">🎓 <DegreeLevelLabel value="Master" /></option>
              <option value="PhD">🎓 <DegreeLevelLabel value="PhD" /></option>
              {lockedLevel === "Diploma" && <option value="Diploma">🎓 <DegreeLevelLabel value="Diploma" /></option>}
              {lockedLevel && !normalizeDegreeLevel(lockedLevel) && (
                <option value={lockedLevel}><DegreeLevelLabel value={lockedLevel} /></option>
              )}
            </select>
          </div>

          {/* Max Tuition Slider */}
          <div data-scholly-help="tuition" className="bg-slate-50 px-3 py-1.5 rounded-surface border border-slate-200 flex flex-col justify-center">
            <div className="flex justify-between items-center text-xs font-semibold text-slate-700">
              <label htmlFor={`${idPrefix}-max-tuition`}>{t("exMaxTuition")}</label>
              <span className="text-indigo-600 font-bold">${formatNumber(maxTuition, { placeholder: "0", suffix: "/yr" })}</span>
            </div>
            <input
              id={`${idPrefix}-max-tuition`}
              type="range"
              data-scholly-help="tuition"
              min="5000"
              max={MAX_ANNUAL_TUITION_USD}
              step="5000"
              value={maxTuition}
              onChange={(e) => onTuitionInput(Number(e.target.value))}
              // Releasing the handle commits at once — no need to wait out the
              // debounce once the student has stopped dragging.
              onMouseUp={(e) => commitTuition(Number((e.target as HTMLInputElement).value))}
              onTouchEnd={(e) => commitTuition(Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => commitTuition(Number((e.target as HTMLInputElement).value))}
              className="w-full accent-indigo-600 cursor-pointer h-1.5 mt-1"
            />
          </div>
      </>
    );
  }

  if (selectedUniId != null) {
    return (
      <div ref={detailRef} data-university-detail="">
      {activeProfile && <Shelf route="universities/search" savedIds={savedUniIds} profileId={activeProfile.id} quiet />}
      <UniversityDetail
        key={selectedUniId}
        universityId={selectedUniId}
        activeProfile={activeProfile}
        saved={savedUniIds.has(selectedUniId)}
        onToggleSave={() => savedUniIds.has(selectedUniId) ? onUnsaveUniversity(selectedUniId) : onSaveUniversity(selectedUniId)}
        onEditProfile={onOpenProfileModal}
        onBack={() => setSelectedUniId(null)}
        onNavigate={onNavigate}
        onApplicationStarted={onApplicationStarted}
      />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Search & Filter toolbar — ONE compact card. The hub header above
          already owns this screen's <h1> + intro paragraph, so the explorer
          no longer repeats them as a giant title block: the localized
          section name lives inline in the toolbar (still an <h2> for the
          outline, still rendered for SSR and screen readers). */}
      <div className="space-y-3 rounded-overlay border border-slate-200 bg-white p-3 shadow-xs sm:p-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
            <Search className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
            <span className="min-w-0 break-words">{t("exTitle")}</span>
          </h2>
          {activeProfile ? (
            <span className="hidden min-w-0 break-words text-xs text-slate-500 lg:inline">
              {t("exFilteredBy", { profile: activeProfile.name || t("exProfileFallback") })}
            </span>
          ) : null}
          {refreshing && (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              {t("exRefreshing")}
            </span>
          )}
          {compareIds.length > 0 && (
            <Button variant="unstyled"
              onClick={openCompareModal}
              className="ml-auto flex min-h-11 items-center gap-2 rounded-surface bg-gradient-to-r from-indigo-600 to-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-md transition-all hover:shadow-indigo-200"
            >
              <Columns className="h-4 w-4" />
              {t("exCompareSelected", { count: compareIds.length })}
            </Button>
          )}
        </div>

        {activeProfile && <Shelf route="universities/search" savedIds={savedUniIds} profileId={activeProfile.id} />}

        {/* Search and ordering stay visible on phones. The remaining filters
            use the mobile sheet and share the same state with the desktop controls. */}
        <div className="grid grid-cols-1 items-start gap-3 pt-2 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
          {/* Text Search — always visible, on every screen size. */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 z-10 h-4 w-4 text-slate-500" />
            <UniversitySuggest matches={suggestions} value={search} label={t("exSearchPlaceholder")} open={setSelectedUniId} change={onSearchInput} style="min-h-11 w-full rounded-surface border border-slate-200 py-2 pl-9 pr-3 text-sm focus:ring-2 focus:ring-indigo-500"/>
          </div>

          <select
            value={activeProfile ? sortBy : "rank_asc"}
            onChange={(e) => setSortBy(e.target.value as PersonalUniversitySort)}
            aria-label={t("exSortLabel")}
            aria-describedby="university-sort-description"
            disabled={!activeProfile}
            data-scholly-help="sort"
            className="min-h-11 w-full min-w-0 rounded-surface border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-600 dark:border-slate-700 dark:bg-surface"
          >
            {activeProfile ? (
              <>
                <option value="best_desc">{t("exSortBest")}</option>
                <option value="match_desc">{t("exSortMatch")}</option>
                <option value="chance_desc">{t("exSortChanceDesc")}</option>
              </>
            ) : <option value="rank_asc">{t("exSortRank")}</option>}
          </select>

          {/* Phone-only toggle: how many filters are currently narrowing the list. */}
          <Button variant="unstyled"
            type="button"
            onClick={() => setMobileFiltersOpen(true)}
            aria-expanded={mobileFiltersOpen}
            aria-controls="university-filter-sheet"
            data-scholly-help="filters"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-surface border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-indigo-300 hover:text-indigo-700 sm:hidden"
          >
            <Filter className="h-4 w-4" />
            <span className="break-words text-center">{t("exFiltersAndSort")}</span>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-xs font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </Button>

          {/* Desktop filters stay in their original compact grid. Phone
              controls are rendered in the sheet below from the same state. */}
          <div id="university-filters" className="hidden sm:contents">
            {renderUniversityFilters("university")}
          </div>
        </div>

        <small id="university-sort-description" className="block text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {activeProfile ? t(`exSortDescription.${sortBy}`) : t("exSortProfileRequired")}
        </small>
        {activeProfile && sortBy !== "match_desc" && admissionDataUnavailable && !loading && !refreshing && !fetchError && (
          <small role="status" className="block text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t("exSortAdmissionDataUnavailable")}
          </small>
        )}

        <BottomSheet
          id="university-filter-sheet"
          open={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          title={t("exFiltersAndSort")}
          footer={(
            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" onClick={resetFilters}>{t("exResetFilters")}</Button>
              <Button onClick={() => setMobileFiltersOpen(false)}>
                {tCommon("showResults")} ({formatNumber(totalCount)})
              </Button>
            </div>
          )}
        >
          <div className="grid grid-cols-1 gap-4">{renderUniversityFilters("mobile-university")}</div>
        </BottomSheet>

        {/* One-click quick filters + reset */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="unstyled"
            type="button"
            onClick={() => {
              setMaxRank((prev) => (prev === 50 ? null : 50));
              setIeltsMax(null);
            }}
            aria-pressed={maxRank === 50}
            className={`min-h-9 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
              maxRank === 50
                ? "border-indigo-500 bg-indigo-600 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            }`}
          >
            🏆 {t("exQuickTop50")}
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={() => {
              setLowTuition();
            }}
            aria-pressed={committedMaxTuition === 5000}
            className={`min-h-9 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
              committedMaxTuition === 5000
                ? "border-emerald-500 bg-emerald-700 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
            }`}
          >
            💰 {t("exQuickLowTuition")}
          </Button>
          <Button variant="unstyled"
            type="button"
            onClick={() => {
              setIeltsMax((prev) => (prev === 6.5 ? null : 6.5));
              setMaxRank(null);
            }}
            aria-pressed={ieltsMax === 6.5}
            className={`min-h-9 rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
              ieltsMax === 6.5
                ? "border-sky-500 bg-sky-700 text-white"
                : "border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-300 hover:text-sky-700"
            }`}
          >
            🗣️ {t("exQuickIelts")}
          </Button>
          {quickFiltersActive && (
            <Button variant="unstyled"
              type="button"
              onClick={resetFilters}
              className="flex min-h-9 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
              {t("exResetFilters")}
            </Button>
          )}
        </div>

        {/* Inline, dismissible replacement for alert() — comparing more than
            three universities is a limit, not an error worth a browser popup. */}
        {notice && (
          <div
            role="status"
            className="flex items-start justify-between gap-3 rounded-surface border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
          >
            <span className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {notice}
            </span>
            <Button variant="unstyled"
              type="button"
              onClick={() => setNotice("")}
              aria-label={t("exDismiss")}
              className="rounded-control p-1 text-amber-700 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* The application launcher reports its own outcome inline: a free-plan
            cap or a network failure belongs on the page, not in an alert(). */}
        {startError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-surface border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <span className="flex min-w-0 items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words whitespace-normal">{startError}</span>
            </span>
            <Button variant="unstyled"
              type="button"
              onClick={() => setStartError("")}
              aria-label={t("exDismiss")}
              className="rounded-control p-1 text-rose-700 hover:bg-rose-100"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {/* Pillar 3.2 — the shortlist is never a dead end: once universities
          are saved, the next logical steps are one click away right here. */}
      {savedUniIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-overlay border border-indigo-200/80 bg-indigo-50/60 px-3 py-2.5 dark:border-indigo-400/30 dark:bg-indigo-500/10">
          <p className="min-w-0 flex-1 break-words text-sm font-extrabold text-indigo-800 dark:text-indigo-200">
            {t("exShortlistBanner", { count: savedUniIds.size })}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="unstyled"
              type="button"
              onClick={() => onNavigate?.("universities/outlook")}
              className="inline-flex min-h-11 items-center rounded-surface border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 dark:border-indigo-400/40 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-slate-800"
            >
              <span className="min-w-0 break-words">{t("exCompareOutlook")}</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => onNavigate?.("scholarships/browse")}
              className="inline-flex min-h-11 items-center rounded-surface border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 dark:border-indigo-400/40 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-slate-800"
            >
              <span className="min-w-0 break-words">{t("exFindScholarships")}</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => onNavigate?.("applications/tracker")}
              className="inline-flex min-h-11 items-center rounded-surface border border-indigo-200 bg-white px-3 py-1.5 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 dark:border-indigo-400/40 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-slate-800"
            >
              <span className="min-w-0 break-words">{t("exManageApplications")}</span>
            </Button>
          </div>
        </div>
      )}

      {/* Results Count & Active Info */}
      <div ref={resultsTopRef} className="flex items-center justify-between gap-2 text-xs text-slate-500 px-1 scroll-mt-4">
        <span>
          {activeLevel ? <b><DegreeLevelLabel value={activeLevel} /> — </b> : null}
          {t("exResultsCount", {
            from: totalCount === 0 ? 0 : (page - 1) * perPage + 1,
            to: (page - 1) * perPage + filteredUniversities.length,
            total: totalCount,
          })}
        </span>
        <span className="shrink-0">{t("exPageOf", { page, totalPages })}</span>
      </div>

      {/* University Cards Grid */}
      {loading ? (
        // First load: a skeleton grid that matches the real card footprint, so
        // the page never jumps when the data lands.
        <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 2xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-[420px] animate-pulse rounded-overlay border border-slate-200 bg-white dark:border-slate-700 dark:bg-surface"
            >
              <div className="h-40 w-full rounded-t-2xl bg-slate-200 dark:bg-slate-700" />
              <div className="space-y-3 p-4">
                <div className="h-4 w-3/4 rounded-control bg-slate-200 dark:bg-slate-700" />
                <div className="h-3 w-1/2 rounded-control bg-slate-200 dark:bg-slate-700" />
                <div className="h-20 w-full rounded-surface bg-slate-100 dark:bg-slate-800" />
                <div className="h-3 w-2/3 rounded-control bg-slate-200 dark:bg-slate-700" />
              </div>
            </div>
          ))}
          <span className="sr-only">{t("exLoading")}</span>
        </div>
      ) : fetchError ? (
        <div className="p-8 text-center bg-white rounded-overlay border border-rose-200">
          <p className="text-sm font-bold text-rose-700 mb-2">{t("exLoadFailed")}</p>
          <p className="text-sm text-slate-600 break-all">{fetchError}</p>
          <Button variant="unstyled"
            onClick={() => void fetchUniversities()}
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700"
          >
            {t("exTryAgain")}
          </Button>
        </div>
      ) : filteredUniversities.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-white rounded-overlay border border-slate-200">
          {t("exEmpty")}
          {quickFiltersActive&&<div className="mt-3"><Button variant="outline" onClick={resetFilters}>{t("exResetFilters")}</Button></div>}
        </div>
      ) : (
        // Refreshing keeps the current cards mounted (dimmed + inert) instead
        // of collapsing the page into a placeholder box.
        <div
          className={`grid auto-rows-fr grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 2xl:grid-cols-3 transition-opacity duration-150 ${
            refreshing ? "pointer-events-none opacity-60" : ""
          }`}
          aria-busy={refreshing}
        >
          {filteredUniversities.map((uni) => {
            const isSaved = savedUniIds.has(uni.id);
            const isCompared = compareIds.includes(uni.id);

            // Semantic tier (emerald / indigo / amber / neutral) — not one
            // hardcoded blue for a 99% and a 41% alike.
            const matchBadgeColor = fitBadgeClass(uni.matchScore);
            const majorFields = localizeMajorOrField(uni.programMajor, locale)
              .split(",")
              .map((field) => field.trim())
              .filter(Boolean);
            const visibleMajorFields = majorFields.slice(0, 3).join(", ");
            const remainingMajorFields = Math.max(0, majorFields.length - 3);

            let highlightsList: string[] = [];
            try {
              const parsed = uni.highlights ? JSON.parse(uni.highlights) : [];
              highlightsList = Array.isArray(parsed) ? parsed : [];
            } catch {
              highlightsList = [];
            }

            return (
              <div
                key={uni.id}
                data-university-id={uni.id}
                data-scholly-help="university"
                className="group flex h-full flex-col justify-between overflow-hidden rounded-overlay border border-slate-200 bg-white shadow-xs transition-all hover:border-indigo-300 hover:shadow-lg dark:border-slate-700 dark:bg-surface dark:hover:border-indigo-500/50"
              >
                {/* Top Image Banner — a taller banner on a phone, where the
                    card is the only thing on the row. */}
                <div className="relative h-44 w-full overflow-hidden bg-slate-100 md:h-40">
                  {uni.imageUrl&&lite&&!images.includes(uni.id)?<Button variant="unstyled" type="button" className="grid h-full w-full place-content-center bg-well font-semibold" onClick={()=>allow(old=>[...old,uni.id])}>{locale==="uz"?"Rasmni ko‘rish":locale==="ru"?"Показать фото":"Load photo"}</Button>:uni.imageUrl ? (
                    <Image
                      src={campusPhotoSrc(uni.imageUrl, 640)}
                      onError={onWikimediaThumbError(uni.imageUrl)}
                      crossOrigin="anonymous"
                      alt={`${uni.name} — ${uni.city}, ${uni.country}`}
                      width={640}
                      height={320}
                      unoptimized
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-5xl select-none">
                      {resolveCountryCode(uni.country, uni.flagEmoji) ? (
                        <CountryFlag country={uni.country} flagEmoji={uni.flagEmoji} size="xl" />
                      ) : (
                        "🎓"
                      )}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/20 to-transparent" />

                  {/* Match Score Badge */}
                  <div className="absolute left-3 right-[8rem] top-3 flex flex-wrap items-center gap-1.5">
                    <span data-scholly-help="fit" className={`px-2.5 py-1 rounded-full text-xs font-bold border shadow-xs ${matchBadgeColor}`}>
                      {uni.matchScore != null ? t("exMatchPct", { score: uni.matchScore }) : t("exMatchUnavailable")}
                    </span>
                  </div>

                  {uni.qsRanking ? (
                    <a href={uni.qsRanking.sourceUrl} target="_blank" rel="noopener noreferrer"
                      aria-label={t("exQsRank", { year: uni.qsRanking.year, rank: uni.qsRanking.label })}
                      className="absolute top-3 right-3 flex items-center gap-1 rounded-full border border-white/10 bg-slate-900/90 px-2.5 py-1 text-xs font-bold text-amber-300 hover:underline focus-visible:outline-2 focus-visible:outline-white">
                      <Star className="h-3 w-3 fill-amber-300" aria-hidden />
                      {t("exQsRank", { year: uni.qsRanking.year, rank: uni.qsRanking.label })}
                    </a>
                  ) : (
                    <span className="absolute right-3 top-3 max-w-[9rem] rounded-full bg-slate-900/90 px-2.5 py-1 text-right text-xs font-medium text-slate-200">{t("exQsUnavailable")}</span>
                  )}

                  {/* Title & Country Overlay */}
                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <div className="text-xs font-medium text-slate-200 flex items-center gap-1">
                      <CountryFlag country={uni.country} flagEmoji={uni.flagEmoji} size="xs" />
                      <span>{localizeCity(uni.city, locale)}, {localizeCountry(uni.country, locale)}</span>
                    </div>
                    <h3 className="line-clamp-2 min-h-10 break-words font-bold text-base leading-tight drop-shadow-xs">{uni.name}</h3>
                  </div>
                </div>

                {/* Card Content Body */}
                <div className="flex flex-1 flex-col space-y-3 p-4">
                  <div className="flex flex-1 flex-col">
                    {/* Card discipline — three chips at most, then "+N".
                        The card used to stack a major chip, an institution
                        type, a degree line and a Top-300 signal on top of the
                        three overlay badges. The hidden ones are named in the
                        "+N" tooltip and spelled out in the details drawer. */}
                    {(() => {
                      const metaChips: { key: string; label: string; node: React.ReactNode }[] = [];
                      if (visibleMajorFields) {
                        metaChips.push({
                          key: "major",
                          label: `${visibleMajorFields}${remainingMajorFields > 0 ? ` +${remainingMajorFields}` : ""}`,
                          node: (
                            <span className="inline-block max-w-full break-words whitespace-normal rounded-control border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                              {visibleMajorFields}
                              {remainingMajorFields > 0 && <span> +{remainingMajorFields}</span>}
                            </span>
                          ),
                        });
                      }
                      if (uni.universityType) {
                        metaChips.push({
                          key: "type",
                          label: uni.universityType,
                          node: (
                            <span className="inline-flex max-w-full break-words rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:border-border-strong dark:bg-control dark:text-ink-body">
                              {uni.universityType}
                            </span>
                          ),
                        });
                      }
                      if (uni.degreeLevel) {
                        const degreeLabel = formatDegreeLevel(uni.degreeLevel, tDegrees);
                        metaChips.push({
                          key: "degree",
                          label: degreeLabel,
                          node: (
                            <span className="inline-flex max-w-full break-words rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              {degreeLabel}
                            </span>
                          ),
                        });
                      }
                      // Pillar 5.1 — a rank-verified state-scholarship signal.
                      // El-Yurt Umidi funds applicants admitted to top-ranked
                      // universities; ≤300 on the catalogue's QS-based ranking
                      // is a CRITERION MATCH, never a promise of an award.
                      if (uni.qsRanking && uni.qsRanking.upperRank <= 300) {
                        const top300Label = t("exTop300Badge").replace(/^🇺🇿\s*/, "");
                        metaChips.push({
                          key: "top300",
                          label: top300Label,
                          node: (
                            <span className="inline-flex max-w-full items-center gap-1.5 rounded-control border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-bold leading-snug text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
                              <CountryFlag country="Uzbekistan" size="xs" />
                              <span className="min-w-0 break-words">{top300Label}</span>
                            </span>
                          ),
                        });
                      }
                      const visibleChips = metaChips.slice(0, 3);
                      const hiddenChips = metaChips.slice(visibleChips.length);
                      if (metaChips.length === 0) return null;
                      return (
                        <div className="mb-2 flex flex-wrap items-center gap-1.5">
                          {visibleChips.map((chip) => (
                            <span key={chip.key} className="inline-flex min-w-0 max-w-full">
                              {chip.node}
                            </span>
                          ))}
                          {hiddenChips.length > 0 && (
                            <span
                              className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              title={hiddenChips.map((chip) => chip.label).join(" · ")}
                            >
                              +{hiddenChips.length}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {/* Pillar 5.1 — the % is only as sharp as the profile.
                        A logged-in student missing score data gets a one-click
                        route to fixing it, plus the exact recovery a
                        below-minimum dimension currently costs. */}
                    {activeProfile &&
                      (() => {
                        const bd = uni.matchBreakdown;
                        if (!bd) return null;
                        const missingData = bd.comparedDimensions < 4;
                        const penalties = bd.components
                          .filter((c) => c.compared && c.points < 0 && (c.key === "english" || c.key === "gpa"))
                          .reduce((gain, c) => gain + Math.abs(c.points), 0);
                        if (!missingData && penalties <= 0) return null;
                        return (
                          <div className="mb-2 flex flex-wrap items-center gap-1.5">
                            {missingData && onOpenProfileModal && (
                              <Button variant="unstyled"
                                type="button"
                                onClick={onOpenProfileModal}
                                className="inline-flex min-h-11 max-w-full items-center rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-xs font-bold leading-snug text-indigo-700 transition-colors hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500"
                              >
                                <span className="min-w-0 break-words">{t("exScoreBoosterHint")}</span>
                              </Button>
                            )}
                            {penalties > 0 && (
                              <p className="inline-flex max-w-full items-center rounded-full bg-amber-50 px-2.5 py-1 text-sm font-bold leading-snug text-amber-800 ring-1 ring-inset ring-amber-200">
                                <span className="min-w-0 break-words">
                                  {t("exBoosterGain", { points: penalties.toFixed(1) })}
                                </span>
                              </p>
                            )}
                          </div>
                        );
                      })()}

                    {/* Priority 4.1 — the three comparisons that decide whether
                        this university is worth an application fee, already
                        done: eligibility, budget, post-study work visa. */}
                    <DecisionPillStrip
                      university={uni}
                      profile={activeProfile}
                      className="mb-2.5"
                    />

                    <div className="mt-auto grid gap-2 rounded-surface border border-indigo-200/70 bg-indigo-50/60 px-3 py-2.5 text-sm text-ink-body dark:border-slate-700 dark:bg-slate-900">
                      {uni.cardSummary?.programme && (
                        <div className="flex items-start gap-2">
                          <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
                          <div className="min-w-0">
                            <small className="block text-xs font-medium">{t("exVerifiedProgramme")}</small>
                            <a href={uni.cardSummary.programme.sourceUrl} target="_blank" rel="noopener noreferrer"
                              className="line-clamp-2 break-words font-bold text-ink-heading hover:underline">{uni.cardSummary.programme.name}</a>
                            {uni.cardSummary.programme.degreeLevel && <small className="block text-xs">
                              {formatDegreeLevel(uni.cardSummary.programme.degreeLevel, tDegrees)}
                            </small>}
                          </div>
                        </div>
                      )}
                      {uni.cardSummary?.deadline && (
                        <div className="flex items-start gap-2">
                          <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
                          <div className="min-w-0">
                            <small className="block text-xs font-medium">{t("exPublishedDeadline")}</small>
                            <a href={uni.cardSummary.deadline.sourceUrl} target="_blank" rel="noopener noreferrer" className="block break-words font-bold text-ink-heading hover:underline">
                              {new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(uni.cardSummary.deadline.date + "T12:00:00Z"))}
                            </a>
                            <small className="line-clamp-2 break-words text-xs">{uni.cardSummary.deadline.category}{uni.cardSummary.deadline.programmeName
                              ? " · " + uni.cardSummary.deadline.programmeName : ""}</small>
                          </div>
                        </div>
                      )}
                      {uni.cardSummary?.programme?.tuition && (
                        <div className="flex items-start gap-2">
                          <DollarSign className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden />
                          <div className="min-w-0">
                            <small className="block text-xs font-medium">{t("exProgrammeTuition")}</small>
                            <a href={uni.cardSummary.programme.tuition.sourceUrl} target="_blank" rel="noopener noreferrer" className="break-words font-bold text-ink-heading hover:underline">
                              {t("exFeeValue", { amount: formatMoney(uni.cardSummary.programme.tuition.amount, uni.cardSummary.programme.tuition.currency),
                                period: t(uni.cardSummary.programme.tuition.period === "year" ? "exFeeYear" : uni.cardSummary.programme.tuition.period === "semester" ? "exFeeSemester" : "exFeeTotal") })}
                            </a>
                            <small className="block text-xs">{uni.cardSummary.programme.tuition.sourceTitle || t("exFeeScope")}</small>
                          </div>
                        </div>
                      )}
                      {uni.cardSummary?.admissionsUrl && (
                        <a href={uni.cardSummary.admissionsUrl} target="_blank" rel="noopener noreferrer"
                          className="flex min-h-9 items-center justify-between gap-2 rounded-control font-bold text-indigo-700 hover:underline dark:text-indigo-200">
                          {t("exOfficialAdmissions")} <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        </a>
                      )}
                    </div>
                    <div className="mt-2 mb-3 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 rounded-control px-1 text-sm text-ink-body">
                      <strong className="text-ink-heading">{t("exEstimatedChance")}</strong>
                      <span>{uni.estimatedChance?.reason === "profile_required" && !activeProfile
                        ? t("exChanceSignIn") : t("exChanceInsufficientEvidence")}</span>
                    </div>

                    {/* Secondary diagnostics, collapsed by default. A NATIVE
                        <details> is used (not a state toggle) on purpose: the
                        children stay in the static SSR markup that the render
                        checks assert, while the browser shows only the summary
                        row until the student asks for the arithmetic. */}
                    <details className="group mt-0 rounded-surface border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
                      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded-control text-xs font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 dark:text-slate-200 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 break-words">{t("exCardDetails")}</span>
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="mt-2 space-y-2 border-t border-slate-200/70 pt-2 text-slate-600 dark:border-slate-800/60">
                        <dl className="grid grid-cols-2 gap-2 text-sm">
                          <div><dt>{t("exAnnualTuition")}</dt><dd className="font-semibold">{formatMoney(uni.annualTuitionUsd, "USD", { placeholder: t("notSpecified") })}</dd></div>
                          <div><dt>{t("exLivingEst")}</dt><dd className="font-semibold">{formatMoney(uni.annualLivingEstUsd, "USD", { placeholder: t("notSpecified") })}</dd></div>
                        </dl>
                        <div className="text-sm"><EvidenceNote compact label="GPA" fact={uni.academicRequirements?.evidence.gpa??null}/><EvidenceNote compact label="IELTS" fact={uni.academicRequirements?.evidence.ielts??null}/>
                          {(uni.minGpa!=null||uni.minIelts!=null)&&<p className="mt-2 text-sm text-slate-500">{t("recordedCatalogueValue")}: {uni.minGpa!=null?`GPA ${uni.minGpa} (${t("scoreScaleNotRecorded")})`:""}{uni.minIelts!=null?` · IELTS ${uni.minIelts}`:""}</p>}
                        </div>
                        {uni.description && uni.descriptionSourceLanguage === "en" && (
                          <p className="inline-flex items-center gap-1 rounded-control bg-slate-200/70 px-1.5 py-0.5 text-sm font-semibold text-slate-700 dark:bg-slate-700/60 dark:text-slate-200">
                            <Languages className="h-3 w-3 shrink-0" aria-hidden />
                            <span>{t("sourceLanguageLabel")}</span>
                          </p>
                        )}
                        {uni.description && (
                          <p
                            className="break-words text-sm leading-relaxed text-slate-600"
                            lang={uni.descriptionSourceLanguage === "en" ? "en" : undefined}
                          >
                            {uni.description}
                          </p>
                        )}

                        {highlightsList.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {highlightsList.map((hl, i) => (
                              <span key={`highlight-${i}`} className="text-xs bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded-control">
                                ✓ {hl}
                              </span>
                            ))}
                          </div>
                        )}
                        {highlightsList.length > 0 && uni.highlightsSourceLanguage === "en" && (
                          <p className="inline-flex items-center gap-1 rounded-control bg-slate-200/70 px-1.5 py-0.5 text-sm font-semibold text-slate-700 dark:bg-slate-700/60 dark:text-slate-200">
                            <Languages className="h-3 w-3 shrink-0" aria-hidden />
                            <span>{t("sourceLanguageLabel")}</span>
                          </p>
                        )}

                        {/* Why this match (spec §23) */}
                        {(uni.matchReasons?.length || uni.matchIssues?.length) && (
                          <div className="space-y-1">
                            {uni.matchReasons?.map((r, i) => (
                              <p key={`r${i}`} className="text-sm text-emerald-700 flex items-start gap-1">
                                <CheckCircle2 className="h-3 w-3 mt-0.5 shrink-0" />
                                <span><b>{t("exWhyMatch")}</b> {r}</span>
                              </p>
                            ))}
                            {uni.matchIssues?.map((r, i) => (
                              <p key={`p${i}`} className="text-sm text-amber-700 flex items-start gap-1">
                                <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                                <span><b>{t("exWhyLower")}</b> {r}</span>
                              </p>
                            ))}
                          </div>
                        )}

                        {/* Exact arithmetic: every scoring dimension with the
                            points it contributed. Nothing here is rounded-control into
                            vagueness — the components add up to the score on
                            the card header. */}
                        {/* An institution-wide acceptance rate is not this
                            student's chance and is no longer printed as one. */}
                        {uni.matchBreakdown && (
                          <MatchEvidenceBadge
                            comparedDimensions={uni.matchBreakdown.comparedDimensions}
                            totalDimensions={uni.matchBreakdown.totalDimensions}
                            evidenceCoveragePct={uni.matchBreakdown.evidenceCoveragePct}
                            evidenceLevel={uni.matchBreakdown.evidenceLevel}
                          />
                        )}
                        <MatchBreakdownStrip breakdown={uni.matchBreakdown} />

                        {/* Post-study Work Permit (NULL = not specified) */}
                        <div className="flex items-center justify-between text-xs border-t border-slate-200/70 pt-2 dark:border-slate-800/60 text-slate-600">
                          <span className="flex items-center gap-1 font-medium">
                            <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
                            {t("exPsWorkVisa")}
                          </span>
                          <strong className="text-slate-900 font-bold dark:text-slate-100">{formatNumber(uni.postStudyWorkVisaYears, { suffix: " Years" })}</strong>
                        </div>

                        {/* Source credibility footnote */}
                        <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-200/70 pt-2 dark:border-slate-800/60">
                          {uni.sourceUrl ? (
                            <a
                              href={uni.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 items-center gap-1 text-slate-500 transition-colors hover:text-indigo-600"
                            >
                              <ExternalLink className="h-3 w-3" /> {t("sourceLink")}
                            </a>
                          ) : (
                            <span className="text-slate-500">{t("exSourcePending")}</span>
                          )}
                          {uni.sourceLastVerifiedAt ? (
                            <span className="text-slate-500">
                              {t("lastVerifiedDate")}: {new Date(uni.sourceLastVerifiedAt).toLocaleDateString(locale)}
                            </span>
                          ) : uni.sourceUrl ? (
                            <span className="text-slate-500">{t("lastVerifiedDate")}: —</span>
                          ) : null}
                        </div>

                        {/* Priority 4.1 — the application launcher lives with
                            the decision data it follows: read the breakdown,
                            then start. Same one-click POST, no extra row in
                            the card footer. */}
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => void startApplication(uni)}
                          disabled={startingUniId != null}
                          title={
                            activeProfile
                              ? t("startAppHint", { name: uni.name })
                              : t("startAppNeedsProfile")
                          }
                          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-surface bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {startingUniId === uni.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          ) : (
                            <Zap className="h-3.5 w-3.5" aria-hidden />
                          )}
                          {t("startApp")}
                        </Button>
                      </div>
                    </details>
                  </div>

                  {/* Footer — ONE row, one primary CTA. Shortlist, compare and
                      the official site are compact icon/pill actions; nothing
                      wraps into a second line of competing buttons. */}
                  <div className="flex shrink-0 items-center gap-1.5 border-t border-slate-200/80 pt-3 dark:border-slate-700/80">
                    <Button variant="unstyled"
                      onClick={() => {restoreY.current=window.scrollY;setSelectedUniId(uni.id)}}
                      className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-surface bg-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-700"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      {t("exViewUniversity")}
                    </Button>

                    {isSaved ? (
                      <Button variant="unstyled"
                        onClick={() => onUnsaveUniversity(uni.id)}
                        title={t("exSaved")}
                        className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-surface border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-bold text-emerald-800 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span className="max-sm:hidden">{t("exSaved")}</span>
                      </Button>
                    ) : (
                      <Button variant="unstyled"
                        onClick={() => onSaveUniversity(uni.id)}
                        title={t("exShortlist")}
                        className="flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-surface border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500/40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span className="max-sm:hidden">{t("exShortlist")}</span>
                      </Button>
                    )}

                    <label
                      title={t("exCompare")}
                      className={`flex min-h-11 min-w-11 cursor-pointer select-none items-center justify-center gap-1.5 rounded-surface border px-2.5 text-sm transition-colors ${
                        isCompared
                          ? "border-indigo-300 bg-indigo-50 font-bold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/20 dark:text-indigo-200"
                          : "border-slate-200 bg-slate-50 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isCompared}
                        onChange={() => toggleCompare(uni.id)}
                        className="rounded-control border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="max-sm:hidden">{t("exCompare")}</span>
                    </label>

                    <a
                      href={uni.websiteUrl ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-surface border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-indigo-300"
                      title={t("exVisitPortal")}
                      aria-label={t("exVisitPortal")}
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Numbered pages (Google-style). Renders nothing while loading, on
          error, when empty, or when everything fits on a single page. */}
      {!loading && !fetchError && filteredUniversities.length > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={handlePageChange}
        />
      )}

      {/* The end of the list is where a student decides to apply, so the
          "verify this" line belongs here as well: tuition, rankings, deadlines
          and requirement numbers come from the catalogue and can age. */}
      {!loading && !fetchError && filteredUniversities.length > 0 && (
        <AppNote kind="catalogue" className="border-t border-slate-200 pt-3" />
      )}

      {/* Side-by-Side Comparison Modal
          Phone: a bottom sheet the student swipes sideways through — the
          metric names stay pinned on the left, so the numbers never lose
          their label. Tablet and up: the centred dialog of before. */}
      {showCompareModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto sb-overlay-shade backdrop-blur-xs flex items-end justify-center sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-t-3xl bg-white shadow-2xl overflow-hidden border border-slate-200 sm:rounded-overlay">
            <div className="bg-gradient-to-r from-indigo-700 to-blue-700 text-white px-6 py-4 flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Columns className="h-5 w-5" />
                {t("exCompareTitle")}
              </h3>
              <Button variant="unstyled"
                onClick={() => setShowCompareModal(false)}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-control text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <ScrollRegion label={t("exCompare")} className="p-4 sm:p-6 overflow-x-auto">
              {compareLoading ? (
                <p className="py-8 text-center text-sm font-medium text-slate-500">
                  {t("exCompareLoading")}
                </p>
              ) : (
              <>
              <details className="mb-4 rounded-control bg-well p-3">
                <summary className="cursor-pointer font-semibold">{t("exAnnualTuition")} + {t("exMLivingExpenses")} · USD</summary>
                {comparedUniversities.map(u=>{
                  const sum=u.annualTuitionUsd==null||u.annualLivingEstUsd==null?null:u.annualTuitionUsd+u.annualLivingEstUsd;
                  const max=Math.max(1,...comparedUniversities.map(c=>c.annualLivingEstUsd!=null&&c.annualTuitionUsd!=null?c.annualLivingEstUsd+c.annualTuitionUsd:0));
                  return <div className="mt-3" key={u.id}><div className="flex justify-between gap-2 text-sm"><span>{u.name}</span><b>{sum==null?"—":"$"+sum.toLocaleString()}</b></div>
                  {sum!=null&&<progress className="w-full accent-indigo-600" aria-label={u.name} max={max} value={sum}/>}</div>
                })}
              </details>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="sticky left-0 z-10 bg-white py-3 px-4 font-bold text-slate-500 w-1/4 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMetric")}</th>
                    {comparedUniversities.map((u) => (
                      <th key={u.id} className="py-3 px-4 font-bold text-slate-900 text-sm w-1/4">
                        <div className="flex items-center gap-1">
                          <CountryFlag country={u.country} flagEmoji={u.flagEmoji} size="xs" />
                          <span>{u.name}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMWorldRanking")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 font-bold text-indigo-600">{u.qsRanking ? t("exQsRank", { year: u.qsRanking.year, rank: u.qsRanking.label }) : t("notSpecified")}</td>
                    ))}
                  </tr>
                  <tr><td className="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-slate-500">{t("academicReqs")}</td>{comparedUniversities.map(u=><td key={u.id} className="px-4 py-3"><DecisionPillStrip university={u} profile={activeProfile} compact/></td>)}</tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMMatchScore")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 font-bold text-blue-700">
                        {u.matchScore != null ? t("exMatchPct", { score: u.matchScore }) : t("exMatchUnavailable")}
                        {u.matchBreakdown && (
                          <MatchEvidenceBadge
                            comparedDimensions={u.matchBreakdown.comparedDimensions}
                            totalDimensions={u.matchBreakdown.totalDimensions}
                            evidenceCoveragePct={u.matchBreakdown.evidenceCoveragePct}
                            evidenceLevel={u.matchBreakdown.evidenceLevel}
                            className="mt-1 block w-fit"
                          />
                        )}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMAnnualTuition")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className={"py-2.5 px-4 font-bold "+compareTone(comparedUniversities.map(c=>c.annualTuitionUsd),u.annualTuitionUsd)}>{formatMoney(u.annualTuitionUsd, "USD")}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMLivingExpenses")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className={"py-2.5 px-4 font-bold "+compareTone(comparedUniversities.map(c=>c.annualLivingEstUsd),u.annualLivingEstUsd)}>{formatMoney(u.annualLivingEstUsd, "USD", { suffix: "/yr" })}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMPsWorkVisa")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 font-bold text-amber-700">{formatNumber(u.postStudyWorkVisaYears, { placeholder: "—", suffix: " Years" })}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMMinGpa")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 text-slate-900">{u.academicRequirements?.summary.gpa?`${u.academicRequirements.summary.gpa.single} / ${u.academicRequirements.summary.gpa.unit}`:t("notSpecified")}<EvidenceNote compact label="GPA" fact={u.academicRequirements?.evidence.gpa??null}/>{u.minGpa!=null&&<p className="mt-1 text-sm text-slate-500">{t("recordedCatalogueValue")}: {u.minGpa} ({t("scoreScaleNotRecorded")})</p>}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMMinIelts")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 text-slate-900">{u.academicRequirements?.summary.ielts?.single??t("notSpecified")}<EvidenceNote compact label="IELTS" fact={u.academicRequirements?.evidence.ielts??null}/>{u.minIelts!=null&&<p className="mt-1 text-sm text-slate-500">{t("recordedCatalogueValue")}: {u.minIelts}</p>}</td>
                    ))}
                  </tr>
                  <tr>
                    <td className="sticky left-0 z-10 bg-white py-2.5 px-4 font-semibold text-slate-500 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.08)]">{t("exMAcceptanceRate")}</td>
                    {comparedUniversities.map((u) => (
                      <td key={u.id} className="py-2.5 px-4 text-slate-900">{formatPercent(u.acceptanceRate, { placeholder: "—" })}</td>
                    ))}
                  </tr>
                </tbody>
              </table></>
              )}
            </ScrollRegion>
            <div className="border-t border-slate-100 px-6 py-3">
              <AppNote kind="catalogue" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
