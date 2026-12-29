import { displayDate } from "@/i18n/displayDate";
import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { postgresId } from "@/lib/pagination";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { scholarships } from "@/db/schema";
import { deadlineStateOf, todayYmd } from "@/lib/catalogueOrder";
import { PublicStructuredData } from "@/components/PublicStructuredData";
import { PublicBudgetGap } from "@/components/PublicBudgetGap";
import { PublicProgrammeBrowser } from "@/components/PublicProgrammeBrowser";
import { UniversityCampusCover } from "@/components/UniversityCampusGallery";
import style from "@/components/UniversityView.module.css";
import { CohortRanges } from "@/components/CohortRanges";
import { firstYearRanges } from "@/lib/universityDetailRequirements";
import { cache } from "react";
import {resolveAcademicRequirements} from "@/lib/universityDetailRequirements";
import {EvidenceNote} from "@/components/EvidenceNote";
import type { Metadata } from "next";
import { YearlyCostSplit } from "@/components/YearlyCostSplit";
import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  ExternalLink,
  Globe2,
  GraduationCap,
  Languages,
  MapPin,
  ShieldQuestion,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import { PublicCatalogHeader } from "@/components/PublicCatalogHeader";
import { PublicFeaturePromo } from "@/components/PublicFeaturePromo";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { CampusCard } from "@/components/tools/Campus";
import { publicMessagesFor, dictionaries } from "@/i18n/messages.server";
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/config";
import { formatMessage } from "@/i18n/formatMessage";
import { getCachedUniversitiesBundle } from "@/lib/catalogCache";
import {
  localizeCity,
  localizeCountry,
  localizeDegreeLevel,
  localizeProgramName,
  localizeHighlights,
  localizeUniversityType,
  universityDescriptionState,
} from "@/lib/catalogLocalizer";
import { formatMoney, formatNumber } from "@/lib/format";
import { CatalogueOriginal, SourceLanguageProse } from "@/components/SourceLanguageProse";
import { admissionRoundLabel, universitySourceLabel } from "@/lib/universityEvidenceLabels";
import { reconcileEmbeddedRank } from "@/lib/universityProse";

/**
 * Public university profile — /universities/[id].
 *
 * The catalogue card could tell a student the tuition and the ranking, and
 * then had nowhere to send them: `/universities` was the only public page, so
 * the 364 institutions in the database had no crawlable page of their own.
 * This page is that destination.
 *
 * Every number here is a stored column or nothing. A field the catalogue has
 * not verified renders as "not published" instead of a plausible guess, and an
 * unverified institution hides its cost/requirement figures entirely — the same
 * rule the catalogue list already applies.
 */

async function getPageLocale(): Promise<Locale> {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  return stored && isLocale(stored) ? stored : defaultLocale;
}

interface DetailPageProps {
  // Next.js 15+: route params are async.
  params: Promise<{ id: string }>;
}

/** `highlights` is a JSON array column (or legacy comma text) — both feed one list. */
function listValues(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((v) => String(v)).filter(Boolean);
    } catch {
      // not JSON after all — fall through to the comma split
    }
  }
  return trimmed.split(",").map((v) => v.trim()).filter(Boolean);
}

const universityBundleForRequest = cache(() => getCachedUniversitiesBundle().catch(() => null));

export async function generateMetadata({ params }: DetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const locale = await getPageLocale();
  const t = dictionaries[locale].universityDetail;
  const numericId = postgresId(id);
  if (numericId === null) return { title: t.notFoundTitle };
  const bundle = await universityBundleForRequest();
  const university = bundle?.unis.find((u) => u.id === numericId && u.isActive !== false);
  if (!university) return { title: t.notFoundTitle };

  const country = localizeCountry(university.country, locale);
  const verified = university.verificationStatus === "verified";
  const academic=resolveAcademicRequirements(bundle?.facts?.get(university.id)??[],{});
  // Phase AD: a rank with no recorded edition is not a QS position, so the
  // <meta> description states "unknown" rather than an unsupported number.
  const qsPosition = bundle?.qsRankings.get(university.id) ?? null;
  return {
    title: formatMessage(t.metaTitle, { name: university.name, country }),
    description: formatMessage(t.metaDescription, {
      name: university.name,
      country,
      tuition: verified && university.annualTuitionUsd != null
        ? formatMoney(university.annualTuitionUsd, "USD")
        : t.metaUnknown,
      ielts: academic.summary.ielts != null
        ? formatNumber(academic.summary.ielts.single, { decimals: 1 })
        : t.metaUnknown,
      rank: qsPosition
        ? qsPosition.label
        : t.metaUnknown,
    }),
  };
}

export default async function UniversityDetailPage({ params }: DetailPageProps) {
  const { id } = await params;
  const locale = await getPageLocale();
  const copy = dictionaries[locale];
  const t = copy.universityDetail;
  const catalog = copy.publicCatalog;

  const numericId = postgresId(id);
  const [bundle, awards] = numericId !== null
    ? await Promise.all([
      universityBundleForRequest(),
      db.select({
        id: scholarships.id,
        title: scholarships.title,
        coverage: scholarships.coverageType,
        deadlineDate: scholarships.deadlineDate,
        deadline: scholarships.deadline,
        deadlineType: scholarships.deadlineType,
        applicationStatus: scholarships.applicationStatus,
      }).from(scholarships).where(and(
        eq(scholarships.universityId, numericId),
        eq(scholarships.verificationStatus, "verified"),
        eq(scholarships.isActive, true),
      )).limit(100).catch(() => []),
    ])
    : [null, []] as const;
  const university = bundle?.unis.find((u) => u.id === numericId && u.isActive !== false) ?? null;

  // A real 404 (not a 200 with "not found" text): unknown ids and unpublished
  // rows both land on `not-found.tsx`, which speaks the student's language.
  if (!bundle || !university) notFound();

  const u = university;
  // Any figure on this page depends on a verified row. Unverified institutions
  // keep their identity (name, city, links) and lose their numbers.
  const verified = u.verificationStatus === "verified";
  const academic=resolveAcademicRequirements(bundle?.facts?.get(u.id)??[],{});
  const academicValue=(key:"gpa"|"ielts"|"sat")=>{const value=academic.summary[key];return value?`${value.single}${key==="gpa"?` / ${value.unit}`:""}`:null;};
  // Phase AD — the one QS position this page may state: `null` when the row
  // records no edition (`qs_rank_year`), when the number is broken, or when the
  // row is unverified. Every rank below, and the prose reconciliation, reads it.
  const qsPosition = bundle?.qsRankings.get(u.id) ?? null;
  const number = (value: number | null, decimals = 0) =>
    value == null ? null : formatNumber(value, { decimals });
  const verifiedValue = (value: number | null, decimals = 0) =>
    verified ? number(value, decimals) : null;

  // Correct embedded rank numbers before deriving any translation key.
  const rank = qsPosition?.rank ?? null;
  const original = verified && u.description ? reconcileEmbeddedRank(u.description, rank, qsPosition?.upperRank) : "";
  const storedHighlights = verified && u.highlights
    ? listValues(u.highlights).map(item => reconcileEmbeddedRank(item, rank, qsPosition?.upperRank))
    : [];
  const programmeEvidence = bundle.cardEvidence;
  const programmes = programmeEvidence.programmes.get(u.id) ?? [];
  const source = bundle?.sourceMap.get(u.id) ?? null;
  const today = todayYmd();
  // Catalogue deadlines arrive ordered by date and ID. Keep the first
  // date that has not passed. The lowest ID wins any same-day tie.
  const nextDeadline = (programmeEvidence.deadlines.get(u.id) ?? []).find(item => item.date >= today);
  const rawRound = nextDeadline?.category ?? "";
  const round = admissionRoundLabel(rawRound, locale);
  const rawSource = source?.sourceTitle ?? "";
  const sourceLabel = universitySourceLabel(rawSource, locale);
  const language = await catalogueLanguage(locale, {
    school: [{ city: u.city, universityType: u.universityType, description: original, highlights: storedHighlights }],
    awardCard: awards,
    intake: nextDeadline ? [{
      applicationType: rawRound === round ? rawRound : null,
      programmeName: nextDeadline.programmeName,
    }] : [],
    guide: sourceLabel === rawSource ? [{ text: rawSource }] : [],
    programmeCard: programmes.map(p => ({ name: p.name, field: p.field, sourceTitle: p.tuition?.sourceTitle })),
  }, { detail: true });

  const displaySource = sourceLabel === rawSource ? language.text(rawSource) : sourceLabel;
  const displayRound = round === rawRound ? language.text(rawRound) : round;
  const displayProgramme = nextDeadline?.programmeName
    ? language.programme(nextDeadline.programmeName, localizeProgramName(nextDeadline.programmeName, locale)) : "";
  const country = localizeCountry(u.country, locale);
  const place = [language.text(u.city, localizeCity(u.city, locale)), country].filter(Boolean).join(", ");
  const type = u.universityType ? language.text(u.universityType, localizeUniversityType(u.universityType, locale)) : null;
  const degree = u.degreeLevel ? localizeDegreeLevel(u.degreeLevel, locale) : null;
  const known = universityDescriptionState(original, locale, rank);
  const description = language.prose(original, { text: known.text, sourceLanguage: known.verbatim });
  const highlights = verified && u.highlights
    ? localizeHighlights(storedHighlights, locale, rank).map((value, i) => language.text(storedHighlights[i], value))
    : [];
  const highlightsInSource = locale !== "en" && highlights.some((item, i) => item === storedHighlights[i]);
  const publishedProgrammes = programmes.map(programme => {
    const displayName = language.programme(programme.name, localizeProgramName(programme.name, locale));
    const sourceTitle = programme.tuition?.sourceTitle;
    return {
      ...programme,
      ...(displayName === programme.name ? {} : { displayName }),
      ...(programme.tuition && sourceTitle ? { tuition: { ...programme.tuition, sourceTitle: language.text(sourceTitle) } } : {}),
    };
  });

  // Costs show the stored currency first and the USD comparison second; when
  // only the USD mirror exists, it is labelled as such.
  const tuitionLocal =
    verified && u.annualTuition != null && u.tuitionCurrency
      ? formatMoney(u.annualTuition, u.tuitionCurrency, {
          suffix: u.tuitionPeriod === "month" ? ` ${t.monthly}` : ` ${t.yearly}`,
        })
      : null;
  const tuitionUsd = verified && u.annualTuitionUsd != null ? formatMoney(u.annualTuitionUsd, "USD") : null;
  const livingLocal =
    verified && u.annualLivingEst != null && u.livingCostCurrency
      ? formatMoney(u.annualLivingEst, u.livingCostCurrency, {
          suffix: u.livingCostPeriod === "month" ? ` ${t.monthly}` : ` ${t.yearly}`,
        })
      : null;
  const livingUsd = verified && u.annualLivingEstUsd != null ? formatMoney(u.annualLivingEstUsd, "USD") : null;
  const accommodation = verified && u.accommodationCostUsd != null
    ? formatMoney(u.accommodationCostUsd, "USD")
    : null;
  const applicationFee = verified && u.applicationFeeUsd != null
    ? formatMoney(u.applicationFeeUsd, "USD")
    : null;
  const lastVerified = u.lastVerifiedAt
    ? displayDate(locale, { dateStyle: "long", timeZone: "UTC" }).format(u.lastVerifiedAt)
    : null;
  const internationalLine = verified
    ? u.internationalStudentsCount != null
      ? u.internationalStudentsPercentage != null
        ? `${formatNumber(u.internationalStudentsCount)} (${formatNumber(u.internationalStudentsPercentage, { decimals: 1, suffix: "%" })})`
        : formatNumber(u.internationalStudentsCount)
      : u.internationalStudentsPercentage != null
        ? formatNumber(u.internationalStudentsPercentage, { decimals: 1, suffix: "%" })
        : null
    : null;

  const officialLinks = [
    { href: u.officialWebsiteUrl, label: t.website },
    { href: u.admissionsUrl, label: t.admissions },
    { href: u.internationalAdmissionsUrl, label: t.admissions },
    { href: u.applicationUrl, label: t.application },
  ].filter((link, index, all) => Boolean(link.href) && all.findIndex((other) => other.href === link.href) === index);

  // Siblings from the same country, ranked first — a real next step, never a
  // random sample from the other 363 rows.
  const similar = (bundle?.unis ?? [])
    .filter((other) => other.id !== u.id && other.isActive !== false && other.country === u.country)
    .sort((a, b) => (a.worldRanking ?? Number.MAX_SAFE_INTEGER) - (b.worldRanking ?? Number.MAX_SAFE_INTEGER) || a.id - b.id)
    .slice(0, 5);

  const overviewFacts = [
    { icon: <Building2 className="h-3.5 w-3.5" aria-hidden />, label: type ? t.typeLabel : copy.university.dim.level, value: type ?? degree },
    { icon: <Trophy className="h-3.5 w-3.5" aria-hidden />, label: t.rankLabel, value: qsPosition?.label ?? null },
    { icon: <CalendarDays className="h-3.5 w-3.5" aria-hidden />, label: t.qsYearLabel, value: qsPosition ? String(qsPosition.year) : null },
    { icon: <CalendarDays className="h-3.5 w-3.5" aria-hidden />, label: t.foundedLabel, value: verifiedValue(u.foundedYear) },
    { icon: <Users className="h-3.5 w-3.5" aria-hidden />, label: t.internationalLabel, value: internationalLine },
  ].filter(fact => fact.value != null);

  const admissionFacts: { icon: React.ReactNode; label: string; value: string | null }[] = [
    { icon: <GraduationCap className="h-3.5 w-3.5" aria-hidden />, label: t.minGpaLabel, value: academicValue("gpa") },
    { icon: <Languages className="h-3.5 w-3.5" aria-hidden />, label: t.minIeltsLabel, value: academicValue("ielts") },
    { icon: <BookOpen className="h-3.5 w-3.5" aria-hidden />, label: t.minSatLabel, value: academicValue("sat") },
    {
      icon: <BadgeCheck className="h-3.5 w-3.5" aria-hidden />,
      label: t.acceptanceLabel,
      value: verified && u.acceptanceRate != null ? formatNumber(u.acceptanceRate, { decimals: 2, suffix: "%" }) : null,
    },
    {
      icon: <Briefcase className="h-3.5 w-3.5" aria-hidden />,
      label: t.postStudyLabel,
      value: verifiedValue(u.postStudyWorkVisaYears),
    },
  ];

  const nav = copy.university.detailNavigation;
  const guide = copy.university.guide;
  const pennCost = u.id === 11 && Number(u.annualTuition) === 65_670 &&
    u.tuitionCurrency === "USD" && u.verificationStatus === "verified";
  // The Penn guide below already has a separate, scoped cost of attendance.
  const showSplit = verified && !pennCost && u.annualTuitionUsd != null && u.annualLivingEstUsd != null
    && u.annualTuitionUsd + u.annualLivingEstUsd > 0;
  const costs = [
    { icon: <Wallet className="h-3.5 w-3.5" aria-hidden />, label: t.tuitionLabel, value: tuitionLocal ?? (!showSplit ? tuitionUsd : null) },
    { icon: <Banknote className="h-3.5 w-3.5" aria-hidden />, label: t.livingLabel, value: livingLocal ?? (!showSplit ? livingUsd : null) },
    { icon: <Wallet className="h-3.5 w-3.5" aria-hidden />, label: t.applicationFeeLabel, value: applicationFee },
    { icon: <Banknote className="h-3.5 w-3.5" aria-hidden />, label: t.accommodationLabel, value: accommodation },
  ].filter(fact => fact.value != null);
  const pennScope = { en: "2026–27 · traditional undergraduate, living on campus", uz: "2026–27 · bakalavriat, kampusda yashash", ru: "2026–27 · бакалавриат, проживание в кампусе" }[locale];
  const planLabel = { en: "Add to my plan", uz: "Rejamga qo‘shish", ru: "Добавить в план" }[locale];
  const awardTitle = { en: "University-linked scholarships", uz: "Universitetga bog‘langan grantlar", ru: "Стипендии, связанные с университетом" }[locale];
  const relatedAwards = awards.filter((award) => deadlineStateOf(award, today) !== "passed");
  const summary = [
    { id: "fields", label: nav.programmes, value: publishedProgrammes.length || null, icon: GraduationCap },
    { id: "costs", label: guide.charges, value: tuitionLocal ?? tuitionUsd, icon: Wallet },
    { id: "admission", label: t.acceptanceLabel, value: verified && u.acceptanceRate != null
      ? formatNumber(u.acceptanceRate, { decimals: 2, suffix: "%" }) : null, icon: BadgeCheck },
    { id: "awards", label: guide.awards, value: relatedAwards.length || null, icon: Award },
  ];
  return (
    <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale, "university", "evidence", "degrees", "disclaimers")}>
      <PublicStructuredData entry={{
        "@type": "CollegeOrUniversity",
        name: u.name,
        ...(u.officialWebsiteUrl ? { url: u.officialWebsiteUrl } : {}),
      }} />
      <PublicCatalogHeader />
      <main className={"mx-auto max-w-6xl px-4 py-5 sm:px-6 " + style.view}>
        <Link
          href="/universities"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-blue-700 hover:text-blue-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {t.backToCatalog}
        </Link>
        <header className={style.hero}>
          {u.imageUrl && <UniversityCampusCover key={u.imageUrl} url={u.imageUrl} className={style.photo} />}
          <div className={style.headline}>
            {qsPosition && <a className={style.rank} href={qsPosition.sourceUrl} target="_blank" rel="noopener noreferrer">
              <Trophy size={15} aria-hidden /> {qsPosition.label} · QS {qsPosition.year}
            </a>}
            <h1>{u.name}</h1>
            <div className={style.place}>
              <span><MapPin size={16} aria-hidden /> {place || country} <span aria-hidden>{u.flagEmoji}</span></span>
              {(type || degree) && <span>{[type, degree].filter(Boolean).join(" · ")}</span>}
              <span>{verified ? <BadgeCheck size={16} aria-hidden /> : <ShieldQuestion size={16} aria-hidden />}
                {verified ? t.verified : t.unverified}</span>
            </div>
            <div className={style.actions}>
              <Link href={`/?start=1&save=university:${u.id}`} className={style.primary}>{planLabel}</Link>
              {u.officialWebsiteUrl && <a href={u.officialWebsiteUrl} className={style.outline} target="_blank" rel="noopener noreferrer">
                <ExternalLink size={15} aria-hidden /> {t.website}
              </a>}
            </div>
            {!verified && <p>{t.unverifiedNote}</p>}
          </div>
        </header>
        {summary.some(item => item.value != null) && <div className={style.strip}>
          {summary.map(({ id, label, value, icon: Icon }) => value != null && <a href={"#" + id} key={id}>
            <span className={style.symbol}><Icon size={19} aria-hidden /></span>
            <span><small>{label}</small><strong>{value}</strong></span>
          </a>)}
        </div>}
        <nav aria-label={guide.menu} className={style.jumps}>
          <a href="#overview">{nav.overview}</a>
          <a href="#fields">{nav.programmes}</a>
          <a href="#admission">{nav.admissions}</a>
          <a href="#costs">{guide.fees}</a>
          {relatedAwards.length > 0 && <a href="#awards">{guide.awards}</a>}
          <a href="#official">{t.officialPages}</a>
        </nav>
        <div className={style.layout}>
          {/* ------------------------------------------------------- main */}
          <div className={style.panel}>
            <Section id="overview" title={t.overview} icon={<Globe2 className="h-4 w-4" aria-hidden />}>
              {overviewFacts.length > 0 && (
                <dl className="mb-4 grid grid-cols-1 gap-x-6 gap-y-3 text-xs sm:grid-cols-2">
                  {overviewFacts.map(fact => (
                    <Fact key={fact.label} icon={fact.icon} label={fact.label} value={fact.value ?? ""} />
                  ))}
                </dl>
              )}
              {description && description.text ? (
                <SourceLanguageProse
                  text={description.text}
                  showLabel={description.sourceLanguage}
                  label={t.sourceLanguageLabel}
                />
              ) : (
                <p className="text-sm text-slate-600">{t.overviewNotPublished}</p>
              )}
              {highlights.length > 0 && (
                <>
                  <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">{t.highlights}</h3>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {highlights.map((highlight) => (
                      <li
                        key={highlight}
                        className="rounded-control bg-slate-100 px-2 py-1 text-sm font-medium text-slate-700"
                      >
                        {highlight}
                      </li>
                    ))}
                  </ul>
                  {highlightsInSource && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded-control bg-slate-100 px-1.5 py-0.5 text-sm font-semibold text-slate-600 ring-1 ring-slate-200 ring-inset">
                      <Languages className="h-3 w-3 shrink-0" aria-hidden />
                      <span>{t.sourceLanguageLabel}</span>
                    </p>
                  )}
                </>
              )}
              <CatalogueOriginal locale={locale} values={[
                language.original(original, description.text),
                ...storedHighlights.map((item, i) => language.original(item, highlights[i])),
              ]} />
            </Section>

            <Section id="fields" title={nav.programmes} icon={<BookOpen className="h-4 w-4" aria-hidden />}>
              {publishedProgrammes.length ? <PublicProgrammeBrowser programmes={publishedProgrammes} />
                : <p className="text-sm text-ink-body">{t.fieldsNotPublished}</p>}
            </Section>

            <Section id="admission" title={t.admission} icon={<GraduationCap className="h-4 w-4" aria-hidden />}>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                {admissionFacts.filter((fact) => fact.value != null).map((fact) => (
                  <Fact key={fact.label} icon={fact.icon} label={fact.label} value={fact.value ?? ""} />
                ))}
              </dl>
              {verified && <CohortRanges ranges={firstYearRanges(bundle?.facts.get(u.id) ?? [])} title={guide.cohort} note={guide.middleHalf} />}
              <p className="mt-3 text-sm text-slate-500">{copy.university.requirementScopeHint}</p>
              <div className="mt-2 space-y-1">{(["gpa","ielts","sat"] as const).map(key=><EvidenceNote key={key} compact label={key.toUpperCase()} fact={academic.evidence[key]}/>)}</div>
              {(u.minGpa!=null||u.minIelts!=null||u.minSat!=null)&&<p className="mt-3 text-sm text-slate-500">{copy.university.recordedCatalogueValue}: {u.minGpa!=null?`GPA ${u.minGpa} (${copy.university.scoreScaleNotRecorded})`:""}{u.minIelts!=null?` · IELTS ${u.minIelts}`:""}{u.minSat!=null?` · SAT ${u.minSat}`:""}</p>}
            </Section>

            <Section id="costs" title={t.costs} icon={<Wallet className="h-4 w-4" aria-hidden />}>
              {showSplit && (
                <YearlyCostSplit locale={locale} tuition={u.annualTuitionUsd} living={u.annualLivingEstUsd} />
              )}
              {costs.length > 0 && (
                <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                  {costs.map(fact => (
                    <Fact key={fact.label} icon={fact.icon} label={fact.label} value={fact.value ?? ""} />
                  ))}
                </dl>
              )}
              {!costs.length && !showSplit && <p className="text-sm text-slate-600">{catalog.notPublished}</p>}
              {!showSplit && tuitionLocal && tuitionUsd && (
                <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-500">
                  {formatMessage(t.usdComparison, { amount: tuitionUsd })}
                </p>
              )}
            </Section>

            {pennCost && <PublicBudgetGap locale={locale} total={99_082} scope={pennScope}
              source="https://srfs.upenn.edu/costs-budgeting/undergraduate-cost-attendance" />}
            <CampusCard school={{id:u.id, name:u.name, city:u.city, country:u.country}} place={place} />
            {relatedAwards.length > 0 && <section id="awards" className="rounded-overlay border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900">
              <h2 className="mb-2 text-lg font-bold">{awardTitle}</h2>
              <ul>
                {relatedAwards.map((award) => <li key={award.id}>
                  <Link href={`/scholarships/${award.id}`} className="inline-flex min-h-11 items-center text-blue-700 underline dark:text-blue-300">
                    {language.text(award.title)}
                  </Link>
                </li>)}
              </ul>
            </section>}
          </div>

          {/* ------------------------------------------------------ aside */}
          <aside className={style.aside}>
            {nextDeadline && <section className={style.dateBox}>
              <h2><CalendarDays size={18} aria-hidden />{guide.nextDeadline}</h2>
              <time dateTime={nextDeadline.date}>{nextDeadline.date}</time>
              <p>{[displayProgramme, displayRound].filter(Boolean).join(" · ")}</p>
              <CatalogueOriginal locale={locale}
                automatic={round === rawRound || !!language.original(nextDeadline.programmeName, displayProgramme)}
                values={[
                  language.original(nextDeadline.programmeName, displayProgramme),
                  rawRound !== displayRound ? rawRound : null,
                ]} />
              <a className={style.source} href={nextDeadline.sourceUrl} target="_blank" rel="noopener noreferrer">
                {guide.apply} <ExternalLink size={14} aria-hidden />
              </a>
            </section>}
            <section id="official" className="scroll-mt-20 rounded-overlay border border-slate-200 bg-white p-4">
              <p className="text-sm font-bold uppercase tracking-wide text-slate-500">{t.officialPages}</p>
              <div className="mt-2 space-y-2">
                {officialLinks.length > 0 ? (
                  officialLinks.map((link) => (
                    <a
                      key={link.href}
                      href={link.href ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-surface border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <span className="min-w-0 break-words">{link.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    </a>
                  ))
                ) : (
                  <p className="text-sm text-slate-500">{t.sourcePending}</p>
                )}
              </div>
            </section>

            <section className="rounded-overlay border border-slate-200 bg-white p-4">
              <p className="text-sm font-bold uppercase tracking-wide text-slate-500">{t.source}</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {source?.sourceUrl ? (
                  <a
                    href={source.sourceUrl}
                    title={displaySource !== rawSource ? rawSource : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:text-blue-900"
                  >
                    {displaySource || t.source}
                    <ExternalLink className="h-3 w-3" aria-hidden />
                  </a>
                ) : (
                  t.sourcePending
                )}
              </p>
              <CatalogueOriginal locale={locale} automatic={sourceLabel === rawSource}
                values={[rawSource !== displaySource ? rawSource : null]} />
              <p className="mt-1 text-sm text-slate-500">
                {t.lastVerified}: {lastVerified ?? catalog.notPublished}
              </p>
            </section>

            {similar.length > 0 && (
              <section className="rounded-overlay border border-slate-200 bg-white p-4">
                <p className="text-sm font-bold uppercase tracking-wide text-slate-500">
                  {formatMessage(t.similarTitle, { country })}
                </p>
                <ul className="mt-2 space-y-1 text-sm">
                  {similar.map((other) => (
                    <li key={other.id}>
                      <Link
                        href={`/universities/${other.id}`}
                        className="flex min-h-11 items-center justify-between gap-2 rounded-control px-1 text-slate-700 hover:text-blue-700"
                      >
                        <span className="min-w-0 break-words">{other.name}</span>
                        {other.verificationStatus === "verified" && other.worldRanking != null && (
                          <span className="shrink-0 text-xs font-semibold text-slate-500">
                            #{formatNumber(other.worldRanking)}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/universities"
                  className="mt-2 inline-flex min-h-11 items-center text-xs font-semibold text-blue-700 hover:text-blue-900"
                >
                  {t.seeAll}
                </Link>
              </section>
            )}
          </aside>
        </div>


        <PublicFeaturePromo className="mt-6" />
        <p className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
          {catalog.independentGuide}
        </p>
      </main>
    </LocaleProvider>
  );
}

function Section({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-36 rounded-overlay border border-slate-200 bg-white p-5 shadow-xs min-[950px]:scroll-mt-24 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink-heading sm:text-xl">
        <span className="text-slate-500">{icon}</span>
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-slate-500">{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-xs uppercase tracking-wide text-slate-500">{label}</dt>
        <dd className="break-words font-semibold text-slate-800">{value}</dd>
      </div>
    </div>
  );
}
