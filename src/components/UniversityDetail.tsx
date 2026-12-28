"use client";
import { CatalogueOriginal } from "@/components/SourceLanguageProse";
import { CampusCard } from "./tools/Campus";
import {StudyNotes} from "./tools/StudyNotes";
import {visit,setSchool} from "@/lib/returnPath";
import {Gaps,AnnualCost} from "./StudyDecision";
import {originalAcademicRequirementInput,type ResolvedAcademicDecisionInput} from "@/lib/academicDecision";
import { ProgrammeGuide } from "./ProgrammeGuide";
import { CohortRanges } from "./CohortRanges";
import { todayYmd } from "@/lib/catalogueOrder";
import style from "./UniversityView.module.css";

import React, { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { ShowMoreToggle } from "@/components/ui/hubs";
import { notifyApplicationsChanged } from "@/lib/applicationEvents";
import { useTranslations } from "next-intl";
import { RequirementGroupView } from "@/components/RequirementGroupView";
import { evaluateApplicantRequirementGroup } from "@/lib/requirementGroups";
import { EvidenceNote } from "@/components/EvidenceNote";
import { presentRaw, type PresentedFact } from "@/lib/factPresentation";

import { fitTier } from "@/lib/fitBadge";
import { DegreeLevelLabel } from "./DegreeLevelLabel";
import { normalizeDegreeLevel } from "@/lib/degreeLevels";
import { orderUniversityProgrammes, programmeAliases, type ProgrammeGroup } from "@/lib/universityProgrammeOrder";
import { textFilter } from "@/lib/searchText";
import { selectionsFromProfile, studyInterestDisplayTerms, studyInterestRecommendationTerms } from "@/lib/studyInterests";
import { PanelDialog } from "@/components/ui/PanelDialog";
import { UniversityCampusCover, UniversityCampusGallery, type UniversityCampusImage } from "./UniversityCampusGallery";
import type { SourcedQsRanking } from "@/lib/universityRank";
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  BookOpen,
  GraduationCap,
  DollarSign,
  FileText,
  Calendar,
  CheckCircle2,
  Building2,
  ShieldCheck,
  Languages,
  Award,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Target,
  Image as ImageIcon,
  Search,
  ChevronRight,
  Zap,
} from "lucide-react";
import { formatMoney, formatCount, formatNumber, formatYear, formatProgrammeDuration } from "@/lib/format";
import { useLocaleContext } from "@/i18n/LocaleProvider";
import { isStaleVerified } from "@/lib/provenance";
import { AppNote } from "@/components/AppNote";
import { MatchEvidenceBadge } from "@/components/MatchEvidenceBadge";
import { DecisionPillStrip } from "./DecisionPillStrip";
import type { DecisionProfileInput } from "@/lib/decisionPills";
import type { MatchBreakdown } from "@/lib/matching";
import { getCatalogSwr, setCatalogSwr, invalidateCatalogSwr } from "@/lib/clientCatalogSwr";
import { localizeCity, localizeCountry, localizeCoverageType, localizeDegreeLevel, localizeMajorOrField, localizeUniversityType } from "@/lib/catalogLocalizer";
import { programmeTypeKey } from "@/lib/programmeTypeKey";
import { CountryFlag } from "@/components/CountryFlag";
import { profileMatchFingerprint } from "@/lib/profileMatchFingerprint";
import { Button } from "@/components/ui/Button";
import { FirstYearScoreCards } from "@/components/FirstYearScoreCards";
import type { FirstYearScoreProfile } from "@/lib/universityDetailRequirements";

interface UniversityDetailData {
  recordedMinimums?: {minGpa:number|null;minIelts:number|null;minSat:number|null};
  id: number;
  academicRequirements?:ResolvedAcademicDecisionInput;
  name: string;
  country: string;
  city: string;
  flagEmoji: string;
  worldRanking: number | null;
  /** Edition of `worldRanking` as stored (`universities.qs_rank_year`). */
  qsRankYear?: number | null;
  qsRanking?: SourcedQsRanking | null;
  /** Set by the API when the description could not be translated. */
  originalDescription?: string;
  descriptionSourceLanguage?: "en" | null;
  universityType: string | null;
  foundedYear: number | null;
  address: string | null;
  internationalStudentsCount: number | null;
  internationalStudentsPercentage: number | null;
  annualTuitionUsd: number | null;
  tuitionCurrency: string;
  livingCostCurrency: string;
  annualLivingEstUsd: number | null;
  accommodationCostUsd: number | null;
  applicationFee: number | null;
  applicationFeeCurrency: string;
  minGpa: number | null;
  minIelts: number | null;
  minSat: number | null;
  acceptanceRate: number | null;
  acceptanceRateEvidence?: PresentedFact;
  postStudyWorkVisaYears: number | null;
  description: string;
  websiteUrl: string;
  officialWebsiteUrl: string | null;
  admissionsUrl: string | null;
  internationalAdmissionsUrl: string | null;
  undergraduateAdmissionsUrl: string | null;
  applicationUrl: string | null;
  imageUrl: string | null;
  verificationStatus: string;
  /** Profile fit from the shared matching engine (null when signed out). */
  match?: {
    score: number;
    reasons: string[];
    issues: string[];
    breakdown: MatchBreakdown;
  } | null;
  /**
   * The canonical assessment for the programme this page focuses on: preference
   * fit with an interval + coverage, documented eligibility, finance, academic
   * comparison and `admissionProbability: null`. Null when signed out — the UI
   * never paints a score the API did not compute.
   *
   * The retired `chance` object (composite index, effective accept rate,
   * Safety/Target/Reach category) is no longer produced by the API (spec §8).
   */
  assessment?: {
    preferencesFitLabel?: never;
    preferenceFit?: {
      pointFit: number | null;
      knownFit: number | null;
      coverage: number | null;
      lowerBound: number | null;
      upperBound: number | null;
      missingAxes?: string[];
    };
    eligibility?: { status: "met" | "unmet" | "unknown" | "not_applicable" };
    admissionProbability?: { value: null; reason: string };
  } | null;
}


/** Static keys only — a computed one can ship a missing translation. */
function assessmentEligibilityLabel(status: string, t: (key: string) => string): string {
  switch (status) {
    case "met":
      return t("assessEligibility_met");
    case "unmet":
      return t("assessEligibility_unmet");
    case "not_applicable":
      return t("assessEligibility_not_applicable");
    default:
      return t("assessEligibility_unknown");
  }
}

interface ProgramData {
  id: number;
  name: string;
  field: string | null;
  officialName?: string | null;
  originalDescription?: string;
  officialField?: string | null;
  degree: string | null;
  description?: string | null;
  durationYears: number | null;
  durationUnit: string;
  studyMode: string | null;
  language: string | null;
  tuitionAmount: number | null;
  tuitionCurrency: string;
  tuitionPeriod: string;
  applicationDeadline: string | null;
  minIelts: number | null;
  minToefl: number | null;
  minDuolingo: number | null;
  minSat: number | null;
  minAct: number | null;
  minGpa: number | null;
  requirementGroup?: PresentedFact | null;
  recordedRequirements?: ProgramData["requirements"];
  recordedFlags?: Record<string, boolean>;
  portfolioRequired: boolean;
  interviewRequired: boolean;
  recommendationRequired: boolean;
  personalStatementRequired: boolean;
  programUrl: string | null;
  applicationUrl: string | null;
  isVerified: boolean;
  // Provenance (spec §19): straight from the DB, never invented.
  sourceUrl: string | null;
  lastVerifiedAt: string | null;
  verificationStatus: string;
  sources: {
    url: string;
    title: string;
    sourceType: string;
    domain: string | null;
    accessedAt: string | null;
    isOfficial: boolean;
    isVerified: boolean;
  }[];
  requirements: {
    requirementType: string;
    minimumValue: number | null;
    valueText: string | null;
    originalValueText?: string;
    unit?: string | null;
    evidence?: PresentedFact;
    sourceUrl: string | null;
    lastVerifiedAt: string | null;
    verificationStatus: string;
  }[];
}

interface CycleData {
  id: number;
  programId?: number | null;
  cycleYear: number;
  academicYear: string | null;
  intake: string | null;
  applicationType: string | null;
  openingDate: string | null;
  deadline: string | null;
  deadlineTimezone: string | null;
  applicationFee: number | null;
  applicationFeeCurrency: string;
  applicationUrl: string | null;
  isVerified: boolean;
  isEstimated: boolean;
  sourceUrl: string | null;
  lastVerifiedAt: string | null;
}

interface ScholarshipData {
  id: number;
  title: string;
  name?: string;
  description: string | null;
  degreeLevels: string | null;
  coverageType: string | null;
  amountUsdValue: number | null;
  awardAmount?: number | null;
  awardCurrency?: string | null;
  awardPeriod?: string | null;
  deadline: string | null;
  deadlineDate: string | null;
  applicationUrl: string | null;
  websiteUrl: string | null;
  isVerified: boolean;
  eligibilityText?: string;
}

interface SourceData {
  id: number;
  title: string;
  url: string;
  sourceType: string;
  source: {
    url: string;
    title: string;
    domain: string | null;
    accessedAt: string | null;
    isOfficial: boolean;
    isVerified: boolean;
  } | null;
}

interface UniversityDetailProps {
  initialProgramId?: number | null;
  experimentalChancing?: boolean;
  universityId: number;
  /**
   * The scores and budget the decision strip compares against. Every field is
   * optional: an anonymous visitor or a profile that has not recorded a GPA
   * still gets the strip, with honest "not provided" pills instead of a guess.
   */
  activeProfile?: ({ id: number; country?: string | null; degreeLevel?: string | null; targetMajor?: string | null; studyInterests?: string | null; applicantContext?: import("@/lib/applicantContext").ApplicantContext | null; actScore?: number | null; duolingoScore?: number | null } & DecisionProfileInput) | null;
  onBack: () => void;
  saved?: boolean;
  onToggleSave?: () => Promise<void>;
  onEditProfile?: () => void;
  /** Priority 4.1 — where the hub wants to go after an application is created. */
  onNavigate?: (id: string) => void;
  onApplicationStarted?: (applicationId: number, universityName: string) => void;
}

/** Stable sentinels for missing values (spec §19: NULL is never shown as a
 *  value). The *wording* is locale-specific and lives in the `university`
 *  namespace — <Field> and the tVal() helper below translate them at render
 *  time, so every locale renders its own wording. */
const NOT_SPECIFIED = "Not specified";
const NOT_AVAILABLE = "Not available";

/**
 * The `/api/universities/[id]` payload. Cached client-side so "Back" renders
 * the page again in 0ms instead of a loading spinner.
 */
interface CampusData {
  id: number;
  name: string;
  city: string | null;
  address: string | null;
  websiteUrl: string | null;
}

interface UniversityDetailPayload {
  university: UniversityDetailData;
  resolvedFacts?: Array<PresentedFact & { fieldKey: string }>;
  programs?: ProgramData[];
  applicationCycles?: CycleData[];
  cycles?: CycleData[];
  universityRequirements?: any;
  requirementContexts?: {admissionCycles:string[];applicantScopes:string[]};
  money?: any;
  scholarships?: ScholarshipData[];
  sources?: SourceData[];
  campuses?: CampusData[];
  images?: UniversityCampusImage[];
  match?: UniversityDetailData["match"] | null;
  /** Canonical assessment; `chance` is a deprecated alias of the same object. */
  assessment?: UniversityDetailData["assessment"] | null;
}

/** Spec §19: verified vs unavailable. NULL is never shown as a value. */
/** Format money generically for any currency — never assume USD. */
function fmtMoney(v: number | null | undefined, currency = "USD", period = "year"): string {
  return formatMoney(v, currency, { suffix: ` / ${period}`, placeholder: NOT_AVAILABLE });
}

function fmtValue(v: string | number | null | undefined, suffix = ""): string {
  if (v == null || v === "") return NOT_SPECIFIED;
  return `${v}${suffix}`;
}

/** Read a requirement value from the universityRequirements payload.
 *  Values are either { single, range, values } summaries or null.
 *  Falls back gracefully for any shape. */
function req(
  ur: Record<string, any> | null,
  key: string,
  fmt: (v: number, unit?: string | null) => string
): string {
  const v = ur?.[key];
  if (!v) return NOT_SPECIFIED;
  if (typeof v === "number") return fmt(v);
  if (typeof v.single === "number") return fmt(v.single, v.unit ?? null);
  if (Array.isArray(v.values) && v.values.length > 0) {
    const nums = v.values.filter((x: any) => typeof x === "number");
    if (nums.length === 0) return NOT_SPECIFIED;
    if (nums.length === 1) return fmt(nums[0]);
    const sorted = [...nums].sort((a: number, b: number) => a - b);
    return `${fmt(sorted[0])}–${fmt(sorted[sorted.length - 1])}`;
  }
  if (typeof v.range === "string") {
    const nums = (v.values ?? [v.min, v.max]).filter((x: any) => typeof x === "number");
    if (nums.length === 0) return NOT_SPECIFIED;
    return `${fmt(nums[0])}–${fmt(nums[nums.length - 1])}`;
  }
  return NOT_SPECIFIED;
}

function Field({ label, value, icon, evidence }: {
  label: string; value: string; icon?: React.ReactNode; evidence?: PresentedFact | null;
}) {
  const t = useTranslations("university");
  // Missing-value sentinels are translated here so the muted styling follows
  // the per-locale wording.
  const display =
    value === NOT_SPECIFIED ? t("notSpecified") : value === NOT_AVAILABLE ? t("notAvailable") : value;
  const isMissing = value === NOT_SPECIFIED || value === NOT_AVAILABLE;
  return (
    <div className="rounded-surface border border-slate-100 bg-slate-50/60 px-3.5 py-3">
      <p className="text-sm font-bold text-slate-500 uppercase tracking-wide flex items-center gap-1">
        {icon}
        {label}
      </p>
      <p className={`mt-1 text-sm font-bold ${isMissing ? "text-slate-500" : "text-slate-800"}`}>
        {display}
      </p>
      {evidence !== undefined && <EvidenceNote compact label={label} fact={evidence} />}
    </div>
  );
}

/** Official scoped value and legacy discovery are deliberately separate. */
function AcademicRequirementField({label,name,requirements,format,notApplicable=false}:{label:string;name:string;requirements:Record<string,any>|null;format:(value:number,unit?:string|null)=>string;notApplicable?:boolean}){
  const t=useTranslations("university");
  const fact=requirements?.evidence?.[name] as PresentedFact|undefined;
  const recorded=req(requirements?.recordedCatalogue??null,name,format);
  const value=notApplicable?t("satNotApplicable"):fact?.valueType==="not_published"?t("minimumNotPublished"):fact?.valueType==="not_applicable"?t("requirementNotApplicable"):req(requirements,name,format);
  return <div className="min-w-0"><Field label={label} value={value} evidence={fact??null}/>
    {recorded!==NOT_SPECIFIED&&fact?.trust!=="official_verified"&&<div className="mt-1 px-1 text-xs text-slate-500"><p className="break-words">{t("recordedCatalogueValue")}: {recorded}</p><EvidenceNote compact label={label} fact={presentRaw({value:recorded,fieldLabel:label,trust:"legacy_unknown",valueType:"unverified"})}/></div>}
  </div>;
}

const detailSections = [
  { id: "overview", label: "detailNavigation.overview", icon: BookOpen },
  { id: "programmes", label: "detailNavigation.programmes", icon: GraduationCap },
  { id: "admissions", label: "detailNavigation.admissions", icon: FileText },
  { id: "funding", label: "guide.fees", icon: DollarSign },
  { id: "awards", label: "guide.awards", icon: Award },
  { id: "sources", label: "sourcesTitle", icon: ShieldCheck },
] as const;

type DetailSection = (typeof detailSections)[number]["id"];

export function UniversityDetail({
  initialProgramId = null,
  universityId,
  activeProfile,
  onBack,
  saved = false,
  onToggleSave,
  onEditProfile,
  onNavigate,
  onApplicationStarted,
  experimentalChancing=false,
}: UniversityDetailProps) {
  const t = useTranslations("university");
  const { locale } = useLocaleContext();
  // Translate missing-value sentinels for values rendered OUTSIDE <Field>
  // (e.g. program meta rows, scholarship fields).
  const tVal = (v: string) =>
    v === NOT_SPECIFIED ? t("notSpecified") : v === NOT_AVAILABLE ? t("notAvailable") : v;
  const [uni, setUni] = useState<UniversityDetailData | null>(null);
  const [programs, setPrograms] = useState<ProgramData[]>([]);
  const [cycles, setCycles] = useState<CycleData[]>([]);
  const [universityRequirements, setUniversityRequirements] = useState<any>(null);
  const [requirementContexts,setRequirementContexts]=useState({admissionCycles:[] as string[],applicantScopes:[] as string[]});
  const [requirementSelection,setRequirementSelection]=useState({universityId,programId:"",admissionCycle:"",applicantScope:null as string|null});
  const scope=React.useMemo(()=>requirementSelection.universityId===universityId?requirementSelection:{universityId,programId:"",admissionCycle:"",applicantScope:null},[requirementSelection,universityId]);
  const selectRequirementScope=(key:"programId"|"admissionCycle"|"applicantScope",value:string)=>{
    const selected = {...scope,[key]:value};
    if (key === "admissionCycle" && value && !scope.programId && scope.applicantScope === null && universityRequirements?.firstYearScores) {
      selected.applicantScope = universityRequirements.scope.applicantScope;
    }
    setLoading(true);
    setError("");
    setRequirementSelection(selected);
  };
  const evaluateGroup=(value:unknown)=>evaluateApplicantRequirementGroup(value,originalAcademicRequirementInput(activeProfile),new Date().toISOString().slice(0,10));
  const [money, setMoney] = useState<any>(null);
  const [scholarships, setScholarships] = useState<ScholarshipData[]>([]);
  const [sources, setSources] = useState<SourceData[]>([]);
  const [campuses, setCampuses] = useState<CampusData[]>([]);
  const [campusImages, setCampusImages] = useState<UniversityCampusImage[]>([]);
  const [match, setMatch] = useState<UniversityDetailData["match"]>(null);
  const [assessment, setAssessment] = useState<UniversityDetailData["assessment"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryVersion,setRetryVersion]=useState(0);
  // Presentation-only UI state (no fetch/API changes)
  const [reqsExpanded, setReqsExpanded] = useState(false);
  const [section, setSection] = useState<DetailSection>("programmes");
  const [programSearch, setProgramSearch] = useState("");
  const [programLevel, setProgramLevel] = useState<ProgrammeGroup | "all">("all");
  const [otherType, setOtherType] = useState("");
  const [programLimits, setProgramLimits] = useState<Partial<Record<ProgrammeGroup, number>>>({});
  const [openedProgramId, setOpenedProgramId] = useState<number | null>(initialProgramId);
  const [upcomingOnly, setUpcomingOnly] = useState(false);
  const [savingUniversity, setSavingUniversity] = useState(false);
  const [shortlistError, setShortlistError] = useState(false);
  const detailId = React.useId();
  const galleryHeadingId = `${detailId}-gallery`;
  const panelId = `${detailId}-panel`;
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  // Clean-UI pass: cycles, awards and sources open as short previews; the
  // full list is one quiet toggle away instead of a page-stretching stack.
  const [showAllCycles, setShowAllCycles] = useState(false);
  const [showAllScholarships, setShowAllScholarships] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);
  // Saved programs (spec §24) — programId -> saved-row id, for save/unsave.
  const [savedProgramIds, setSavedProgramIds] = useState<Record<number, number>>({});
  const [savingProgramId, setSavingProgramId] = useState<number | null>(null);
  // Priority 4.1 — one-click application launcher, shared with the explorer card.
  const [startingApplication, setStartingApplication] = useState(false);
  const [startAppError, setStartAppError] = useState("");
  const [startAppDone, setStartAppDone] = useState(false);

  /**
   * Copy one API payload into the component state. Used by the network
   * response and by the client-side cache, so both paths produce exactly the
   * same screen.
   */
  const applyDetailPayload = React.useCallback((data: UniversityDetailPayload) => {
    const acceptanceRateEvidence = data.resolvedFacts?.find((fact) =>
      fact.fieldKey === "acceptance_rate" && fact.valueType === "historical_acceptance_rate" &&
      fact.verificationStatus === "verified" && fact.value === data.university.acceptanceRate && fact.sourceUrl
    );
    setUni({ ...data.university, acceptanceRateEvidence });
    setPrograms(data.programs || []);
    setCycles(data.applicationCycles || data.cycles || []);
    setUniversityRequirements(data.universityRequirements || null);
    setRequirementContexts(data.requirementContexts??{admissionCycles:[],applicantScopes:[]});
    setMoney(data.money || null);
    setScholarships(data.scholarships || []);
    setSources(data.sources || []);
    setCampuses(data.campuses || []);
    setCampusImages(data.images || []);
    setMatch(data.match ?? null);
    // Older cached payloads carry the same object under `chance`.
    setAssessment(data.assessment ?? (data as { chance?: UniversityDetailData["assessment"] }).chance ?? null);
  }, [setUni, setPrograms, setCycles, setUniversityRequirements, setRequirementContexts, setMoney, setScholarships,
    setSources, setCampuses, setCampusImages, setMatch, setAssessment]);

  /**
   * Create the application row for this university and hand the workspace to the
   * hub. The server seeds the checklist from the published requirements, so
   * nothing here invents a to-do list.
   */
  const startApplication = async () => {
    if (!uni || !activeProfile?.id) {
      setStartAppError(t("startAppNeedsProfile"));
      return;
    }
    if (startingApplication) return;
    setStartingApplication(true);
    setStartAppError("");
    setStartAppDone(false);
    try {
      const res = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: activeProfile.id,
          universityId: uni.id,
          universityName: uni.name,
          status: "preparing",
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStartAppError(
          typeof data?.error === "string" && data.error.trim() ? data.error : t("startAppFailed")
        );
        return;
      }
      setStartAppDone(true);
      notifyApplicationsChanged(activeProfile.id);
      const applicationId = Number(data?.application?.id);
      if (Number.isInteger(applicationId) && applicationId > 0) {
        onApplicationStarted?.(applicationId, uni.name);
        onNavigate?.("applications/workspace");
      }
    } catch {
      setStartAppError(t("startAppFailed"));
    } finally {
      setStartingApplication(false);
    }
  };

  useEffect(() => {
    if (!activeProfile?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/saved-programs?profileId=${activeProfile.id}`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && Array.isArray(data.savedPrograms)) {
            const map: Record<number, number> = {};
            for (const row of data.savedPrograms) {
              if (row.programId) map[row.programId] = row.id;
            }
            setSavedProgramIds(map);
          }
        }
      } catch {
        // Shortlist state is decorative — ignore offline/failed loads.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeProfile?.id]);

  const toggleSaveProgram = async (programId: number) => {
    if (!activeProfile?.id || savingProgramId != null) return;
    const existingRowId = savedProgramIds[programId];
    setSavingProgramId(programId);
    try {
      if (existingRowId != null) {
        await fetch(`/api/saved-programs?id=${existingRowId}`, { method: "DELETE" });
        setSavedProgramIds((prev) => {
          const next = { ...prev };
          delete next[programId];
          return next;
        });
      } else {
        const res = await fetch("/api/saved-programs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profileId: activeProfile.id, programId }),
        });
        if (res.ok) {
          const data = await res.json();
          setSavedProgramIds((prev) => ({
            ...prev,
            [programId]: data.saved?.id ?? -1,
          }));
        }
      }
    } catch {
      // Keep the previous state on failure.
    } finally {
      setSavingProgramId(null);
    }
  };

  // Profile edits must re-score the match block on this page — the cached
  // payload was computed from the OLD profile data.
  const profileFingerprint = profileMatchFingerprint(activeProfile);
  const prevFingerprintRef = React.useRef(profileFingerprint);
  useEffect(() => {
    if (prevFingerprintRef.current !== profileFingerprint) {
      prevFingerprintRef.current = profileFingerprint;
      invalidateCatalogSwr("universityDetail");
    }
  }, [profileFingerprint]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // `locale` is part of the request AND the cache key: switching en↔uz↔ru
      // refetches, and per-language payloads never share a cache slot.
      const params = new URLSearchParams();
      if (activeProfile?.id) params.set("profileId", activeProfile.id.toString());
      params.set("locale", locale);
      // The assessment is computed for every profile read; the old opt-in
      // "chance" flag no longer changes the payload, so it is not sent.
      void experimentalChancing;
      if(scope.programId)params.set("programId",scope.programId);
      if(scope.admissionCycle)params.set("admissionCycle",scope.admissionCycle);
      if(scope.applicantScope)params.set("applicantScope",scope.applicantScope);
      if (scope.applicantScope === null) params.set("defaultApplicantScope", "1");
      const qs = `?${params.toString()}`;
      const cacheKey = `${universityId}${qs}`;
      // The payload the browser already has (the student pressed "Back" a
      // moment ago): render it instantly — no skeleton, no waiting — and
      // only revalidate when the copy is older than 15 seconds.
      const cached = getCatalogSwr<UniversityDetailPayload>("universityDetail", cacheKey);
      if (cached) {
        applyDetailPayload(cached.data);
        setLoading(false);
        setError("");
        if (!cached.shouldRevalidate) return;
      } else {
        setLoading(true);
        setError("");
      }
      try {
        const res = await fetch(`/api/universities/${universityId}${qs}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "load-failed");
        if (!cancelled) {
          applyDetailPayload(data);
          setCatalogSwr("universityDetail", cacheKey, data);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || "load-failed");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [universityId, activeProfile?.id, applyDetailPayload, locale, profileFingerprint, experimentalChancing, scope, retryVersion]);

  useEffect(()=>{
    if(!uni||uni.id!==universityId||loading||error)return;
    visit(activeProfile?.id,{kind:"university",id:uni.id,title:uni.name});
    const req=uni.academicRequirements;
    setSchool({id:uni.id,name:uni.name,site:uni.officialWebsiteUrl||uni.websiteUrl,tuition:uni.annualTuitionUsd,
      criteria:Object.entries(req?.summary??{}).flatMap(([field,info])=>{
        const evidence=req?.evidence[field];
        return info&&evidence?.isOfficialMinimum&&evidence.sourceUrl?.startsWith("https://")?[{field,value:info.single,source:evidence.sourceUrl,cycle:evidence.admissionCycle}]:[];
      })});
    return ()=>setSchool(null)
  },[uni,universityId,loading,error,activeProfile?.id]);
  const { degreeLevel, studyInterests, targetMajor } = activeProfile ?? {};
  const interests = React.useMemo(() => selectionsFromProfile(studyInterests, targetMajor), [studyInterests, targetMajor]);
  const interestLabels = React.useMemo(() => studyInterestDisplayTerms(interests), [interests]);
  const programmeGroups = React.useMemo(() => orderUniversityProgrammes(programs, {
    degreeLevel,
    exactTerms: interestLabels,
    fieldTerms: studyInterestRecommendationTerms(interests),
  }, locale), [programs, degreeLevel, interestLabels, interests, locale]);

  const loadedId = uni?.id;
  useEffect(() => {
    if (loadedId === universityId) headingRef.current?.focus();
  }, [loadedId, universityId]);
  const showCampusPhotos = () => {
    if (section !== "overview") flushSync(() => setSection("overview"));
    const heading = document.getElementById(galleryHeadingId);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: "start" });
  };

  const toggleUniversity = async () => {
    if (!onToggleSave || savingUniversity) return;
    setSavingUniversity(true);
    setShortlistError(false);
    try {
      await onToggleSave();
    } catch {
      setShortlistError(true);
    } finally {
      setSavingUniversity(false);
    }
  };

  if ((loading && !uni) || (uni && uni.id !== universityId && !error)) {
    return (
      <div className="flex items-center justify-center gap-2 p-16 text-xs font-semibold text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> {t("loading")}
      </div>
    );
  }

  if (!uni || uni.id !== universityId) {
    const errorText = error
      ? error === "load-failed" ? t("loadFailed") : error
      : t("notFound");
    return (
      <div className="rounded-overlay border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-bold text-rose-700">{errorText}</p>
        <Button variant="unstyled" onClick={onBack} className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-xs font-bold text-white">
          <ArrowLeft className="h-3.5 w-3.5" /> {t("backToList")}
        </Button>
      </div>
    );
  }

  const publishedRequirements = loading || error ? null : universityRequirements;
  const applicantGroup = publishedRequirements?.scope?.applicantScope ?? scope.applicantScope ?? "";
  const firstYear = applicantGroup === "First-year undergraduate";
  const firstYearScores = publishedRequirements?.firstYearScores as FirstYearScoreProfile | null | undefined;
  const applicantScopeLabel = (value: string) => {
    switch (value) {
      case "First-year undergraduate": return t("firstYearUndergraduate");
      case "First-year enrolled test submitters": return t("firstYearTestSubmitters");
      case "First-year enrolled students": return t("firstYearEnrolled");
      case "First-year undergraduate submitting this English proficiency test": return t("firstYearEnglishTestSubmitters");
      default: return value;
    }
  };
  const summaryGpa = publishedRequirements?.evidence?.gpa as PresentedFact | undefined;
  const summaryIelts = publishedRequirements?.evidence?.ielts as PresentedFact | undefined;

  const website = uni.officialWebsiteUrl || uni.websiteUrl;
  const applyUrl = uni.applicationUrl || uni.internationalAdmissionsUrl || uni.admissionsUrl;
  const activeTabId = `${detailId}-${section}`;
  const matchProgram = textFilter(programSearch);
  const filteredGroups = programmeGroups.map(group => ({
    ...group,
    rows: group.rows.filter(({ program }) => {
      if (!programSearch.trim()) return true;
      return matchProgram([program.name, program.field, program.officialName,
        program.officialField, program.degree, programmeAliases(program.officialName || program.name)].filter(Boolean).join(" "));
    }),
  }));
  const otherTypes = new Set(programmeGroups.find(group => group.level === "other")?.rows
    .map(row => row.program.degree).filter((degree): degree is string => !!degree));
  const degreeName = (degree: string) => {
    const key = programmeTypeKey(degree);
    return key ? t(key) : localizeDegreeLevel(degree, locale);
  };
  const shownGroups = filteredGroups.map(group => programLevel === "other" && otherType
    ? { ...group, rows: group.rows.filter(row => row.program.degree === otherType) } : group)
    .filter(group => group.rows.length && (programLevel === "all" || group.level === programLevel));
  const resultCount = shownGroups.reduce((n, group) => n + group.rows.length, 0);
  const today = todayYmd();
  const upcoming = cycles.filter(cycle => cycle.deadline && cycle.deadline >= today && cycle.isVerified && !cycle.isEstimated)
    .sort((a, b) => a.deadline!.localeCompare(b.deadline!));
  const next = upcoming[0];
  const upcomingIds = new Set(upcoming.map(cycle => cycle.id));
  const calendar = upcomingOnly ? upcoming : [...upcoming, ...cycles.filter(c => !upcomingIds.has(c.id))];
  const shortDate = (date: string) => {
    const value = new Date(date.slice(0, 10) + "T00:00:00Z");
    if (Number.isNaN(value.getTime())) return date;
    if (locale === "uz") {
      // Some browsers format Uzbek months as M01, M02, etc.
      const months = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
      return value.getUTCDate() + "-" + months[value.getUTCMonth()] + ", " + value.getUTCFullYear();
    }
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(value);
  };
  const goToSection = (id: DetailSection, anchor?: string) => {
    flushSync(() => setSection(id));
    const target = document.getElementById(anchor ?? detailId + "-" + id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  };
  const overviewFee = money?.applicationFee ?? uni.applicationFee;
  const overviewTuition = money?.annualTuition ?? uni.annualTuitionUsd;
  const summary = [
    { label: t("detailNavigation.programmes"), value: formatCount(programs.length), icon: GraduationCap, id: "programmes" },
    { label: t(money?.tuitionPeriod && money.tuitionPeriod !== "year" ? "guide.charges" : "guide.annualCost"), value: overviewTuition != null ? formatMoney(overviewTuition, money?.tuitionCurrency ?? "USD") : null, icon: DollarSign, id: "funding" },
    { label: t("applicationFee"), value: overviewFee != null ? formatMoney(overviewFee, money?.applicationFeeCurrency ?? uni.applicationFeeCurrency ?? "USD") : null, icon: FileText, id: "admissions" },
    { label: t("guide.awards"), value: formatCount(scholarships.length), icon: Award, id: "awards" },
  ] as const;
  const levelName = (level: ProgrammeGroup) => level === "other" ? t("guide.additional") :
    level === "PhD" ? "PhD" : localizeDegreeLevel(level, locale);
  const p = programs.find((program) => program.id === openedProgramId);
  function requirementLabel(key: string) {
    const labels: Record<string, string> = {
      ib: "IB", alevel: "A-Level", ap: "AP", ielts: "IELTS", toefl: "TOEFL", sat: "SAT", act: "ACT",
      duolingo: "Duolingo", gpa: "GPA",
      subject: { en: "Subject requirements", uz: "Fanlar bo‘yicha talablar", ru: "Требования по предметам" }[locale],
      other: { en: "Other requirements", uz: "Boshqa talablar", ru: "Другие требования" }[locale],
    };
    return labels[key] ?? key;
  }
  const openedDuration = p && formatProgrammeDuration(p.durationYears, p.durationUnit, locale);
  const hasLongReqs = p && (p.requirements.length > 0 || Boolean(p.recordedRequirements?.length) || Boolean(p.requirementGroup) || Object.values(p.recordedFlags ?? {}).some(Boolean));

  return (
    <div className={style.view}>
      <Button variant="unstyled" onClick={onBack} className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-indigo-700 hover:underline dark:text-indigo-300">
        <ArrowLeft size={17} aria-hidden /> {t("backToUnis")}
      </Button>

      <section className={style.hero}>
        {uni.imageUrl && <UniversityCampusCover key={uni.imageUrl} url={uni.imageUrl} className={style.photo} />}
        <div className={style.headline}>
          {uni.qsRanking && (
            <a href={uni.qsRanking.sourceUrl} target="_blank" rel="noopener noreferrer"
              className={style.rank}>
              {uni.qsRanking.label} · {t("qsRanking")} {formatYear(uni.qsRanking.year)}
            </a>
          )}
          <h1 ref={headingRef} tabIndex={-1}>
            {uni.name}
          </h1>
          <div className={style.place}>
            <span className="inline-flex items-center gap-1.5">
              <MapPin size={16} className="shrink-0" aria-hidden />
              {[localizeCity(uni.city, locale), localizeCountry(uni.country, locale)].filter(Boolean).join(", ")}
              <CountryFlag country={uni.country} flagEmoji={uni.flagEmoji} size="xs" />
            </span>
            {uni.universityType && <span>{localizeUniversityType(uni.universityType, locale)}</span>}
          </div>
          <div className={style.actions}>
            {website && (
              <a href={website} target="_blank" rel="noopener noreferrer" className={style.primary}>
                <ExternalLink size={15} aria-hidden /> {t("officialWebsiteLower")}
              </a>
            )}
            {activeProfile?.id && onToggleSave && (
              <Button type="button" variant="unstyled" aria-pressed={saved} disabled={savingUniversity} onClick={() => void toggleUniversity()}
                className={style.outline}>
                {saved ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
                {t(saved ? "exSaved" : "exShortlist")}
              </Button>
            )}
            {campusImages.length > 0 && (
              <Button type="button" variant="unstyled" aria-controls={panelId} onClick={showCampusPhotos} className={style.photos}>
                <ImageIcon size={16} aria-hidden /> {t("detailNavigation.showPhotos")}
              </Button>
            )}
          </div>
          {shortlistError && <p role="alert" className="text-sm font-semibold text-rose-200">{t("detailNavigation.saveFailed")}</p>}
        </div>
      </section>
      <div className={style.strip}>
        {summary.map(({ label, value, icon: Icon, id }) => value != null && (
          <Button type="button" key={label} variant="unstyled" onClick={() => goToSection(id)}>
            <span className={style.symbol}><Icon size={19} aria-hidden /></span>
            <span><small>{label}</small><strong>{value}</strong></span>
            <ChevronRight size={15} aria-hidden />
          </Button>
        ))}
      </div>

      <div aria-label={t("detailNavigation.sections")} role="tablist" className={style.tabs}>
        {detailSections.map(({ id, label, icon: Icon }, index) => (
          <Button
            key={id}
            id={`${detailId}-${id}`}
            type="button"
            variant="unstyled"
            role="tab"
            aria-selected={section === id}
            aria-controls={panelId}
            tabIndex={section === id ? 0 : -1}
            onClick={() => setSection(id)}
            onKeyDown={(event) => {
              const last = detailSections.length - 1;
              const target = { ArrowLeft: (index + last) % detailSections.length, ArrowRight: (index + 1) % detailSections.length, Home: 0, End: last }[event.key];
              if (target === undefined) return;
              event.preventDefault();
              const next = detailSections[target].id;
              setSection(next);
              document.getElementById(`${detailId}-${next}`)?.focus();
            }}
            className={style.tab}
          >
            <Icon size={17} aria-hidden />
            <span className="min-w-0 break-words">{t(label)}</span>
          </Button>
        ))}
      </div>

      <div className={style.layout}>
        <aside className={style.aside}>
          {next?.deadline && !loading && !error && (
            <section className={style.dateBox}>
              <h2><Calendar size={18} aria-hidden />{t("guide.nextDeadline")}</h2>
              <time dateTime={next.deadline}>{shortDate(next.deadline)}</time>
              <p>{[programs.find(program => program.id === next.programId)?.name, next.applicationType, next.intake].filter(Boolean).join(" · ")}</p>
              <Button type="button" variant="unstyled" onClick={() => {
                setUpcomingOnly(false);
                goToSection("admissions", detailId + "-dates");
              }}>{t("guide.checks")} <ArrowRight size={16} aria-hidden /></Button>
            </section>
          )}
          {section === "programmes" && (activeProfile || interestLabels.length > 0) && (
            <section className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="flex items-center gap-2 font-extrabold text-ink-heading">
                <Target size={19} className="text-indigo-600 dark:text-indigo-300" aria-hidden /> {t("detailNavigation.preferences")}
              </h2>
              {interestLabels.length > 0 || normalizeDegreeLevel(degreeLevel) ? (
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-ink-heading">
                  {interestLabels.map((label) => <span key={label} className="rounded-control border border-slate-200 bg-slate-50 px-2 py-1 font-semibold dark:border-slate-700 dark:bg-slate-800">{localizeMajorOrField(label, locale)}</span>)}
                  {normalizeDegreeLevel(degreeLevel) && <span className="rounded-control border border-slate-200 bg-slate-50 px-2 py-1 font-semibold dark:border-slate-700 dark:bg-slate-800"><DegreeLevelLabel value={degreeLevel} /></span>}
                </div>
              ) : <p className="mt-2 text-sm text-ink-body">{t("detailNavigation.preferencesMissing")}</p>}
              {activeProfile && onEditProfile && <Button type="button" variant="secondary" className="mt-3 w-full" onClick={onEditProfile}>{t("detailNavigation.editPreferences")}</Button>}
            </section>
          )}
          {(website || applyUrl || uni.admissionsUrl) && (
            <section className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="font-extrabold text-ink-heading">{t("detailNavigation.officialLinks")}</h2>
              <div className="mt-1 grid text-sm">
                {website && <a href={website} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 text-indigo-700 hover:underline dark:text-indigo-300"><Globe size={15} aria-hidden />{t("officialWebsiteLower")}</a>}
                {uni.admissionsUrl && uni.admissionsUrl !== applyUrl && <a href={uni.admissionsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 text-indigo-700 hover:underline dark:text-indigo-300"><ExternalLink size={15} aria-hidden />{t("detailNavigation.admissions")}</a>}
                {applyUrl && <a href={applyUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 text-indigo-700 hover:underline dark:text-indigo-300"><ExternalLink size={15} aria-hidden />{t("applyNow")}</a>}
              </div>
            </section>
          )}
        </aside>

        <div id={panelId} role="tabpanel" aria-labelledby={activeTabId} tabIndex={0} className={style.panel}>
          {activeProfile?.id&&<StudyNotes key={activeProfile.id+":"+uni.id} owner={activeProfile.id} id={uni.id} name={uni.name} city={[uni.city,uni.country].filter(Boolean).join(", ")}/>}
          {section === "overview" && <>
            {/* ===== ABOUT (spec §3) ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-indigo-600" /> {t("about", { name: uni.name })}
              </h2>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label={t("uniType")} value={fmtValue(localizeUniversityType(uni.universityType, locale))} icon={<Building2 className="h-3 w-3" />} />
                <Field label={t("founded")} value={formatYear(uni.foundedYear, { placeholder: NOT_SPECIFIED })} icon={<Calendar className="h-3 w-3" />} />
                <Field label={t("acceptanceRate")} value={uni.acceptanceRate != null ? `${uni.acceptanceRate}%` : NOT_SPECIFIED}
                  evidence={uni.acceptanceRateEvidence ?? (uni.acceptanceRate != null ? presentRaw({ value: uni.acceptanceRate, fieldLabel: t("acceptanceRate"), trust: "observed", valueType: "historical_acceptance_rate", unit: "percent" }) : undefined)} />
                <Field label={t("address")} value={fmtValue(uni.address)} icon={<MapPin className="h-3 w-3" />} />
              </div>
              {uni.descriptionSourceLanguage === "en" && (
                <p className="mt-4 inline-flex items-center gap-1 rounded-control bg-slate-100 px-1.5 py-0.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset">
                  <Languages className="h-3 w-3 shrink-0" aria-hidden />
                  <span>{t("sourceLanguageLabel")}</span>
                </p>
              )}
              <p
                className={`${uni.descriptionSourceLanguage === "en" ? "mt-1.5" : "mt-4"} text-sm text-slate-600 leading-relaxed`}
                lang={uni.descriptionSourceLanguage === "en" ? "en" : undefined}
              >
                {uni.description && uni.description !== "" ? uni.description : t("descriptionUnavailable")}
              </p>
              <CatalogueOriginal locale={locale} values={[uni.originalDescription]} />
              {campuses.length > 0 && (
                <section className="mt-5">
                  <h3 className="flex items-center gap-2 font-bold text-ink-heading">
                    <MapPin className="h-4 w-4 text-indigo-600" aria-hidden /> {t("campusHeading")}
                  </h3>
                  <ul className="mt-3 space-y-2 text-sm text-ink-body">
                    {campuses.map((campus) => (
                      <li key={campus.id}>
                        <span className="font-semibold">{campus.name}</span>
                        {(campus.address || campus.city) && <span className="block">{campus.address || campus.city}</span>}
                        {campus.websiteUrl?.startsWith("https://") && (
                          <a href={campus.websiteUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex underline">
                            {t("campusWebsite")}
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {uni.qsRanking && uni.qsRanking.upperRank <= 300 && (
                <p className="mt-3 rounded-control bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  {t("exTop300Badge")}
                </p>
              )}
              <div className="mt-5"><CampusCard key={uni.id} school={uni} /></div>
              <UniversityCampusGallery images={campusImages} headingId={galleryHeadingId} universityName={uni.name} />
            </div>
            {/* ===== INTERNATIONAL STUDENTS (spec §9) ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Globe className="h-4 w-4 text-teal-600" /> {t("intlStudentsTitle")}
              </h2>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <Field
                  label={t("intlStudentsCount")}
                  value={formatCount(uni.internationalStudentsCount, { placeholder: NOT_AVAILABLE })}
                />
                <Field
                  label={t("shareOfStudents")}
                  value={uni.internationalStudentsPercentage != null ? `${uni.internationalStudentsPercentage}%` : NOT_AVAILABLE}
                />
              </div>
            </div>
            {/* ===== POST-STUDY (spec §11) ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-sky-600" /> {t("postStudyWorkTitle")}
              </h2>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field
                  label={t("pswVisa")}
                  value={uni.postStudyWorkVisaYears != null ? t("pswYears", { years: uni.postStudyWorkVisaYears }) : NOT_SPECIFIED}
                />

              </div>
            </div>
          </>}
          {section === "programmes" && (
            <section className={style.browser}>
              <div className={style.between}>
                <h2>{t("detailNavigation.programmes")}</h2>
                <span role="status">{t("guide.results", { count: resultCount, total: programs.length })}</span>
              </div>
              {loading || error ? <p className="text-sm text-ink-body">{t(loading ? "loading" : "loadFailed")}</p> : programs.length === 0 ? (
                <p className="text-sm text-ink-body">{t("noPrograms")}</p>
              ) : (
                <>
                  <label className={style.search}>
                    <Search size={18} aria-hidden />
                    <input type="search" value={programSearch} onChange={event => { setProgramSearch(event.target.value); setProgramLimits({}); }}
                  aria-label={t("detailNavigation.searchPrograms")} placeholder={t("guide.findProgramme")} />
                  </label>
                  <div className={style.pills} role="group" aria-label={t("detailNavigation.degreeFilters")}>
                    {(["all", ...programmeGroups.map(({ level }) => level)] as const).map(level => (
                      <Button key={level} type="button" variant="unstyled" aria-pressed={programLevel === level}
                        onClick={() => { setProgramLevel(level); setOtherType(""); }}>
                        {level === "all" ? t("detailNavigation.allLevels") : levelName(level)}
                        <small aria-hidden>{level === "all" ? filteredGroups.reduce((sum, group) => sum + group.rows.length, 0)
                          : filteredGroups.find(group => group.level === level)?.rows.length}</small>
                      </Button>
                    ))}
                  </div>
                  {programLevel === "other" && otherTypes.size > 1 && <div className={style.filters}>
                    <select value={otherType} aria-label={t("guide.additional")} onChange={event => setOtherType(event.target.value)}>
                      <option value="">{t("detailNavigation.allLevels")}</option>
                      {[...otherTypes].map(type => <option key={type} value={type}>{degreeName(type)}</option>)}
                    </select>
                  </div>}
                  {(programSearch || programLevel !== "all") && <div className={style.between}>
                    {resultCount === 0 && <p role="status">{t("detailNavigation.noMatchingPrograms")}</p>}
                    <Button type="button" variant="unstyled" onClick={() => {
                      setProgramLevel("all"); setOtherType(""); setProgramSearch(""); setProgramLimits({});
                    }}>{t("guide.reset")}</Button>
                  </div>}
                  {shownGroups.map(({ level, preferred, rows }) => {
                    const limit = programLimits[level] ?? 4;
                    return (
                      <section key={level} className="space-y-2.5">
                        <h3 className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-base font-extrabold text-ink-heading">
                          {levelName(level)}
                          <span className="text-xs font-medium text-ink-body">{formatCount(rows.length)}</span>
                          {preferred && <span className="rounded-control bg-indigo-100 px-2 py-0.5 text-xs text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">{t("detailNavigation.preferredLevel")}</span>}
                        </h3>
                        <div className={style.list}>
                          {rows.slice(0, limit).map(({ program, match: programmeMatch }) => {
                            const duration = formatProgrammeDuration(program.durationYears, program.durationUnit, locale);
                            return (
                              <article key={program.id}>
                                <Button type="button" variant="unstyled" aria-haspopup="dialog" onClick={() => setOpenedProgramId(program.id)}
                                  className={style.row}>
                                  <span className={style.symbol}><GraduationCap size={19} aria-hidden /></span>
                                  <span className={style.rowMain}>
                                    <span className="min-w-0">
                                      <strong>{program.name}</strong>
                                      <span className={style.meta}>
                                        {duration && <span>{duration}</span>}
                                        {program.field && program.field !== program.name && <span>{program.field}</span>}
                                        {level === "other" && program.degree && <span>{degreeName(program.degree)}</span>}
                                        {program.applicationDeadline && <span><Calendar size={13} aria-hidden /> {shortDate(program.applicationDeadline)}</span>}
                                      </span>
                                    </span>
                                    {programmeMatch && <span className="w-fit rounded-control bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{t(programmeMatch === "exact" ? "detailNavigation.exactProgram" : programmeMatch === "field" ? "detailNavigation.fieldMatch" : "detailNavigation.relatedField")}</span>}
                                  </span>
                                  {program.tuitionAmount != null && <span className={style.price}>
                                    {formatMoney(program.tuitionAmount, program.tuitionCurrency)}
                                    <small>{t(program.tuitionPeriod === "semester" ? "exFeeSemester" : program.tuitionPeriod === "year" ? "exFeeYear" : "exFeeTotal")}</small>
                                  </span>}
                                  <ChevronRight size={18} aria-hidden />
                                </Button>
                              </article>
                            );
                          })}
                        </div>
                        {rows.length > limit && (
                          <Button type="button" variant="secondary" onClick={() => setProgramLimits((prev) => ({ ...prev, [level]: limit + 8 }))}>
                            {t("detailNavigation.morePrograms", { count: Math.min(8, rows.length - limit) })}
                          </Button>
                        )}
                      </section>
                    );
                  })}
                </>
              )}
            </section>
          )}
          {section === "admissions" && <>
            {/* ===== INSTANT DECISION (Priority 4.1) =====
                The three comparisons that decide whether this university is worth an
                application fee — the same engine, and therefore the same answer, as
                the pill strip on the explorer card. */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Target className="h-4 w-4 text-indigo-600" /> {t("decisionTitle")}
                  </h2>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-500">
                    {t("decisionSubtitle")}
                  </p>
                </div>
                <Button variant="unstyled"
                  type="button"
                  onClick={() => void startApplication()}
                  disabled={startingApplication || !activeProfile?.id}
                  title={activeProfile?.id ? t("startAppHint", { name: uni.name }) : t("startAppNeedsProfile")}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-surface bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {startingApplication ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Zap className="h-3.5 w-3.5" aria-hidden />}
                  {startAppDone ? t("startAppDoneShort") : t("startApp")}
                </Button>
              </div>

              {match && (
                              <div className="mt-3 space-y-1">
                    <div className="inline-flex flex-wrap items-center gap-2 rounded-surface border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200 px-3 py-1.5">
                      <Target className="h-4 w-4 text-emerald-700 dark:text-emerald-200" />
                      <span className="text-xs font-bold">
                        {t("fitBadge", { score: match.score, category: t(`fitTier.${fitTier(match.score)}` as never) })}
                      </span>
                    </div>
                    <p className="max-w-xl text-sm leading-snug text-ink-body">
                      {t("fitNotChance")}
                      {match.reasons[0] ? ` ${match.reasons[0]}` : ""}
                    </p>
                    <MatchEvidenceBadge
                      comparedDimensions={match.breakdown.comparedDimensions}
                      totalDimensions={match.breakdown.totalDimensions}
                      evidenceCoveragePct={match.breakdown.evidenceCoveragePct}
                      evidenceLevel={match.breakdown.evidenceLevel}
                    />
                              </div>
                            )}
                            {/* The canonical assessment, shown as two SEPARATE statements: the
                    preference match (an interval when a factor is unknown) and the
                    documented-requirements status. No chance percentage and no
                    Safety/Target/Reach label (spec §8). */}
                            {assessment?.preferenceFit && (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-surface border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-ink-heading dark:border-indigo-500/30 dark:bg-indigo-500/15">
                      {t("assessFitLabel")}:{" "}
                      {assessment.preferenceFit.pointFit != null
                        ? `${Math.round(assessment.preferenceFit.pointFit * 10) / 10}/100`
                        : assessment.preferenceFit.lowerBound != null && assessment.preferenceFit.upperBound != null
                          ? `${Math.round(assessment.preferenceFit.lowerBound * 10) / 10}–${Math.round(assessment.preferenceFit.upperBound * 10) / 10}/100`
                          : t("assessFitUnknown")}
                      {assessment.preferenceFit.coverage != null ? ` · ${t("assessCoverage", { pct: Math.round(assessment.preferenceFit.coverage) })}` : ""}
                    </span>
                    {assessment.eligibility && (
                      <span className="inline-flex items-center gap-1.5 rounded-surface border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-ink-heading dark:border-slate-700 dark:bg-slate-800">
                        {t("assessRequirements")}: {assessmentEligibilityLabel(assessment.eligibility.status, t)}
                      </span>
                    )}
                              </div>
                            )}

              {applyUrl && (
                <a href={applyUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-control border border-indigo-300 px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-500/40 dark:text-indigo-300 dark:hover:bg-indigo-950">
                  <ExternalLink size={15} aria-hidden /> {t("applyNow")}
                </a>
              )}
              {!loading&&!error&&activeProfile&&<Gaps profile={activeProfile} requirements={uni.academicRequirements}/>}
              <DecisionPillStrip university={loading||error?{...uni,academicRequirements:null}:uni} profile={activeProfile ?? null} className="mt-3" />

              <div className={`mt-3 grid grid-cols-2 gap-2.5 ${uni.postStudyWorkVisaYears == null ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>
                <Field label={t("pillFactGpa")} value={summaryGpa?.valueType === "not_published" ? t("minimumNotPublished") : req(publishedRequirements,"gpa",(value,unit)=>unit?`${value} / ${unit}`:String(value))}
                  evidence={summaryGpa?.trust === "official_verified" ? summaryGpa : undefined} />
                <Field label={t("pillFactIelts")} value={req(publishedRequirements,"ielts",value=>formatNumber(value, { decimals: 1 }))}
                  evidence={summaryIelts?.trust === "official_verified" ? summaryIelts : undefined} />
                <Field
                  label={t("pillFactTuition")}
                  value={fmtMoney(money?.annualTuition ?? uni.annualTuitionUsd, money?.tuitionCurrency ?? "USD", money?.tuitionPeriod ?? "year")}
                />
                {uni.postStudyWorkVisaYears != null && <Field label={t("pillFactWorkVisa")} value={t("pswYears", { years: uni.postStudyWorkVisaYears })} />}
              </div>
              {startAppError && (
                <p role="alert" className="mt-3 break-words rounded-surface border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
                  {startAppError}
                </p>
              )}
              {startAppDone && !startAppError && (
                <p role="status" className="mt-3 break-words rounded-surface border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                  {t("startAppDone", { name: uni.name })}
                </p>
              )}
            </div>
            {/* ===== ACADEMIC REQUIREMENTS (spec §5) — compact, collapsible ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <GraduationCap className="h-4 w-4 text-indigo-600" /> {t("academicReqs")}
              </h2>

              <p className="mt-2 text-sm text-slate-500">{firstYearScores?.english.length ? t("firstYearTestGuidance") : firstYear && !firstYearScores ? t("firstYearEnglishScoreHint") : t("requirementScopeHint")}</p>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-busy={loading}>
                <label className="min-w-0 text-sm">{t("requirementProgramme")}<select id="university-requirement-programme" className="mt-1 min-h-11 w-full max-w-full rounded-control border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-900" value={scope.programId} onChange={event=>selectRequirementScope("programId",event.target.value)}><option value="">{t("institutionOnly")}</option>{programs.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                <label className="min-w-0 text-sm">{t("requirementCycle")}<select id="university-requirement-cycle" className="mt-1 min-h-11 w-full max-w-full rounded-control border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-900" value={scope.admissionCycle} onChange={event=>selectRequirementScope("admissionCycle",event.target.value)}><option value="">{t("scopeNotSelected")}</option>{requirementContexts.admissionCycles.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
                <label className="min-w-0 text-sm">{t("requirementApplicantScope")}<select id="university-requirement-applicants" className="mt-1 min-h-11 w-full max-w-full rounded-control border border-slate-300 bg-white px-2 dark:border-slate-700 dark:bg-slate-900" value={applicantGroup} onChange={event=>selectRequirementScope("applicantScope",event.target.value)}><option value="">{t("scopeNotSelected")}</option>{requirementContexts.applicantScopes.map(value=><option key={value} value={value}>{applicantScopeLabel(value)}</option>)}</select></label>
              </div>
              {loading && <p role="status" className="mt-3 text-sm text-slate-500">{t("loading")}</p>}
              {error && <div className="mt-3"><p role="alert" className="text-sm text-rose-700">{t("loadFailed")}</p><Button variant="unstyled" className="mt-1 min-h-11 text-sm font-semibold" onClick={()=>{setLoading(true);setError("");setRetryVersion(value=>value+1);}}>{t("exTryAgain")}</Button></div>}
              <CohortRanges ranges={publishedRequirements?.firstYearRanges} title={t("guide.cohort")} note={t("guide.middleHalf")} />
              {firstYearScores ? <FirstYearScoreCards profile={firstYearScores}/> : <>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5" aria-busy={loading}>
                <AcademicRequirementField label="IELTS" name="ielts" requirements={loading || error ? null : universityRequirements} format={value=>String(value)}/>
                <AcademicRequirementField label="TOEFL" name="toefl" requirements={loading || error ? null : universityRequirements} format={(value,unit)=>unit?`${value} / ${unit}`:`${value} (${t("scoreScaleNotRecorded")})`}/>
                <AcademicRequirementField label="Duolingo" name="duolingo" requirements={loading || error ? null : universityRequirements} format={value=>String(value)}/>
                <AcademicRequirementField label="GPA" name="gpa" requirements={loading || error ? null : universityRequirements} format={(value,unit)=>unit?`${value} / ${unit}`:`${value} (${t("scoreScaleNotRecorded")})`}/>
                <AcademicRequirementField label="SAT" name="sat" requirements={loading || error ? null : universityRequirements} format={value=>String(value)} notApplicable={!loading && !error && universityRequirements?.undergraduateTestsApply===false}/>
                <AcademicRequirementField label="ACT" name="act" requirements={loading || error ? null : universityRequirements} format={value=>String(value)} notApplicable={!loading && !error && universityRequirements?.undergraduateTestsApply===false}/>
                <AcademicRequirementField label="PTE Academic" name="pte" requirements={loading || error ? null : universityRequirements} format={value=>String(value)}/>
                <AcademicRequirementField label="Cambridge English" name="cambridgeEnglish" requirements={loading || error ? null : universityRequirements} format={value=>String(value)}/>
              </div>
              {!loading&&!error&&universityRequirements?.requirementGroup&&<div className="mt-3"><EvidenceNote label={t("publishedCriteria")} fact={universityRequirements.requirementGroup}/><RequirementGroupView evaluation={evaluateGroup(universityRequirements.requirementGroup.value)}/></div>}
              {/* The grid summarises every catalogued programme. When the values
                  differ per programme it shows a range (e.g. IELTS 7-7.5) — say so,
                  otherwise a lower bound reads like the requirement for all of
                  them. */}
              <p className="mt-2 break-words text-sm leading-relaxed text-slate-500 dark:text-slate-400">{t("catalogueRequirementsScope")}</p>
              <p className="mt-1 text-sm text-slate-500">{t("recordedCatalogueValue")}</p>
              {["ielts", "toefl", "duolingo", "gpa", "sat", "act", "pte", "cambridgeEnglish"].some(
                (key) => Array.isArray(universityRequirements?.[key]?.values) && universityRequirements[key].values.length > 1,
              ) && (
                <p className="mt-2 text-sm text-amber-700">{t("reqVariesByProgram")}</p>
              )}

              {/* Long text requirements: full-width, clamped by default */}
              {(() => {
                const catalogue=universityRequirements?.recordedCatalogue??universityRequirements;
                const subjectReqs: string[] = Array.isArray(catalogue?.subject) ? catalogue.subject : [];
                const otherReqs: string[] = Array.isArray(catalogue?.other) ? catalogue.other : [];
                const flags = [
                  catalogue?.portfolioRequired && t("flagPortfolio"),
                  catalogue?.interviewRequired && t("flagInterview"),
                  catalogue?.recommendationRequired && t("flagRecommendation"),
                  catalogue?.personalStatementRequired && t("flagPersonalStatement"),
                ].filter(Boolean) as string[];
                const hasLongContent = subjectReqs.length > 0 || otherReqs.length > 0;
                if (!hasLongContent && flags.length === 0) {
                  return (
                    <p className="mt-3 text-sm text-slate-500 italic">{t("provenanceNote")}</p>
                  );
                }
                return (
                  <>
                    <div className="relative">
                      <div
                        className={`overflow-hidden transition-[max-height] duration-300 ease-in-out ${reqsExpanded ? "max-h-[2000px]" : "max-h-[5.5rem]"}`}
                      >
                        {subjectReqs.length > 0 && (
                          <div className="mt-3 w-full rounded-surface border border-slate-100 bg-slate-50/60 px-3.5 py-3">
                            <p className="text-sm font-bold text-slate-500 uppercase tracking-wide">{t("subjectReqs")}</p>
                            <p className="mt-1 text-sm text-slate-700 leading-relaxed">{subjectReqs.join("; ")}</p>
                          </div>
                        )}
                        {otherReqs.length > 0 && (
                          <div className="mt-3 w-full rounded-surface border border-slate-100 bg-slate-50/60 px-3.5 py-3">
                            <p className="text-sm font-bold text-slate-500 uppercase tracking-wide">{t("otherReqs")}</p>
                            <p className="mt-1 text-sm text-slate-700 leading-relaxed">{otherReqs.join("; ")}</p>
                          </div>
                        )}
                        {flags.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                            {flags.map((f) => (
                              <span key={f}>{f}</span>
                            ))}
                          </div>
                        )}
                        <p className="mt-3 text-sm text-slate-500 italic">{t("provenanceNote")}</p>
                      </div>
                      {!reqsExpanded && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" />
                      )}
                    </div>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setReqsExpanded((v) => !v)}
                      className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-700"
                      aria-expanded={reqsExpanded}
                    >
                      {reqsExpanded ? t("showLess") : t("showMore")}
                    </Button>
                  </>
                );
              })()}
              </>}
            </div>
            {/* ===== ADMISSIONS / APPLICATION CYCLES (spec §2, §3, §12) ===== */}
            <div id={detailId + "-dates"} tabIndex={-1} className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-amber-600" /> {t("applicationTitle")}
              </h2>
              {loading || error ? <p className={style.quiet}>{t(loading ? "loading" : "loadFailed")}</p> : cycles.length === 0 ? (
                <div className="mt-3">
                  <p className="text-sm text-slate-500">{t("noCycles")}</p>
                  {(() => {
                    const apply = uni.applicationUrl || uni.internationalAdmissionsUrl || uni.admissionsUrl;
                    const site = uni.officialWebsiteUrl || uni.websiteUrl;
                    return (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {apply && (
                          <a
                            href={apply}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-surface bg-amber-400 text-slate-900 sb-ink-on-warm px-4 py-2 text-xs font-bold hover:bg-amber-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> {t("applyNow")}
                          </a>
                        )}
                        {uni.undergraduateAdmissionsUrl && (
                          <a
                            href={uni.undergraduateAdmissionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-surface border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> {t("undergradAdmissions")}
                          </a>
                        )}
                        {uni.admissionsUrl && !apply && (
                          <a
                            href={uni.admissionsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-surface border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> {t("admissions")}
                          </a>
                        )}
                        {site && (
                          <a
                            href={site}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-surface border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                          >
                            <Globe className="h-3.5 w-3.5" /> {t("officialWebsiteLower")}
                          </a>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  <div className={style.pills}>
                    {[false, true].map(future => <Button type="button" key={String(future)} variant="unstyled"
                      aria-pressed={upcomingOnly === future} onClick={() => { setUpcomingOnly(future); setShowAllCycles(false); }}>
                      {t(future ? "guide.future" : "guide.allDates")} ({future ? upcoming.length : cycles.length})
                    </Button>)}
                  </div>
                  {!calendar.length && <p className={style.quiet}>{t("noCycles")}</p>}
                  {(showAllCycles ? calendar : calendar.slice(0, 2)).map((c) => (
                    <div key={c.id} className="rounded-surface border border-slate-200 p-4">
                      {c.programId && <p className="mb-2 font-bold text-ink-heading">{programs.find(program => program.id === c.programId)?.name}</p>}
                      <div className="flex items-center gap-2 flex-wrap">
                        {c.deadline && c.deadline < today && <span className={style.estimate}>{t("guide.past")}</span>}
                        <span className="text-sm font-extrabold text-slate-800">
                          {/* "Fall 2027" already carries the year — repeating the
                              academic year after it read as "Fall 2027 2027-2028". */}
                          {c.intake || c.academicYear || c.cycleYear || t("applicationTitle")}
                        </span>
                        {c.applicationType && (
                          <span className="rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 text-xs font-bold">
                            {c.applicationType}
                          </span>
                        )}
                        {c.isEstimated && (
                          <span className="rounded-full bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 text-xs font-bold">
                            {t("estimated")}
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div>
                          <span className="text-slate-500 block">{t("opens")}</span>
                          <strong className="text-slate-800">
                            {c.openingDate ? shortDate(c.openingDate) : t("notAnnounced")}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{t("deadline")}</span>
                          <strong className="text-slate-800">
                            {c.deadline ? shortDate(c.deadline) : t("notAnnounced")}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{t("applicationFee")}</span>
                          <strong className="text-slate-800">
                            {formatMoney(c.applicationFee, c.applicationFeeCurrency)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{t("timezone")}</span>
                          <strong className="text-slate-800">
                            {c.deadlineTimezone || t("notSpecified")}
                          </strong>
                        </div>
                        <div className="flex items-end justify-end">
                          {/* APPLY NOW — only with a verified URL (spec §19) */}
                          {c.deadline && c.deadline < today ? null : c.applicationUrl && c.isVerified && !c.isEstimated ? (
                            <a
                              href={c.applicationUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-11 items-center gap-1 rounded-surface bg-slate-900 text-white px-3.5 py-2 text-xs font-bold hover:bg-slate-800"
                            >
                              {t("applyNow")} <ArrowRight className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-500 italic">{t("applyLinkUnavailable")}</span>
                          )}
                        </div>
                      </div>
                      {/* Provenance (spec §19): an unverified cycle must read as
                          "not confirmed", and the source is linked when we have it. */}
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {c.isEstimated && <span className="text-amber-600 font-semibold">{t("notConfirmed")}</span>}
                        {c.sourceUrl && (
                          <a
                            href={c.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1 font-semibold text-violet-700 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> {t("sourceLink")}
                          </a>
                        )}
                        {c.lastVerifiedAt && (
                          <span className="text-slate-500">
                            {t("lastVerifiedDate")} {new Date(c.lastVerifiedAt).toLocaleDateString(locale)}
                            {isStaleVerified(c.lastVerifiedAt) && ` ${t("staleNote")}`}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  <ShowMoreToggle
                    className="pt-1"
                    totalCount={calendar.length}
                    visibleCount={2}
                    expanded={showAllCycles}
                    onToggle={() => setShowAllCycles((v) => !v)}
                  />
                </div>
              )}
            </div>
          </>}
          {section === "funding" && <>
            {/* ===== TUITION & COSTS (spec §6) ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-emerald-600" /> {t("tuitionCosts")}
              </h2>
              {!loading&&!error&&<AnnualCost key={uni.id} tuition={uni.annualTuitionUsd} living={uni.annualLivingEstUsd}/>}
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <Field
                  label={t("annualTuition")}
                  value={fmtMoney(money?.annualTuition ?? uni.annualTuitionUsd, money?.tuitionCurrency ?? "USD", money?.tuitionPeriod ?? "year")}
                />
                <Field
                  label={t("livingEstimate")}
                  value={fmtMoney(money?.annualLivingEstimate ?? uni.annualLivingEstUsd, money?.livingCostCurrency ?? "USD", money?.livingCostPeriod ?? "year")}
                />
                <Field
                  label={t("accommodation")}
                  value={fmtMoney(money?.accommodationCost ?? uni.accommodationCostUsd, money?.accommodationCostCurrency ?? "USD", money?.accommodationCostPeriod ?? "year")}
                />
                <Field
                  label={t("applicationFee")}
                  value={money?.applicationFee != null ? fmtMoney(money.applicationFee, money.applicationFeeCurrency ?? "USD", "application") : NOT_AVAILABLE}
                />
              </div>
            </div>
          </>}
          {section === "awards" && <>
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Award className="h-4 w-4 text-amber-500" /> {t("scholarships", { count: scholarships.length })}
                </h2>
                {/* Pillar 5.1 — the grants catalogue, pre-filtered to THIS country.
                    A single click from a university page to every grant it offers. */}
                {uni.country ? (
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent("scholarbridge:focus-record", {
                          detail: { kind: "scholarships", country: uni.country },
                        })
                      );
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-surface border border-amber-200 bg-amber-50 px-3 text-xs font-bold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-500 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
                  >
                    <span className="min-w-0 break-words">{t("exViewCountryScholarships")}</span>
                  </Button>
                ) : null}
              </div>
              {scholarships.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500">{t("noScholarships")}</p>
              ) : (
                <>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(showAllScholarships ? scholarships : scholarships.slice(0, 3)).map((sch) => {
                    const schName = sch.name || sch.title;
                    const deadline = sch.deadlineDate || null;
                    const deadlineLabel = deadline && /^\d{4}-\d{2}-\d{2}$/.test(deadline)
                      ? shortDate(deadline)
                      : sch.deadline || t("notAnnounced");
                    const period = sch.awardPeriod === "year" ? t("exFeeYear") : sch.awardPeriod === "semester" ? t("exFeeSemester")
                      : sch.awardPeriod === "total" ? t("exFeeTotal") : sch.awardPeriod === "month"
                        ? ({ en: "per month", uz: "oyiga", ru: "в месяц" }[locale]) : "";
                    const award = sch.isVerified && sch.awardAmount != null && sch.awardAmount > 0 && sch.awardCurrency
                      ? formatMoney(sch.awardAmount, sch.awardCurrency, {suffix: period ? " · " + period : ""})
                      : t("notSpecified");
                    const url = sch.applicationUrl || sch.websiteUrl || null;
                    return (
                      <div key={sch.id} className="rounded-surface border border-slate-200 p-4 hover:border-amber-300 transition-colors">
                        <p className="text-sm font-extrabold text-slate-800">{schName}</p>
                        <p className="text-sm text-slate-500 mt-0.5">{sch.coverageType ? localizeCoverageType(sch.coverageType, locale) : t("coverageNotSpecified")}</p>
                        <div className="mt-2 space-y-1 text-xs text-slate-600">
                          <p><b>{t("amountLabel")}</b> {award}</p>
                          <p><b>{t("deadlineLabel")}</b> {deadlineLabel}</p>
                          <p><b>{t("eligibilityLabel")}</b> {sch.eligibilityText || t("notSpecified")}</p>
                        </div>
                        {url && (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2.5 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-amber-700 hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" /> {t("officialScholarshipPage")}
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
                <ShowMoreToggle
                  className="mt-3"
                  totalCount={scholarships.length}
                  visibleCount={3}
                  expanded={showAllScholarships}
                  onToggle={() => setShowAllScholarships((v) => !v)}
                />
                </>
              )}
            </div>
          </>}
          {section === "sources" && <>
            {/* ===== SOURCES (spec §13) ===== */}
            <div className="rounded-overlay border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> {t("sourcesTitle")}
              </h2>
              <div className="mt-3 space-y-2">
                {/* Main website link */}
                {(() => {
                  const site = uni.officialWebsiteUrl || uni.websiteUrl;
                  if (!site) return null;
                  return (
                    <a href={site} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 items-center gap-2 rounded-surface border border-slate-200 px-3.5 py-2.5 transition-colors hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                      <Globe className="h-4 w-4 text-indigo-600 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-extrabold text-slate-800">{t("officialUniWebsite")}</span>
                        <span className="block break-all text-xs text-slate-500">{site}</span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-xs font-bold text-emerald-700 shrink-0">
                        <CheckCircle2 className="h-2.5 w-2.5" /> {t("official")}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    </a>
                  );
                })()}

                {/* Secondary official links + linked sources, curated: the
                    admissions page stays visible, everything longer opens behind
                    one Show-more pill (the expanded list is the SAME JSX). */}
                {(() => {
                  const extraLinks = [
                    { url: uni.admissionsUrl, label: t("admissionsSource"), type: "official_admissions" },
                    { url: uni.internationalAdmissionsUrl, label: t("intlAdmissionsSource"), type: "official_international_admissions" },
                    { url: uni.undergraduateAdmissionsUrl, label: t("undergradAdmissionsSource"), type: "official_undergraduate_admissions" },
                    { url: uni.applicationUrl, label: t("applicationPortal"), type: "official_application_portal" },
                  ].filter((link): link is { url: string; label: string; type: string } => Boolean(link.url));
                  const total = extraLinks.length + sources.length;
                  const visibleCount = showAllSources ? total : Math.min(1, extraLinks.length);
                  const visibleLinks = showAllSources ? extraLinks : extraLinks.slice(0, 1);
                  const visibleSources = showAllSources ? sources : [];
                  return (
                    <>
                      {visibleLinks.map((link) => (
                        <a key={link.type} href={link.url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 flex-wrap items-center gap-2 rounded-surface border border-slate-200 px-3.5 py-2.5 transition-colors hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                          <ExternalLink className="h-4 w-4 text-indigo-600 shrink-0" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-extrabold text-slate-800">{link.label}</span>
                            <span className="block break-all text-xs text-slate-500">{link.url}</span>
                          </span>
                          <span className="shrink-0 text-xs font-bold text-slate-500">{t("official")}</span>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        </a>
                      ))}
                      {visibleSources.map((sc) => {
                        const url = sc.source?.url || sc.url;
                        const title = sc.source?.title || sc.title || t("sourceFallback");
                        const type = sc.sourceType || sc.source?.title ? "official" : "source";
                        return (
                          <a key={sc.id} href={url} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 items-center gap-2 rounded-surface border border-slate-200 px-3.5 py-2.5 transition-colors hover:border-indigo-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-extrabold text-slate-800">{title}</span>
                              <span className="block break-all text-xs text-slate-500">{url}</span>
                              {sc.source?.accessedAt && (
                                <span className="block text-xs text-slate-500">
                                  {t("lastChecked")} {new Date(sc.source.accessedAt).toLocaleDateString(locale)}
                                  {isStaleVerified(sc.source.accessedAt) && ` ${t("staleNote")}`}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-xs font-bold text-slate-500">{t(type === "official" ? "official" : "sourceLink")}</span>
                            {(sc.source?.isOfficial || sc.sourceType !== "ranking") && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-xs font-bold text-emerald-700 shrink-0">
                                <CheckCircle2 className="h-2.5 w-2.5" /> {t("official")}
                              </span>
                            )}
                            <ExternalLink className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                          </a>
                        );
                      })}
                      <ShowMoreToggle
                        className="pt-1"
                        totalCount={total}
                        visibleCount={visibleCount}
                        expanded={showAllSources}
                        onToggle={() => setShowAllSources((v) => !v)}
                      />
                    </>
                  );
                })()}

                {sources.length === 0 && !uni.admissionsUrl && !uni.applicationUrl && (
                  <p className="text-sm text-slate-500">{t("noVerifiedSources")}</p>
                )}
              </div>
            </div>
          </>}
          <AppNote kind="catalogue" className="mt-2" />
        </div>
      </div>

      {p && (
        <PanelDialog title={p.name} onClose={() => setOpenedProgramId(null)} className={"max-w-2xl " + style.dialog}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="text-sm text-ink-body">
              {p.degree ? degreeName(p.degree) : <DegreeLevelLabel value={p.degree} />}
              {openedDuration && <> · {openedDuration}</>}
              {p.studyMode && <> · {p.studyMode}</>}
            </div>
            <div className="flex items-center gap-2">
              {activeProfile?.id != null && (
                <Button variant="unstyled"
                  type="button"
                  onClick={() => toggleSaveProgram(p.id)}
                  disabled={savingProgramId != null}
                  className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    savedProgramIds[p.id] != null
                      ? "bg-violet-600 text-white hover:bg-violet-700"
                      : "text-slate-500 hover:bg-violet-50 hover:text-violet-600"
                  } disabled:opacity-50`}
                  aria-label={savedProgramIds[p.id] != null ? t("removeFromShortlist") : t("saveToShortlist")}
                  title={savedProgramIds[p.id] != null ? t("removeFromShortlist") : t("saveToShortlist")}
                  aria-pressed={savedProgramIds[p.id] != null}
                >
                  {savedProgramIds[p.id] != null ? (
                    <BookmarkCheck className="h-4 w-4" />
                  ) : (
                    <Bookmark className="h-4 w-4" />
                  )}
                </Button>
              )}
              {p.programUrl && (
                <a href={p.programUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700">
                  <ExternalLink size={15} aria-hidden /> {t("viewProgram")}
                </a>
              )}
            </div>
          </div>
          {p.officialName && p.officialName !== p.name && (
            <p className="mt-2 break-words text-sm text-ink-body" dir="auto">{p.officialName}</p>
          )}
          {p.description && <p className="mt-3 text-sm text-ink-body">{p.description}</p>}
          <CatalogueOriginal locale={locale} values={[
            p.originalDescription, ...p.requirements.map(r => r.originalValueText),
            ...(p.recordedRequirements?.map(r => r.originalValueText) ?? []),
          ]} />
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {p.tuitionAmount != null && <span><b>{t("tuitionLabel")}</b> {tVal(fmtMoney(p.tuitionAmount, p.tuitionCurrency, p.tuitionPeriod))}</span>}
            {p.minIelts != null && <span><b>{t("ieltsLabel")}</b> {p.minIelts}</span>}
            {p.language && <span><b>{t("languageLabel")}</b> {p.language}</span>}
            {p.applicationDeadline && <span><b>{t("deadlineLabel")}</b> {shortDate(p.applicationDeadline)}</span>}
          </div>

          <ProgrammeGuide options={programs} key={p.id} programId={p.id} universityId={universityId} />
          {/* Provenance (spec §19): verification state + sources.
              Rendered only from DB data — unknown stays unknown,
              and an unverified program is never shown as verified. */}
          <div className="mt-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              {p.verificationStatus === "verified" ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> {t("verified")}
                  {p.lastVerifiedAt && (
                    <span className="font-medium text-emerald-600">
                      {t("lastVerifiedDate")} {new Date(p.lastVerifiedAt).toLocaleDateString(locale)}
                      {isStaleVerified(p.lastVerifiedAt) && ` ${t("staleNote")}`}
                    </span>
                  )}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-bold text-slate-500">
                  {p.sourceUrl ? t("unverified") : t("programUnverified")}
                </span>
              )}
              {p.sourceUrl && (
                <a
                  href={p.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 font-semibold text-violet-700 hover:underline"
                  aria-label={`${t("sourceLink")}: ${p.name}`}
                >
                  <ExternalLink className="h-3 w-3" /> {t("sourceLink")}
                </a>
              )}
            </div>
            {p.sources.length > 0 && (
              <details>
              <summary className="cursor-pointer py-2 text-sm font-semibold">{t("sourcesTitle")} ({p.sources.length})</summary>
              <ul className="space-y-0.5" aria-label={t("sourcesTitle")}>
                {p.sources.map((s, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-500">
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-violet-700 hover:underline"
                    >
                      {s.title || s.url}
                    </a>
                    <span className="text-xs uppercase tracking-wide text-slate-500">{s.sourceType}</span>
                    {s.isOfficial && (
                      <span className="rounded-full border border-blue-200 bg-blue-50 px-1.5 text-xs font-bold text-blue-700">
                        {t("official")}
                      </span>
                    )}
                    {s.accessedAt && (
                      <span className="text-slate-500">
                        {t("lastChecked")} {new Date(s.accessedAt).toLocaleDateString(locale)}
                        {isStaleVerified(s.accessedAt) && ` ${t("staleNote")}`}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              </details>
            )}
          </div>

          {/* Program-specific requirements */}
          {hasLongReqs && (
            <div className="mt-2.5 rounded-surface bg-slate-50 border border-slate-100 p-2.5">
              <div>
                <div className="space-y-1">
                  {p.requirements.map((r, i) => (
                    <div key={i} className="text-sm text-slate-600">
                      <b className="capitalize">{requirementLabel(r.requirementType)}:</b>{" "}
                      {r.minimumValue != null ? r.minimumValue : r.valueText ? r.valueText : r.evidence?.valueType==="not_published"?t("minimumNotPublished"):r.evidence?.valueType==="not_applicable"?t("requirementNotApplicable"):t("notSpecified")}
                      {r.unit&&<span> / {r.unit}</span>}
                      <EvidenceNote compact label={requirementLabel(r.requirementType)} fact={r.evidence??null}/>
                    </div>
                  ))}
                  {p.requirementGroup&&<div><EvidenceNote label={t("publishedCriteria")} fact={p.requirementGroup}/><RequirementGroupView evaluation={evaluateGroup(p.requirementGroup.value)}/></div>}
                  {Boolean(p.recordedRequirements?.length)&&<div className="border-t border-slate-200 pt-2"><p className="text-sm font-semibold">{t("recordedCatalogueValue")}</p>{p.recordedRequirements?.map((row,index)=><div key={index} className="mt-1 text-sm break-words"><span>{requirementLabel(row.requirementType)}: {row.minimumValue??row.valueText??t("notSpecified")}{row.minimumValue!=null&&["gpa", "toefl"].includes(row.requirementType)?` (${t("scoreScaleNotRecorded")})`:""}</span><EvidenceNote compact label={requirementLabel(row.requirementType)} fact={row.evidence??null}/></div>)}</div>}
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-1 border-t border-slate-100">
                    {Object.values(p.recordedFlags??{}).some(Boolean)&&<p className="w-full text-sm text-slate-500">{t("recordedCatalogueValue")}</p>}
                    {(p.recordedFlags?.portfolioRequired??p.portfolioRequired) && <span className="text-xs text-slate-500">{t("flagPortfolio")}</span>}
                    {(p.recordedFlags?.interviewRequired??p.interviewRequired) && <span className="text-xs text-slate-500">{t("flagInterview")}</span>}
                    {(p.recordedFlags?.recommendationRequired??p.recommendationRequired) && <span className="text-xs text-slate-500">{t("flagRecommendation")}</span>}
                    {(p.recordedFlags?.personalStatementRequired??p.personalStatementRequired) && <span className="text-xs text-slate-500">{t("flagPersonalStatement")}</span>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {p.applicationUrl && (
            <a
              href={p.applicationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2.5 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-violet-700 hover:underline"
            >
              <ExternalLink className="h-4 w-4" /> {t("guide.apply")}
            </a>
          )}
        </PanelDialog>
      )}
    </div>
  );
}
