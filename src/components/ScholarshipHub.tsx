"use client";
import {visit} from "@/lib/returnPath";
import {AwardCoverageNote} from "@/components/AwardCoverageNote";

import React, { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ScholarshipFiltersPanel } from "@/components/ScholarshipFilters";
import { StudentProfile } from "./Navbar";
import { Pagination } from "./Pagination";
import { useResponsivePerPage } from "@/hooks/useResponsivePerPage";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import type { Locale } from "@/i18n/config";
import { CountryFlag } from "@/components/CountryFlag";
import { EvidenceNote } from "@/components/EvidenceNote";
import type { PresentedFact } from "@/lib/factPresentation";
import {
  localizeCountry,
  localizeCoverageType,
  localizeDegreeLevel,
  localizeScholarshipProvider,
  localizeScholarshipTitle,
} from "@/lib/catalogLocalizer";
import {
  EMPTY_SCHOLARSHIP_FACETS,
  EMPTY_SCHOLARSHIP_FILTERS,
  SCHOLARSHIP_CHANCE_OPTIONS,
  SCHOLARSHIP_FIT_OPTIONS,
  SCHOLARSHIP_GROUP_OPTIONS,
  SCHOLARSHIP_PRIMARY_SORTS,
  parseScholarshipDegreeLevels,
  scholarshipActiveFilterCount,
  scholarshipStatusMessageKey,
  type ScholarshipFacets,
  type ScholarshipFilters,
  type ScholarshipGroupOption,
  type ScholarshipSortOption,
} from "@/lib/scholarshipFilters";
import { 
  Award, 
  Search, 
  DollarSign, 
  Calendar, 
  CheckCircle2,
  Bookmark,
  ExternalLink, 
  Check, 
  Sparkles,
  BookOpen,
  ChevronDown,
  Filter,
  AlertCircle,
  Wallet,
  Loader2,
  ArrowRight,
  ArrowUpDown,
  Layers,
  RotateCcw,
  X
} from "lucide-react";
import { formatMoney } from "@/lib/format";
import { AppNote } from "@/components/AppNote";
import { MatchEvidenceBadge } from "@/components/MatchEvidenceBadge";
import { fitBadgeClass } from "@/lib/fitBadge";
import { MatchBreakdownStrip } from "@/components/MatchBreakdownStrip";
import { formatScholarshipDate, scholarshipOfficialAction, publishedYearlyScholarshipUsd, SCHOLARSHIP_ACTIONABLE_STATUSES } from "@/lib/scholarshipBrowsing";
import { scholarshipFundingPayload } from "@/lib/scholarshipChecks";
import { getCatalogSwr, setCatalogSwr, invalidateCatalogSwr } from "@/lib/clientCatalogSwr";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import type { MatchBreakdown } from "@/lib/matching";
import { Button } from "@/components/ui/Button";
import { BottomSheet } from "@/components/ui/BottomSheet";

export interface Scholarship {
  id: number;
  title: string;
  provider: string;
  country: string;
  coverageType: string;
  amountUsdValue: number | null;
  awardAmount?: number | null;
  awardCurrency?: string | null;
  awardPeriod?: string | null;
  awardBasis?: string | null;
  deadline: string | null;
  opensOn?: string | null;
  closesOn?: string | null;
  applicationUrl?: string | null;
  degreeLevels: string;
  eligibleMajors: string;
  minGpa?: number | null;
  minIelts?: number | null;
  financialNeedBased?: boolean | null;
  meritBased?: boolean | null;
  description: string;
  requirements: string;
  websiteUrl: string;
  verificationStatus?: string | null;
  matchScore?: number | null;
  requirementFacts?: (PresentedFact & { fieldKey: string })[];
  matchBreakdown?: MatchBreakdown | null;
  isEligible?: boolean;
  /**
   * Published-gate verdict (meets / below / unknown). Renamed in the UI to
   * "requirement status": it compares the award's published minimums with the
   * saved profile — it is not eligibility, and not a chance of being awarded.
   */
  chanceBucket?: string | null;
  /** The match score in three bands (strong / good / low). */
  fitBucket?: string | null;
  /** Match score of the university this award belongs to, when it links one. */
  universityMatchScore?: number | null;
  /** Combined fit + university + requirement-status number the list is ordered by. */
  relevanceScore?: number | null;
  // Why this match (spec §22)
  matchReasons?: string[];
  matchIssues?: string[];
  // Computed application status (spec §6)
  computedStatus?: string;
  statusLabel?: string;
  expectedLabel?: string | null;
  // Saved-university coverage (Module 1) — present on personalised payloads.
  coveredUniversities?: string[];
  coverageState?:"applicable"|"not_applicable"|"unknown";
  coversSavedUni?: boolean;
  isFullForSavedUni?: boolean;
  sourceUrl?: string | null;
  sourceTitle?: string | null;
  sourceLastVerifiedAt?: string | null;
  /** §4 field-level trust envelope from /api/scholarships. */
  evidence?: Record<string, PresentedFact>;
}

type HubTranslator = (key: string, values?: Record<string, string | number>) => string;

/** Award value label. Every branch is translated (uz/ru included) — the
 *  numeric amount alone is language-neutral, so it keeps `formatMoney`. */
export function awardLabel(s: Scholarship, t: HubTranslator, locale: Locale = "en"): string {
  if (s.awardBasis === "need_based") return t("awardNeedBased");
  if (s.awardBasis === "full_tuition") return t("awardFullTuition");
  if (s.awardBasis === "variable") return t("awardVariable");
  const suffix = s.awardPeriod === "year" ? t("perYear")
    : s.awardPeriod === "month" ? t("perMonth")
    : s.awardPeriod === "semester" ? t("perSemester")
    : s.awardPeriod === "one_time" ? ` · ${t("oneTimeAward")}`
    : s.awardPeriod === "total" ? ` · ${t("totalAward")}`
    : "";
  if (s.awardAmount != null && s.awardAmount > 0) {
    return formatMoney(s.awardAmount, s.awardCurrency, { suffix });
  }
  // A stored zero is the legacy sentinel for an unpublished cash value.
  if (s.amountUsdValue != null && s.amountUsdValue > 0) return formatMoney(s.amountUsdValue, "USD", { suffix });
  return s.coverageType && s.coverageType !== "Unspecified"
    ? localizeCoverageType(s.coverageType, locale)
    : t("awardNotSpecified");
}

/**
 * Filter state survives a trip to a scholarship's own page: the hub remembers
 * the last selection for this tab session, so "back to all scholarships"
 * returns to the list the student was reading — not to a blank catalogue.
 */
const SCHOLARSHIP_FILTER_STORAGE_KEY = "scholarbridge_scholarship_filters";

function readStoredFilters(): {
  filters: ScholarshipFilters;
  sortBy: ScholarshipSortOption;
  groupBy: ScholarshipGroupOption;
  search: string;
  savedForProfile: number | null;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SCHOLARSHIP_FILTER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<{
      filters: Partial<ScholarshipFilters>;
      sortBy: ScholarshipSortOption;
      groupBy: ScholarshipGroupOption;
      search: string;
      savedForProfile: number;
    }>;
    const stored = parsed?.filters ?? {};
    const stringsOnly = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
    return {
      filters: {
        country: typeof stored.country === "string" && stored.country ? stored.country : "All",
        degrees: stringsOnly(stored.degrees),
        coverages: stringsOnly(stored.coverages),
        statuses: stringsOnly(stored.statuses),
        basis: stringsOnly(stored.basis),
        // Personal dimensions: a stored selection survives back-navigation, but
        // never for a value the API would reject.
        chance: stringsOnly(stored.chance).filter((value) =>
          (SCHOLARSHIP_CHANCE_OPTIONS as readonly string[]).includes(value)
        ),
        fit: stringsOnly(stored.fit).filter((value) =>
          (SCHOLARSHIP_FIT_OPTIONS as readonly string[]).includes(value)
        ),
      },
      search: typeof parsed?.search === "string" ? parsed.search.slice(0, 200) : "",
      savedForProfile: typeof parsed?.savedForProfile === "number" ? parsed.savedForProfile : null,
      sortBy: (SCHOLARSHIP_PRIMARY_SORTS as readonly string[]).includes(parsed?.sortBy ?? "")
        ? (parsed?.sortBy as ScholarshipSortOption)
        : "relevance",
      groupBy: SCHOLARSHIP_GROUP_OPTIONS.includes(parsed?.groupBy as ScholarshipGroupOption)
        ? (parsed?.groupBy as ScholarshipGroupOption)
        : "none",
    };
  } catch {
    return null;
  }
}

interface ScholarshipHubProps {
  activeProfile: StudentProfile | null;
  savedScholarshipIds: Set<number>;
  onSaveScholarship: (scholarshipId: number) => Promise<void>;
  onUnsaveScholarship: (scholarshipId: number) => Promise<void>;
  autoFocusScholarship?: { id: number; title: string; requestId: number; country?: string | null } | null;
}

export function ScholarshipHub({
  activeProfile,
  savedScholarshipIds,
  onSaveScholarship,
  onUnsaveScholarship,
  autoFocusScholarship = null,
}: ScholarshipHubProps) {
  const t = useTranslations("scholarshipHub");
  const tCommon = useTranslations("common");
  const { locale } = useLocaleContext();
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  const [fetchError, setFetchError] = useState(false);
  const [retryVersion, setRetryVersion] = useState(0);
  const [saveBusyId, setSaveBusyId] = useState<number | null>(null);
  const [saveError, setSaveError] = useState(false);
  // `loading` = first load (skeletons); `refreshing` = a later filter/page
  // change, where the current cards stay mounted instead of collapsing.
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /**
   * Priority 4.2 — "Add to My Funding Plan". Which card is mid-request, which
   * awards are already in the plan (so the button becomes a confirmation), and
   * any failure, shown inline rather than in a popup.
   */
  const [fundingBusyId, setFundingBusyId] = useState<number | null>(null);
  const [fundingAddedIds, setFundingAddedIds] = useState<Set<number>>(new Set());
  const [fundingError, setFundingError] = useState("");

  const addToFundingPlan = async (scholarship: Scholarship) => {
    if (!activeProfile) {
      setFundingError(t("fundingNeedsProfile"));
      return;
    }
    if (fundingBusyId != null || fundingAddedIds.has(scholarship.id)) return;
    setFundingBusyId(scholarship.id);
    setFundingError("");
    try {
      const payload = scholarshipFundingPayload({
        profileId: activeProfile.id,
        title: scholarship.title,
        provider: scholarship.provider,
        // The catalogue's resolved USD figure (period-normalised server-side).
        // NULL means no published amount — the plan line goes in at 0 so the
        // student can enter the real number rather than us inventing one.
        awardAmountUsd: publishedYearlyScholarshipUsd(scholarship),
        country: scholarship.country,
        deadline: scholarship.computedStatus === "closed" ? null : scholarship.closesOn,
        url: scholarshipOfficialAction(scholarship)?.href,
      });
      const res = await fetch("/api/funding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setFundingError(
          typeof data?.error === "string" && data.error.trim() ? data.error : t("fundingFailed")
        );
        return;
      }
      setFundingAddedIds((prev) => new Set(prev).add(scholarship.id));
    } catch {
      setFundingError(t("fundingFailed"));
    } finally {
      setFundingBusyId(null);
    }
  };

  // Filters
  const [search, setSearch] = useState("");
  // Only the text box is debounced; dropdowns and pagination fire at once.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Catalogue filters, ordering and grouping. Values stay canonical; the panel
  // localizes the labels, so switching language never drops a selection.
  const [filters, setFilters] = useState<ScholarshipFilters>(EMPTY_SCHOLARSHIP_FILTERS);
  const [sortBy, setSortBy] = useState<ScholarshipSortOption>("relevance");
  const [savedOnly, setSavedOnly] = useState(false);
  const [groupBy, setGroupBy] = useState<ScholarshipGroupOption>("none");
  const [facets, setFacets] = useState<ScholarshipFacets>(EMPTY_SCHOLARSHIP_FACETS);
  const [lastFocusRequestId, setLastFocusRequestId] = useState<number | null>(null);
  /**
   * Phones: the faceted panel is a sheet behind one button, so the first
   * scholarship card is not pushed off the screen. From `lg` up the same panel
   * is a sticky sidebar next to the results.
   */
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const showingSaved = Boolean(activeProfile) && savedOnly;
  const savedKey = showingSaved ? [...savedScholarshipIds].sort((a, b) => a - b).join(",") : "";
  const openOnly = filters.statuses.length === 2 && filters.statuses.includes("open") && filters.statuses.includes("rolling");
  const fullOnly = filters.coverages.length === 1 && filters.coverages[0] === "Full Funding";
  const activeFilterCount = scholarshipActiveFilterCount(filters) + Number(showingSaved);
  const effectiveSort = activeProfile || sortBy === "deadline" ? sortBy : "relevance";
  if (autoFocusScholarship && autoFocusScholarship.requestId !== lastFocusRequestId) {
    setLastFocusRequestId(autoFocusScholarship.requestId);
    setSavedOnly(false);
    setSearch(autoFocusScholarship.title);
    // Deep link from global search: commit the term at once — there is nothing
    // to debounce, the student already chose the record.
    setDebouncedSearch(autoFocusScholarship.title);
    // A university detail page can deep-link here with just a country: the
    // catalogue opens pre-filtered to that country's awards.
    setFilters({
      ...EMPTY_SCHOLARSHIP_FILTERS,
      country: autoFocusScholarship.country && !autoFocusScholarship.title ? autoFocusScholarship.country : "All",
    });
  }

  // Pagination: exactly 8 rows per page on every screen. The grid below is
  // `grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3`, so 8 / 16 / 24 cards.
  const perPage = useResponsivePerPage({ base: 1, lg: 2, "2xl": 3 });
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const [storageReady, setStorageReady] = useState(false);

  // Restore the last selection once, on mount: coming back from a detail page
  // lands on the list the student left, not on a reset catalogue. An explicit
  // deep link (global search, university card) always wins over the stored one.
  useEffect(() => {
    let current = true;
    void Promise.resolve().then(() => {
      if (!current) return;
      const stored = autoFocusScholarship ? null : readStoredFilters();
      if (stored) {
        setFilters(stored.filters);
        setSortBy(stored.sortBy);
        setGroupBy(stored.groupBy);
        setSearch(stored.search);
        setDebouncedSearch(stored.search);
        setSavedOnly(activeProfile?.id === stored.savedForProfile);
      }
      setStorageReady(true);
    });
    return () => { current = false; };
    // The first render restores the catalogue; later deep links supply their own state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      window.sessionStorage.setItem(SCHOLARSHIP_FILTER_STORAGE_KEY, JSON.stringify({
        filters, sortBy, groupBy, search: debouncedSearch,
        savedForProfile: showingSaved ? activeProfile?.id : null,
      }));
    } catch {
      // Session storage can be disabled.
    }
  }, [filters, sortBy, groupBy, debouncedSearch, storageReady, showingSaved, activeProfile?.id]);

  // Restart numbering from page 1 whenever the result-set identity changes
  // (filters, search, profile, locale, or page size). Adjusted during render (the
  // React-endorsed alternative to a reset effect), so the debounced fetch
  // below always fires once - already with the correct page.
  const profileFingerprint = profileMatchFingerprint(activeProfile);
  const filtersKey = JSON.stringify(filters);
  const resultKey = [activeProfile?.id, filtersKey, effectiveSort, groupBy, debouncedSearch, perPage, locale, profileFingerprint, showingSaved, savedKey].join("|");
  const [prevResultKey, setPrevResultKey] = useState(resultKey);
  if (resultKey !== prevResultKey) {
    setPrevResultKey(resultKey);
    setPage(1);
  }

  const hasLoadedRef = useRef(false);
  const fetchEpochRef = useRef(0);

  // Profile edits must re-score what is on screen — cached slices were computed
  // from the OLD profile data, so drop them before the fingerprint refetch.
  const prevFingerprintRef = useRef(profileFingerprint);
  useEffect(() => {
    if (prevFingerprintRef.current !== profileFingerprint) {
      prevFingerprintRef.current = profileFingerprint;
      invalidateCatalogSwr();
    }
  }, [profileFingerprint]);

  const fetchScholarships = async (signal: AbortSignal) => {
    if (signal.aborted) return;
    const epoch = ++fetchEpochRef.current;
    const current = () => epoch === fetchEpochRef.current && !signal.aborted;
    setFetchError(false);
    const params = new URLSearchParams({ view: "expanded" });
    if (activeProfile?.id) params.set("profileId", activeProfile.id.toString());
    if (filters.country !== "All") params.set("country", filters.country);
    if (filters.degrees.length > 0) params.set("degree", filters.degrees.join(","));
    if (filters.coverages.length > 0) params.set("coverageTypes", filters.coverages.join(","));
    if (filters.statuses.length > 0) params.set("status", filters.statuses.join(","));
    if (filters.basis.length > 0) params.set("basis", filters.basis.join(","));
    if (showingSaved) params.set("saved", "1");
    if (activeProfile && filters.chance.length > 0) params.set("chance", filters.chance.join(","));
    if (activeProfile && filters.fit.length > 0) params.set("fit", filters.fit.join(","));
    params.set("sort", effectiveSort);
    if (groupBy !== "none") params.set("groupBy", groupBy);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (
      autoFocusScholarship &&
      debouncedSearch.trim().toLocaleLowerCase() === autoFocusScholarship.title.trim().toLocaleLowerCase()
    ) {
      params.set("focusId", String(autoFocusScholarship.id));
    }
    params.set("page", page.toString());
    params.set("perPage", perPage.toString());
    // Facet counts: what each checkbox would return, computed server-side.
    params.set("facets", "1");
    // Explicit locale: the API localizes the response and the SWR cache key
    // (params.toString()) splits per language, so cached rows never mix.
    params.set("locale", locale);
    const query = params.toString();
    const queryKey = showingSaved ? `${query}|${savedKey}` : query;

    const cached = getCatalogSwr<{
      scholarships: Scholarship[];
      total: number;
      totalPages: number;
      page?: number;
      facets?: ScholarshipFacets;
    }>("scholarships", queryKey);

    if (cached) {
      hasLoadedRef.current = true;
      setScholarships(cached.data.scholarships);
      setTotalCount(cached.data.total);
      setTotalPages(cached.data.totalPages);
      if (cached.data.facets) setFacets(cached.data.facets);
      setLoading(false);
      setRefreshing(false);
      // Fresh enough (< 15 s): render it and skip the request entirely.
      // Older: render it instantly and refresh in the background.
      if (!cached.shouldRevalidate) return;
    } else if (hasLoadedRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const res = await fetch(`/api/scholarships?${query}`, { signal });
      if (!res.ok) throw new Error("Scholarship catalogue request failed");
      const data = await res.json();
      if (!current()) return;
      if (!Array.isArray(data.scholarships)) throw new Error("Invalid scholarship response");

      const total = typeof data.total === "number" ? data.total : data.scholarships.length;
      const pages = typeof data.totalPages === "number" ? Math.max(1, data.totalPages) : 1;
      const nextFacets = data.facets ?? EMPTY_SCHOLARSHIP_FACETS;
      hasLoadedRef.current = true;
      setScholarships(data.scholarships);
      setTotalCount(total);
      setTotalPages(pages);
      setFacets(nextFacets);
      setCatalogSwr("scholarships", queryKey, {
        scholarships: data.scholarships, total, totalPages: pages, page: data.page, facets: nextFacets,
      });
      if (typeof data.page === "number" && data.page !== page) setPage(data.page);
    } catch {
      if (!current()) return;
      setScholarships([]);
      setTotalCount(0);
      setTotalPages(1);
      setFetchError(true);
    } finally {
      if (current()) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  // Debounce only what the student types; every other control fires at once.
  // The timer lives in the change handler (not in an effect), so the state
  // write happens in response to the user's keystroke and the request still
  // fires once per settled term.
  const searchDebounceRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current);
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

  // `debouncedSearch` (written by the change handler, or directly by the
  // command palette's deep link) is what the request uses, so the query always
  // matches the filter state the student can see. The previous in-flight
  // request is aborted so a slow response can never overwrite a newer one.
  useEffect(() => {
    if (!storageReady) return;
    const controller = new AbortController();
    // Started in a microtask: the effect body must not call setState
    // synchronously (the fetch begins with the "refreshing" flag).
    void Promise.resolve().then(() => fetchScholarships(controller.signal));
    return () => { controller.abort(); fetchEpochRef.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProfile?.id, filtersKey, effectiveSort, groupBy, debouncedSearch, page, perPage, autoFocusScholarship?.requestId, locale, profileFingerprint, showingSaved, savedKey, retryVersion, storageReady]);

  const resetSearch = () => {
    if (searchDebounceRef.current !== null) window.clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = null;
    setSearch("");
    setDebouncedSearch("");
    setFilters(EMPTY_SCHOLARSHIP_FILTERS);
    setSavedOnly(false);
  };

  const toggleSave = async (id: number, saved: boolean) => {
    if (saveBusyId != null) return;
    setSaveError(false);
    setSaveBusyId(id);
    try {
      await (saved ? onUnsaveScholarship(id) : onSaveScholarship(id));
      invalidateCatalogSwr("scholarships");
    } catch {
      setSaveError(true);
    } finally {
      setSaveBusyId(null);
    }
  };

  const focusScholarshipId = autoFocusScholarship?.id ?? null;
  const focusRequestId = autoFocusScholarship?.requestId ?? null;
  useEffect(() => {
    if (focusScholarshipId === null || loading) return;
    const target = document.querySelector<HTMLElement>(
      `[data-scholarship-id="${focusScholarshipId}"]`
    );
    if (!target) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
  }, [focusRequestId, focusScholarshipId, loading, scholarships]);

  // Search + filters run server-side (see fetchScholarships above) so the
  // numbered pages below always match the filtered result set.
  const filtered = scholarships;

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /**
   * Section heading for the chosen grouping. Labels go through the same
   * localizers as the cards, so "Davlat bo'yicha" reads in the student's
   * language instead of echoing canonical English catalogue values.
   */
  const groupHeading = (scholarship: Scholarship, group: ScholarshipGroupOption): string => {
    switch (group) {
      case "country":
        return localizeCountry(scholarship.country, locale) || t("groupUnknown");
      case "degree": {
        const degrees = parseScholarshipDegreeLevels(scholarship.degreeLevels);
        if (degrees.length === 0) return t("groupAnyDegree");
        return degrees.map((degree) => localizeDegreeLevel(degree, locale) || degree).join(" · ");
      }
      case "coverage":
        return localizeCoverageType(scholarship.coverageType, locale) || t("groupUnspecified");
      case "status":
        return t(scholarshipStatusMessageKey(scholarship.computedStatus));
      default:
        return "";
    }
  };

  const groupControl = (id: string) => (
    <label htmlFor={id} className="grid min-w-0 gap-1 font-semibold text-slate-700 dark:text-slate-300">
      <span className="text-xs">{t("groupLabel")}</span>
      <select
        id={id}
        value={groupBy}
        onChange={(event) => setGroupBy(event.target.value as ScholarshipGroupOption)}
        className="min-h-11 w-full rounded-surface border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-surface"
      >
        {SCHOLARSHIP_GROUP_OPTIONS.map((option) => <option key={option} value={option}>{t(`groupOption.${option}`)}</option>)}
      </select>
    </label>
  );

  const quickFilterClass = "inline-flex min-h-11 items-center gap-1.5 rounded-surface border px-2.5 text-xs font-semibold transition-colors sm:px-3 sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500";

  return (
    <div className="space-y-6">
      {/* Search & Filter toolbar — ONE compact card. The hub header already
          shows the title and intro, so the catalogue repeats neither: the
          localized <h2> stays inline (outline + SSR), the paragraph goes. */}
      <div className="bg-white rounded-overlay p-3 border border-slate-200 shadow-xs space-y-3 sm:p-4">
        <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
          <Award className="h-4 w-4 shrink-0 text-amber-500" aria-hidden />
          <span className="min-w-0 break-words">{t("title")}</span>
        </h2>

        <div className="grid grid-cols-1 items-end gap-3 pt-2 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,18rem)]">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              value={search}
              onChange={(e) => onSearchInput(e.target.value)}
              enterKeyHint="search"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) onSearchInput(e.currentTarget.value, true);
              }}
              className="min-h-11 w-full rounded-surface border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-surface"
            />
          </div>

          {/* Ordering */}
          <div>
            <label htmlFor="scholarship-sort" className="mb-1 block text-sm font-bold uppercase tracking-wide text-slate-500">
              {t("sortLabel")}
            </label>
            <div className="relative">
              <ArrowUpDown className="pointer-events-none absolute left-2.5 top-3.5 h-3.5 w-3.5 text-slate-500" aria-hidden />
              <select
                id="scholarship-sort"
                value={effectiveSort}
                aria-describedby="scholarship-sort-note"
                onChange={(e) => setSortBy(e.target.value as ScholarshipSortOption)}
                className="min-h-11 w-full rounded-surface border border-slate-200 bg-white py-2 pl-8 pr-2 text-sm font-medium text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none sm:text-sm"
              >
                {SCHOLARSHIP_PRIMARY_SORTS.filter((option) => activeProfile || option === "relevance" || option === "deadline").map((option) => (
                  <option key={option} value={option}>
                    {t(`sortOption.${option}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

        </div>
        <div className="flex flex-wrap items-center gap-2" aria-label={t("quickFilters")}>
          <Button variant="native"
            type="button"
            aria-pressed={openOnly}
            onClick={() => setFilters((current) => ({ ...current, statuses: openOnly ? [] : [...SCHOLARSHIP_ACTIONABLE_STATUSES] }))}
            className={`${quickFilterClass} ${openOnly ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"}`}
          >
            <Calendar className="h-4 w-4" aria-hidden /> {t("quickOpen")}
          </Button>
          <Button variant="native"
            type="button"
            aria-pressed={fullOnly}
            onClick={() => setFilters((current) => ({ ...current, coverages: fullOnly ? [] : ["Full Funding"] }))}
            className={`${quickFilterClass} ${fullOnly ? "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"}`}
          >
            <Award className="h-4 w-4" aria-hidden /> {t("quickFull")}
          </Button>
          {activeProfile && (
            <Button variant="native"
              type="button"
              aria-pressed={showingSaved}
              onClick={() => setSavedOnly(!showingSaved)}
              className={`${quickFilterClass} ${showingSaved ? "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"}`}
            >
              <Bookmark className="h-4 w-4" aria-hidden /> {t("quickSaved", { count: savedScholarshipIds.size })}
            </Button>
          )}
        </div>
        <small id="scholarship-sort-note" className="block text-xs text-slate-600 dark:text-slate-300">
          {activeProfile ? t(`sortHint.${effectiveSort}`) : t("sortHint.deadline")}
        </small>

        {/* Phone-only: categorical filters open in an accessible bottom sheet
            so the first card is not pushed off the screen. From `sm` up the
            desktop row stays visible; the hub owns all filter state. */}
        <Button variant="unstyled"
          type="button"
          onClick={() => setMobileFiltersOpen(true)}
          aria-expanded={mobileFiltersOpen}
          aria-controls="scholarship-filter-sheet"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-surface border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-amber-400 hover:text-amber-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 sm:hidden"
        >
          <Filter className="h-4 w-4" aria-hidden />
          <span className="break-words text-center">{t("filtersTitle")}</span>
          {activeFilterCount > 0 && (
            <span className="sb-ink-on-warm rounded-full bg-amber-500 px-1.5 py-0.5 text-xs font-bold text-white">
              {activeFilterCount}
            </span>
          )}
        </Button>

        <details id="scholarship-filters" className="group hidden rounded-surface border border-slate-200 px-3 dark:border-slate-700 sm:block">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-slate-200 [&::-webkit-details-marker]:hidden">
            <Filter className="h-4 w-4" aria-hidden /> {t("filtersTitle")}
            {activeFilterCount > 0 && <span className="rounded-full bg-indigo-100 px-2 text-xs text-indigo-800">{activeFilterCount}</span>}
            <ChevronDown className="ml-auto h-4 w-4 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-3 pb-3">
          <ScholarshipFiltersPanel
            filters={filters}
            facets={facets}
            onChange={setFilters}
            onReset={() => setFilters(EMPTY_SCHOLARSHIP_FILTERS)}
            hasProfile={Boolean(activeProfile)}
          />
            <div className="max-w-xs">{groupControl("scholarship-group")}</div>
          </div>
        </details>

        <BottomSheet
          id="scholarship-filter-sheet"
          open={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          title={t("filtersTitle")}
          footer={(
            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" onClick={() => setFilters(EMPTY_SCHOLARSHIP_FILTERS)}>{t("filtersClear")}</Button>
              <Button onClick={() => setMobileFiltersOpen(false)}>
                {tCommon("showResults")}{!loading && !refreshing && !fetchError ? ` (${totalCount})` : ""}
              </Button>
            </div>
          )}
        >
          <ScholarshipFiltersPanel
            filters={filters}
            facets={facets}
            onChange={setFilters}
            onReset={() => setFilters(EMPTY_SCHOLARSHIP_FILTERS)}
            hasProfile={Boolean(activeProfile)}
            idPrefix="mobile-scholarship-filter"
          />
          <div className="mt-3">{groupControl("mobile-scholarship-group")}</div>
        </BottomSheet>
      </div>

      {/* Pillar 3.2 — saved grants lead somewhere: find the universities they
          fund and manage the applications they feed. */}
      {savedScholarshipIds.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-overlay border border-amber-200 bg-amber-50/70 px-3 py-2.5 dark:border-amber-400/30 dark:bg-amber-400/10">
          <p className="min-w-0 flex-1 break-words text-sm font-extrabold text-amber-900 dark:text-amber-100">
            {t("shortlistBanner", { count: savedScholarshipIds.size })}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="unstyled"
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("scholarbridge:focus-record", { detail: { kind: "universities" } }))}
              className="inline-flex min-h-11 items-center rounded-surface border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-500 dark:border-amber-400/30 dark:bg-slate-900 dark:text-amber-100"
            >
              <span className="min-w-0 break-words">{t("findUniversities")}</span>
            </Button>
            <Button variant="unstyled"
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent("scholarbridge:focus-record", { detail: { kind: "applications" } }))}
              className="inline-flex min-h-11 items-center rounded-surface border border-amber-200 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 transition-colors hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-500 dark:border-amber-400/30 dark:bg-slate-900 dark:text-amber-100"
            >
              <span className="min-w-0 break-words">{t("manageApplications")}</span>
            </Button>
          </div>
        </div>
      )}

      <div className="min-w-0 space-y-4">
      <div ref={resultsTopRef} aria-live="polite" className="flex items-center justify-between gap-2 px-1 text-xs text-slate-500 scroll-mt-4">
        {loading || refreshing ? <span>{t("loading")}</span> : !fetchError && totalCount > 0 ? (
          <>
            <span>{t("showing", { from: (page - 1) * perPage + 1, to: (page - 1) * perPage + filtered.length, total: totalCount })}</span>
            <span className="shrink-0">{t("pageOf", { page, totalPages })}</span>
          </>
        ) : null}
      </div>

      {/* Grid List */}
      {loading ? (
        // Skeleton cards sized like the real ones — no height jump on load.
        <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 2xl:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-[320px] animate-pulse rounded-overlay border border-slate-200 bg-white dark:border-slate-700 dark:bg-surface"
            >
              <div className="space-y-3 p-5">
                <div className="h-3 w-1/3 rounded-control bg-slate-200 dark:bg-slate-700" />
                <div className="h-5 w-3/4 rounded-control bg-slate-200 dark:bg-slate-700" />
                <div className="h-24 w-full rounded-surface bg-slate-100 dark:bg-slate-800" />
                <div className="h-3 w-1/2 rounded-control bg-slate-200 dark:bg-slate-700" />
              </div>
            </div>
          ))}
          <span className="sr-only">{t("loading")}</span>
        </div>
      ) : fetchError ? (
        <div role="alert" className="space-y-3 rounded-overlay border border-slate-200 bg-white p-6 text-center dark:border-slate-700 dark:bg-surface">
          <p className="text-sm text-slate-700 dark:text-slate-200">{t("catalogueFailed")}</p>
          <Button type="button" variant="outline" onClick={() => setRetryVersion((version) => version + 1)}>
            <RotateCcw className="h-4 w-4" aria-hidden /> {t("catalogueRetry")}
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-overlay border border-slate-200 bg-white p-8 text-center sm:p-12">
          <p className="text-sm font-medium text-slate-600">{showingSaved && !savedScholarshipIds.size ? t("savedEmpty") : t("empty")}</p>
          {(activeFilterCount > 0 || debouncedSearch) && (
            <Button variant="unstyled"
              type="button"
              onClick={resetSearch}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-surface border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              {t("clearSearchAndFilters")}
            </Button>
          )}
        </div>
      ) : (
        <div
          className={`grid ${groupBy === "none" ? "auto-rows-fr" : ""} grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2 2xl:grid-cols-3 transition-opacity duration-150 ${
            refreshing ? "pointer-events-none opacity-60" : ""
          }`}
          aria-busy={refreshing}
        >
          {filtered.map((s, index) => {
            // A heading is drawn only when the section changes, and it spans the
            // whole grid so the sections stay visually contiguous.
            const heading = groupBy === "none" ? "" : groupHeading(s, groupBy);
            const previousHeading =
              groupBy === "none" || index === 0 ? null : groupHeading(filtered[index - 1], groupBy);
            const showHeading = groupBy !== "none" && heading !== previousHeading;
            const isSaved = savedScholarshipIds.has(s.id);
            const isFocused =
              autoFocusScholarship?.id === s.id &&
              search.trim().toLowerCase() === autoFocusScholarship.title.trim().toLowerCase();
            // NULL score = no profile selected — never show a fake 80%.
            const score = s.matchScore ?? null;
            const action = scholarshipOfficialAction(s);
            const status = s.computedStatus ?? "unknown";
            const requirement = s.chanceBucket === "meets" ? "filterRequirementMet"
              : s.chanceBucket === "below" ? "filterRequirementNotMet" : "filterRequirementUnknown";
            const closingDate = formatScholarshipDate(s.closesOn, locale);
            const openingDate = status === "upcoming" ? formatScholarshipDate(s.opensOn, locale) : null;

            return (
              <React.Fragment key={s.id}>
                {showHeading && (
                  <h4 className="col-span-full flex items-center gap-1.5 border-b border-slate-200 pb-1.5 text-xs font-extrabold uppercase tracking-wide text-slate-500">
                    <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 break-words">{heading}</span>
                  </h4>
                )}
              <article
                data-scholarship-id={s.id}
                data-focused-record={isFocused ? "true" : undefined}
                className={`flex h-full min-w-0 flex-col gap-3 rounded-overlay border bg-white p-4 shadow-xs transition-shadow dark:bg-surface sm:p-5 ${
                  isFocused
                    ? "border-amber-500 ring-2 ring-amber-300 shadow-lg"
                    : "border-slate-200 hover:border-indigo-300 hover:shadow-md dark:border-slate-700"
                }`}
              >
                {/* Header — the provider chip and the fit badge share the first
                    row so the TITLE can use the card's full width. A badge
                    column beside the heading used to squeeze award names such
                    as "NUS Xalqaro Undergraduate Scholarship" into three
                    one-word lines. */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    {/* inline-block: a long provider name wraps as ONE chip,
                        not a ragged box per line. Neutral, so amber stays
                        reserved for deadlines and match issues. */}
                    <span
                      className="line-clamp-2 min-w-0 max-w-full break-words rounded-control border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-bold uppercase leading-snug tracking-wide text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
                      title={`${localizeCountry(s.country, locale)} • ${localizeScholarshipProvider(s.provider, locale)}`}
                    >
                      <CountryFlag country={s.country} size="xs" className="mr-1 align-[-2px]" />
                      {localizeCountry(s.country, locale)} • {localizeScholarshipProvider(s.provider, locale)}
                    </span>

                    {score != null ? (
                      // This number is a FIT/match score (requirements + field +
                      // funding) — labelling it "Eligibility" implied more than the
                      // score means. The hint says what it is, and what it is not.
                      <div className="flex shrink-0 items-end">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border ${fitBadgeClass(score)}`}
                          title={t("matchHint")}
                        >
                          {t("matchBadge", { score })}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {/* Full-width, balanced heading: award names stay readable
                      and wrapped lines line up instead of trailing off. */}
                  <h3
                    className="break-words text-base font-bold leading-snug text-slate-900 dark:text-slate-100"
                    title={localizeScholarshipTitle(s.title, locale)}
                  >
                    <Link onClick={()=>visit(activeProfile?.id,{kind:"scholarship",id:s.id,title:s.title})} href={`/scholarships/${s.id}?from=app`} className="rounded-control hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:text-indigo-300">
                      {localizeScholarshipTitle(s.title, locale)}
                    </Link>
                  </h3>

                  {/* Computed application status (spec §6) — "is this open
                      right now" stays glanceable on the card face; only the
                      long diagnostics go behind the toggle below. */}
                  {s.computedStatus && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide ${
                          s.computedStatus === "open"
                            ? "bg-emerald-100 text-emerald-700 border border-emerald-200"
                            : s.computedStatus === "closed"
                            ? "bg-slate-200 text-slate-600 border border-slate-200"
                            : s.computedStatus === "rolling"
                            ? "bg-sky-100 text-sky-700 border border-sky-200"
                            : s.computedStatus === "upcoming"
                            ? "bg-amber-100 text-amber-700 border border-amber-200"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                        }`}
                      >
                        {s.statusLabel}
                      </span>
                      {s.expectedLabel && (
                        <span className="text-xs text-slate-500 italic">({s.expectedLabel})</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Module 1 — this award applies to a university in the
                    student's saved list; 100%-full coverage is called out
                    with the exact names from the catalogue, never invented. */}
                {(s.coveredUniversities?.length ?? 0) > 0 && (
                  <p>
                    <span className="inline-flex max-w-full items-center rounded-control border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-bold leading-snug text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                      <span className="min-w-0 break-words">
                        {s.isFullForSavedUni
                          ? t("coversSavedFull", { unis: (s.coveredUniversities ?? []).slice(0, 2).join(", ") })
                          : t("coversSaved", { unis: (s.coveredUniversities ?? []).slice(0, 2).join(", ") })}
                      </span>
                    </span>
                  </p>
                )}

                {/* Key Details Cards */}
                <div className="grid grid-cols-2 gap-3 rounded-surface border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/80">
                  <div className="min-w-0">
                    <span className="text-slate-500 block font-medium">{t("awardValue")}</span>
                    <strong className="break-words text-emerald-700 font-extrabold dark:text-emerald-300">{awardLabel(s, t, locale)}</strong>
                  </div>

                  <div className="min-w-0">
                    <span className="text-slate-500 block font-medium">{t("coverage")}</span>
                    <strong className="break-words text-slate-800 font-bold dark:text-slate-100">{localizeCoverageType(s.coverageType, locale)}</strong>
                  </div>

                  <div className="col-span-2 min-w-0">
                    <span className="text-slate-500 block font-medium">{t("deadline")}</span>
                    <strong className="flex min-w-0 items-start gap-1 break-words text-amber-800 font-bold dark:text-amber-300">
                      <Calendar className="mt-0.5 h-3 w-3 shrink-0" />
                      <span className="min-w-0 break-words">
                        {status === "rolling" ? t("filterStatusRolling") : closingDate ?? t("deadlineUnpublished")}
                      </span>
                    </strong>
                    {openingDate && <p className="mt-1 text-slate-600 dark:text-slate-300">{t("opensOn", { date: openingDate })}</p>}
                  </div>
                </div>
                {activeProfile && (
                  <small className={`flex items-start gap-1.5 text-xs font-medium ${s.chanceBucket === "meets" ? "text-emerald-700 dark:text-emerald-300" : s.chanceBucket === "below" ? "text-amber-800 dark:text-amber-300" : "text-slate-600 dark:text-slate-300"}`}>
                    {s.chanceBucket === "meets" ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : <BookOpen className="h-4 w-4 shrink-0" aria-hidden />}
                    {t(requirement)}
                  </small>
                )}

                {/* Secondary diagnostics — the prose, the per-requirement
                    answers, the score arithmetic, the source footnote and the
                    funding-plan action — collapsed behind a native
                    <details>: static SSR keeps asserting the pills and the
                    breakdown (they are in the markup), while the browser only
                    shows the summary line until asked. */}
                <details className="group rounded-surface border border-slate-200/70 bg-slate-50/60 px-3 py-2 dark:border-slate-800/60 dark:bg-slate-900/40">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-control text-xs font-medium text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500 dark:text-slate-300 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 break-words">{t("cardDetails")}</span>
                    {!!(s.matchReasons?.length||s.matchIssues?.length)&&<span className="ml-auto flex shrink-0 gap-2 text-sm">
                      <span className="text-emerald-700 dark:text-emerald-300" title={t("strongBecause")}>✓ {s.matchReasons?.length??0}</span>
                      <span className="text-amber-700 dark:text-amber-300" title={t("potentialIssue")}>⚠ {s.matchIssues?.length??0}</span>
                    </span>}
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500 transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="mt-2 space-y-2.5">
                    {/* Why this match (spec §22) */}
                    {(s.matchReasons?.length || s.matchIssues?.length) && (
                      <div className="space-y-1">
                        {s.matchReasons?.map((r, i) => (
                          <p key={`r${i}`} className="text-sm text-emerald-700 flex items-start gap-1">
                            <CheckCircle2 className="h-3 w-3 mt-0.5 shrink-0" />
                            <span><b>{t("strongBecause")}</b> {r}</span>
                          </p>
                        ))}
                        {s.matchIssues?.map((r, i) => (
                          <p key={`p${i}`} className="text-sm text-amber-700 flex items-start gap-1">
                            <AlertCircle className="h-3 w-3 mt-0.5 shrink-0" />
                            <span><b>{t("potentialIssue")}</b> {r}</span>
                          </p>
                        ))}
                      </div>
                    )}
                    {s.matchBreakdown && (
                      <MatchEvidenceBadge
                        comparedDimensions={s.matchBreakdown.comparedDimensions}
                        totalDimensions={s.matchBreakdown.totalDimensions}
                        evidenceCoveragePct={s.matchBreakdown.evidenceCoveragePct}
                        evidenceLevel={s.matchBreakdown.evidenceLevel}
                      />
                    )}
                    <MatchBreakdownStrip breakdown={s.matchBreakdown} />
                    <AwardCoverageNote state={s.coverageState} />
                    <EvidenceNote fact={s.evidence?.awardAmount ?? s.evidence?.amountUsdValue} compact />

                    {s.description && (
                      <p className="break-words text-sm leading-relaxed text-slate-600">
                        {s.description}
                      </p>
                    )}

                    {/* Requirements Text */}
                    {/* A neutral spec box: requirements are reference data, not a
                        warning. Amber is kept for deadlines and match issues. */}
                    <div className="space-y-1 rounded-surface border border-slate-200/80 bg-white p-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                      <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {t("requirements")}
                      </span>
                      {/* Priority 4.2 — the published gates, answered per
                          requirement instead of buried in the prose below. */}
                      {s.requirementFacts?.map((fact) => (
                        <EvidenceNote key={fact.fieldKey + (fact.sourceUrl ?? "")} fact={fact} compact />
                      ))}
                      <p className="text-sm leading-relaxed">{s.requirements}</p>
                    </div>

                    {/* Source credibility footnote */}
                    <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-200/70 pt-2 dark:border-slate-800/60">
                      {s.sourceUrl ? (
                        <a
                          href={s.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-11 items-center gap-1 text-slate-500 hover:text-indigo-600 transition-colors"
                        >
                          <ExternalLink className="h-3 w-3" /> {t("source")}
                        </a>
                      ) : (
                        <span className="text-slate-500">{t("sourcePending")}</span>
                      )}
                      {s.sourceLastVerifiedAt ? (
                        <span className="text-slate-500">
                          {t("lastVerified", { date: new Date(s.sourceLastVerifiedAt).toLocaleDateString() })}
                        </span>
                      ) : s.sourceUrl ? (
                        <span className="text-slate-500">{t("lastVerifiedUnknown")}</span>
                      ) : null}
                    </div>

                    {/* Priority 4.2 — one click puts this award into the funding
                        plan, so the plan and the discovery feed stay in sync.
                        Lives with the details it depends on, not in the footer. */}
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => void addToFundingPlan(s)}
                      disabled={fundingBusyId != null || fundingAddedIds.has(s.id)}
                      title={
                        fundingAddedIds.has(s.id)
                          ? t("fundingAddedHint")
                          : activeProfile
                            ? t("fundingAddHint", { title: s.title })
                            : t("fundingNeedsProfile")
                      }
                      className={`flex min-h-11 w-full items-center justify-center gap-1.5 rounded-surface px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed ${
                        fundingAddedIds.has(s.id)
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200"
                          : "bg-emerald-700 text-white shadow-xs shadow-emerald-600/20 hover:bg-emerald-800 disabled:opacity-60"
                      }`}
                    >
                      {fundingBusyId === s.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : fundingAddedIds.has(s.id) ? (
                        <Check className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <Wallet className="h-3.5 w-3.5" aria-hidden />
                      )}
                      {fundingAddedIds.has(s.id) ? t("fundingAdded") : t("fundingAdd")}
                    </Button>
                  </div>
                </details>

                <div className="mt-auto flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-700">
                  {action && (
                    <a
                      href={action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex min-h-11 items-center gap-1.5 rounded-surface px-3 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${action.kind === "apply" ? "bg-indigo-700 text-white hover:bg-indigo-800" : "border border-slate-200 text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-300 dark:hover:bg-slate-800"}`}
                    >
                      {t(action.kind === "apply" ? "applyAction" : "sourceAction")} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                  <Link
                    onClick={()=>visit(activeProfile?.id,{kind:"scholarship",id:s.id,title:s.title})} href={`/scholarships/${s.id}?from=app`}
                    className="inline-flex min-h-11 items-center gap-1 rounded-surface px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {t("viewDetails")} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                  {activeProfile && (
                    <Button variant="native"
                      type="button"
                      aria-pressed={isSaved}
                      disabled={saveBusyId != null}
                      aria-label={t(isSaved ? "unsaveNamed" : "saveNamed", { title: s.title })}
                      onClick={() => void toggleSave(s.id, isSaved)}
                      className={`ml-auto inline-flex min-h-11 min-w-11 items-center justify-center rounded-surface border focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-60 ${isSaved ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"}`}
                    >
                      {saveBusyId === s.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} aria-hidden />}
                    </Button>
                  )}
                </div>
              </article>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Numbered pages (Google-style). Renders nothing while loading, when
          empty, or when everything fits on a single page. */}
      {!loading && !fetchError && filtered.length > 0 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={handlePageChange}
        />
      )}
      </div>
      {/* The funding-plan action reports its own outcome inline — no alert(). */}
      {(fundingError || saveError) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-surface border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200"
        >
          <span className="flex min-w-0 items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words whitespace-normal">{fundingError || t("saveFailed")}</span>
          </span>
          <Button variant="unstyled"
            type="button"
            onClick={() => { setFundingError(""); setSaveError(false); }}
            aria-label={t("dismiss")}
            className="min-h-11 min-w-11 rounded-control p-1 text-rose-700 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Standing small print: this panel can be wrong — say so where it is read. */}
      <AppNote kind="catalogue" className="mt-2 border-t border-slate-100 pt-3" />
    </div>
  );
}
