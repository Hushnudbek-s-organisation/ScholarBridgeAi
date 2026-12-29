"use client";

import { useLocale } from "next-intl";
import { localizeCountry } from "@/lib/catalogLocalizer";
import { useAdminText } from "@/i18n/useAdminText";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Bot,
  Building2,
  Clock,
  Crown,
  Download,
  Eye,
  Flag,
  Gauge,
  Globe,
  GraduationCap,
  Headset,
  Layers,
  Loader2,
  MessageSquare,
  Monitor,
  MousePointerClick,
  Percent,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  Target,
  TrendingUp,
  UserPlus,
  Users,
  Video,
  Wallet,
  Zap,
} from "lucide-react";
import type { AnalyticsOverview } from "@/lib/analytics";
import { StatCard } from "./analytics/StatCard";
import {
  AreaChart,
  BarLineChart,
  ChartEmpty,
  HBarList,
  MiniStat,
  Panel,
  compactNumber,
  formatMoney,
  formatNumber,
  type ChartPoint,
} from "./analytics/charts";
import { Button } from "@/components/ui/Button";
import { ProgressFill } from "@/components/ui/ProgressBar";

interface AnalyticsDashboardProps {
  adminProfileId: number;
}

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

const SCHOLLY_ONBOARDING_STEPS = [
  ["started", "Started"],
  ["name", "Entered a name"],
  ["reminder", "Set a reminder time"],
  ["tone", "Chose a tone"],
  ["challenge", "Answered the goal question"],
  ["completed", "Finished setup"],
  ["skipped", "Skipped setup"],
] as const;

function schollyPercent(part: number, total: number): string {
  return total > 0 ? `${(part * 100 / total).toFixed(1)}%` : "—";
}

/** In-app section identifiers with translated labels. */
const SCREEN_LABELS: Record<string, string> = {
  landing: "Landing page",
  onboarding: "Signup",
  dashboard: "Dashboard",
  universities: "Universities",
  scholarships: "Scholarships",
  tracker: "Application tracker",
  sop: "AI writing studio",
  tasks: "Tasks and plan",
  deadlines: "Deadlines",
  chat: "AI mentor chat",
  forum: "Forum",
  courses: "Video courses",
  payments: "Payments and Premium",
  rewards: "Rewards",
  consulting: "Consultations",
  admin: "Administration",
};

const screenLabel = (screen: string): string =>
  SCREEN_LABELS[screen] ?? screen.charAt(0).toUpperCase() + screen.slice(1);

const DEVICE_META: Record<string, { label: string; icon: React.ReactNode }> = {
  desktop: { label: "Computer", icon: <Monitor className="h-3.5 w-3.5" /> },
  mobile: { label: "Mobile phone", icon: <Smartphone className="h-3.5 w-3.5" /> },
  tablet: { label: "Tablet", icon: <Tablet className="h-3.5 w-3.5" /> },
  bot: { label: "Crawler", icon: <Bot className="h-3.5 w-3.5" /> },
};

const MONTHS_UZ = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];

/** "2026-09-12" → "12.09" (axis) / "12-sentabr" (tooltip). */
function shortDay(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
}
function longDay(iso: string, locale: string): string {
  const date = new Date(iso + "T00:00:00Z");
  if (Number.isNaN(date.valueOf())) return iso;
  if (locale !== "uz") return date.toLocaleDateString(locale, { dateStyle: "long", timeZone: "UTC" });
  const [y, m, d] = iso.split("-");
  return `${Number(d)}-${MONTHS_UZ[Number(m) - 1] ?? m}, ${y}`;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate().toString().padStart(2, "0")}.${(d.getMonth() + 1).toString().padStart(2, "0")}.${d.getFullYear()} ${d
    .getHours()
    .toString()
    .padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
}

function timeAgo(iso: string, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const min = Math.floor(diff / 60000);
  if (min < 1) return locale === "uz" ? "hozir" : locale === "ru" ? "сейчас" : "now";
  if (locale !== "uz" && min < 30 * 1440) {
    const relative = new Intl.RelativeTimeFormat(locale);
    if (min < 60) return relative.format(-min, "minute");
    if (min < 1440) return relative.format(-Math.floor(min / 60), "hour");
    return relative.format(-Math.floor(min / 1440), "day");
  }
  if (min < 60) return `${min} daqiqa oldin`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} soat oldin`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} kun oldin`;
  return fmtDateTime(iso);
}

/**
 * Admin analytics dashboard — full platform statistics:
 * traffic (visitors/views), users, revenue, content inventory, engagement and
 * the latest activity. Read-only: it only calls GET /api/admin/analytics.
 */
export function AnalyticsDashboard({ adminProfileId }: AnalyticsDashboardProps) {
  const copy = useAdminText();
  const selected = useLocale();
  const locale = selected === "ru" || selected === "uz" ? selected : "en";
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [days, setDays] = useState(30);

  const load = useCallback(
    async (fresh: boolean) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ adminProfileId: String(adminProfileId), days: String(days) });
        if (fresh) params.set("fresh", "1");
        const res = await fetch(`/api/admin/analytics?${params.toString()}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || "Could not load statistics");
        setData(json as AnalyticsOverview);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load statistics");
      } finally {
        setLoading(false);
      }
    },
    [adminProfileId, days]
  );

  useEffect(() => {
    // Initial load (and whenever the range changes).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(false);
  }, [load]);

  const trafficChart: ChartPoint[] = useMemo(
    () =>
      (data?.series ?? []).map((p) => ({
        label: shortDay(p.date),
        title: longDay(p.date, locale),
        value: p.views,
        secondary: p.visitors,
      })),
    [data, locale]
  );

  const signupChart: ChartPoint[] = useMemo(
    () =>
      (data?.series ?? []).map((p) => ({
        label: shortDay(p.date),
        title: longDay(p.date, locale),
        value: p.signups,
      })),
    [data, locale]
  );

  const mainCurrency = data?.revenue.byCurrency[0]?.currency ?? "UZS";
  const t = data?.traffic;
  const u = data?.users;
  const r = data?.revenue;
  const c = data?.content;
  const e = data?.engagement;
  const scholly = data?.scholly;

  const totals = useMemo(() => {
    const series = data?.series ?? [];
    return {
      views: series.reduce((sum, p) => sum + p.views, 0),
      visitorsPeak: series.reduce((max, p) => Math.max(max, p.visitors), 0),
      bestDay: series.reduce<ChartPoint | null>((best, p) => (!best || p.views > best.value ? { label: shortDay(p.date), title: longDay(p.date, locale), value: p.views } : best), null),
      signups: series.reduce((sum, p) => sum + p.signups, 0),
    };
  }, [data, locale]);

  const exportCsv = () => {
    if (!data) return;
    const rows: string[][] = [];
    rows.push([copy("ScholarBridgeAI analytics"), copy("{a} days", { a: data.range.days }), fmtDateTime(data.range.generatedAt)]);
    rows.push([]);
    rows.push([copy("Summary"), copy("Value")]);
    rows.push([copy("Unique visitors"), String(data.traffic.visitors)]);
    rows.push([copy("Views"), String(data.traffic.views)]);
    rows.push([copy("New visitors"), String(data.traffic.newVisitors)]);
    rows.push([copy("Signup events"), String(data.traffic.signups)]);
    rows.push([copy("Total users"), String(data.users.total)]);
    rows.push([copy("New users"), String(data.users.newInWindow)]);
    rows.push([copy("Premium users"), String(data.users.premium)]);
    rows.push([copy("Active subscribers"), String(data.users.activeSubscribers)]);
    rows.push([copy("Payments received ({a})", { a: mainCurrency }), String(data.revenue.paidTotalInWindow)]);
    rows.push([]);
    rows.push([copy("Date"), copy("Views"), copy("Visitors"), copy("New visitors"), copy("Signups")]);
    for (const p of data.series) rows.push([p.date, String(p.views), String(p.visitors), String(p.newVisitors), String(p.signups)]);
    rows.push([]);
    rows.push([copy("Top page"), copy("Views"), copy("Visitors")]);
    for (const p of data.topPages) rows.push([p.path, String(p.views), String(p.visitors)]);
    rows.push([]);
    rows.push([copy("Top section"), copy("Views"), copy("Visitors")]);
    for (const s of data.topScreens) rows.push([copy(screenLabel(s.screen)), String(s.views), String(s.visitors)]);
    rows.push([]);
    rows.push([copy("Referrer"), copy("Views"), copy("Visitors")]);
    for (const ref of data.topReferrers) rows.push([ref.referrer === "direct" ? copy("Direct link") : ref.referrer === "internal" ? copy("Within this site") : ref.referrer, String(ref.views), String(ref.visitors)]);
    rows.push([]);
    rows.push([copy("Device"), copy("Views"), copy("Visitors")]);
    for (const d of data.devices) rows.push([copy(DEVICE_META[d.device]?.label ?? d.device), String(d.views), String(d.visitors)]);

    const csv = rows
      .map((row) => row.map((cell) => (/[";\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(";"))
      .join("\n");

    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scholarbridge-analytics-${data.range.days}d-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const rangeLabel = `${data?.range.from.slice(0, 10) ?? ""} → ${data?.range.to.slice(0, 10) ?? ""}`;

  return (
    <div className="space-y-4">
      {/* ---------------------------------------------------------------- Header */}
      <div className="rounded-overlay border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-surface bg-indigo-50">
            <BarChart3 className="h-5 w-5 text-indigo-600" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-800">{copy("Platform Statistics")}</h2>
            <p className="text-sm text-slate-500">
              {copy("Visitors, accounts, payments and content in one place")}
            </p>
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="flex rounded-surface border border-slate-200 bg-slate-50 p-0.5">
              {RANGES.map((range) => (
                <Button variant="unstyled"
                  key={range.days}
                  onClick={() => setDays(range.days)}
                  className={`rounded-control px-3 py-1.5 text-xs font-bold transition-colors ${
                    days === range.days ? "bg-slate-900 text-white shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {copy(range.label)}
                </Button>
              ))}
            </div>
            <Button variant="unstyled"
              onClick={exportCsv}
              disabled={!data}
              className="flex items-center gap-1.5 rounded-surface border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              title={copy("Download a CSV file")}
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </Button>
            <Button variant="unstyled"
              onClick={() => void load(true)}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-surface bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {copy("Refresh")}
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs font-semibold text-slate-500">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {data ? copy("Period · {a}", { a: rangeLabel }) : "—"}
          </span>
          {t?.trackingSince ? (
            <span className="inline-flex items-center gap-1">
              <Activity className="h-3 w-3" />
              {copy("Tracking since {date}", { date: t.trackingSince.slice(0, 10) })}
            </span>
          ) : null}
          {data ? (
            <span className="inline-flex items-center gap-1">
              <RefreshCw className="h-3 w-3" />
              {copy("Updated")} {fmtDateTime(data.range.generatedAt)}
            </span>
          ) : null}
        </div>
      </div>

      {/* -------------------------------------------------------------- Warnings */}
      {error ? (
        <div className="flex items-center gap-2 rounded-overlay border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {copy(error)}
        </div>
      ) : null}

      {!t?.trackingAvailable && !loading ? (
        <div className="flex items-start gap-2 rounded-overlay border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {copy("Visit metrics are zero because the site_visits table is missing. Run supabase/add_analytics.sql in the Supabase SQL editor.")}
          </span>
        </div>
      ) : null}

      {data?.warnings?.length ? (
        <details className="rounded-overlay border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
          <summary className="cursor-pointer font-bold text-slate-600">
            {copy("Metrics unavailable · {count} · Details", { count: data.warnings.length })}
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-sm">
            {data.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </details>
      ) : null}

      {scholly && (
        <Panel
          title="Scholly"
          subtitle={copy("Home and mission activity · {a}", { a: scholly.timeZone })}
        >
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <MiniStat label={copy("Returned on day 1")} value={schollyPercent(scholly.retention1.returned, scholly.retention1.eligible)}
              hint={`${scholly.retention1.returned} / ${scholly.retention1.eligible}`} tone="indigo" />
            <MiniStat label={copy("Returned on day 7")} value={schollyPercent(scholly.retention7.returned, scholly.retention7.eligible)}
              hint={`${scholly.retention7.returned} / ${scholly.retention7.eligible}`} tone="indigo" />
            <MiniStat label={copy("Weekly / monthly activity")} value={schollyPercent(scholly.active7, scholly.active30)}
              hint={copy("Active users · {a} / {b}", { a: scholly.active7, b: scholly.active30 })} tone="sky" />
            <MiniStat label={copy("Today’s mission")} value={schollyPercent(
              scholly.activity.at(-1)?.completers ?? 0, scholly.activity.at(-1)?.visitors ?? 0,
            )} hint={copy("Completed by {a} users", { a: scholly.activity.at(-1)?.completers ?? 0 })} tone="emerald" />
          </div>
          <div className="mt-4">
            <p className="text-sm text-slate-600">{copy("Bars show how many people completed a mission. The line shows how many opened the dashboard or a mission.")}</p>
            <BarLineChart
              points={scholly.activity.map(({ date, visitors, completers }) => ({
                title: longDay(date, locale), label: shortDay(date), value: completers, secondary: visitors,
              }))}
              barName={copy("Finished missions")}
              lineName={copy("Visitors")}
              emptyLabel={copy("No activity in this period")}
            />
          </div>
          <h4 className="mb-2 mt-4 text-sm font-semibold text-slate-800">{copy("Profile setup steps")}</h4>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {SCHOLLY_ONBOARDING_STEPS.map(([step, label]) => (
              <MiniStat key={step} label={copy(label)}
                value={formatNumber(scholly.onboarding.find((entry) => entry.step === step)?.users)} />
            ))}
          </div>
          <h4 className="mb-2 mt-4 text-sm font-semibold text-slate-800">{copy("Scholly help topics")}</h4>
          {scholly.helpTopics?.length ? (
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
              {scholly.helpTopics.map(topic => <MiniStat key={topic.topic} label={topic.topic.replaceAll("/", " / ").replaceAll("-", " ")}
                value={formatNumber(topic.visits)} hint={copy("Helpful · {a} · Needs work · {b}", { a: topic.helpful, b: topic.needsWork })} />)}
            </div>
          ) : <p className="text-sm text-ink-muted">{copy("Topic results appear after at least five people take part.")}</p>}
          <h4 className="mb-2 mt-4 text-sm font-semibold text-slate-800">{copy("Mission reminder A/B test")}</h4>
          <div className="grid grid-cols-2 gap-2">
            {(["A", "B"] as const).map(variant => {
              const result = scholly.reminderExperiment?.find(row => row.variant === variant);
              return <MiniStat key={variant} label={copy("Variant {a}", { a: variant })}
                value={schollyPercent(result?.completed ?? 0, result?.sent ?? 0)}
                hint={copy("Sent {a} · Opened {b} · Completed {c}", { a: result?.sent ?? 0, b: result?.opened ?? 0, c: result?.completed ?? 0 })} />;
            })}
          </div>
        </Panel>
      )}

      {/* ------------------------------------------------------------------ KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Users className="h-5 w-5" />}
          label={copy("Unique visitors")}
          description={copy("Individual visitors")}
          value={t?.visitors ?? null}
          delta={t?.visitorsDelta}
          hint={copy("Today {a} · Yesterday {b}", { a: formatNumber(t?.visitorsToday ?? 0), b: formatNumber(t?.visitorsYesterday ?? 0) })}
          accent="bg-indigo-50 text-indigo-600"
          loading={loading && !data}
        />
        <StatCard
          icon={<Eye className="h-5 w-5" />}
          label={copy("Views")}
          description={copy("Page and section views")}
          value={t?.views ?? null}
          delta={t?.viewsDelta}
          hint={copy("Today {a} · Total {b}", { a: formatNumber(t?.viewsToday ?? 0), b: formatNumber(t?.totalViewsAllTime ?? 0) })}
          accent="bg-sky-50 text-sky-600"
          loading={loading && !data}
        />
        <StatCard
          icon={<UserPlus className="h-5 w-5" />}
          label={copy("New users")}
          description={copy("New registrations")}
          value={u?.newInWindow ?? null}
          delta={u?.newInWindowDelta}
          hint={copy("Today {a} · Total {b}", { a: formatNumber(u?.newToday ?? 0), b: formatNumber(u?.total ?? 0) })}
          accent="bg-emerald-50 text-emerald-600"
          loading={loading && !data}
        />
        <StatCard
          icon={<Globe className="h-5 w-5" />}
          label={copy("Total users")}
          description={copy("All accounts")}
          value={u?.total ?? null}
          delta={u?.totalDelta}
          hint={copy("Premium {a} · Subscriptions {b}", { a: formatNumber(u?.premium ?? 0), b: formatNumber(u?.activeSubscribers ?? 0) })}
          accent="bg-slate-100 text-slate-700"
          loading={loading && !data}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={<Crown className="h-5 w-5" />}
          label={copy("Premium users")}
          description={copy("Accounts with Premium")}
          value={u?.premium ?? null}
          hint={copy("Active subscriptions · {a}", { a: formatNumber(u?.activeSubscribers ?? 0) })}
          accent="bg-amber-50 text-amber-600"
          loading={loading && !data}
        />
        <StatCard
          icon={<Wallet className="h-5 w-5" />}
          label={copy("Revenue")}
          description={copy("Payments ({a})", { a: mainCurrency })}
          value={`${compactNumber(r?.paidTotalInWindow ?? 0)} ${mainCurrency}`}
          delta={r?.revenueDelta}
          hint={copy("Payments {a} · Total {b}", { a: formatNumber(r?.paidInWindow ?? 0), b: compactNumber(r?.paidTotal ?? 0) })}
          accent="bg-emerald-50 text-emerald-600"
          raw
          loading={loading && !data}
        />
        <StatCard
          icon={<Percent className="h-5 w-5" />}
          label={copy("Conversion")}
          description={copy("Visit to signup")}
          value={`${(t?.conversionRate ?? 0).toLocaleString(locale)}%`}
          hint={copy("Signups {a} / visitors {b}", { a: formatNumber(t?.signups ?? 0), b: formatNumber(t?.visitors ?? 0) })}
          accent="bg-violet-50 text-violet-600"
          raw
          loading={loading && !data}
        />
        <StatCard
          icon={<Gauge className="h-5 w-5" />}
          label={copy("Engagement")}
          description={copy("Average per visitor")}
          value={copy("Views · {a}", { a: (t?.viewsPerVisitor ?? 0).toLocaleString(locale) })}
          hint={copy("New {a} · Returning {b}", { a: formatNumber(t?.newVisitors ?? 0), b: formatNumber(t?.returningVisitors ?? 0) })}
          accent="bg-rose-50 text-rose-600"
          raw
          loading={loading && !data}
        />
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 rounded-overlay border border-slate-200 bg-white p-10 text-xs font-semibold text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> {copy("Loading statistics…")}
        </div>
      ) : null}

      {/* --------------------------------------------------------------- Charts */}
      <Panel
        title={copy("Traffic over {a} days", { a: days })}
        subtitle={copy("Bars show views and the line shows unique visitors. Hover over a bar for its date.")}
        action={
          <div className="flex items-center gap-3 text-xs font-bold text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-indigo-500" /> {copy("Views")}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> {copy("Visitors")}
            </span>
          </div>
        }
      >
        {trafficChart.some((p) => p.value > 0 || (p.secondary ?? 0) > 0) ? (
          <BarLineChart points={trafficChart} barName={copy("Views")} lineName={copy("Visitors")} emptyLabel={copy("No visits recorded during this period")} />
        ) : (
          <ChartEmpty label={copy("No visits recorded during this period")} />
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <MiniStat label={copy("Busiest day")} value={totals.bestDay ? copy("Views · {a}", { a: formatNumber(totals.bestDay.value) }) : "—"} hint={totals.bestDay?.title} tone="indigo" />
          <MiniStat label={copy("Total views")} value={formatNumber(totals.views)} tone="slate" />
          <MiniStat label={copy("Views today")} value={formatNumber(t?.viewsToday ?? 0)} hint={copy("Yesterday · {a}", { a: formatNumber(t?.viewsYesterday ?? 0) })} tone="emerald" />
          <MiniStat label={copy("Signed-in visitors")} value={formatNumber(t?.signedInVisitors ?? 0)} hint={copy("Visited with a profile")} tone="sky" />
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title={copy("New account registrations")}
          subtitle={copy("Daily signups")}
          className="lg:col-span-2"
        >
          {signupChart.some((p) => p.value > 0) ? (
            <AreaChart points={signupChart} name={copy("Signups")} emptyLabel={copy("No new users during this period")} />
          ) : (
            <ChartEmpty label={copy("No new users during this period")} />
          )}
        </Panel>

        <Panel title={copy("Devices")} subtitle={copy("Visits by device")}>
          {data?.devices.length ? (
            <ul className="space-y-3">
              {data.devices.map((d) => {
                const meta = DEVICE_META[d.device] ?? { label: d.device, icon: <Monitor className="h-3.5 w-3.5" /> };
                const share = t?.views ? Math.round((d.views / t.views) * 100) : 0;
                return (
                  <li key={d.device}>
                    <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-slate-500">{meta.icon}</span>
                        {copy(meta.label)}
                      </span>
                      <span className="text-slate-900">{share}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <ProgressFill value={Math.max(2, share)} className="h-full rounded-full bg-indigo-500" />
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-500">
                      {formatNumber(d.views)} {copy("views ·")} {formatNumber(d.visitors)} {copy("visitors")}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ChartEmpty label={copy("No data")} />
          )}
        </Panel>
      </div>

      {/* ------------------------------------------------------ Where they look */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={copy("Popular sections")} subtitle={copy("Most visited sections")}>
          <HBarList
            items={(data?.topScreens ?? []).map((s) => ({ label: copy(screenLabel(s.screen)), value: s.views, hint: copy("· Visitors {a}", { a: formatNumber(s.visitors) }) }))}
            color="bg-violet-500"
            emptyLabel={copy("No section visits yet")}
          />
        </Panel>
        <Panel title={copy("Popular pages")} subtitle={copy("Visits by URL")}>
          <HBarList
            items={(data?.topPages ?? []).map((p) => ({ label: p.path, value: p.views, hint: copy("· Visitors {a}", { a: formatNumber(p.visitors) }) }))}
            emptyLabel={copy("No page visits yet")}
          />
        </Panel>
        <Panel title={copy("Where visitors came from")} subtitle={copy("Traffic sources")}>
          <HBarList
            items={(data?.topReferrers ?? []).map((ref) => ({
              label: ref.referrer === "direct" ? copy("Direct link") : ref.referrer === "internal" ? copy("Within this site") : ref.referrer,
              value: ref.views,
              hint: copy("· Visitors {a}", { a: formatNumber(ref.visitors) }),
            }))}
            color="bg-emerald-500"
            emptyLabel={copy("No sources recorded yet")}
          />
        </Panel>
      </div>

      {/* ------------------------------------------------------- Users & money */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={copy("Users")}
          subtitle={copy("Signups, profile setup and Premium access")}
          action={<Users className="h-4 w-4 text-slate-300" />}
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MiniStat label={copy("Total")} value={formatNumber(u?.total ?? 0)} tone="indigo" />
            <MiniStat label={copy("New in {a} days", { a: days })} value={formatNumber(u?.newInWindow ?? 0)} hint={copy("Previous period · {a}", { a: formatNumber(u?.prevNewInWindow ?? 0) })} tone="emerald" />
            <MiniStat label={copy("This month")} value={formatNumber(u?.newThisMonth ?? 0)} tone="emerald" />
            <MiniStat label={copy("Today")} value={formatNumber(u?.newToday ?? 0)} hint={copy("Yesterday · {a}", { a: formatNumber(u?.newYesterday ?? 0) })} tone="slate" />
            <MiniStat label="Premium" value={formatNumber(u?.premium ?? 0)} tone="amber" />
            <MiniStat label={copy("Active subscription")} value={formatNumber(u?.activeSubscribers ?? 0)} tone="amber" />
            <MiniStat label={copy("Completed profile setup")} value={formatNumber(u?.onboardingCompleted ?? 0)} hint={`${u?.total ? Math.round(((u?.onboardingCompleted ?? 0) / u.total) * 100) : 0}%`} tone="sky" />
            <MiniStat label={copy("Started profile setup")} value={formatNumber(u?.onboardingStarted ?? 0)} tone="sky" />
            <MiniStat label={copy("By invitation")} value={formatNumber(u?.referredUsers ?? 0)} tone="violet" />
            <MiniStat label={copy("Saved choices")} value={formatNumber(u?.usersWithSavedItems ?? 0)} hint={copy("Saved a university")} tone="slate" />
            <MiniStat label={copy("Administrators")} value={formatNumber(u?.admins ?? 0)} tone="slate" />
            <MiniStat label={copy("Returning visitors")} value={formatNumber(t?.returningVisitors ?? 0)} tone="indigo" />
          </div>
          {u?.byLocale.length ? (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("By language")}</p>
              <div className="flex flex-wrap gap-2">
                {u.byLocale.map((l) => (
                  <span key={l.locale} className="rounded-control bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">
                    {l.locale.toUpperCase()} · {formatNumber(l.count)}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </Panel>

        <Panel title={copy("Payments and subscriptions")} subtitle={copy("Revenue, payment providers and currencies")} action={<Wallet className="h-4 w-4 text-slate-300" />}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MiniStat label={copy("Revenue over {a} days", { a: days })} value={compactNumber(r?.paidTotalInWindow ?? 0)} hint={mainCurrency} tone="emerald" />
            <MiniStat label={copy("Total revenue")} value={compactNumber(r?.paidTotal ?? 0)} hint={copy("Payments · {a}", { a: formatNumber(r?.paidCount ?? 0) })} tone="emerald" />
            <MiniStat label={copy("Average payment")} value={compactNumber(r?.avgPayment ?? 0)} hint={mainCurrency} tone="slate" />
            <MiniStat label={copy("Pending")} value={formatNumber(r?.pendingCount ?? 0)} hint={copy("Pending payments")} tone="amber" />
            <MiniStat label={copy("Cancelled")} value={formatNumber(r?.cancelledCount ?? 0)} tone="rose" />
            <MiniStat label={copy("Refunded")} value={formatNumber(r?.refundedCount ?? 0)} tone="rose" />
            <MiniStat label={copy("Subscriptions")} value={formatNumber(r?.subscriptionCount ?? 0)} tone="indigo" />
            <MiniStat label={copy("Expire in 7 days")} value={formatNumber(r?.expiringSoon ?? 0)} hint={copy("Due for renewal")} tone="amber" />
            {/* Sum of KNOWN costs only (provider-reported or priced). Requests without a
                configured price are counted separately — they are never shown as $0. */}
            <MiniStat
              label={copy("AI cost")}
              value={`$${(e?.aiCost ?? 0).toLocaleString(locale, { maximumFractionDigits: 2 })}`}
              hint={
                (e?.aiCostUnknownRequests ?? 0) > 0
                  ? copy("Requests with no known price · {a}", { a: formatNumber(e?.aiCostUnknownRequests ?? 0) })
                  : copy("Requests · {a}", { a: formatNumber(e?.aiRequests ?? 0) })
              }
              tone={(e?.aiCostUnknownRequests ?? 0) > 0 ? "amber" : "sky"}
            />
          </div>
          {r?.byProvider.length || r?.byCurrency.length ? (
            <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("Provider")}</p>
                <ul className="space-y-1">
                  {(r?.byProvider ?? []).map((p) => (
                    <li key={p.provider} className="flex items-center justify-between text-sm font-bold text-slate-600">
                      <span className="capitalize">{p.provider}</span>
                      <span>{formatMoney(p.total, mainCurrency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("Currency")}</p>
                <ul className="space-y-1">
                  {(r?.byCurrency ?? []).map((cur) => (
                    <li key={cur.currency} className="flex items-center justify-between text-sm font-bold text-slate-600">
                      <span>{cur.currency}</span>
                      <span>
                        {formatNumber(cur.count)} · {compactNumber(cur.total)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </Panel>
      </div>

      {/* ------------------------------------------------- Content & engagement */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={copy("Content inventory")} subtitle={copy("Records in the database")} action={<Layers className="h-4 w-4 text-slate-300" />}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MiniStat label={copy("Universities")} value={formatNumber(c?.universities ?? 0)} hint={copy("Countries · {a}", { a: formatNumber(c?.countries ?? 0) })} tone="indigo" />
            <MiniStat label={copy("Programs")} value={formatNumber(c?.programs ?? 0)} tone="indigo" />
            <MiniStat label={copy("Scholarships")} value={formatNumber(c?.scholarships ?? 0)} hint={copy("Open · {a}", { a: formatNumber(c?.openScholarships ?? 0) })} tone="emerald" />
            <MiniStat label={copy("Deadlines in the next 30 days")} value={formatNumber(c?.deadlinesSoon ?? 0)} tone="amber" />
            <MiniStat label={copy("Courses")} value={formatNumber(c?.courses ?? 0)} hint={copy("Lessons · {a}", { a: formatNumber(c?.lessons ?? 0) })} tone="sky" />
            <MiniStat label={copy("Instructors")} value={formatNumber(c?.instructors ?? 0)} tone="sky" />
            <MiniStat label={copy("Forum topics")} value={formatNumber(c?.forumThreads ?? 0)} hint={copy("Replies · {a}", { a: formatNumber(c?.forumReplies ?? 0) })} tone="violet" />
            <MiniStat label={copy("Consultation requests")} value={formatNumber(c?.consultingRequests ?? 0)} hint={copy("New · {a}", { a: formatNumber(c?.newConsulting ?? 0) })} tone="rose" />
            <MiniStat label={copy("Saved universities")} value={formatNumber(c?.savedUniversities ?? 0)} tone="slate" />
          </div>
          {c?.topCountries.length ? (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("Countries with the most universities")}</p>
              <HBarList
                items={c.topCountries.map((tc) => ({ label: localizeCountry(tc.country, locale), value: tc.count }))}
                color="bg-sky-500"
                valueLabel={copy("universities")}
              />
            </div>
          ) : null}
        </Panel>

        <Panel title={copy("Engagement")} subtitle={copy("AI, courses, rewards and system status")} action={<Zap className="h-4 w-4 text-slate-300" />}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MiniStat label={copy("AI requests over {a} days", { a: days })} value={formatNumber(e?.aiRequestsInWindow ?? 0)} hint={copy("Total · {a}", { a: formatNumber(e?.aiRequests ?? 0) })} tone="violet" />
            <MiniStat label={copy("AI users")} value={formatNumber(e?.aiUsers ?? 0)} tone="violet" />
            <MiniStat label={copy("AI errors")} value={formatNumber(e?.aiFailures ?? 0)} tone={e?.aiFailures ? "rose" : "slate"} />
            <MiniStat label={copy("Tokens")} value={compactNumber((e?.aiPromptTokens ?? 0) + (e?.aiCompletionTokens ?? 0))} hint={copy("prompt + completion")} tone="sky" />
            <MiniStat label={copy("Course enrolments")} value={formatNumber(e?.enrollments ?? 0)} hint={copy("Users · {a}", { a: formatNumber(e?.enrolledUsers ?? 0) })} tone="indigo" />
            <MiniStat label={copy("Courses completed")} value={formatNumber(e?.courseCompletions ?? 0)} tone="emerald" />
            <MiniStat label={copy("Certificates")} value={formatNumber(e?.certificates ?? 0)} tone="emerald" />
            <MiniStat label={copy("Quiz attempts")} value={formatNumber(e?.quizAttempts ?? 0)} hint={copy("Passed · {a}", { a: formatNumber(e?.quizPassed ?? 0) })} tone="amber" />
            <MiniStat label={copy("Points awarded")} value={compactNumber(e?.pointsAwarded ?? 0)} tone="amber" />
            <MiniStat label={copy("Badges")} value={formatNumber(e?.badgesAwarded ?? 0)} hint={copy("Types · {a}", { a: formatNumber(e?.badgeKinds ?? 0) })} tone="rose" />
            {/* Referrals live on student_profiles now (the legacy table stayed
                empty while students were inviting each other), so the live
                numbers are shown first and the legacy rows are named as such. */}
            <MiniStat
              label={copy("Invitations in the system")}
              value={formatNumber(e?.referralsKnown ?? 0)}
              hint={copy("Rewarded {a} · Previous table {b}", { a: formatNumber(e?.referralsRewarded ?? 0), b: formatNumber(e?.referralsTotal ?? 0) })}
              tone="violet"
            />
            <MiniStat label={copy("Notifications")} value={formatNumber(e?.notifications ?? 0)} tone="slate" />
          </div>
          <div className="mt-3 grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("AI tasks")}</p>
              {e?.aiByTask.length ? (
                <ul className="space-y-1">
                  {e.aiByTask.map((task) => (
                    <li key={task.taskType} className="flex items-center justify-between text-sm font-bold text-slate-600">
                      <span className="truncate">{task.taskType}</span>
                      <span className="ml-2 shrink-0">{formatNumber(task.count)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">{copy("No AI requests recorded yet")}</p>
              )}
            </div>
            <div>
              <p className="mb-2 text-sm font-extrabold uppercase tracking-wide text-slate-500">{copy("System status")}</p>
              <ul className="space-y-1.5 text-sm font-semibold text-slate-600">
                <li className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> {copy("Refresh jobs")}
                  </span>
                  <span>{formatNumber(e?.refreshJobs ?? 0)}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className={`h-3.5 w-3.5 ${e?.failedRefreshJobs ? "text-rose-500" : "text-slate-300"}`} /> {copy("Failed")}
                  </span>
                  <span>{formatNumber(e?.failedRefreshJobs ?? 0)}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-500" /> {copy("Last refresh")}
                  </span>
                  <span>{e?.lastRefreshAt ? timeAgo(e.lastRefreshAt, locale) : "—"}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Flag className="h-3.5 w-3.5 text-amber-500" /> {copy("Open reports")}
                  </span>
                  <span>{formatNumber(c?.openReports ?? 0)}</span>
                </li>
                <li className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="h-3.5 w-3.5 text-slate-500" /> {copy("Unverified records")}
                  </span>
                  <span>{formatNumber((c?.unverifiedUniversities ?? 0) + (c?.unverifiedScholarships ?? 0))}</span>
                </li>
              </ul>
            </div>
          </div>
        </Panel>
      </div>

      {/* ------------------------------------------------------- Recent activity */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={copy("Recent signups")} subtitle={copy("Most recent users")} action={<UserPlus className="h-4 w-4 text-slate-300" />}>
          {data?.recentSignups.length ? (
            <ul className="divide-y divide-slate-100">
              {data.recentSignups.map((s) => (
                <li key={s.id} className="flex items-center gap-3 py-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-surface bg-emerald-50 text-xs font-extrabold text-emerald-600">
                    {s.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800">
                      {s.name}
                      {s.isPremium ? <Crown className="ml-1 inline h-3 w-3 text-amber-500" /> : null}
                    </p>
                    <p className="truncate text-sm text-slate-500">{s.email}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold uppercase text-slate-500">{s.locale}</p>
                    <p className="text-sm font-semibold text-slate-500">{timeAgo(s.createdAt, locale)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ChartEmpty label={copy("No users yet")} />
          )}
        </Panel>

        <Panel title={copy("Recent visits")} subtitle={copy("Recent activity by visitor ID")} action={<MousePointerClick className="h-4 w-4 text-slate-300" />}>
          {data?.recentVisits.length ? (
            <ul className="divide-y divide-slate-100">
              {data.recentVisits.map((v) => (
                <li key={v.id} className="flex items-center gap-3 py-2">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-surface bg-indigo-50 text-indigo-600">
                    {DEVICE_META[v.device]?.icon ?? <Eye className="h-3.5 w-3.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-800">
                      {v.screen ? copy(screenLabel(v.screen)) : v.path}
                      {v.profileId ? <span className="ml-1 text-xs font-bold text-emerald-600">{copy("· Profile #")}{v.profileId}</span> : null}
                    </p>
                    <p className="truncate text-sm text-slate-500">
                      {v.path} · {v.referrer === "direct" ? copy("direct") : v.referrer ?? "—"} · <span className="font-mono">{v.visitorId}</span>
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-slate-500">{timeAgo(v.createdAt, locale)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ChartEmpty label={copy("No visits yet. Open the site to record a visit.")} />
          )}
        </Panel>
      </div>

      {/* ------------------------------------------------------------ Funnel row */}
      <Panel title={copy("From visitors to accounts")} subtitle={copy("Across {a} days", { a: days })}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: copy("Page views"), value: t?.views ?? 0, icon: <Eye className="h-4 w-4" />, tone: "text-sky-600 bg-sky-50" },
            { label: copy("Unique visitors"), value: t?.visitors ?? 0, icon: <Users className="h-4 w-4" />, tone: "text-indigo-600 bg-indigo-50" },
            { label: copy("Started profile setup"), value: u?.onboardingStarted ?? 0, icon: <Sparkles className="h-4 w-4" />, tone: "text-violet-600 bg-violet-50" },
            { label: copy("Registered users"), value: u?.newInWindow ?? 0, icon: <UserPlus className="h-4 w-4" />, tone: "text-emerald-600 bg-emerald-50" },
            { label: copy("Premium or paid"), value: (u?.premium ?? 0) + (r?.paidInWindow ?? 0), icon: <Crown className="h-4 w-4" />, tone: "text-amber-600 bg-amber-50" },
          ].map((step, idx, arr) => (
            <div key={step.label} className="rounded-surface border border-slate-200 bg-slate-50/60 p-3">
              <div className={`mb-2 flex h-7 w-7 items-center justify-center rounded-control ${step.tone}`}>{step.icon}</div>
              <p className="text-xl font-extrabold leading-none text-slate-900">{formatNumber(step.value)}</p>
              <p className="mt-1.5 text-sm font-bold uppercase tracking-wide text-slate-500">{step.label}</p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                {idx === 0
                  ? "100%"
                  : copy("Conversion · {a}%", { a: arr[0].value ? Math.round((step.value / arr[0].value) * 100) : 0 })}
              </p>
            </div>
          ))}
        </div>
      </Panel>

      {/* ---------------------------------------------------------- Icon legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-xs font-semibold text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Building2 className="h-3 w-3" /> {copy("Universities")} {formatNumber(c?.universities ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Award className="h-3 w-3" /> {copy("Scholarships")} {formatNumber(c?.scholarships ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Video className="h-3 w-3" /> {copy("Courses")} {formatNumber(c?.courses ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <GraduationCap className="h-3 w-3" /> {copy("Lessons")} {formatNumber(c?.lessons ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageSquare className="h-3 w-3" /> {copy("Forum")} {formatNumber(c?.forumThreads ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Headset className="h-3 w-3" /> {copy("Consultations")} {formatNumber(c?.consultingRequests ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <Bot className="h-3 w-3" /> {copy("AI")} {formatNumber(e?.aiRequests ?? 0)}
        </span>
        <span className="inline-flex items-center gap-1">
          <TrendingUp className="h-3 w-3" /> {copy("Total views")} {formatNumber(t?.totalViewsAllTime ?? 0)}
        </span>
      </div>
    </div>
  );
}
