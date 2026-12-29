"use client";

/**
 * Admin → Kanal: one screen for everything the Telegram channel publisher does.
 *
 * Tabs mirror the operator's mental model, not the database:
 *   Ulash     — connect the channel, dry-run, pause, verify, test
 *   Reja      — how many posts, when, quiet day, weekly list, polls
 *   Linklar   — brand, site URL, footer (Kanal/Bot) and social links, hashtags
 *   Kontent   — the authored Uzbek copy behind the rich post
 *   Davlatlar — flags, Uzbek names, locative forms, hashtags
 *   Havolalar — short links and their clicks
 *   Navbat    — today's queue: preview, send, skip, postpone, pin, edit
 *   So'rovlar — polls, their aggregate results and a manual close
 *   Qiziqish  — learned topic weights (from poll shares), correctable by hand
 *   Hikoyalar — admin-written stories; only approved ones may be posted
 *   Lug'at    — the EN→UZ dictionary: search it, correct a gloss, re-import
 *   Jurnal    — the append-only audit trail
 *
 * Nothing here can show or accept the bot token: it lives in Admin → Telegram.
 */
import { displayDate } from "@/i18n/displayDate";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  ClipboardList,
  Globe2,
  Link2,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Server,
  Settings2,
  ShieldCheck,
  Trash2,
  Wand2,
  XCircle,
  Zap,
} from "lucide-react";
import { api, EmptyState, ErrorNote, Field, inputCls, LoadingBlock, PageHeader, Segmented, StatCard, Toast, useToast } from "@/components/ui/growth";
import { normalizeChannelIdentifier } from "@/lib/channel/config";
import { SystemDiagnostics } from "./SystemDiagnostics";
import { Button } from "@/components/ui/Button";
import { ProgressFill } from "@/components/ui/ProgressBar";

type Tab =
  | "connect"
  | "plan"
  | "links"
  | "content"
  | "countries"
  | "shortlinks"
  | "queue"
  | "polls"
  | "prefs"
  | "stories"
  | "lexicon"
  | "audit";

type ChannelMode = "off" | "dryrun" | "approval" | "on";

interface LinkItem {
  label: string;
  url: string;
}

interface Settings {
  connection: {
    channelId: string;
    adminChatId: string;
    mode: ChannelMode;
    pausedUntil: string | null;
    /** Channel the bot was added to (or a post was forwarded from), if not connected. */
    discoveredChannel?: { id: string; title: string | null; username: string | null; at: string } | null;
  };
  brand: string;
  channelUsername: string;
  botUsername: string;
  siteUrl: string;
  footerMain: LinkItem[];
  footerSocial: LinkItem[];
  hashtags: { kinds: Record<string, string[]>; countries: Record<string, string>; levels: Record<string, string>; weekly: string[] };
  linkPreview: Record<string, boolean>;
  footerEnabled: Record<string, boolean>;
  plan: {
    dailyCap: number;
    budgetMin: number;
    budgetMax: number;
    quietDayEnabled: boolean;
    morningWindow: { start: string; end: string };
    eveningWindow: { start: string; end: string };
    weeklyMinItems: number;
    weeklyPin: boolean;
    digestEnabled: boolean;
    /** Operator's country order for the editorial lane; empty = no preference. */
    priorityCountries: string[];
  };
  pollCadenceDays: number;
}

interface Runtime {
  mode: ChannelMode;
  channelId: string;
  adminChatId: string;
  siteUrl: string;
  paused: boolean;
  pausedUntil: string | null;
  envKillSwitch: boolean;
  envAutopost: "off" | "dryrun" | "on" | null;
  blockedReason: string | null;
}

interface ConnectionCheck {
  token: {
    set: boolean;
    /** Where the token comes from — the channel-only bot, Admin → Telegram, or the env. */
    source: string;
    sourceLabel?: string;
    dedicated?: boolean;
    botUsername: string | null;
    botId: number | null;
    error: string | null;
  };
  channel: {
    configured: boolean;
    reachable: boolean;
    title: string | null;
    username: string | null;
    botStatus: string | null;
    canPost: boolean;
    error: string | null;
  };
  adminChat: { configured: boolean; reachable: boolean; title: string | null; error: string | null };
  siteUrl: string;
  ready: boolean;
  /** Ordered verdicts from the server; each one is a translatable code. */
  steps?: ConnectionStep[];
  hints: string[];
}

/** One diagnostic verdict: which step, whether it passed, and the reason code. */
interface ConnectionStep {
  id: "token" | "channel" | "permission" | "adminChat" | "site";
  ok: boolean;
  code: string;
  params?: Record<string, string | number>;
}

interface QueueRow {
  id: number;
  sendAt: string;
  kind: string;
  lane: string;
  scholarshipId: number | null;
  status: string;
  reason: string | null;
  parts: string[];
  skipReason: string | null;
}

interface PostRow {
  id: number;
  kind: string;
  status: string;
  mode: string;
  chatId: string | null;
  sentAt: string | null;
  createdAt: string;
  error: string | null;
}

interface ApprovalRow {
  postId: number;
  planId: number | null;
  kind: string;
  slot: number | null;
  status: string;
  html: string | null;
  messageId: number | null;
  createdAt: string;
}

interface EnvRow {
  key: string;
  level: "required" | "optional";
  set: boolean;
  valid: boolean | null;
  preview: string | null;
}

interface Overview {
  settings: Settings;
  runtime: Runtime;
  counts: { plannedToday: number; sentWeek: number; failedWeek: number; contentRows: number; links: number; countries: number };
  queue: QueueRow[];
  posts: PostRow[];
  /** Posts waiting in the admin chat for Approve / Reject / Edit. */
  approvals: ApprovalRow[];
  approvalTtlHours: number;
  hasToken: boolean;
  /** Which bot publishes (human line, never the token). */
  tokenSource?: string;
  env: {
    killSwitch: boolean;
    autopost: "off" | "dryrun" | "on" | null;
    channelIdConfigured: boolean;
    discussionEnabled: boolean;
    checklist: EnvRow[];
  };
  connection: ConnectionCheck | null;
  /** The EN→UZ dictionary's state in this database (see `channel/selfcheck`). */
  dictionary?: DictionaryState;
  /**
   * Whether the publisher bot's webhook is connected. `null` when Telegram
   * could not be asked — never treated as "broken".
   */
  webhook?: WebhookState | null;
}

/**
 * The publisher bot's webhook, as the server sees it.
 *
 * `state` is the verdict; `advice` says which fix applies; `expectedUrl` vs
 * `registeredUrl` shows a deployment that moved without moving its webhook.
 */
interface WebhookState {
  tokenSource: string;
  dedicated: boolean;
  expectedUrl: string | null;
  registeredUrl: string | null;
  pending: number;
  lastError: string | null;
  lastErrorAt: string | null;
  state: "ok" | "missing" | "wrong_url" | "error" | "unknown";
  advice: "none" | "connect" | "move" | "retry" | "checkTeam";
  reconnect: boolean;
}

/**
 * What the server reports about the translation dictionary.
 *
 * `state` is the verdict, the rest is the evidence behind it: rows in the
 * database, the version that is installed, and the version this build bundles.
 */
interface DictionaryState {
  rows: number;
  adminRows: number;
  installedVersion: string | null;
  bundledVersion: string;
  bundledTerms: number;
  readFailed?: boolean;
  state: "installed" | "pending" | "stale" | "unavailable";
  advice: "none" | "install" | "reimport" | "checkDatabase";
  ready: boolean;
}

interface PreviewDay {
  planDate: string;
  quiet: boolean;
  items: { slot: number; sendAt: string; kind: string; lane: string; title: string | null; parts: string[]; skipped: string | null }[];
}

interface Preview {
  days: PreviewDay[];
  counts: Record<string, number>;
  skips: Record<string, number>;
}

interface ContentRow {
  id: number;
  title: string;
  provider: string;
  country: string | null;
  deadlineDate: string | null;
  verificationStatus: string;
  rich: boolean;
  filled: number;
  total: number;
  missing: string[];
}

interface ContentDetail {
  scholarship: { id: number; title: string; provider: string; country: string | null; deadlineDate: string | null; verificationStatus: string };
  content: {
    taglineUz: string | null;
    fundingTypeUz: string | null;
    languageReqUz: string | null;
    eligibilityUz: string[];
    benefitsUz: string[];
    aboutUz: string | null;
    extraHashtags: string[];
  };
  report: { rich: boolean; missing: string[]; filled: number; total: number };
}

interface CountryRow {
  key: string;
  iso2: string;
  flag: string;
  nameUz: string;
  nameUzLoc: string;
  hashtag: string;
  aliases: readonly string[];
}

interface ShortLinkRow {
  code: string;
  kind: string;
  scholarshipId: number | null;
  url: string;
  enabled: boolean;
  note: string | null;
  clicks7: number;
  clicks30: number;
}

interface AuditRow {
  id: number;
  actorProfileId: number | null;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

const TABS: Tab[] = [
  "connect",
  "plan",
  "links",
  "content",
  "countries",
  "shortlinks",
  "queue",
  "polls",
  "prefs",
  "stories",
  "lexicon",
  "audit",
];

const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-surface px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50";
const btnPrimary = `${btn} bg-indigo-600 text-white hover:bg-indigo-700`;
const btnGhost = `${btn} border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`;
const card = "rounded-overlay border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-700 dark:bg-slate-900";
const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide";

export function ChannelManager() {
  const t = useTranslations("adminChannel");
  const [toast, showToast] = useToast();
  const [tab, setTab] = useState<Tab>("connect");
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /**
   * "Why is nothing being posted?" — fetched with the first load (the server
   * folds it into `?why=1`), refreshed on demand from the card.
   */
  const [whyData, setWhyData] = useState<WhyPayload | null>(null);

  const load = useCallback(
    async (live = false, withWhy = false) => {
      setError(null);
      try {
        const query = [live ? "live=1" : "", withWhy ? "why=1" : ""].filter(Boolean).join("&");
        const next = await api<Overview & { why?: WhyPayload | null }>(`/api/admin/channel${query ? `?${query}` : ""}`);
        setData(next);
        if (next.why) setWhyData(next.why);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("loadFailed"));
      }
    },
    [t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load(false, true);
  }, [load]);

  /** Re-runs the diagnosis (an explicit press, never on a timer). */
  const recheckWhy = useCallback(async () => {
    try {
      const res = await api<WhyPayload & { ok: boolean }>("/api/admin/channel", {
        method: "POST",
        body: JSON.stringify({ action: "why" }),
      });
      setWhyData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    }
  }, [showToast, t]);

  const act = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      setBusy(true);
      try {
        const res = await api<{ ok: boolean } & Record<string, unknown>>("/api/admin/channel", {
          method: "POST",
          body: JSON.stringify({ action, ...extra }),
        });
        await load(action === "verify");
        return res;
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("actionFailed"));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [load, showToast, t]
  );

  if (error && !data)
    return (
      <div className="space-y-3">
        <ErrorNote message={error} onRetry={() => void load(false)} retryLabel={t("retry")} />
        <SystemDiagnostics />
      </div>
    );
  if (!data) return <LoadingBlock label={t("loading")} />;

  const { settings, runtime, counts } = data;

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Send}
        title={t("title")}
        subtitle={t("subtitle")}
        accent="sky"
        level="h1"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`${chip} ${
              runtime.envKillSwitch || runtime.mode === "off"
                ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                : runtime.mode === "dryrun" || runtime.mode === "approval"
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
            }`}
          >
            {t(`mode.${runtime.mode}`)}
          </span>
          {runtime.paused && (
            <span className={`${chip} bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300`}>
              {t("pausedUntil", { date: runtime.pausedUntil ?? "" })}
            </span>
          )}
          <Button variant="unstyled" className={btnGhost} onClick={() => void load(true)} disabled={busy}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> {t("refresh")}
          </Button>
        </div>
      </PageHeader>

      {runtime.blockedReason && (
        <div className="flex items-start gap-2 rounded-surface border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{runtime.blockedReason}</span>
        </div>
      )}

      {/* The approval inbox sits above the tabs on purpose: while the mode is
          "approval" these are the only posts that can reach the channel, and a
          preview expires, so they must not be hidden behind a tab. */}
      <ApprovalInbox
        rows={data.approvals ?? []}
        ttlHours={data.approvalTtlHours ?? 6}
        busy={busy}
        act={act}
        showToast={showToast}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <StatCard label={t("stats.today")} value={counts.plannedToday} icon={CalendarClock} tone="indigo" />
        <StatCard label={t("stats.sent7")} value={counts.sentWeek} icon={Send} tone="emerald" />
        <StatCard label={t("stats.failed7")} value={counts.failedWeek} icon={XCircle} tone="rose" />
        <StatCard label={t("stats.content")} value={counts.contentRows} icon={ClipboardList} tone="violet" />
        <StatCard label={t("stats.links")} value={counts.links} icon={Link2} tone="amber" />
        <StatCard label={t("stats.countries")} value={counts.countries} icon={Globe2} tone="slate" />
      </div>

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={TABS.map((id) => ({ id, label: t(`tabs.${id}`) }))}
      />

      {tab === "connect" && (
        <ConnectTab
          data={data}
          act={act}
          busy={busy}
          showToast={showToast}
          reload={load}
          why={whyData}
          onRecheckWhy={recheckWhy}
        />
      )}
      {tab === "plan" && <PlanTab settings={settings} showToast={showToast} reload={load} />}
      {tab === "links" && <LinksTab settings={settings} showToast={showToast} reload={load} />}
      {tab === "content" && <ContentTab showToast={showToast} />}
      {tab === "countries" && <CountriesTab showToast={showToast} />}
      {tab === "shortlinks" && <ShortLinksTab showToast={showToast} />}
      {tab === "queue" && <QueueTab rows={data.queue} showToast={showToast} reload={load} />}
      {tab === "polls" && <PollsTab showToast={showToast} />}
      {tab === "prefs" && <PrefsTab showToast={showToast} />}
      {tab === "stories" && <StoriesTab showToast={showToast} />}
      {tab === "lexicon" && <LexiconTab showToast={showToast} />}
      {tab === "audit" && <AuditTab />}

      <Toast message={toast} />
    </div>
  );
}

type ActFn = (action: string, extra?: Record<string, unknown>) => Promise<(Record<string, unknown> & { ok: boolean }) | null>;
type ShowToast = (msg: string) => void;
type Reload = (live?: boolean) => Promise<void>;

/** The "why is nothing being posted?" answer (POST { action: "why" }). */
interface WhyStep {
  id: string;
  level: "ok" | "warn" | "block";
  params?: Record<string, string | number>;
}

interface WhyPayload {
  why: {
    ready: boolean;
    blocked: WhyStep | null;
    warnings: WhyStep[];
    steps: WhyStep[];
    nextSendAt: string | null;
    catalogue: { total: number; active: number; verified: number; stale: number; publishable: number; withExactDeadline: number };
    plan: { date: string; planned: number; open: number; sent: number; awaiting: number; nextSendAt: string | null };
    tick: { lastTickAt: string | null; lastTickMinutes: number | null; intervalMinutes: number };
    lastDeliveredAt: string | null;
    catalogueThin: boolean;
  };
  cron: { secretConfigured: boolean; url: string };
  unpublished: { id: number; title: string; country: string; reason: string; lastVerifiedAt: string | null }[];
}

/** What `PUT { key: "connection" }` reports about the publisher kick. */
interface Kick {
  kicked: boolean;
  reason: string | null;
  messageId: number | null;
  planned: number;
  delivered: number;
  problems: string[];
}

/* ------------------------------------------------------------------ */
/* Ulash                                                              */
/* ------------------------------------------------------------------ */

/**
 * The translation dictionary's state, and the one button that fixes it.
 *
 * Why it is here: a post can go out on time and still be wrong, if the EN→UZ
 * dictionary is not in *this* database. The server reports the bundled version
 * against the installed one, so "installed" is a fact, not a hope; "pending"
 * (a fresh deployment before its first tick) and "stale" (the bundled
 * dictionary changed) each get the import button. Admin edits are counted but
 * never overwritten — the import only replaces `source = 'pdf'` rows.
 */
function DictionaryCard({
  dictionary: status,
  act,
  busy,
  showToast,
}: {
  dictionary?: DictionaryState;
  act: ActFn;
  busy: boolean;
  showToast: ShowToast;
}) {
  const t = useTranslations("adminChannel");
  const [importing, setImporting] = useState(false);
  if (!status) return null;
  const tone =
    status.state === "installed"
      ? "border-emerald-200 dark:border-emerald-500/30"
      : status.state === "unavailable"
        ? "border-rose-200 dark:border-rose-500/30"
        : "border-amber-200 dark:border-amber-500/30";
  const badge =
    status.state === "installed"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
      : status.state === "unavailable"
        ? "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200"
        : "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200";

  const runImport = async () => {
    setImporting(true);
    try {
      const res = await act("dictionary");
      if (!res) return;
      const next = res.dictionary as DictionaryState | undefined;
      showToast(
        res.ok && next?.ready ? t("dictionary.imported", { rows: next.rows }) : t("dictionary.importFailed")
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className={`${card} ${tone}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <BookOpen className="h-4 w-4 text-indigo-500" /> {t("dictionary.title")}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badge}`}>
              {t(`dictionary.state.${status.state}` as never)}
            </span>
            <span>{t(`dictionary.advice.${status.advice}` as never)}</span>
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t("dictionary.facts", {
              rows: status.rows,
              terms: status.bundledTerms,
              version: status.installedVersion ?? status.bundledVersion,
            })}
            {status.adminRows > 0 ? ` · ${t("dictionary.edited", { count: status.adminRows })}` : ""}
          </p>
        </div>
        {!status.ready && (
          <Button variant="unstyled" className={btnGhost} onClick={() => void runImport()} disabled={busy || importing}>
            {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}{" "}
            {t("dictionary.importNow")}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The publisher bot's webhook — why an approval button does nothing.
 *
 * Telegram delivers a button press to the webhook of the bot that sent the
 * message. If that webhook is missing, points at an old deployment, or is
 * failing, the button looks alive and does nothing: no error in the app, no row
 * in the database. This card makes that state visible and gives the operator
 * the one action that fixes it.
 */
function WebhookCard({
  webhook,
  act,
  busy,
  showToast,
}: {
  webhook?: WebhookState | null;
  act: ActFn;
  busy: boolean;
  showToast: ShowToast;
}) {
  const t = useTranslations("adminChannel");
  const [fixing, setFixing] = useState(false);
  if (!webhook) return null;
  const tone =
    webhook.state === "ok"
      ? "border-emerald-200 dark:border-emerald-500/30"
      : webhook.state === "unknown"
        ? "border-slate-200 dark:border-slate-700"
        : "border-rose-300 dark:border-rose-500/40";
  const badge =
    webhook.state === "ok"
      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"
      : webhook.state === "unknown"
        ? "border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-transparent dark:text-slate-200"
        : "bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200";

  const repair = async () => {
    setFixing(true);
    try {
      const res = await act("webhook");
      if (!res) return;
      const next = res.webhook as WebhookState | undefined;
      showToast(
        res.ok && next?.state === "ok" ? t("webhook.fixed") : t(`webhook.advice.${next?.advice ?? "checkTeam"}` as never)
      );
    } finally {
      setFixing(false);
    }
  };

  return (
    <div className={`${card} ${tone}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Link2 className="h-4 w-4 text-indigo-500" /> {t("webhook.title")}
          </h3>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${badge}`}>
              {t(`webhook.state.${webhook.state}` as never)}
            </span>
            <span>{t(`webhook.advice.${webhook.advice}` as never)}</span>
          </p>
          <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">
            {webhook.registeredUrl ?? t("webhook.none")}
            {webhook.pending > 0 ? ` · ${t("webhook.pending", { count: webhook.pending })}` : ""}
          </p>
          {webhook.lastError && (
            <p className="mt-1 break-words text-sm font-semibold text-rose-700 dark:text-rose-300">
              {t("webhook.lastError", { message: webhook.lastError })}
            </p>
          )}
          {webhook.dedicated && (
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("webhook.dedicated")}</p>
          )}
        </div>
        <Button variant="unstyled" className={btnGhost} onClick={() => void repair()} disabled={busy || fixing}>
          {fixing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}{" "}
          {t("webhook.fix")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Approval inbox — the posts sitting in the admin chat.
 *
 * The Telegram buttons are the primary path; this panel exists so an operator
 * on a laptop can approve, reject or rewrite a post without switching to
 * Telegram, and so a preview that is about to expire is visible at all. Both
 * paths call the same server functions, so they cannot disagree.
 */
function ApprovalInbox({
  rows,
  ttlHours,
  busy,
  act,
  showToast,
}: {
  rows: ApprovalRow[];
  ttlHours: number;
  busy: boolean;
  act: ActFn;
  showToast: ShowToast;
}) {
  const t = useTranslations("adminChannel");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  if (rows.length === 0) return null;

  const run = async (action: string, postId: number, extra: Record<string, unknown> = {}) => {
    const res = await act(action, { postId, ...extra });
    if (res) {
      showToast(t(`approval.${action}Done`));
      setEditingId(null);
    }
  };

  return (
    <div className={`${card} border-amber-200 dark:border-amber-500/30`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Clock className="h-4 w-4 text-amber-500" />
          {t("approval.title", { count: rows.length })}
        </h3>
        <span className="text-xs text-slate-500 dark:text-slate-400">{t("approval.ttl", { hours: ttlHours })}</span>
      </div>
      <ul className="space-y-3">
        {rows.map((row) => {
          const parts = (row.html ?? "").split("\n\n———\n\n").filter(Boolean);
          const editing = editingId === row.postId;
          return (
            <li key={row.postId} className="rounded-surface border border-slate-200 p-3 dark:border-slate-700">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>{t.has(`display.${row.kind}`) ? t(`display.${row.kind}`) : row.kind}</span>
                {row.slot != null && <span>{t("display.slot", { slot: row.slot })}</span>}
                {row.status === "editing" && (
                  <span className={`${chip} bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300`}>
                    {t("approval.editing")}
                  </span>
                )}
              </div>
              {editing ? (
                <div className="mt-2 space-y-2">
                  <textarea
                    className={`${inputCls} min-h-40 font-mono text-sm`}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={4000}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="unstyled"
                      className={btnPrimary}
                      disabled={busy || !draft.trim()}
                      onClick={() => void run("edit", row.postId, { text: draft })}
                    >
                      <Save className="h-3.5 w-3.5" /> {t("approval.saveEdit")}
                    </Button>
                    <Button variant="unstyled" className={btnGhost} onClick={() => setEditingId(null)}>
                      {t("cancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-control bg-slate-50 p-2 text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                    {parts.join("\n\n———\n\n") || t("approval.empty")}
                  </pre>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="unstyled" className={btnPrimary} disabled={busy} onClick={() => void run("approve", row.postId)}>
                      <Check className="h-3.5 w-3.5" /> {t("approval.approve")}
                    </Button>
                    <Button variant="unstyled"
                      className={btnGhost}
                      disabled={busy}
                      onClick={() => void run("reject", row.postId)}
                    >
                      <XCircle className="h-3.5 w-3.5" /> {t("approval.reject")}
                    </Button>
                    <Button variant="unstyled"
                      className={btnGhost}
                      disabled={busy}
                      onClick={() => {
                        setEditingId(row.postId);
                        setDraft(parts[0] ?? "");
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" /> {t("approval.edit")}
                    </Button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ConnectTab({
  data,
  act,
  busy,
  showToast,
  reload,
  why,
  onRecheckWhy,
}: {
  data: Overview;
  act: ActFn;
  busy: boolean;
  showToast: ShowToast;
  reload: Reload;
  why: WhyPayload | null;
  onRecheckWhy: () => Promise<void>;
}) {
  const t = useTranslations("adminChannel");
  const { settings, runtime, connection, hasToken } = data;
  const [conn, setConn] = useState(settings.connection);
  const [brand, setBrand] = useState({
    brand: settings.brand,
    siteUrl: settings.siteUrl,
    channelUsername: settings.channelUsername,
    botUsername: settings.botUsername,
  });
  const [saving, setSaving] = useState(false);
  /**
   * The quick-connect field.
   *
   * It is parsed locally, as it is typed, with the very same function the
   * server uses (`normalizeChannelIdentifier`) — so "t.me/kanal", "@kanal",
   * "kanal" and "-100…" all show what they will become before anything is
   * saved, and an invite link is refused with the reason instead of a generic
   * "invalid value for this block" after a round-trip.
   */
  const [quick, setQuick] = useState("");
  const quickParsed = useMemo(() => normalizeChannelIdentifier(quick), [quick]);
  const quickTrimmed = quick.trim().length > 0;

  const [whyBusy, setWhyBusy] = useState(false);

  /**
   * "Yoqish" — the fix for the most common reason of all: the mode was left on
   * Off. It switches to Approval, not Live, so the first post still waits for a
   * human; the operator can go live once they have seen it work.
   */
  const startPublishing = async () => {
    setSaving(true);
    try {
      const next = { ...conn, mode: conn.mode === "off" ? ("approval" as const) : conn.mode };
      setConn(next);
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key: "connection", value: next }) });
      await reload(true);
      await onRecheckWhy();
      showToast(t("why.startDone"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  /** Build today's plan and re-check — the fix for "plan_empty". */
  const buildToday = async () => {
    setSaving(true);
    try {
      await act("plan");
      await onRecheckWhy();
      showToast(t("planBuilt"));
    } finally {
      setSaving(false);
    }
  };

  const checkWhy = async () => {
    setWhyBusy(true);
    try {
      await onRecheckWhy();
    } finally {
      setWhyBusy(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    setConn(settings.connection);
    setBrand({ brand: settings.brand, siteUrl: settings.siteUrl, channelUsername: settings.channelUsername, botUsername: settings.botUsername });
  }, [settings]);

  // The candidate the webhook stored, unless it is already the configured one.
  const discovered = conn.discoveredChannel ?? settings.connection.discoveredChannel ?? null;

  /** Connect the discovered channel with its numeric id — one click, no typing. */
  const adoptDiscovered = async () => {
    if (!discovered) return;
    setSaving(true);
    try {
      const next = {
        ...conn,
        channelId: discovered.id,
        // Approval mode is the safe default for an adopted channel: the first
        // post waits for a human instead of surprising a public audience.
        mode: conn.mode === "off" ? ("approval" as const) : conn.mode,
      };
      setConn(next);
      await api<{ kick?: Kick | null }>("/api/admin/channel", {
        method: "PUT",
        body: JSON.stringify({ key: "connection", value: next }),
      });
      showToast(t("connect.discoveredDone"));
      await reload(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  /**
   * "Ulash va tekshirish" — the whole connect flow in one press: normalise,
   * save, then run the five-step check and leave the verdict on screen.
   *
   * The mode is set to approval when it was `off`: connecting a channel should
   * not silently start publishing, but it must also not look connected while
   * nothing can ever be sent. Approval is the only mode that both sends the
   * operator their first message and posts nothing unread.
   */
  const quickConnect = async () => {
    const parsed = normalizeChannelIdentifier(quick);
    if (!parsed.ok) return;
    setSaving(true);
    try {
      const next = { ...conn, channelId: parsed.value, mode: conn.mode === "off" ? ("approval" as const) : conn.mode };
      const nextBrand =
        parsed.kind === "username"
          ? { ...brand, channelUsername: parsed.value.replace(/^@/, "") }
          : brand;
      setConn(next);
      setBrand(nextBrand);
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key: "connection", value: next }) });
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key: "brand", value: nextBrand }) });
      // The check re-renders the five rows below; `act` reloads the overview.
      await act("verify");
      showToast(t("connect.quick.connectDone"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      // Saving the connection starts the publisher (one message in the admin
      // chat, then the first post) — see `kickChannelAutopilot`. The response
      // says what happened, so the toast is not a lie when it did nothing.
      const saved = await api<{ kick?: Kick | null }>("/api/admin/channel", {
        method: "PUT",
        body: JSON.stringify({ key: "connection", value: conn }),
      });
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key: "brand", value: brand }) });
      const kick = saved?.kick ?? null;
      if (kick?.kicked) {
        showToast(
          kick.delivered > 0 ? t("connect.autostartDone", { count: kick.delivered }) : t("connect.autostartQuiet")
        );
      } else if (kick && !kick.kicked && kick.reason) {
        // Saving was accepted; the publisher just cannot run yet (off, paused,
        // unconnected). Say which, instead of a bare "saved".
        showToast(t("connect.autostartBlocked", { reason: kick.reason }));
      } else {
        showToast(t("saved"));
      }
      await reload(true);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  /**
   * The diagnostic list.
   *
   * When the server has run the check (`connection.steps`) we render its five
   * verdicts, each translated from a stable code — so "bot is not a channel
   * administrator" is said in the operator's language, with the bot's
   * @username in it, instead of a generic English hint. Before the first check
   * the same five rows are shown from the stored settings, so the list never
   * jumps or disappears.
   */
  const diag = connection?.steps ?? [];
  const stepLabel = (id: string) =>
    id === "token"
      ? t("steps.token")
      : id === "channel"
        ? t("steps.channel")
        : id === "permission"
          ? t("steps.permission")
          : id === "adminChat"
            ? t("steps.adminChat")
            : t("steps.siteUrl");

  const steps: { id: string; ok: boolean; label: string; hint?: string; message?: string }[] = diag.length
    ? diag.map((step) => ({
        id: step.id,
        ok: step.ok,
        label: stepLabel(step.id),
        // A passing step reports what it found; a failing one reports what to do.
        hint: step.ok
          ? [step.params?.botUsername, step.params?.channelTitle, step.params?.channelUsername, step.params?.chatTitle, step.params?.siteUrl]
              .filter((value): value is string => typeof value === "string")
              .join(" · ") || undefined
          : undefined,
        message: step.ok ? undefined : t(`diag.${step.code}` as never, (step.params ?? {}) as never),
      }))
    : [
        {
          id: "token",
          ok: hasToken,
          label: t("steps.token"),
          hint:
            [connection?.token.botUsername ? `@${connection.token.botUsername}` : null, data.tokenSource]
              .filter(Boolean)
              .join(" · ") || undefined,
        },
        {
          id: "channel",
          ok: Boolean(connection?.channel.reachable && connection?.channel.canPost),
          label: t("steps.channel"),
          hint: connection?.channel.title ?? undefined,
        },
        {
          id: "permission",
          ok: Boolean(connection?.channel.canPost),
          label: t("steps.permission"),
          hint: connection?.channel.botStatus ?? undefined,
        },
        {
          id: "adminChat",
          ok: Boolean(connection?.adminChat.reachable || runtime.adminChatId),
          label: t("steps.adminChat"),
          hint: connection?.adminChat.title ?? undefined,
        },
        { id: "site", ok: Boolean(runtime.siteUrl), label: t("steps.siteUrl"), hint: runtime.siteUrl || undefined },
      ];

  // Everything the check reported as failing, already translated and already
  // naming the bot (`{botUsername}` comes from the server's step params).
  const failing = steps.filter((step) => !step.ok && step.message);
  const allGood = diag.length > 0 && steps.every((step) => step.ok);
  const quickError = !quickParsed.ok
    ? quickParsed.reason === "invite_link"
      ? t("connect.quick.errInvite")
      : quickParsed.reason === "empty"
        ? t("connect.quick.errEmpty")
        : t("connect.quick.errNotChannel")
    : null;
  const quickUsername = quickParsed.ok && quickParsed.kind === "username" ? quickParsed.value.replace(/^@/, "") : null;

  return (
    <div className="space-y-4">
      {/**
       * Tez ulash: one field, parsed live, one primary button.
       *
       * The form below stays for the operator who wants every knob at once, but
       * the common case — "I have a channel, connect it" — is a single paste.
       */}
      <div className={`${card} border-indigo-200 dark:border-indigo-500/30`}>
        <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Zap className="h-4 w-4 text-indigo-500" /> {t("connect.quick.title")}
        </h3>
        <p className="mb-3 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{t("connect.quick.hint")}</p>
        <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200" htmlFor="channel-quick-address">
          {t("connect.quick.label")}
        </label>
        <div className="mt-1 flex flex-col gap-2 sm:flex-row">
          <input
            id="channel-quick-address"
            className={`${inputCls} sm:flex-1`}
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            placeholder={t("connect.quick.placeholder")}
            autoComplete="off"
            spellCheck={false}
          />
          <Button variant="unstyled"
            className={`${btnPrimary} justify-center sm:w-auto`}
            onClick={() => void quickConnect()}
            disabled={!quickParsed.ok || saving || busy}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}{" "}
            {saving ? t("connect.quick.connecting") : t("connect.quick.connect")}
          </Button>
          <Button variant="unstyled"
            className={`${btnGhost} justify-center sm:w-auto`}
            onClick={() => act("test").then(() => showToast(t("connect.testSent")))}
            disabled={busy || !conn.channelId}
          >
            <Wand2 className="h-3.5 w-3.5" /> {t("connect.quick.test")}
          </Button>
        </div>

        {/* What the pasted value will become — before anything is saved. */}
        {quickTrimmed &&
          (quickParsed.ok ? (
            <div className="mt-2 rounded-surface border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                {t("connect.quick.previewOk", { value: quickParsed.value })}
              </p>
              <p className="mt-0.5 text-sm text-emerald-800/80 dark:text-emerald-300/80">
                {quickParsed.kind === "username" ? t("connect.quick.previewUsername") : t("connect.quick.previewId")}
              </p>
              {quickUsername && (
                <a
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                  href={`https://t.me/${quickUsername}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <Send className="h-3 w-3" /> t.me/{quickUsername} · {t("connect.quick.previewOpen")}
                </a>
              )}
            </div>
          ) : (
            <p className="mt-2 rounded-surface border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {quickError}
            </p>
          ))}

        {/* The verdict, in red, with the fix in the operator's language. */}
        {failing.length > 0 ? (
          <div className="mt-2 rounded-surface border border-rose-300 bg-rose-50 p-3 dark:border-rose-500/40 dark:bg-rose-500/10">
            <p className="text-sm font-bold text-rose-800 dark:text-rose-300">{t("connect.quick.fixTitle")}</p>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-sm font-semibold text-rose-700 dark:text-rose-300">
              {failing.map((step, index) => (
                <li key={`${step.id}-${index}`}>{step.message}</li>
              ))}
            </ul>
          </div>
        ) : allGood ? (
          <p className="mt-2 rounded-surface border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            {t("connect.quick.ready")}
          </p>
        ) : null}

        {conn.mode === "approval" && (
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t("connect.quick.modeApprovalNote")}</p>
        )}
      </div>

      {/**
       * "Nega post ketmayapti?" — the first thing an operator opens this tab for.
       *
       * One verdict line, then every condition in fix order. The blocking one is
       * red and names the fix; warnings are amber; the rest are quiet ticks, so
       * the list doubles as proof that everything else is fine.
       */}
      <div className={`${card} ${why?.why.blocked ? "border-rose-300 dark:border-rose-500/40" : why?.why.ready ? "border-emerald-200 dark:border-emerald-500/30" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Activity className="h-4 w-4 text-indigo-500" /> {t("why.title")}
            </h3>
            <p className="mt-1 text-sm font-semibold text-slate-700 dark:text-slate-200">
              {!why
                ? whyBusy
                  ? t("why.checking")
                  : t("why.checkNow")
                : why.why.blocked
                  ? t(`why.${why.why.blocked.id}` as never, (why.why.blocked.params ?? {}) as never)
                  : why.why.nextSendAt
                    ? t("why.readyNext", { time: why.why.nextSendAt })
                    : t("why.readyNoNext")}
            </p>
            {why && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {t("why.catalogueLine", {
                  publishable: why.why.catalogue.publishable,
                  total: why.why.catalogue.total,
                  verified: why.why.catalogue.verified,
                  exact: why.why.catalogue.withExactDeadline,
                })}
              </p>
            )}
          </div>
          <Button variant="unstyled" className={btnGhost} onClick={() => void checkWhy()} disabled={whyBusy}>
            {whyBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {t("why.recheck")}
          </Button>
        </div>

        {/* The two blocks with an obvious one-press fix get the button, so the
            answer to "why" is also the way to start it. */}
        {why?.why.blocked?.id === "mode_off" && (
          <Button variant="unstyled"
            className={`${btnPrimary} mt-3`}
            disabled={saving || busy}
            onClick={() => void startPublishing()}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} {t("why.startNow")}
          </Button>
        )}
        {why?.why.blocked?.id === "plan_empty" && (
          <Button variant="unstyled"
            className={`${btnPrimary} mt-3`}
            disabled={saving || busy}
            onClick={() => void buildToday()}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />} {t("why.buildNow")}
          </Button>
        )}

        {why && (
          <>
            <ul className="mt-3 space-y-1.5">
              {why.why.steps.map((step, index) => (
                <li key={`${step.id}-${index}`} className="flex items-start gap-2 text-sm">
                  {step.level === "ok" ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : step.level === "warn" ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  )}
                  <span
                    className={
                      step.level === "block"
                        ? "font-semibold text-rose-700 dark:text-rose-300"
                        : step.level === "warn"
                          ? "text-amber-700 dark:text-amber-300"
                          : "text-slate-500 dark:text-slate-400"
                    }
                  >
                    {t(`why.${step.id}` as never, (step.params ?? {}) as never)}
                  </span>
                </li>
              ))}
            </ul>

            {/* The tick. On a sleeping host this is the reason, and the fix is a
                monitor URL, so it is spelled out instead of hinted at. */}
            {why.why.tick.lastTickMinutes === null || why.why.tick.lastTickMinutes > Math.max(15, why.why.tick.intervalMinutes * 3) ? (
              <div className="mt-2 rounded-surface border border-amber-200 bg-amber-50 p-2.5 text-xs dark:border-amber-500/30 dark:bg-amber-500/10">
                <p className="font-bold text-amber-900 dark:text-amber-200">{t("why.cronTitle")}</p>
                <p className="mt-0.5 text-amber-800 dark:text-amber-300">{t("why.cronBody")}</p>
                <code className="mt-1 block break-all rounded-control bg-white/70 px-2 py-1 font-mono text-xs text-amber-900 dark:bg-slate-900/60 dark:text-amber-200">
                  {why.cron.url}
                </code>
                {!why.cron.secretConfigured && (
                  <p className="mt-1 font-semibold text-rose-700 dark:text-rose-300">{t("why.cronNoSecret")}</p>
                )}
              </div>
            ) : null}

            {why.unpublished.length > 0 && (
              <div className="mt-2 rounded-surface border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                <p className="font-bold text-slate-700 dark:text-slate-200">{t("why.unpublishedTitle")}</p>
                <ul className="mt-1 space-y-0.5">
                  {why.unpublished.map((row) => (
                    <li key={row.id} className="truncate text-slate-600 dark:text-slate-300">
                      #{row.id} · {row.title} — {t(`why.reason.${row.reason}` as never)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {why.why.catalogueThin && (
              <p className="mt-2 text-sm font-semibold text-amber-700 dark:text-amber-300">{t("why.thin")}</p>
            )}
          </>
        )}
      </div>

      {/**
       * The dictionary, next to the "why" card: a post can be published on time
       * and still be wrong, if the EN→UZ dictionary is not in this database.
       * The state comes from the server (bundled version vs installed version),
       * so this card never guesses.
       */}
      <div className="grid gap-4 lg:grid-cols-2">
        <DictionaryCard dictionary={data.dictionary} act={act} busy={busy} showToast={showToast} />
        <WebhookCard webhook={data.webhook} act={act} busy={busy} showToast={showToast} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          {/**
           * The bot is told which channel it was added to (`my_chat_member`,
           * `channel_post`) or which one a post was forwarded from. Showing it
           * here with one button beats asking the operator to find a `-100…` id
           * that Telegram never displays.
           */}
          {discovered && conn.channelId !== discovered.id && (
            <div className="mb-3 rounded-surface border border-indigo-200 bg-indigo-50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
              <p className="text-sm font-bold text-indigo-900 dark:text-indigo-200">{t("connect.discoveredTitle")}</p>
              <p className="mt-0.5 text-sm text-indigo-800 dark:text-indigo-300">
                {discovered.title ?? t("connect.discoveredNoTitle")}
                {discovered.username ? ` · @${discovered.username}` : ""} · <code>{discovered.id}</code>
              </p>
              <Button variant="unstyled"
                className={`${btnPrimary} mt-2`}
                disabled={saving || busy}
                onClick={() => void adoptDiscovered()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> {t("connect.discoveredConnect")}
              </Button>
            </div>
          )}
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-indigo-500" /> {t("connect.title")}
          </h3>
          <ol className="space-y-2">
            {steps.map((step, index) => (
              <li key={`${step.id}-${index}`} className="flex items-start gap-2 text-sm">
                {step.ok ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-slate-300 text-xs font-bold text-slate-500 dark:border-slate-600 dark:text-slate-400">
                    {index + 1}
                  </span>
                )}
                <span className={step.ok ? "text-slate-600 dark:text-slate-300" : "font-semibold text-slate-800 dark:text-slate-100"}>
                  {step.label}
                  {step.hint && <span className="mt-0.5 block truncate text-xs font-normal text-slate-500">{step.hint}</span>}
                  {/* The actionable sentence: red, because this is the thing to fix. */}
                  {step.message && (
                    <span className="mt-0.5 block text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {step.message}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {/* English hints stay out of the UI now that every step is translated;
              the only one with no step is the deploy-level kill switch, which the
              form shows separately below. */}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="unstyled" className={btnPrimary} onClick={() => act("verify").then(() => showToast(t("verified")))} disabled={busy}>
              <ShieldCheck className="h-3.5 w-3.5" /> {t("connect.verify")}
            </Button>
            <Button variant="unstyled" className={btnGhost} onClick={() => act("test").then(() => showToast(t("connect.testSent")))} disabled={busy}>
              <Wand2 className="h-3.5 w-3.5" /> {t("connect.test")}
            </Button>
          </div>
        </div>

        <div className={card}>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Settings2 className="h-4 w-4 text-indigo-500" /> {t("connect.formTitle")}
          </h3>
          <div className="space-y-3">
            <Field label={t("connect.channelId")} hint={t("connect.channelIdHint")}>
              <input
                className={inputCls}
                value={conn.channelId}
                onChange={(e) => setConn({ ...conn, channelId: e.target.value })}
                placeholder={t("display.addressExample")}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("connect.adminChatId")} hint={t("connect.adminChatIdHint")}>
                <input
                  className={inputCls}
                  value={conn.adminChatId}
                  onChange={(e) => setConn({ ...conn, adminChatId: e.target.value })}
                  placeholder="123456789"
                />
              </Field>
              <div className="mt-1.5 rounded-surface border border-dashed border-slate-200 p-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <p className="font-bold text-slate-700 dark:text-slate-200">{t("connect.chatIdHowTitle")}</p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                  <li>{t("connect.chatIdHow1")}</li>
                  <li>{t("connect.chatIdHow2")}</li>
                  <li>{t("connect.chatIdHow3")}</li>
                </ol>
                {brand.botUsername ? (
                  <a
                    className="mt-1.5 inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    href={`https://t.me/${brand.botUsername.replace(/^@/, "")}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <Send className="h-3 w-3" /> {t("connect.chatIdHowOpen")}
                  </a>
                ) : (
                  <p className="mt-1.5 text-slate-500">{t("connect.chatIdHowNoBot")}</p>
                )}
              </div>
            </div>
            <Field label={t("connect.siteUrl")} hint={t("connect.siteUrlHint")}>
              <input className={inputCls} value={brand.siteUrl} onChange={(e) => setBrand({ ...brand, siteUrl: e.target.value })} placeholder="https://example.org" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("connect.channelUsername")}>
                <input
                  className={inputCls}
                  value={brand.channelUsername}
                  onChange={(e) => setBrand({ ...brand, channelUsername: e.target.value })}
                  placeholder="scholarbridge_uz"
                />
              </Field>
              <Field label={t("connect.botUsername")}>
                <input
                  className={inputCls}
                  value={brand.botUsername}
                  onChange={(e) => setBrand({ ...brand, botUsername: e.target.value })}
                  placeholder="scholarbridgebot"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("connect.mode")} hint={t("connect.modeHint")}>
                <select
                  className={inputCls}
                  value={conn.mode}
                  onChange={(e) => setConn({ ...conn, mode: e.target.value as Settings["connection"]["mode"] })}
                >
                  <option value="off">{t("mode.off")}</option>
                  <option value="dryrun">{t("mode.dryrun")}</option>
                  <option value="approval">{t("mode.approval")}</option>
                  <option value="on">{t("mode.on")}</option>
                </select>
              </Field>
              <Field label={t("connect.pausedUntil")} hint={t("connect.pausedUntilHint")}>
                <input
                  type="date"
                  className={inputCls}
                  value={conn.pausedUntil ?? ""}
                  onChange={(e) => setConn({ ...conn, pausedUntil: e.target.value || null })}
                />
              </Field>
            </div>
            {/* The deploy-level kill switch is invisible in the panel otherwise:
                an operator flips the mode to Live and nothing happens. */}
            <p className="text-sm text-slate-500 dark:text-slate-400">
              <span className="font-bold">{t("env.envLabel")}:</span>{" "}
              {runtime.envAutopost === null
                ? t("env.envUnset")
                : runtime.envAutopost === "off"
                  ? <span className="font-semibold text-rose-600 dark:text-rose-400">{t("env.envKill")}</span>
                  : runtime.envAutopost === "dryrun"
                    ? t("env.envDryrun")
                    : t("env.envOn")}
            </p>
            {conn.mode === "approval" && (
              <p className="rounded-surface bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-800 dark:bg-sky-500/10 dark:text-sky-300">
                {t("connect.approvalHint")}
              </p>
            )}
            {conn.mode === "on" && (
              <p className="rounded-surface bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                {t("connect.liveWarning")}
              </p>
            )}
            {/* The single most common support question: "I connected it, why is
                nothing happening?" — the answer is that saving starts it. */}
            <p className="rounded-surface bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
              {t("connect.autostartHint")}
            </p>
            <Button variant="unstyled" className={btnPrimary} onClick={() => void save()} disabled={saving || busy}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
            </Button>
          </div>
        </div>
      </div>

      <div className={card}>
        <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">{t("connect.howTitle")}</h3>
        <ol className="ml-4 list-decimal space-y-2 text-sm text-slate-600 dark:text-slate-300">
          <li>{t("connect.how1")}</li>
          <li>{t("connect.how2")}</li>
          <li>{t("connect.how3")}</li>
          <li>{t("connect.how4")}</li>
          <li>{t("connect.how5")}</li>
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="unstyled" className={btnGhost} onClick={() => act("plan").then(() => showToast(t("planBuilt")))} disabled={busy}>
            <CalendarClock className="h-3.5 w-3.5" /> {t("connect.buildPlan")}
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => act("run").then(() => showToast(t("runDone")))} disabled={busy}>
            <Play className="h-3.5 w-3.5" /> {t("connect.runNow")}
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => act("links").then(() => showToast(t("linksCreated")))} disabled={busy}>
            <Link2 className="h-3.5 w-3.5" /> {t("connect.makeLinks")}
          </Button>
        </div>
      </div>

      {/* Everything the server's environment controls. The app cannot write it,
          so the panel shows what is set, whether it is usable and where the
          value comes from — the alternative is guessing inside a host's UI. */}
      <div className={card}>
        <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Server className="h-4 w-4 text-indigo-500" /> {t("env.panelTitle")}
        </h3>
        <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">{t("env.panelHint")}</p>
        <ul className="space-y-1.5">
          {data.env.checklist.map((row) => {
            const bad = row.set && row.valid === false;
            const tone = bad ? "text-rose-600 dark:text-rose-400" : row.set ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-slate-400";
            return (
              <li key={row.key} className="rounded-control border border-slate-200 px-2.5 py-2 text-sm dark:border-slate-700">
                <div className="flex flex-wrap items-center gap-1.5">
                  <code className="font-bold text-slate-800 dark:text-slate-100">{row.key}</code>
                  <span className={`font-semibold ${tone}`}>{bad ? t("env.bad") : row.set ? t("env.set") : t("env.missing")}</span>
                  {row.level === "required" && <span className="rounded-control bg-slate-100 px-1 text-xs font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">{t("env.required")}</span>}
                  {row.preview && <span className="text-slate-500 dark:text-slate-400">= {row.preview}</span>}
                </div>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">{t(`env.where.${row.key}`)}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reja                                                               */
/* ------------------------------------------------------------------ */

function PlanTab({ settings, showToast, reload }: { settings: Settings; showToast: ShowToast; reload: Reload }) {
  const t = useTranslations("adminChannel");
  const [plan, setPlan] = useState({ ...settings.plan, pollCadenceDays: settings.pollCadenceDays });
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    setPlan({ ...settings.plan, pollCadenceDays: settings.pollCadenceDays });
  }, [settings]);

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key: "plan", value: plan }) });
      showToast(t("saved"));
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const runPreview = async () => {
    setLoadingPreview(true);
    try {
      const res = await api<{ preview: Preview }>("/api/admin/channel?days=14");
      setPreview(res.preview);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    } finally {
      setLoadingPreview(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <CalendarClock className="h-4 w-4 text-indigo-500" /> {t("plan.title")}
        </h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("plan.dailyCap")} hint={t("plan.dailyCapHint")}>
            <input type="number" min={1} max={3} className={inputCls} value={plan.dailyCap} onChange={(e) => setPlan({ ...plan, dailyCap: Number(e.target.value) })} />
          </Field>
          <Field label={t("plan.budgetMin")}>
            <input type="number" min={1} max={3} className={inputCls} value={plan.budgetMin} onChange={(e) => setPlan({ ...plan, budgetMin: Number(e.target.value) })} />
          </Field>
          <Field label={t("plan.budgetMax")}>
            <input type="number" min={1} max={3} className={inputCls} value={plan.budgetMax} onChange={(e) => setPlan({ ...plan, budgetMax: Number(e.target.value) })} />
          </Field>
          <Field label={t("plan.morning")}>
            <div className="flex items-center gap-2">
              <input type="time" className={inputCls} value={plan.morningWindow.start} onChange={(e) => setPlan({ ...plan, morningWindow: { ...plan.morningWindow, start: e.target.value } })} />
              <input type="time" className={inputCls} value={plan.morningWindow.end} onChange={(e) => setPlan({ ...plan, morningWindow: { ...plan.morningWindow, end: e.target.value } })} />
            </div>
          </Field>
          <Field label={t("plan.evening")}>
            <div className="flex items-center gap-2">
              <input type="time" className={inputCls} value={plan.eveningWindow.start} onChange={(e) => setPlan({ ...plan, eveningWindow: { ...plan.eveningWindow, start: e.target.value } })} />
              <input type="time" className={inputCls} value={plan.eveningWindow.end} onChange={(e) => setPlan({ ...plan, eveningWindow: { ...plan.eveningWindow, end: e.target.value } })} />
            </div>
          </Field>
          <Field label={t("plan.pollCadence")} hint={t("plan.pollCadenceHint")}>
            <input type="number" min={2} max={90} className={inputCls} value={plan.pollCadenceDays} onChange={(e) => setPlan({ ...plan, pollCadenceDays: Number(e.target.value) })} />
          </Field>
          <Field label={t("plan.weeklyMinItems")} hint={t("plan.weeklyMinItemsHint")}>
            <input type="number" min={1} max={10} className={inputCls} value={plan.weeklyMinItems} onChange={(e) => setPlan({ ...plan, weeklyMinItems: Number(e.target.value) })} />
          </Field>
        </div>
        {/**
         * Country priority — the second half of the posting order.
         *
         * Nearest deadlines always go first. Once nothing is imminent, this
         * list decides what "most useful for our readers" means. It is a
         * preference, not a statistic: nothing here claims how many students
         * go anywhere, and the operator can reorder it freely.
         */}
        <div className="mt-3">
          <Field label={t("plan.priorityCountries")} hint={t("plan.priorityCountriesHint")}>
            <textarea
              className={`${inputCls} min-h-20 font-mono text-sm`}
              rows={4}
              value={plan.priorityCountries.join("\n")}
              onChange={(e) =>
                setPlan({
                  ...plan,
                  priorityCountries: e.target.value
                    .split(/[,\n]/)
                    .map((v) => v.trim())
                    .filter(Boolean),
                })
              }
            />
          </Field>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            { key: "quietDayEnabled" as const, label: t("plan.quietDay") },
            { key: "weeklyPin" as const, label: t("plan.weeklyPin") },
            { key: "digestEnabled" as const, label: t("plan.digest") },
          ].map((toggle) => (
            <label key={toggle.key} className="flex items-center gap-2 rounded-surface border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={Boolean(plan[toggle.key])} onChange={(e) => setPlan({ ...plan, [toggle.key]: e.target.checked })} />
              {toggle.label}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="unstyled" className={btnPrimary} onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => void runPreview()} disabled={loadingPreview}>
            {loadingPreview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BarChart3 className="h-3.5 w-3.5" />} {t("plan.preview14")}
          </Button>
        </div>
      </div>

      {preview && (
        <div className={card}>
          <h3 className="mb-2 text-sm font-bold text-slate-900 dark:text-white">{t("plan.previewTitle")}</h3>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {Object.entries(preview.counts).map(([kind, count]) => (
              <span key={kind} className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>
                {t.has(`display.${kind}`) ? t(`display.${kind}`) : kind} · {count}
              </span>
            ))}
          </div>
          <div className="space-y-2">
            {preview.days.map((day) => (
              <details key={day.planDate} className="rounded-surface border border-slate-200 p-2 text-xs dark:border-slate-700">
                <summary className="cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                  {day.planDate} · {day.quiet ? t("plan.quietDayShort") : `${day.items.length} ${t("plan.posts")}`}
                </summary>
                {day.items.map((item) => (
                  <div key={`${day.planDate}-${item.slot}`} className="mt-2 rounded-control bg-slate-50 p-2 dark:bg-slate-800/60">
                    <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                      {item.sendAt} · {t.has(`display.${item.kind}`) ? t(`display.${item.kind}`) : item.kind} · {t.has(`display.${item.lane}`) ? t(`display.${item.lane}`) : item.lane}
                      {item.skipped ? ` · ${t("plan.skipped")}: ${item.skipped}` : ""}
                    </div>
                    <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                      {item.parts.join("\n\n———\n\n")}
                    </pre>
                  </div>
                ))}
              </details>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Linklar                                                            */
/* ------------------------------------------------------------------ */

function LinkRows({ rows, onChange, label }: { rows: LinkItem[]; onChange: (rows: LinkItem[]) => void; label: string }) {
  const t = useTranslations("adminChannel");
  return (
    <div className="space-y-2">
      <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</div>
      {rows.map((row, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2">
          <input
            className={`${inputCls} max-w-[10rem]`}
            value={row.label}
            placeholder={t("links.labelPlaceholder")}
            onChange={(e) => onChange(rows.map((r, i) => (i === index ? { ...r, label: e.target.value } : r)))}
          />
          <input
            className={`${inputCls} flex-1`}
            value={row.url}
            placeholder="https://t.me/…"
            onChange={(e) => onChange(rows.map((r, i) => (i === index ? { ...r, url: e.target.value } : r)))}
          />
          <Button variant="unstyled" className={btnGhost} onClick={() => onChange(rows.filter((_, i) => i !== index))} aria-label={t("links.remove")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button variant="unstyled" className={btnGhost} onClick={() => onChange([...rows, { label: "", url: "" }])}>
        <Plus className="h-3.5 w-3.5" /> {t("links.add")}
      </Button>
    </div>
  );
}

function LinksTab({ settings, showToast, reload }: { settings: Settings; showToast: ShowToast; reload: Reload }) {
  const t = useTranslations("adminChannel");
  const [footerMain, setFooterMain] = useState<LinkItem[]>(settings.footerMain);
  const [footerSocial, setFooterSocial] = useState<LinkItem[]>(settings.footerSocial);
  const [tags, setTags] = useState(settings.hashtags);
  const [previews, setPreviews] = useState(settings.linkPreview);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    setFooterMain(settings.footerMain);
    setFooterSocial(settings.footerSocial);
    setTags(settings.hashtags);
    setPreviews(settings.linkPreview);
  }, [settings]);

  const save = async (key: string, value: unknown) => {
    setSaving(true);
    try {
      await api("/api/admin/channel", { method: "PUT", body: JSON.stringify({ key, value }) });
      showToast(t("saved"));
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const kindKeys = useMemo(() => Object.keys(tags.kinds), [tags.kinds]);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className={`${card} space-y-4`}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Link2 className="h-4 w-4 text-indigo-500" /> {t("links.footerTitle")}
        </h3>
        <LinkRows rows={footerMain} onChange={setFooterMain} label={t("links.footerMain")} />
        <p className="text-sm text-slate-500">{t("links.footerMainHint")}</p>
        <LinkRows rows={footerSocial} onChange={setFooterSocial} label={t("links.footerSocial")} />
        <p className="text-sm text-slate-500">{t("links.footerSocialHint")}</p>
        <Button variant="unstyled" className={btnPrimary} onClick={() => void save("footer_main", footerMain)} disabled={saving}>
          <Save className="h-3.5 w-3.5" /> {t("save")}
        </Button>
        <Button variant="unstyled" className={btnGhost} onClick={() => void save("footer_social", footerSocial)} disabled={saving}>
          <Save className="h-3.5 w-3.5" /> {t("links.saveSocial")}
        </Button>
      </div>

      <div className={`${card} space-y-3`}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Wand2 className="h-4 w-4 text-indigo-500" /> {t("links.tagsTitle")}
        </h3>
        <Field label={t("links.weeklyTags")} hint={t("links.tagsHint")}>
          <input
            className={inputCls}
            value={tags.weekly.join(" ")}
            onChange={(e) => setTags({ ...tags, weekly: e.target.value.split(/[\s,]+/).filter(Boolean) })}
          />
        </Field>
        {kindKeys.map((kind) => (
          <Field key={kind} label={t.has(`display.${kind}`) ? t(`display.${kind}`) : kind}>
            <input
              className={inputCls}
              value={(tags.kinds[kind] ?? []).join(" ")}
              onChange={(e) => setTags({ ...tags, kinds: { ...tags.kinds, [kind]: e.target.value.split(/[\s,]+/).filter(Boolean) } })}
            />
          </Field>
        ))}
        <div className="grid grid-cols-3 gap-2">
          {(["bachelor", "master", "phd"] as const).map((level) => (
            <Field key={level} label={t(`links.level.${level}`)}>
              <input
                className={inputCls}
                value={tags.levels[level] ?? ""}
                onChange={(e) => setTags({ ...tags, levels: { ...tags.levels, [level]: e.target.value } })}
              />
            </Field>
          ))}
        </div>
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">{t("links.previews")}</div>
          {kindKeys.map((kind) => (
            <label key={kind} className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={previews[kind] === true}
                onChange={(e) => setPreviews({ ...previews, [kind]: e.target.checked })}
              />
              {t.has(`display.${kind}`) ? t(`display.${kind}`) : kind}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="unstyled" className={btnPrimary} onClick={() => void save("hashtags", tags)} disabled={saving}>
            <Save className="h-3.5 w-3.5" /> {t("links.saveTags")}
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => void save("link_preview", previews)} disabled={saving}>
            <Save className="h-3.5 w-3.5" /> {t("links.savePreviews")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Kontent                                                            */
/* ------------------------------------------------------------------ */

function ContentTab({ showToast }: { showToast: ShowToast }) {
  const t = useTranslations("adminChannel");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ContentRow[] | null>(null);
  const [selected, setSelected] = useState<ContentDetail | null>(null);
  const [form, setForm] = useState({
    taglineUz: "",
    fundingTypeUz: "",
    languageReqUz: "",
    eligibilityUz: "",
    benefitsUz: "",
    aboutUz: "",
    extraHashtags: "",
  });
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = useCallback(async () => {
    setBusy(true);
    try {
      const res = await api<{ rows: ContentRow[] }>(`/api/admin/channel/content?q=${encodeURIComponent(query)}`);
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    } finally {
      setBusy(false);
    }
  }, [query, showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void search();
  }, [search]);

  const open = async (id: number) => {
    setBusy(true);
    setPreview(null);
    try {
      const res = await api<{ item: ContentDetail }>(`/api/admin/channel/content?id=${id}`);
      setSelected(res.item);
      setForm({
        taglineUz: res.item.content.taglineUz ?? "",
        fundingTypeUz: res.item.content.fundingTypeUz ?? "",
        languageReqUz: res.item.content.languageReqUz ?? "",
        eligibilityUz: res.item.content.eligibilityUz.join("\n"),
        benefitsUz: res.item.content.benefitsUz.join("\n"),
        aboutUz: res.item.content.aboutUz ?? "",
        extraHashtags: res.item.content.extraHashtags.join(" "),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await api<{ preview: string | null }>("/api/admin/channel/content", {
        method: "PUT",
        body: JSON.stringify({
          id: selected.scholarship.id,
          ...form,
          eligibilityUz: form.eligibilityUz.split("\n").map((s) => s.trim()).filter(Boolean),
          benefitsUz: form.benefitsUz.split("\n").map((s) => s.trim()).filter(Boolean),
          extraHashtags: form.extraHashtags.split(/[\s,]+/).filter(Boolean),
        }),
      });
      setPreview(res.preview);
      showToast(t("saved"));
      await search();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <div className={`${card} space-y-2`}>
        <div className="flex gap-2">
          <input className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("content.search")} />
          <Button variant="unstyled" className={btnGhost} onClick={() => void search()} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          </Button>
        </div>
        <div className="max-h-[32rem] space-y-1 overflow-auto">
          {rows === null && <LoadingBlock label={t("loading")} />}
          {rows?.length === 0 && <EmptyState icon={ClipboardList} title={t("content.empty")} />}
          {rows?.map((row) => (
            <Button variant="unstyled"
              key={row.id}
              onClick={() => void open(row.id)}
              className={`w-full rounded-surface border px-3 py-2 text-left text-xs transition ${
                selected?.scholarship.id === row.id
                  ? "border-indigo-300 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/10"
                  : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-800 dark:text-slate-100">{row.title}</span>
                <span
                  className={`${chip} ${
                    row.rich
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : row.filled > 0
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                  }`}
                >
                  {row.filled}/{row.total}
                </span>
              </div>
              <div className="truncate text-xs text-slate-500">
                {row.provider} · {row.country ?? "—"} · {row.deadlineDate ?? "—"}
              </div>
            </Button>
          ))}
        </div>
      </div>

      <div className={`${card} space-y-3`}>
        {!selected ? (
          <EmptyState icon={ClipboardList} title={t("content.pick")} />
        ) : (
          <>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{selected.scholarship.title}</h3>
              <p className="text-sm text-slate-500">
                {selected.scholarship.provider} · {selected.scholarship.country ?? "—"} · {selected.scholarship.verificationStatus}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {t("content.missing")}: {selected.report.missing.length ? selected.report.missing.join(", ") : t("content.nothing")}
              </p>
            </div>
            <p className="rounded-surface bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              {t("content.manualNote")}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("content.tagline")} hint={t("content.taglineHint")}>
                <input className={inputCls} value={form.taglineUz} onChange={(e) => setForm({ ...form, taglineUz: e.target.value })} />
              </Field>
              <Field label={t("content.funding")}>
                <input className={inputCls} value={form.fundingTypeUz} onChange={(e) => setForm({ ...form, fundingTypeUz: e.target.value })} />
              </Field>
              <Field label={t("content.language")}>
                <input className={inputCls} value={form.languageReqUz} onChange={(e) => setForm({ ...form, languageReqUz: e.target.value })} />
              </Field>
              <Field label={t("content.hashtags")} hint={t("content.hashtagsHint")}>
                <input className={inputCls} value={form.extraHashtags} onChange={(e) => setForm({ ...form, extraHashtags: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("content.eligibility")} hint={t("content.bulletsHint")}>
                <textarea rows={4} className={inputCls} value={form.eligibilityUz} onChange={(e) => setForm({ ...form, eligibilityUz: e.target.value })} />
              </Field>
              <Field label={t("content.benefits")} hint={t("content.bulletsHint")}>
                <textarea rows={4} className={inputCls} value={form.benefitsUz} onChange={(e) => setForm({ ...form, benefitsUz: e.target.value })} />
              </Field>
            </div>
            <Field label={t("content.about")} hint={t("content.aboutHint")}>
              <textarea rows={4} className={inputCls} value={form.aboutUz} onChange={(e) => setForm({ ...form, aboutUz: e.target.value })} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button variant="unstyled" className={btnPrimary} onClick={() => void save()} disabled={busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
              </Button>
            </div>
            <div>
              <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{t("content.preview")}</div>
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-surface bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                {preview ?? t("content.previewHint")}
              </pre>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Davlatlar                                                          */
/* ------------------------------------------------------------------ */

function CountriesTab({ showToast }: { showToast: ShowToast }) {
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<CountryRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ key: "", iso2: "", flag: "", nameUz: "", nameUzLoc: "", hashtag: "", aliases: "" });

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await api<{ rows: CountryRow[] }>("/api/admin/channel/countries");
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    } finally {
      setBusy(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load();
  }, [load]);

  const save = async (row: Partial<CountryRow> & { key: string }) => {
    const aliasesInput = row.aliases as unknown;
    const aliases = Array.isArray(aliasesInput)
      ? aliasesInput.map((value) => String(value).trim()).filter(Boolean)
      : String(aliasesInput ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean);
    try {
      const res = await api<{ rows: CountryRow[] }>("/api/admin/channel/countries", {
        method: "POST",
        body: JSON.stringify({
          key: row.key,
          iso2: row.iso2 ?? "",
          flag: row.flag ?? "",
          nameUz: row.nameUz ?? "",
          nameUzLoc: row.nameUzLoc ?? "",
          hashtag: row.hashtag ?? "",
          aliases,
        }),
      });
      setRows(res.rows);
      showToast(t("saved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    }
  };

  const remove = async (key: string) => {
    try {
      const res = await api<{ rows: CountryRow[] }>(`/api/admin/channel/countries?key=${encodeURIComponent(key)}`, { method: "DELETE" });
      setRows(res.rows);
      showToast(t("deleted"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("deleteFailed"));
    }
  };

  if (!rows) return <LoadingBlock label={t("loading")} />;

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Plus className="h-4 w-4 text-indigo-500" /> {t("countries.add")}
        </h3>
        <div className="grid gap-2 sm:grid-cols-7">
          <input className={inputCls} placeholder={t("countries.key")} value={draft.key} onChange={(e) => setDraft({ ...draft, key: e.target.value })} />
          <input className={inputCls} placeholder="DE" value={draft.iso2} onChange={(e) => setDraft({ ...draft, iso2: e.target.value })} />
          <input className={inputCls} placeholder="🇩🇪" value={draft.flag} onChange={(e) => setDraft({ ...draft, flag: e.target.value })} />
          <input className={inputCls} placeholder={t("countries.name")} value={draft.nameUz} onChange={(e) => setDraft({ ...draft, nameUz: e.target.value })} />
          <input className={inputCls} placeholder={t("countries.locative")} value={draft.nameUzLoc} onChange={(e) => setDraft({ ...draft, nameUzLoc: e.target.value })} />
          <input className={inputCls} placeholder={t("countries.hashtag")} value={draft.hashtag} onChange={(e) => setDraft({ ...draft, hashtag: e.target.value })} />
          <Button variant="unstyled"
            className={btnPrimary}
            onClick={() => void save({ ...draft, aliases: draft.aliases.split(",").map((s) => s.trim()).filter(Boolean) }).then(() => setDraft({ key: "", iso2: "", flag: "", nameUz: "", nameUzLoc: "", hashtag: "", aliases: "" }))}
            disabled={busy || !draft.key || !draft.nameUz}
          >
            <Save className="h-3.5 w-3.5" /> {t("save")}
          </Button>
        </div>
      </div>

      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-left text-xs">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-2 py-2">{t("countries.key")}</th>
              <th className="px-2 py-2">{t("countries.name")}</th>
              <th className="px-2 py-2">{t("countries.locative")}</th>
              <th className="px-2 py-2">{t("countries.hashtag")}</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <CountryRowEditor key={row.key} row={row} onSave={save} onDelete={remove} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CountryRowEditor({
  row,
  onSave,
  onDelete,
}: {
  row: CountryRow;
  onSave: (row: Partial<CountryRow> & { key: string }) => Promise<void>;
  onDelete: (key: string) => Promise<void>;
}) {
  const t = useTranslations("adminChannel");
  const [draft, setDraft] = useState({ ...row, aliases: row.aliases.join(", ") });
  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <td className="px-2 py-1 font-mono text-xs text-slate-500">{row.key}</td>
      <td className="px-2 py-1">
        <div className="flex items-center gap-1">
          <input className={`${inputCls} max-w-[3.5rem]`} value={draft.flag} onChange={(e) => setDraft({ ...draft, flag: e.target.value })} />
          <input className={inputCls} value={draft.nameUz} onChange={(e) => setDraft({ ...draft, nameUz: e.target.value })} />
        </div>
      </td>
      <td className="px-2 py-1">
        <input className={inputCls} value={draft.nameUzLoc} onChange={(e) => setDraft({ ...draft, nameUzLoc: e.target.value })} />
      </td>
      <td className="px-2 py-1">
        <input className={inputCls} value={draft.hashtag} onChange={(e) => setDraft({ ...draft, hashtag: e.target.value })} />
      </td>
      <td className="px-2 py-1">
        <div className="flex gap-1">
          <Button variant="unstyled" className={btnGhost} onClick={() => void onSave({ ...draft, aliases: draft.aliases.split(",").map((s) => s.trim()).filter(Boolean) })}>
            <Save className="h-3.5 w-3.5" />
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => void onDelete(row.key)} aria-label={t("delete")}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </td>
    </tr>
  );
}

/* ------------------------------------------------------------------ */
/* Qisqa havolalar                                                    */
/* ------------------------------------------------------------------ */

function ShortLinksTab({ showToast }: { showToast: ShowToast }) {
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<ShortLinkRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ code: "", url: "", kind: "custom", note: "", scholarshipId: "" });

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await api<{ rows: ShortLinkRow[] }>("/api/admin/channel/links");
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    } finally {
      setBusy(false);
    }
  }, [showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load();
  }, [load]);

  const create = async () => {
    try {
      const res = await api<{ rows: ShortLinkRow[] }>("/api/admin/channel/links", {
        method: "POST",
        body: JSON.stringify({
          code: draft.code,
          url: draft.url,
          kind: draft.kind,
          note: draft.note,
          enabled: true,
          scholarshipId: draft.scholarshipId ? Number(draft.scholarshipId) : 0,
        }),
      });
      setRows(res.rows);
      setDraft({ code: "", url: "", kind: "custom", note: "", scholarshipId: "" });
      showToast(t("saved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    }
  };

  const remove = async (code: string) => {
    try {
      const res = await api<{ rows: ShortLinkRow[] }>(`/api/admin/channel/links?code=${encodeURIComponent(code)}`, { method: "DELETE" });
      setRows(res.rows);
      showToast(t("deleted"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("deleteFailed"));
    }
  };

  if (!rows) return <LoadingBlock label={t("loading")} />;

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Plus className="h-4 w-4 text-indigo-500" /> {t("short.add")}
        </h3>
        <div className="grid gap-2 sm:grid-cols-6">
          <input className={inputCls} placeholder={t("short.code")} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />
          <input className={`${inputCls} sm:col-span-2`} placeholder="https://…" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
          <select className={inputCls} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
            <option value="custom">{t("display.custom")}</option>
            <option value="site">{t("display.site")}</option>
            <option value="official">{t("display.official")}</option>
          </select>
          <input className={inputCls} placeholder={t("short.note")} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          <Button variant="unstyled" className={btnPrimary} onClick={() => void create()} disabled={busy || !draft.code || !draft.url}>
            <Save className="h-3.5 w-3.5" /> {t("save")}
          </Button>
        </div>
        <p className="mt-2 text-sm text-slate-500">{t("short.hint")}</p>
      </div>

      <div className={`${card} overflow-x-auto`}>
        <div className="mb-2 flex justify-end">
          <a className={btnGhost} href="/api/admin/channel/links?format=csv">
            {t("short.csv")}
          </a>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-2 py-2">{t("short.code")}</th>
              <th className="px-2 py-2">URL</th>
              <th className="px-2 py-2">7d</th>
              <th className="px-2 py-2">30d</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.code} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-2 py-1 font-mono text-xs">{row.code}</td>
                <td className="max-w-[22rem] truncate px-2 py-1">
                  <a href={row.url} target="_blank" rel="noreferrer noopener" className="text-indigo-600 hover:underline dark:text-indigo-400">
                    {row.url}
                  </a>
                  {row.note ? <span className="ml-2 text-slate-500">· {row.note}</span> : null}
                </td>
                <td className="px-2 py-1 font-semibold">{row.clicks7}</td>
                <td className="px-2 py-1 font-semibold">{row.clicks30}</td>
                <td className="px-2 py-1">
                  <Button variant="unstyled" className={btnGhost} onClick={() => void remove(row.code)} aria-label={t("delete")}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <EmptyState icon={Link2} title={t("short.empty")} />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Navbat                                                             */
/* ------------------------------------------------------------------ */

function QueueTab({ rows, showToast, reload }: { rows: QueueRow[]; showToast: ShowToast; reload: Reload }) {
  const t = useTranslations("adminChannel");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [time, setTime] = useState("");

  const run = async (id: number, action: string, extra: Record<string, unknown> = {}) => {
    setBusyId(id);
    try {
      await api("/api/admin/channel/queue", { method: "POST", body: JSON.stringify({ action, id, ...extra }) });
      showToast(t("done"));
      await reload();
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusyId(null);
    }
  };

  if (!rows.length)
    return (
      <EmptyState
        icon={CalendarClock}
        title={t("queue.empty")}
        action={
          <Button variant="unstyled"
            className={btnPrimary}
            onClick={() => void api("/api/admin/channel", { method: "POST", body: JSON.stringify({ action: "plan" }) }).then(() => reload())}
          >
            <CalendarClock className="h-3.5 w-3.5" /> {t("queue.build")}
          </Button>
        }
      />
    );

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.id} className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-slate-900 dark:text-white">{row.sendAt}</span>
              <span className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>{t.has(`display.${row.kind}`) ? t(`display.${row.kind}`) : row.kind}</span>
              <span className={`${chip} bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300`}>{t.has(`display.${row.lane}`) ? t(`display.${row.lane}`) : row.lane}</span>
              <span
                className={`${chip} ${
                  row.status === "sent"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : row.status === "skipped"
                      ? "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                }`}
              >
                {t.has(`display.${row.status}`) ? t(`display.${row.status}`) : row.status}
              </span>
              {row.scholarshipId ? <span className="text-slate-500">#{row.scholarshipId}</span> : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button variant="unstyled" className={btnGhost} onClick={() => void run(row.id, "test")} disabled={busyId === row.id}>
                <Wand2 className="h-3.5 w-3.5" /> {t("queue.test")}
              </Button>
              <Button variant="unstyled" className={btnGhost} onClick={() => void run(row.id, "post_now")} disabled={busyId === row.id}>
                <Play className="h-3.5 w-3.5" /> {t("queue.postNow")}
              </Button>
              <Button variant="unstyled" className={btnGhost} onClick={() => void run(row.id, "pin", { pinned: true })} disabled={busyId === row.id}>
                {t("queue.pin")}
              </Button>
              <Button variant="unstyled"
                className={btnGhost}
                onClick={() => {
                  setEditing(row.id);
                  setText(row.parts.join("\n\n"));
                  setTime(row.sendAt);
                }}
              >
                {t("queue.edit")}
              </Button>
              <Button variant="unstyled" className={btnGhost} onClick={() => void run(row.id, "skip", { reason: t("queue.skippedByAdmin") })} disabled={busyId === row.id}>
                {t("queue.skip")}
              </Button>
            </div>
          </div>

          {row.skipReason ? <p className="mt-1 text-sm text-slate-500">{row.skipReason}</p> : null}

          {editing === row.id ? (
            <div className="mt-2 space-y-2">
              <textarea rows={6} className={inputCls} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex flex-wrap items-center gap-2">
                <input type="time" className={`${inputCls} max-w-[8rem]`} value={time} onChange={(e) => setTime(e.target.value)} />
                <Button variant="unstyled" className={btnPrimary} onClick={() => void run(row.id, "override", { text }).then(() => setEditing(null))}>
                  {t("queue.saveText")}
                </Button>
                <Button variant="unstyled" className={btnGhost} onClick={() => void run(row.id, "postpone", { sendAt: time })}>
                  {t("queue.postpone")}
                </Button>
                <Button variant="unstyled" className={btnGhost} onClick={() => setEditing(null)}>
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : (
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-surface bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
              {row.parts.length ? row.parts.join("\n\n———\n\n") : t("queue.notRendered")}
            </pre>
          )}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Jurnal                                                             */
/* ------------------------------------------------------------------ */

function AuditTab() {
  const locale = useLocale();
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ rows: AuditRow[] }>("/api/admin/channel/audit")
      .then((res) => setRows(res.rows))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : t("loadFailed")));
  }, [t]);

  if (error) return <ErrorNote message={error} />;
  if (!rows) return <LoadingBlock label={t("loading")} />;
  if (!rows.length) return <EmptyState icon={ShieldCheck} title={t("audit.empty")} />;

  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-left text-xs">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-2 py-2">{t("audit.when")}</th>
            <th className="px-2 py-2">{t("audit.actor")}</th>
            <th className="px-2 py-2">{t("audit.action")}</th>
            <th className="px-2 py-2">{t("audit.entity")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-slate-100 dark:border-slate-800">
              <td className="px-2 py-1 text-slate-500">{displayDate(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(row.createdAt))}</td>
              <td className="px-2 py-1">{row.actorProfileId ?? "—"}</td>
              <td className="px-2 py-1 font-semibold">{row.action}</td>
              <td className="px-2 py-1 text-slate-500">
                {row.entity}
                {row.entityId ? ` #${row.entityId}` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* So'rovnomalar                                                       */
/* ------------------------------------------------------------------ */

interface PollOptionRow {
  key: string;
  text: string;
  voters: number;
  share: number;
}

interface PollRow {
  id: number;
  pollId: string | null;
  pollType: string;
  pollKey: string;
  topic: string | null;
  question: string;
  status: string;
  openedAt: string;
  closedAt: string | null;
  totalVoters: number;
  options: PollOptionRow[];
  deckKnown: boolean;
}

function PollsTab({ showToast }: { showToast: ShowToast }) {
  const locale = useLocale();
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<PollRow[] | null>(null);
  const [closing, setClosing] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await api<{ rows: PollRow[] }>("/api/admin/channel/polls");
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    }
  }, [showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load();
  }, [load]);

  const close = async (id: number) => {
    setClosing(id);
    try {
      const res = await api<{ rows: PollRow[]; reason: string | null }>("/api/admin/channel/polls", {
        method: "POST",
        body: JSON.stringify({ action: "close", id }),
      });
      setRows(res.rows);
      showToast(res.reason ? `${t("done")} · ${res.reason}` : t("done"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setClosing(null);
    }
  };

  if (!rows) return <LoadingBlock label={t("loading")} />;
  if (!rows.length) {
    return <EmptyState icon={BarChart3} title={t("polls.empty")} body={t("polls.emptyHint")} />;
  }

  return (
    <div className="space-y-3">
      <div className={card}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <BarChart3 className="h-4 w-4 text-indigo-500" /> {t("polls.title")}
        </h3>
        <p className="mt-1 text-sm text-slate-500">{t("polls.hint")}</p>
      </div>
      {rows.map((row) => (
        <div key={row.id} className={card}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white">{row.question}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                <span className={`${chip} bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300`}>{row.pollType}</span>
                <span>{row.topic ?? "—"}</span>
                <span>·</span>
                <span>{displayDate(locale).format(new Date(row.openedAt))}</span>
                {!row.deckKnown && (
                  <span className={`${chip} bg-amber-100 text-amber-700`}>
                    <AlertTriangle className="h-3 w-3" /> {t("polls.deckUnknown")}
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`${chip} ${
                  row.status === "open" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 dark:bg-slate-800"
                }`}
              >
                {t.has(`display.${row.status}`) ? t(`display.${row.status}`) : row.status}
              </span>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {row.totalVoters} {t("polls.votes")}
              </span>
              {row.status === "open" && (
                <Button variant="unstyled" className={btnGhost} disabled={closing === row.id} onClick={() => void close(row.id)}>
                  {closing === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
                  {t("polls.close")}
                </Button>
              )}
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            {row.options.length === 0 && <p className="text-sm text-slate-500">{t("polls.noVotes")}</p>}
            {row.options.map((option) => (
              <div key={option.key} className="flex items-center gap-2 text-xs">
                <span className="w-40 shrink-0 truncate text-slate-600 dark:text-slate-300">{option.text}</span>
                <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <ProgressFill value={Math.round(option.share * 100)} className="h-full rounded-full bg-indigo-500" />
                </div>
                <span className="w-16 shrink-0 text-right font-mono text-xs text-slate-500">
                  {option.voters} · {Math.round(option.share * 100)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Qiziqish og'irliklari                                               */
/* ------------------------------------------------------------------ */

interface PrefRow {
  topic: string;
  family: string;
  weight: number;
  samples: number;
  updatedAt: string;
}

function PrefsTab({ showToast }: { showToast: ShowToast }) {
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<PrefRow[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ rows: PrefRow[] }>("/api/admin/channel/prefs");
      setRows(res.rows);
      setDraft(Object.fromEntries(res.rows.map((row) => [row.topic, String(row.weight)])));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    }
  }, [showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load();
  }, [load]);

  const save = async (topic: string) => {
    setBusy(true);
    try {
      const res = await api<{ rows: PrefRow[] }>("/api/admin/channel/prefs", {
        method: "POST",
        body: JSON.stringify({ topic, weight: Number(draft[topic]) }),
      });
      setRows(res.rows);
      setDraft(Object.fromEntries(res.rows.map((row) => [row.topic, String(row.weight)])));
      showToast(t("saved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setBusy(true);
    try {
      const res = await api<{ rows: PrefRow[]; count: number }>("/api/admin/channel/prefs", {
        method: "POST",
        body: JSON.stringify({ action: "reset" }),
      });
      setRows(res.rows);
      setDraft(Object.fromEntries(res.rows.map((row) => [row.topic, String(row.weight)])));
      showToast(`${t("done")} · ${res.count}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (!rows) return <LoadingBlock label={t("loading")} />;

  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Settings2 className="h-4 w-4 text-indigo-500" /> {t("prefs.title")}
            </h3>
            <p className="mt-1 text-sm text-slate-500">{t("prefs.hint")}</p>
          </div>
          <Button variant="unstyled" className={btnGhost} onClick={() => void reset()} disabled={busy || !rows.length}>
            <RefreshCw className="h-3.5 w-3.5" /> {t("prefs.reset")}
          </Button>
        </div>
      </div>

      {!rows.length ? (
        <EmptyState icon={Settings2} title={t("prefs.empty")} body={t("prefs.emptyHint")} />
      ) : (
        <div className={`${card} overflow-x-auto`}>
          <table className="w-full text-left text-xs">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2">{t("prefs.topic")}</th>
                <th className="px-2 py-2">{t("prefs.weight")}</th>
                <th className="px-2 py-2">{t("prefs.samples")}</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.topic} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1 font-mono text-xs text-slate-600 dark:text-slate-300">{row.topic}</td>
                  <td className="px-2 py-1">
                    <input
                      className={`${inputCls} max-w-[6rem]`}
                      inputMode="decimal"
                      value={draft[row.topic] ?? String(row.weight)}
                      onChange={(e) => setDraft({ ...draft, [row.topic]: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-1 text-slate-500">{row.samples}</td>
                  <td className="px-2 py-1">
                    <Button variant="unstyled" className={btnGhost} disabled={busy} onClick={() => void save(row.topic)}>
                      <Save className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hikoyalar                                                           */
/* ------------------------------------------------------------------ */

interface StoryRow {
  id: number;
  title: string;
  body: string;
  authorLabel: string | null;
  sourceUrl: string | null;
  approved: boolean;
  createdAt: string;
}

const emptyStory = { id: 0, title: "", body: "", authorLabel: "", sourceUrl: "", approved: false };

function StoriesTab({ showToast }: { showToast: ShowToast }) {
  const locale = useLocale();
  const t = useTranslations("adminChannel");
  const [rows, setRows] = useState<StoryRow[] | null>(null);
  const [draft, setDraft] = useState({ ...emptyStory });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ rows: StoryRow[] }>("/api/admin/channel/stories");
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("loadFailed"));
    }
  }, [showToast, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount / prop-sync, same pattern as the other admin managers
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      const res = await api<{ rows: StoryRow[] }>("/api/admin/channel/stories", {
        method: "POST",
        body: JSON.stringify({ action: "save", ...draft, id: draft.id || undefined }),
      });
      setRows(res.rows);
      setDraft({ ...emptyStory });
      showToast(t("saved"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (row: StoryRow) => {
    try {
      const res = await api<{ rows: StoryRow[] }>("/api/admin/channel/stories", {
        method: "POST",
        body: JSON.stringify({ action: row.approved ? "unapprove" : "approve", id: row.id }),
      });
      setRows(res.rows);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    }
  };

  const remove = async (id: number) => {
    try {
      const res = await api<{ rows: StoryRow[] }>(`/api/admin/channel/stories?id=${id}`, { method: "DELETE" });
      setRows(res.rows);
      showToast(t("deleted"));
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("deleteFailed"));
    }
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <ClipboardList className="h-4 w-4 text-indigo-500" /> {draft.id ? t("stories.edit") : t("stories.add")}
        </h3>
        <p className="mt-1 text-sm text-slate-500">{t("stories.hint")}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Field label={t("stories.storyTitle")}>
            <input className={inputCls} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </Field>
          <Field label={t("stories.author")}>
            <input
              className={inputCls}
              value={draft.authorLabel}
              onChange={(e) => setDraft({ ...draft, authorLabel: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t("stories.body")}>
              <textarea
                className={`${inputCls} min-h-[7rem]`}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t("stories.source")}>
            <input
              className={inputCls}
              value={draft.sourceUrl}
              onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value })}
            />
          </Field>
          <label className="flex items-end gap-2 pb-2 text-sm text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={draft.approved}
              onChange={(e) => setDraft({ ...draft, approved: e.target.checked })}
            />
            {t("stories.approved")}
          </label>
        </div>
        <div className="mt-3 flex gap-2">
          <Button variant="unstyled" className={btnPrimary} onClick={() => void save()} disabled={busy || !draft.title.trim() || !draft.body.trim()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
          </Button>
          {draft.id > 0 && (
            <Button variant="unstyled" className={btnGhost} onClick={() => setDraft({ ...emptyStory })}>
              {t("cancel")}
            </Button>
          )}
        </div>
      </div>

      {!rows ? (
        <LoadingBlock label={t("loading")} />
      ) : !rows.length ? (
        <EmptyState icon={ClipboardList} title={t("stories.empty")} body={t("stories.emptyHint")} />
      ) : (
        <div className={`${card} space-y-2`}>
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 last:pb-0 dark:border-slate-800"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{row.title}</p>
                <p className="line-clamp-2 text-sm text-slate-500">{row.body}</p>
                <p className="mt-0.5 text-sm text-slate-500">
                  {row.authorLabel ?? "—"} · {displayDate(locale).format(new Date(row.createdAt))}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <span
                  className={`${chip} ${row.approved ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}
                >
                  {row.approved ? t("stories.approved") : t("stories.pending")}
                </span>
                <Button variant="unstyled" className={btnGhost} onClick={() => void toggle(row)}>
                  {row.approved ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  {row.approved ? t("stories.unapprove") : t("stories.approve")}
                </Button>
                <Button variant="unstyled"
                  className={btnGhost}
                  onClick={() =>
                    setDraft({
                      id: row.id,
                      title: row.title,
                      body: row.body,
                      authorLabel: row.authorLabel ?? "",
                      sourceUrl: row.sourceUrl ?? "",
                      approved: row.approved,
                    })
                  }
                >
                  <Play className="h-3.5 w-3.5" />
                </Button>
                <Button variant="unstyled" className={btnGhost} onClick={() => void remove(row.id)} aria-label={t("delete")}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface LexiconRow {
  key: string;
  en: string;
  uz: string;
  ru: string | null;
  source: string;
}

interface LexiconPayload {
  meta: { bundled: number; version: string; installed: string | null; pages: number; source: string };
  rows: LexiconRow[];
  total: number;
  edited: number;
  query: string;
}

/**
 * Admin → Kanal → Lug'at.
 *
 * The channel speaks Uzbek, and the English database text it reads
 * (`requirements`, `english_requirements`, …) is turned into Uzbek with the
 * academic dictionary. This tab is how the operator owns that dictionary:
 * search a headword, correct its gloss, and the correction is what the next
 * post says — no deploy, no code change. `source = admin` rows override the
 * bundled list; "Asl holatiga qaytarish" removes the override.
 */
function LexiconTab({ showToast }: { showToast: ShowToast }) {
  const t = useTranslations("adminChannel");
  const [data, setData] = useState<LexiconPayload | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ key: string; en: string; uz: string; ru: string } | null>(null);

  const load = useCallback(
    async (q: string) => {
      try {
        const res = await api<LexiconPayload>(`/api/admin/channel/lexicon${q ? `?q=${encodeURIComponent(q)}` : ""}`);
        setData(res);
      } catch (err) {
        showToast(err instanceof Error ? err.message : t("loadFailed"));
      }
    },
    [showToast, t]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load-on-mount, same pattern as the other admin managers
    void load("");
  }, [load]);

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await api("/api/admin/channel/lexicon", {
        method: "POST",
        body: JSON.stringify({ action: "save", key: draft.key, en: draft.en, uz: draft.uz, ru: draft.ru }),
      });
      showToast(t("saved"));
      setDraft(null);
      await load(query);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const reset = async (key: string) => {
    try {
      await api("/api/admin/channel/lexicon", { method: "POST", body: JSON.stringify({ action: "reset", key }) });
      showToast(t("lexicon.resetDone"));
      await load(query);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    }
  };

  const install = async () => {
    setBusy(true);
    try {
      const res = await api<{ result: { installed: boolean; size: number } }>("/api/admin/channel/lexicon", {
        method: "POST",
        body: JSON.stringify({ action: "install" }),
      });
      showToast(res.result.installed ? t("lexicon.installed", { count: res.result.size }) : t("lexicon.alreadyCurrent"));
      await load(query);
    } catch (err) {
      showToast(err instanceof Error ? err.message : t("actionFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <BookOpen className="h-4 w-4 text-indigo-500" /> {t("lexicon.title")}
        </h3>
        <p className="mt-1 text-sm text-slate-500">{t("lexicon.hint")}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <StatCard label={t("lexicon.bundled")} value={data ? String(data.meta.bundled) : "—"} />
          <StatCard label={t("lexicon.inDatabase")} value={data ? String(data.total) : "—"} />
          <StatCard label={t("lexicon.edited")} value={data ? String(data.edited) : "—"} />
        </div>
        <p className="mt-2 text-sm text-slate-500">
          {t("lexicon.version")}: {data?.meta.version ?? "—"} · {t("lexicon.installedVersion")}:{" "}
          {data?.meta.installed ?? t("lexicon.notInstalled")}
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-[12rem] flex-1">
            <Field label={t("lexicon.search")}>
              <input
                className={inputCls}
                value={query}
                placeholder={t("lexicon.searchPlaceholder")}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void load(query.trim());
                }}
              />
            </Field>
          </div>
          <Button variant="unstyled" className={btnPrimary} onClick={() => void load(query.trim())}>
            <Search className="h-3.5 w-3.5" /> {t("lexicon.search")}
          </Button>
          <Button variant="unstyled" className={btnGhost} onClick={() => void install()} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}{" "}
            {t("lexicon.import")}
          </Button>
        </div>
      </div>

      {draft && (
        <div className={card}>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{t("lexicon.editTitle")}</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Field label={t("lexicon.english")}>
              <input className={inputCls} value={draft.en} readOnly />
            </Field>
            <Field label={t("lexicon.uzbek")}>
              <input
                className={inputCls}
                value={draft.uz}
                onChange={(e) => setDraft({ ...draft, uz: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("lexicon.russian")}>
                <input
                  className={inputCls}
                  value={draft.ru}
                  onChange={(e) => setDraft({ ...draft, ru: e.target.value })}
                />
              </Field>
            </div>
          </div>
          <p className="mt-2 text-sm text-slate-500">{t("lexicon.editHint")}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="unstyled" className={btnPrimary} onClick={() => void save()} disabled={busy || !draft.uz.trim()}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />} {t("save")}
            </Button>
            <Button variant="unstyled" className={btnGhost} onClick={() => setDraft(null)}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}

      {!data ? (
        <LoadingBlock label={t("loading")} />
      ) : !data.rows.length ? (
        <EmptyState
          icon={BookOpen}
          title={data.query ? t("lexicon.noResults") : t("lexicon.empty")}
          body={data.query ? t("lexicon.noResultsHint") : t("lexicon.emptyHint")}
        />
      ) : (
        <div className={`${card} space-y-2`}>
          {data.rows.map((row) => (
            <div
              key={row.key}
              className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 last:pb-0 dark:border-slate-800"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{row.en}</p>
                <p className="truncate text-sm text-slate-600 dark:text-slate-300">{row.uz}</p>
                {row.ru ? <p className="truncate text-sm text-slate-500">{row.ru}</p> : null}
              </div>
              <div className="flex items-center gap-1">
                <span
                  className={`${chip} ${
                    row.source === "admin" ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {row.source === "admin" ? t("lexicon.sourceAdmin") : t("lexicon.sourcePdf")}
                </span>
                <Button variant="unstyled"
                  className={btnGhost}
                  onClick={() => setDraft({ key: row.key, en: row.en, uz: row.uz, ru: row.ru ?? "" })}
                >
                  <Pencil className="h-3.5 w-3.5" /> {t("lexicon.edit")}
                </Button>
                {row.source === "admin" && (
                  <Button variant="unstyled" className={btnGhost} onClick={() => void reset(row.key)}>
                    <XCircle className="h-3.5 w-3.5" /> {t("lexicon.reset")}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
