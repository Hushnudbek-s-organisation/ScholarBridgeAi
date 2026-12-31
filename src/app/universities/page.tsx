import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { PublicCatalogCompare, PublicCompareButton } from "@/components/PublicCatalogCompare";
import { catalogueParam, PublicCatalogFilters, type CatalogueQuery } from "@/components/PublicCatalogFilters";
import { translatedSchoolProgrammes } from "@/lib/catalogueProgrammeSearch.server";
import { hasExactInstitution, searchUniversities } from "@/lib/catalogueQuery";
import { countriesMatch } from "@/lib/countries";
import { cataloguePreferences } from "@/lib/cataloguePreferences";
import { catalogueTuition } from "@/lib/catalogueTuition";
import { safeAcademicLink, selectUniversityCardSummary } from "@/lib/universityCardSummary";
import {resolveAcademicRequirements} from "@/lib/universityDetailRequirements";
import { catalogueAcademics } from "@/lib/catalogueAcademics";
import {EvidenceNote} from "@/components/EvidenceNote";
import type { Metadata } from "next";
import { PublicCatalogLink as Link } from "@/components/PublicCatalogLink";
import { PublicCatalogSummary, countryGroups } from "@/components/PublicCatalogSummary";
import styles from "@/components/PublicCatalog.module.css";
import { cookies } from "next/headers";
import type { ReactElement } from "react";
import { CountryFlag } from "@/components/CountryFlag";
import { Building2, ExternalLink, GraduationCap, Trophy } from "lucide-react";
import { Pagination } from "@/components/Pagination";
import { PublicCatalogHeader } from "@/components/PublicCatalogHeader";
import { PublicFeaturePromo } from "@/components/PublicFeaturePromo";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { publicMessagesFor, dictionaries } from "@/i18n/messages.server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { formatMessage } from "@/i18n/formatMessage";
import { ITEMS_PER_PAGE, paginateArray, parsePage } from "@/lib/pagination";
import { resolvedUsdUniversityCosts } from "@/lib/usdCosts";
import type { SourcedQsRanking } from "@/lib/universityRank";
import { getCachedUniversitiesBundleForAssessment } from "@/lib/catalogCache";
import { localizeCity, localizeCountry, localizeMajorOrField, localizeUniversityType } from "@/lib/catalogLocalizer";

async function getPageLocale() {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  return stored && isLocale(stored) ? stored : defaultLocale;
}

export async function generateMetadata(): Promise<Metadata> {
  const copy = dictionaries[await getPageLocale()].publicCatalog;
  return {
    title: copy.universitiesMetaTitle,
    description: copy.universitiesMetaDescription,
  };
}

interface UniversityRow {
  id: number;
  name: string;
  verification_status: string;
  country: string;
  city: string | null;
  flag_emoji: string | null;
  qs_ranking: SourcedQsRanking | null;
  program_major: string | null;
  university_type: string | null;
  annual_tuition_usd: number | null;
  annual_living_est_usd: number | null;
  min_ielts: number | null;
  post_study_work_visa_years: number | null;
  official_website_url: string | null;
  tuition_source_url: string | null;
  tuition_programme: string | null;
  tuition_estimated: boolean;
  deadline: string | null;
  ieltsEvidence: ReturnType<typeof resolveAcademicRequirements>["evidence"]["ielts"];
  recorded_min_ielts: number | null;
}

// Next.js 15+: searchParams is a Promise.
interface UniversitiesPageProps {
  searchParams: Promise<CatalogueQuery>;
}

export default async function UniversitiesPage({
  searchParams,
}: UniversitiesPageProps) {
  const locale = await getPageLocale();
  const copy = dictionaries[locale].publicCatalog;

  const params = await searchParams;
  const requestedPage = parsePage(params.page);
  let rows: UniversityRow[];
  let currentPage: number;
  let totalPages: number;
  let totalItems: number;
  let countries: string[];
  let years: number[];
  let groups: ReturnType<typeof countryGroups>;
  try {
    const search = catalogueParam(params, "search");
    const bundle = await getCachedUniversitiesBundleForAssessment();
    const translatedProgrammes = search && locale !== "en" && !hasExactInstitution(bundle, search)
      ? await translatedSchoolProgrammes(locale, search) : undefined;
    const active = bundle.unis.filter((university) => university.isActive !== false);
    countries = [...new Set(active.map((university) => university.country))].sort();
    years = [...new Set([...bundle.qsRankings.values()].map((ranking) => ranking.year))].sort((a, b) => b - a);
    const country = catalogueParam(params, "country");
    const degree = catalogueParam(params, "degree", 30);
    const major = catalogueParam(params, "major");
    const qsYear = Number(catalogueParam(params, "qsYear", 4)) || null;
    const maxTuitionValue = catalogueParam(params, "maxTuition", 12);
    const ieltsValue = catalogueParam(params, "ielts", 12);
    const maxTuition = maxTuitionValue === "" ? null : Number(maxTuitionValue);
    const maxIelts = ieltsValue === "" ? null : Number(ieltsValue);
    const fields = (id: number) => bundle.programFieldsByUni.get(id) ?? [];
    const lookups = cataloguePreferences();
    const matchesMajor = (field: string) => lookups.fit(major, field).score > 0;
    const found = searchUniversities(active, search, bundle, translatedProgrammes).filter((row) => (
      (!country || countriesMatch(row.country, country)) &&
      lookups.accepts(row.degreeLevel, degree) &&
      (!major || [row.programMajor, ...fields(row.id)].some((field) => field && matchesMajor(field))) &&
      (!qsYear || bundle.qsRankings.get(row.id)?.year === qsYear)
    ));
    type Candidate = (typeof found)[number];
    const tuitionFor = (u: Candidate) => catalogueTuition(u, bundle.cardEvidence.programmes.get(u.id) ?? [], degree, major, lookups);
    const day = new Date().toISOString().slice(0, 10);
    const academicsFor = (u: Candidate) => catalogueAcademics(bundle.facts.get(u.id), { degreeLevel: degree || null }, day);
    const projected = found.map((university) => ({
      university,
      rank: bundle.qsRankings.get(university.id) ?? null,
      tuition: maxTuition == null ? null : tuitionFor(university),
      academic: maxIelts == null ? null : academicsFor(university),
    })).filter(({ tuition, academic }) => (
      (maxTuition == null || (tuition?.amount != null && tuition.amount <= maxTuition)) &&
      (maxIelts == null || (academic?.summary.ielts?.single != null && academic.summary.ielts.single <= maxIelts))
    )).sort((a, b) =>
      (b.rank?.year ?? 0) - (a.rank?.year ?? 0) ||
      (a.rank?.rank ?? Infinity) - (b.rank?.rank ?? Infinity) || a.university.id - b.university.id,
    );
    groups = countryGroups(projected.map(({ university }) => university.country), locale);
    const page = paginateArray(projected, requestedPage, ITEMS_PER_PAGE);
    ({ page: currentPage, totalPages, total: totalItems } = page);
    // Resolve a card's tuition once, including a confirmed absence. Translation
    // and display then refer to exactly the same programme and amount.
    const cards = page.items.map(item => ({
      ...item,
      tuition: maxTuition == null ? tuitionFor(item.university) : item.tuition,
    }));
    const language = await catalogueLanguage(locale, {
      schoolCard: cards.map(({ university }) => university),
      programmeCard: cards.map(({ tuition }) => ({ name: tuition?.programme })),
    });
    rows = cards.map(({ university, rank, tuition, academic: filterAcademic }) => {
      const card = selectUniversityCardSummary(
        university, bundle.cardEvidence.programmes.get(university.id) ?? [],
        bundle.cardEvidence.deadlines.get(university.id) ?? [],
        { degreeLevel: degree, targetMajor: major }, day, lookups,
      );
      const verified = university.verificationStatus === "verified";
      const costs = resolvedUsdUniversityCosts(university);
      const academic = filterAcademic ?? academicsFor(university);
      return {
        id: university.id,
        name: university.name,
        country: university.country,
        verification_status: university.verificationStatus,
        city: language.text(university.city, localizeCity(university.city, locale)),
        flag_emoji: university.flagEmoji,
        qs_ranking: rank,
        program_major: language.text(university.programMajor, university.programMajor?.split(",")
          .map(field => localizeMajorOrField(field.trim(), locale)).join(", ")),
        university_type: language.text(university.universityType, localizeUniversityType(university.universityType, locale)),
        annual_tuition_usd: tuition?.amount ?? null,
        tuition_estimated: tuition?.estimated ?? false,
        annual_living_est_usd: verified ? costs.annualLivingEstUsd : null,
        min_ielts: academic.summary.ielts?.single ?? null,
        post_study_work_visa_years: verified ? university.postStudyWorkVisaYears : null,
        official_website_url: card.admissionsUrl,
        tuition_source_url: tuition?.source ?? safeAcademicLink(university.sourceUrl),
        tuition_programme: tuition?.programme ? language.programme(tuition.programme) : null,
        deadline: card.deadline && lookups.accepts(card.deadline.degreeLevel, degree) ? card.deadline.date : null,
        ieltsEvidence: academic.evidence.ielts,
        recorded_min_ielts: verified ? university.minIelts : null,
      };
    });
  } catch (error) {
    // Keep database/provider details out of the public response and logs.
    console.error("University catalogue query failed", error instanceof Error ? error.name : "unknown error");
    return (
      <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale)}>
        <PublicCatalogHeader />
        <main className="mx-auto max-w-7xl px-4 py-16 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
          <p role="alert" className="rounded-overlay border border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-700">
            {copy.universitiesLoadError}
          </p>
        </main>
      </LocaleProvider>
    );
  }

  const universities = rows;
  const tuitionSource = { en: "Tuition source", uz: "Kontrakt manbasi", ru: "Источник цены" }[locale];
  const from = (currentPage - 1) * ITEMS_PER_PAGE;
  const number = new Intl.NumberFormat(locale);
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const summary = formatMessage(copy.universitiesSummary, {
    from: number.format(totalItems === 0 ? 0 : from + 1),
    to: number.format(from + universities.length),
    total: number.format(totalItems),
    page: number.format(currentPage),
    pages: number.format(totalPages),
  });

  return (
    <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale, "evidence")}>
      <PublicCatalogHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
        <PublicCatalogSummary title={copy.universityHeading} icon={<GraduationCap />} summary={summary}
          groups={groups} locale={locale} kind="countries" />

        <PublicCatalogFilters kind="universities" locale={locale} countries={countries} params={params} years={years} />
        <PublicCatalogCompare key={locale} locale={locale} fields={[copy.annualTuition, copy.annualLiving, "IELTS", "QS", dictionaries[locale].universityDetail.postStudyLabel, (locale === "ru" ? "Срок подачи" : locale === "uz" ? "Ariza muddati" : "Application deadline")]}>
        {universities.length === 0 ? (
          <p className="rounded-overlay border border-slate-200 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-300">
            {copy.noUniversities}
          </p>
        ) : (
          <div className={`${styles.results} grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5`}>
            {universities.map((university) => {
              const majors = (university.program_major ?? "")
                .split(",")
                .map((field) => field.trim())
                .filter(Boolean)
                .map((field) => localizeMajorOrField(field, locale));
              // Card discipline: at most three badges, then "+N". A card that
              // tries to say everything says nothing — the profile page is one
              // click away and holds the rest.
              const badges: CatalogBadge[] = ([
                university.qs_ranking != null
                  ? { key: "rank", icon: <Trophy className="h-3 w-3" aria-hidden />, label: `QS ${university.qs_ranking.year} ${university.qs_ranking.label}`, strong: true }
                  : null,
                university.university_type
                  ? { key: "type", icon: <Building2 className="h-3 w-3" aria-hidden />, label: university.university_type, strong: false }
                  : null,
                ...majors.map((major, index) => ({
                  key: `major-${index}`,
                  icon: <GraduationCap className="h-3 w-3" aria-hidden />,
                  label: major,
                  strong: false,
                })),
              ] as (CatalogBadge | null)[]).filter((badge): badge is CatalogBadge => badge != null);
              const visibleBadges = badges.slice(0, 3);
              const hiddenBadges = badges.length - visibleBadges.length;

              return (
                <article
                  key={university.id}
                  className="flex h-full flex-col rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900 transition-shadow hover:shadow-md sm:p-5"
                >
                  <div className={styles.location}>
                    <span>
                      <CountryFlag country={university.country} flagEmoji={university.flag_emoji} />
                      <span>{[university.city, localizeCountry(university.country, locale)].filter(Boolean).join(", ")}</span>
                    </span>
                    {university.tuition_source_url && university.annual_tuition_usd != null && (
                      <a href={university.tuition_source_url} target="_blank" rel="noopener noreferrer">
                        {tuitionSource} <ExternalLink size={13} aria-hidden />
                      </a>
                    )}
                  </div>

                  {/* Equal-height cards start with a fixed-length title: the
                      clamp keeps a long institution name from pushing its own
                      numbers below its neighbours'. */}
                  <h2 className="mt-2 line-clamp-2 break-words text-sm font-bold leading-snug text-slate-900 dark:text-slate-100 sm:text-base">
                    <Link href={`/universities/${university.id}`} className="inline-flex min-h-11 items-center hover:text-blue-800">
                      {university.name}
                    </Link>
                  </h2>

                  {visibleBadges.length > 0 && (
                    <ul className="mt-2 flex flex-wrap items-center gap-1.5">
                      {visibleBadges.map((badge) => (
                        <li
                          key={badge.key}
                          className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-sm font-semibold ${
                            badge.strong
                              ? "bg-blue-50 text-blue-800 ring-1 ring-inset ring-blue-200"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {badge.icon}
                          <span className="line-clamp-1 break-words">{badge.label}</span>
                        </li>
                      ))}
                      {hiddenBadges > 0 && (
                        <li className="rounded-full bg-slate-100 px-2 py-0.5 text-sm font-bold text-slate-600">
                          +{number.format(hiddenBadges)}
                        </li>
                      )}
                    </ul>
                  )}

                  <dl className={styles.facts}>
                    <CatalogFact label={copy.annualTuition} value={university.annual_tuition_usd == null ? copy.notPublished : `${university.tuition_estimated ? "≈ " : ""}${usd.format(university.annual_tuition_usd)} · ${copy.perYear}`} />
                    {university.tuition_programme && (
                      <div className={styles.programme}>
                        <dt>{{ en: "Programme", uz: "Dastur", ru: "Программа" }[locale]}</dt>
                        <dd>{university.tuition_programme}</dd>
                      </div>
                    )}
                    <CatalogFact label={copy.annualLiving} value={university.annual_living_est_usd == null ? copy.notPublished : `≈ ${usd.format(university.annual_living_est_usd)} · ${copy.perYear}`} />
                    <CatalogFact label={copy.minIelts} value={university.min_ielts == null ? dictionaries[locale].university.notSpecified : number.format(university.min_ielts)} />
                  </dl>
                  <EvidenceNote compact summarizeMissing label="IELTS" fact={university.ieltsEvidence} />
                  {university.recorded_min_ielts != null && <p className="text-sm text-slate-500">{dictionaries[locale].university.recordedCatalogueValue}: IELTS {university.recorded_min_ielts}</p>}

                  <div className={styles.cardButtons}>
                    <Link
                      href={`/universities/${university.id}`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-surface bg-blue-700 px-3 text-xs font-bold text-white hover:bg-blue-800"
                    >
                      {copy.viewDetails}
                    </Link>
                    {university.official_website_url && (
                      <a
                        href={university.official_website_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={copy.website}
                        aria-label={copy.website}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-surface border border-slate-200 text-slate-600 hover:text-blue-700"
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden />
                      </a>
                    )}
                    <PublicCompareButton item={{
                      id: university.id, title: university.name, href: university.official_website_url,
                      costs: { tuition: university.annual_tuition_usd, living: university.annual_living_est_usd, estimated: university.tuition_estimated },
                      values: [
                        university.annual_tuition_usd == null ? "" : [
                          (university.tuition_estimated ? "≈ " : "") + usd.format(university.annual_tuition_usd),
                          university.tuition_programme,
                        ].filter(Boolean).join(" · "),
                        university.annual_living_est_usd == null ? "" : "≈ " + usd.format(university.annual_living_est_usd),
                        university.min_ielts == null ? "" : number.format(university.min_ielts),
                        university.qs_ranking ? `${university.qs_ranking.year} ${university.qs_ranking.label}` : "",
                        university.post_study_work_visa_years == null ? "" : number.format(university.post_study_work_visa_years),
                        university.deadline ?? "",
                      ],
                    }} />
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <Pagination currentPage={currentPage} totalPages={totalPages} />
        </PublicCatalogCompare>

        <PublicFeaturePromo className="mt-6" />

        <p className="mt-6 border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
          {copy.independentGuide}
        </p>
      </main>
    </LocaleProvider>
  );
}

/** One badge on a catalogue card — at most three render, the rest fold into "+N". */
type CatalogBadge = { key: string; icon: ReactElement; label: string; strong: boolean };

function CatalogFact({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
