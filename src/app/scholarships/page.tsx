import { catalogueLanguage } from "@/lib/catalogueTranslation.server";
import { PublicCatalogCompare, PublicCompareButton } from "@/components/PublicCatalogCompare";
import { catalogueParam, PublicCatalogFilters, type CatalogueQuery } from "@/components/PublicCatalogFilters";
import { awardLabels } from "@/lib/catalogueAwardSearch.server";
import { searchAwards } from "@/lib/catalogueQuery";
import { countriesMatch } from "@/lib/countries";
import { supportsDegreeLevel } from "@/lib/degreeLevels";
import { parseScholarshipDegreeLevels } from "@/lib/scholarshipFilters";
import { ITEMS_PER_PAGE, paginateArray, parsePage } from "@/lib/pagination";
import type { Metadata } from "next";
import { PublicCatalogLink as Link } from "@/components/PublicCatalogLink";
import { PublicCatalogSummary, roundGroups } from "@/components/PublicCatalogSummary";
import styles from "@/components/PublicCatalog.module.css";
import { daysBetweenYmd, todayYmd } from "@/lib/catalogueOrder";
import { cookies } from "next/headers";
import { ArrowRight, Award, CalendarDays, ExternalLink, MapPin } from "lucide-react";
import { Pagination } from "@/components/Pagination";
import { PublicCatalogHeader } from "@/components/PublicCatalogHeader";
import { PublicFeaturePromo } from "@/components/PublicFeaturePromo";
import { LocaleProvider } from "@/i18n/LocaleProvider";
import { publicMessagesFor, dictionaries } from "@/i18n/messages.server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { formatMessage } from "@/i18n/formatMessage";
import { resolvedUsdScholarshipAmount } from "@/lib/usdCosts";
import { getCachedScholarshipsBundle } from "@/lib/catalogCache";
import { compareScholarshipDeadlines, formatScholarshipDate, scholarshipBrowsingWindow, scholarshipOfficialAction } from "@/lib/scholarshipBrowsing";
import { statusLabel, type ScholarshipApplicationStatus } from "@/lib/scholarshipStatus";
import { localizeCountry, localizeCoverageType, localizeScholarshipProvider, localizeScholarshipTitle } from "@/lib/catalogLocalizer";

async function getPageLocale() {
  const stored = (await cookies()).get(LOCALE_COOKIE)?.value;
  return stored && isLocale(stored) ? stored : defaultLocale;
}

export async function generateMetadata(): Promise<Metadata> {
  const copy = dictionaries[await getPageLocale()].publicCatalog;
  return {
    title: copy.scholarshipsMetaTitle,
    description: copy.scholarshipsMetaDescription,
  };
}

/** Display projection used by the existing scholarship card view. */
interface ScholarshipRow {
  id: number;
  title: string;
  provider: string;
  country: string;
  coverage_type: string;
  amount_usd_value: number | null;
  award_period: string | null;
  action: ReturnType<typeof scholarshipOfficialAction>;
  /** The date the award closes, when the catalogue knows one. */
  deadline_date?: string | null;
  /** Verdict for today — a passed date is never shown as "open". */
  state: ScholarshipApplicationStatus;
}

// Next.js 15+: `searchParams` is async and must be awaited.
interface ScholarshipsPageProps {
  searchParams: Promise<CatalogueQuery>;
}

function awardPeriodLabel(period: string | null, copy: typeof dictionaries.en.publicCatalog): string | null {
  switch (period) {
    case "year": return copy.scholarshipPeriodYear;
    case "month": return copy.scholarshipPeriodMonth;
    case "semester": return copy.scholarshipPeriodSemester;
    case "one_time": return copy.scholarshipPeriodOneTime;
    case "total": return copy.scholarshipPeriodTotal;
    case "variable": return copy.scholarshipPeriodVariable;
    default: return null;
  }
}

export default async function ScholarshipsPage({
  searchParams,
}: ScholarshipsPageProps) {
  const locale = await getPageLocale();
  const copy = dictionaries[locale].publicCatalog;
  const params = await searchParams;
  const requestedPage = parsePage(params.page);
  const now = new Date();
  let rows: ScholarshipRow[];
  let currentPage: number;
  let totalPages: number;
  let totalItems: number;
  let countries: string[];
  let groups: ReturnType<typeof roundGroups>;
  try {
    const bundle = await getCachedScholarshipsBundle();
    const search = catalogueParam(params, "search");
    const degree = catalogueParam(params, "degree", 30);
    const country = catalogueParam(params, "country");
    const coverage = catalogueParam(params, "coverage", 20);
    const status = catalogueParam(params, "status", 20);
    countries = [...new Set(bundle.entries.map((scholarship) => scholarship.country))].sort();
    // Keep the original snapshot rows through search. Deadline windows are
    // request-local because an exact closing time can change within a day.
    const windows = new Map<number, ReturnType<typeof scholarshipBrowsingWindow>>();
    function datesFor(row: (typeof bundle.entries)[number]) {
      const cached = windows.get(row.id);
      if (cached) return cached;
      const dates = scholarshipBrowsingWindow(row, now);
      windows.set(row.id, dates);
      return dates;
    }
    const candidates = bundle.entries.filter(row => {
      const matchesStatus = !status || datesFor(row).computedStatus === status;
      const category = row.coverageType.trim().toLowerCase();
      const matchesCoverage = !coverage || (
        coverage === "full" ? category === "full funding"
          : coverage === "tuition" ? category.startsWith("full tuition") || category === "full funding"
          : coverage === "partial" ? category.startsWith("partial")
          : false
      );
      return matchesStatus && matchesCoverage &&
        (!country || countriesMatch(row.country, country)) &&
        (!degree || parseScholarshipDegreeLevels(row.degreeLevels).some((level) => supportsDegreeLevel(level, degree)));
    });
    const labels = search ? await awardLabels(bundle.entries, locale) : undefined;
    const found = searchAwards(candidates, search, labels).map(award => ({ id: award.id, award, ...datesFor(award) }));
    groups = roundGroups(found.map(row => row.computedStatus), locale);
    const page = paginateArray(found.sort(compareScholarshipDeadlines), requestedPage, ITEMS_PER_PAGE);
    ({ page: currentPage, totalPages, total: totalItems } = page);
    const language = await catalogueLanguage(locale, { awardCard: page.items.map(({ award }) => award) });
    rows = page.items.map(({ award: scholarship, computedStatus, closesOn }) => ({
      id: scholarship.id,
      title: language.text(scholarship.title, localizeScholarshipTitle(scholarship.title, locale)),
      provider: language.text(scholarship.provider, localizeScholarshipProvider(scholarship.provider, locale)),
      country: scholarship.country,
      coverage_type: language.text(scholarship.coverageType, localizeCoverageType(scholarship.coverageType, locale)),
      amount_usd_value: resolvedUsdScholarshipAmount(scholarship),
      award_period: scholarship.awardPeriod,
      action: scholarshipOfficialAction({ ...scholarship, computedStatus }),
      deadline_date: closesOn,
      state: computedStatus,
    }));
  } catch (error) {
    // Keep database/provider details out of the public response and logs.
    console.error("Scholarship catalogue query failed", error instanceof Error ? error.name : "unknown error");
    return (
      <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale)}>
        <PublicCatalogHeader />
        <main className="mx-auto max-w-7xl px-4 py-16 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
          <div role="alert" className="mx-auto max-w-xl rounded-overlay border border-rose-200 bg-rose-50 p-8 text-center">
            <h1 className="text-lg font-bold text-rose-900">{copy.scholarshipHeading}</h1>
            <p className="mt-2 text-sm text-rose-700">{copy.scholarshipsLoadError}</p>
          </div>
        </main>
      </LocaleProvider>
    );
  }

  const scholarships = rows;
  const today = todayYmd(now);
  const from = (currentPage - 1) * ITEMS_PER_PAGE;
  const showingFrom = totalItems === 0 ? 0 : from + 1;
  const showingTo = from + scholarships.length;
  const number = new Intl.NumberFormat(locale);
  const summary = formatMessage(copy.scholarshipsSummary, {
    from: number.format(showingFrom),
    to: number.format(showingTo),
    total: number.format(totalItems),
    page: number.format(currentPage),
    pages: number.format(totalPages),
  });
  const amount = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

  return (
    <LocaleProvider initialLocale={locale} initialMessages={publicMessagesFor(locale)}>
      <PublicCatalogHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 text-slate-900 dark:text-slate-100 sm:px-6 lg:px-8">
        <PublicCatalogSummary title={copy.scholarshipHeading} icon={<Award />} summary={summary}
          groups={groups} locale={locale} kind="rounds" />

        <PublicCatalogFilters kind="scholarships" locale={locale} countries={countries} params={params} />
        <PublicCatalogCompare key={locale} locale={locale} fields={[
          { en: "Coverage", uz: "Qamrov", ru: "Покрытие" }[locale],
          { en: "Award amount", uz: "Grant miqdori", ru: "Размер стипендии" }[locale],
          { en: "Application status", uz: "Ariza holati", ru: "Приём заявок" }[locale],
          { en: "Application deadline", uz: "Ariza muddati", ru: "Срок подачи" }[locale],
        ]}>
        {scholarships.length === 0 ? (
          <div className="rounded-overlay border border-slate-200 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm font-medium text-slate-600">{copy.noScholarships}</p>
          </div>
        ) : (
          <div className={`${styles.results} grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5`}>
            {scholarships.map((scholarship) => (
              <article
                key={scholarship.id}
                className="flex flex-col rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900 transition-shadow hover:shadow-md sm:p-5"
              >
                <div className={styles.awardLabels}>
                <span className="inline-flex min-h-7 w-fit max-w-full items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 ring-inset">
                  <span className="break-words">{scholarship.coverage_type || copy.coverageNotSpecified}</span>
                </span>
                <span className={`mt-2 inline-flex w-fit items-center rounded-full px-2 py-0.5 text-xs font-semibold ${scholarship.state === "open" || scholarship.state === "rolling" ? "bg-emerald-100 text-emerald-800" : scholarship.state === "upcoming" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>
                  {statusLabel(scholarship.state, locale)}
                </span>
                </div>

                <h2 className="mt-2 break-words text-sm font-bold text-slate-900 dark:text-slate-100 sm:text-base">
                  <Link href={`/scholarships/${scholarship.id}`} className="inline-flex min-h-11 items-center hover:text-blue-800">{scholarship.title}</Link>
                </h2>
                <p className="mt-0.5 break-words text-sm text-slate-600 dark:text-slate-300 sm:text-sm">
                  {scholarship.provider}
                </p>

                <div className="mt-3 space-y-1.5 text-xs text-slate-700">
                  <p className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
                    <span className="break-words">{localizeCountry(scholarship.country, locale)}</span>
                  </p>
                  {scholarship.deadline_date && (
                    <p className="flex items-start gap-1.5">
                      <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
                      <span className="break-words">
                        {formatMessage(copy.deadline, { date: formatScholarshipDate(scholarship.deadline_date, locale) ?? copy.notPublished })}
                      </span>
                    </p>
                  )}
                  {scholarship.state === "closed" && (
                    <p className="text-sm leading-relaxed text-slate-500">{copy.deadlinePassedHint}</p>
                  )}
                  {/* A stored 0 means "the provider publishes no cash value" —
                      rendering "$0" would read as a real, zero-dollar award. */}
                  {typeof scholarship.amount_usd_value === "number" && scholarship.amount_usd_value > 0 && (
                    <p className="break-words font-semibold text-emerald-800">
                      {amount.format(scholarship.amount_usd_value)}
                      {awardPeriodLabel(scholarship.award_period, copy) && (
                        <span className="font-normal text-emerald-700">
                          {" · "}{awardPeriodLabel(scholarship.award_period, copy)}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div className={styles.cardButtons}>
                  <Link
                    href={`/scholarships/${scholarship.id}`}
                    className="inline-flex min-h-11 items-center gap-1 rounded-surface bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 sm:text-sm"
                  >
                    {copy.viewDetails}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                  </Link>
                  {scholarship.action && (
                    <a
                      href={scholarship.action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 sm:text-sm"
                    >
                      {scholarship.action.kind === "apply" ? dictionaries[locale].scholarshipHub.applyAction : copy.website}
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </a>
                  )}
                  <PublicCompareButton item={{
                    id: scholarship.id, title: scholarship.title, href: scholarship.action?.href ?? null,
                    days: scholarship.state === "open" || scholarship.state === "upcoming"
                      ? daysBetweenYmd(today, scholarship.deadline_date) : null,
                    values: [
                      scholarship.coverage_type || "",
                      scholarship.amount_usd_value != null && scholarship.amount_usd_value > 0
                        ? [amount.format(scholarship.amount_usd_value), awardPeriodLabel(scholarship.award_period, copy)].filter(Boolean).join(" · ") : "",
                      statusLabel(scholarship.state, locale),
                      formatScholarshipDate(scholarship.deadline_date, locale) ?? "",
                    ],
                  }} />
                </div>
              </article>
            ))}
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
