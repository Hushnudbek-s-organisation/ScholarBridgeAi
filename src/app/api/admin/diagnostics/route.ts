import {searchSummary} from "@/lib/searchMetrics";
import {performanceReport} from "@/db/performance";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { readJsonBody } from "@/lib/request";
import { dbDiagnostics } from "@/lib/db/health";
import {
  channelBootstrapStatus,
  ensureChannelTables,
  forceChannelRepair,
} from "@/lib/channel/db";
import {
  ensureTelegramTables,
  forceTelegramRepair,
  telegramBootstrapStatus,
} from "@/lib/telegram/db";
import { forceCoreSchemaRepair } from "@/lib/core/db";
import { forceJourneyRepair } from "@/lib/journey/db";
import { forceGrowthRepair } from "@/lib/growth/db";
import { forceOwnershipRepair } from "@/lib/ownership/db";
import { schemaGateSnapshot } from "@/lib/schemaGate";
import { requestSeedingPolicy } from "@/lib/db/requestSeeding";
import { catalogCacheStats } from "@/lib/catalogCache";
import { getBotToken } from "@/lib/telegram/settings";

export const dynamic = "force-dynamic";

/**
 * Admin → System → Diagnostics.
 *
 * Deliberately independent of the table bootstraps: when the bot says
 * "temporarily unavailable", this endpoint is the only thing that can still
 * explain *why*. It needs a session and nothing else — no telegram_* table is
 * queried here, so it answers on a database that refuses to create tables.
 *
 * It reports booleans, stable reason codes and advice. Never a DSN, a role
 * name, a hostname or the bot token.
 */
async function snapshot() {
  /**
   * Try the two bootstraps before reporting on them.
   *
   * The admin pages ask this endpoint *because* a feature said it was
   * unavailable, so "idle" was a lie: the routes never got as far as their own
   * tables (another gate refused first) and the operator saw no reason at all.
   * Both calls are memoised per process — one cheap round of DDL, then a
   * boolean — and they swallow their own errors, so this cannot fail the
   * endpoint on a database that refuses to create tables.
   */
  await Promise.all([
    ensureTelegramTables().catch(() => false),
    ensureChannelTables().catch(() => false),
  ]);
  const database = await dbDiagnostics();
  let token: { set: boolean; source: "admin" | "env" | "none" } = { set: false, source: "none" };
  try {
    const info = await getBotToken();
    token = { set: Boolean(info.token), source: info.source };
  } catch {
    // app_config unreadable — that is itself part of the diagnosis.
  }
  return {
    database,
    schema: {
      telegram: telegramBootstrapStatus(),
      channel: channelBootstrapStatus(),
      // Which schema areas this process has resolved, how (real DDL or a
      // read-only verification because SCHEMA_AUTO_REPAIR=off), and what a
      // verification found missing. No DSNs, no role names.
      gate: schemaGateSnapshot(),
    },
    // `auto` (seeds outside production only) / `on` / `off`.
    seeding: requestSeedingPolicy(),
    // Per-process caches: catalogue snapshots, localization memo, match memo.
    caches: catalogCacheStats(),
    token,
    checkedAt: new Date().toISOString(),
  };
}

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error, code: auth.code }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }
  if(new URL(req.url).searchParams.get("view")==="quality"){
    const {catalogHealth}=await import("@/lib/studyMonitor");
    return NextResponse.json({...await catalogHealth(),searches:searchSummary()},{headers:{"Cache-Control":"private, no-store"}});
  }
  if(new URL(req.url).searchParams.get("view")==="performance")return NextResponse.json(performanceReport(),{headers:{"Cache-Control":"private, no-store"}});
  return NextResponse.json(await snapshot(), { headers: { "Cache-Control": "no-store" } });
}

/** `{ action: "retry" }` — forget the memoised failure and try the DDL again. */
export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error, code: auth.code }, { status: auth.status, headers: { "Cache-Control": "no-store" } });
  }
  const parsed = await readJsonBody<{ action?: unknown;url?:string;checked?:string }>(req, 4 * 1024);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error, code: parsed.code }, { status: parsed.status });
  if(parsed.body.action==="inspect"){
    const {inspectSources,schoolUpdates}=await import("@/lib/studyMonitor");
    return NextResponse.json({count:await inspectSources(),schools:await schoolUpdates()});
  }
  if(parsed.body.action==="ack"&&typeof parsed.body.url==="string"&&parsed.body.url.startsWith("https://")&&typeof parsed.body.checked==="string"&&Number.isFinite(Date.parse(parsed.body.checked))){
    const {db}=await import("@/db");const {sql}=await import("drizzle-orm");
    const {rows}=await db.execute(sql`update public.study_watch set state='ok' where key=${parsed.body.url} and date_trunc('milliseconds',checked)=${parsed.body.checked}::timestamptz and state='changed' returning key`);
    return NextResponse.json({ok:!!rows.length},{status:rows.length?200:409});
  }
  if (parsed.body.action !== "retry") {
    return NextResponse.json({ error: "Unknown action.", code: "bad_action" }, { status: 400 });
  }
  // Explicit operator action: run the real DDL for every area, whatever
  // `SCHEMA_AUTO_REPAIR` says about the request path.
  await Promise.all([
    forceCoreSchemaRepair(),
    forceJourneyRepair(),
    forceGrowthRepair(),
    forceOwnershipRepair(),
    forceTelegramRepair(),
    forceChannelRepair(),
  ]);
  return NextResponse.json(await snapshot(), { headers: { "Cache-Control": "no-store" } });
}
