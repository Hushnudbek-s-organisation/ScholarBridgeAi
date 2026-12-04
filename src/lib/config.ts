import { db } from "@/db";
import { appConfig } from "@/db/schema";
import { AsyncTtlCache } from "@/lib/asyncTtlCache";
import { eq, inArray, sql } from "drizzle-orm";
import { DEFAULT_HIDDEN_NAV_ITEMS } from "@/lib/navSections";

/**
 * Centralized app configuration (spec §3 — NO hardcoded data).
 * Values live in the `app_config` table and are editable by admins.
 * Falls back to defaults defined here (single source of truth for defaults).
 */

export interface ConfigDefaults {
  [key: string]: string;
}

export const CONFIG_DEFAULTS: ConfigDefaults = {
  // Payment (spec §18 — no hardcoded amounts)
  // Monthly default; season (3 mo) and yearly are discounted packages.
  payment_premium_price_uzs: "59000",
  payment_premium_days: "30",
  payment_premium_season_price_uzs: "149000",
  payment_premium_season_days: "90",
  payment_premium_yearly_price_uzs: "499000",
  payment_premium_yearly_days: "365",
  payment_currency: "UZS",
  // AI limits (spec §16) — free keeps 3–5/day so the helper is useful, not endless.
  // Pro quotas are sized against the 2026 routing mix (gpt-6-luna for chat, and
  // gemini-2.5-flash for evaluation/extraction) so a heavy Pro account stays
  // inside the UZS subscription price. All four remain admin-editable.
  ai_free_requests_per_day: "5",
  ai_premium_requests_per_day: "60",
  ai_free_tokens_per_day: "15000",
  ai_premium_tokens_per_day: "120000",
  // AI cost control (Admin → AI → Cost & budgets). See lib/ai/pricing + budget.
  // Prices are NOT shipped: "{}" means every cost is "no price configured".
  ai_model_pricing: "{}",
  // Platform spend budgets (USD). "" = no limit, "0" = block paid AI in that
  // scope. These defaults are conservative placeholders — set real values in
  // the admin panel before launch.
  ai_budget_daily_usd: "10",
  ai_budget_monthly_usd: "150",
  ai_budget_provider_daily_usd: "{}",
  ai_budget_warn_percent: "80",
  // Gemini Live voice for visa practice: kill switch and per-day session
  // allowances (a session = one live connection). Browser speech stays available.
  ai_live_voice_enabled: "true",
  // Live voice is a Premium entitlement: at the published Live audio price a
  // 10-minute session costs roughly $0.1, so a free allowance would cost more
  // than the Premium price per active account (docs/AI_COST_AUDIT_2026-10-14.md).
  // Placeholders — the administrator sets the final values.
  ai_free_live_sessions_per_day: "0",
  ai_premium_live_sessions_per_day: "2",
  ai_live_session_max_minutes: "10",
  // Platform-wide cap on Live sessions per day (all accounts). Live audio cost
  // is not visible to the token budget, so this is the control that bounds it.
  ai_live_global_sessions_per_day: "30",
  ai_default_provider: "openrouter",
  ai_provider_admissions: "google",
  ai_provider_essay: "google",
  ai_provider_general: "google",
  ai_provider_search: "openrouter",
  ai_provider_document: "google",
  ai_provider_visa: "google",
  ai_provider_faq: "google",
  ai_provider_translation: "google",
  // Free quantitative caps (Pro = unlimited via feature flags)
  free_saved_universities: "10",
  free_saved_scholarships: "10",
  free_application_workspaces: "1",
  free_visa_practice_per_day: "2",
  // Data refresh (spec §9)
  refresh_interval_hours: "24",
  refresh_default_scope: "all",
  // Editable referral program settings. Inviter Scholly points follow the
  // shared referral point policy.
  //   premium_multiple        how many activated referrals give one premium grant
  //   premium_days            how many premium days one grant adds (stacking)
  //   points_referred         gamification points the new student earns
  //   activation_completeness profile completeness (%) a referred account must
  //                           reach before the reward counts — so a bare signup
  //                           cannot be farmed for premium
  referral_premium_multiple: "5",
  referral_premium_days: "30",
  referral_points_referred: "50",
  referral_activation_completeness: "50",
  // Branding (editable from Admin → Settings)
  branding_logo_url: "",
  branding_favicon_url: "",
  // Sidebar navigation (editable from Admin → Navigation) — JSON array of
  // hidden section ids. Default comes from navSections.ts so the client and
  // the server always agree.
  nav_hidden_items: JSON.stringify(DEFAULT_HIDDEN_NAV_ITEMS),
  // Explicit Free/Pro feature map defaults (same as entitlements.ts) so
  // admins see them in Settings and export/import stays consistent.
  feature_roadmap: "free",
  feature_deadline_center: "free",
  feature_documents: "free",
  feature_forum: "free",
  feature_forum_write: "premium",
  feature_courses: "free",
  feature_courses_full: "premium",
  feature_documents_upload: "premium",
  feature_parent_dashboard: "premium",
  feature_visa_unlimited: "premium",
  feature_workspace_unlimited: "premium",
  feature_saves_unlimited: "premium",
  feature_ai_essay: "premium",
  feature_ai_advanced: "premium",
  feature_notifications_advanced: "premium",
};

/**
 * Per-process caches with a short TTL. A change saved on one instance reaches
 * the others within CONFIG_CACHE_TTL_MS (budgets and quotas must not stay stale
 * for the lifetime of a process). The saving instance updates its own cache
 * immediately (setConfig).
 */
export const CONFIG_CACHE_TTL_MS = 30_000;
// Coalesce parallel boot/AI-setting reads without an unbounded key map.
const storedCache = new AsyncTtlCache<string, string | null>(CONFIG_CACHE_TTL_MS, 256);

/**
 * The value saved in app_config, or null when the key was never saved.
 * Use this when "not set" must fall through to env/auto (e.g. AI provider
 * selection) instead of being masked by CONFIG_DEFAULTS.
 */
export async function getStoredConfig(key: string): Promise<string | null> {
  return storedCache.getOrCreate(key, async () => {
    const [row] = await db.select().from(appConfig).where(eq(appConfig.key, key));
    return row?.value ?? null;
  });
}

/** Remove a saved value (falls back to defaults/env again). */
export async function deleteConfig(key: string): Promise<void> {
  await db.delete(appConfig).where(eq(appConfig.key, key));
  storedCache.invalidate(key);
}

/** Get a config value (cached per process for CONFIG_CACHE_TTL_MS). */
export async function getConfig(key: string, database?:Pick<typeof db,"select">): Promise<string> {
  try {
    // A permission transaction must use its own connection, not wait for a
    // second pool client while holding profile/subscription locks.
    if(database){const [row]=await database.select().from(appConfig).where(eq(appConfig.key,key));return row?.value??CONFIG_DEFAULTS[key]??"";}
    return (await getStoredConfig(key)) ?? CONFIG_DEFAULTS[key] ?? "";
  } catch {
    // DB unavailable — fall back to defaults so the app still works.
    return CONFIG_DEFAULTS[key] ?? "";
  }
}

/** Read related settings together while sharing the per-key TTL and invalidation. */
export function getConfigValues(keys: readonly string[]): Promise<string[]> {
  let pending: Promise<Map<string, string>> | undefined;
  return Promise.all(keys.map(async (key) => {
    const fallback = CONFIG_DEFAULTS[key] ?? "";
    try {
      const value = await storedCache.getOrCreate(key, async () => {
        pending ??= db.select({ key: appConfig.key, value: appConfig.value })
          .from(appConfig).where(inArray(appConfig.key, keys))
          .then((rows) => new Map(rows.map((row) => [row.key, row.value])));
        return (await pending).get(key) ?? null;
      });
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }));
}

export async function getConfigNumber(key: string, fallback: number): Promise<number> {
  const raw = await getConfig(key);
  const n = Number(raw);
  return Number.isFinite(n) && raw !== "" ? n : fallback;
}

/** Set a config value (admin only — caller must verify isAdmin). */
export async function setConfig(key: string, value: string, description?: string) {
  // A SELECT-then-INSERT races on simultaneous first writes (unique key 23505).
  await db.insert(appConfig).values({ key, value, description: description ?? undefined })
    .onConflictDoUpdate({ target: appConfig.key, set: {
      value, description: description ?? sql`${appConfig.description}`, updatedAt: new Date(),
    } });
  storedCache.invalidate(key);
  return getConfig(key);
}

/** List all config (defaults merged with DB values). */
export async function getAllConfig(): Promise<{ key: string; value: string; description: string | null }[]> {
  const rows = await db.select().from(appConfig);
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return Object.keys(CONFIG_DEFAULTS).map((key) => ({
    key,
    value: map.get(key) ?? CONFIG_DEFAULTS[key],
    description: rows.find((r) => r.key === key)?.description ?? null,
  }));
}

/** Invalidate the cache after a direct DB change. */
export function invalidateConfigCache(key?: string) {
  if (key !== undefined) storedCache.invalidate(key);
  else storedCache.clear();
}
