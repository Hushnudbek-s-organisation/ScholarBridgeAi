/**
 * Telegram bot regression test — deterministic, no DB, no network.
 *
 * Covers:
 *   - pure logic in src/lib/telegram/core.ts (settings sanitising, token
 *     masking, codes/nonces, deep-link payload parsing, delivery switches,
 *     HTML escaping, in-app links, bot texts in uz/ru/en)
 *   - structural security checks of every Telegram route (admin guard,
 *     webhook secret, rate limits, body-size limits, codes never logged)
 *   - schema drift: TELEGRAM_DDL == supabase/add_telegram.sql == drizzle schema
 *   - reserved placeholder email cannot be claimed via the profile APIs
 *   - i18n coverage of the new UI in en/uz/ru
 *
 * Run:  npm run test:telegram
 */
process.env.DATABASE_URL = "postgresql://x:x@localhost:5432/x"; // dummy — no queries are executed
process.env.SESSION_SECRET = "test-session-secret-that-is-long-enough-1234567890";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOT_TEXTS,
  DEFAULT_TELEGRAM_SETTINGS,
  MAX_CODE_ATTEMPTS,
  TELEGRAM_NOTIFICATION_TYPES,
  appLink,
  escapeHtml,
  formatNotification,
  hmacHex,
  isButtonUrl,
  isTelegramPlaceholderEmail,
  looksLikeBotToken,
  maskToken,
  newCode,
  newNonce,
  newStartToken,
  normalizeBotUsername,
  normalizeCodeInput,
  normalizeSiteUrl,
  parseCommand,
  parseMutedTypes,
  parseStartPayload,
  parseTelegramSettings,
  pickLang,
  safeEqualHex,
  sanitizeSettingsPatch,
  shouldDeliver,
  telegramDisplayName,
  hashStartToken,
} from "../src/lib/telegram/core";
import { CMD_TEXTS } from "../src/lib/telegram/botTexts";
import { isStaticCommand } from "../src/lib/telegram/core";
import { classifyDbError, createTableBootstrap, statementSubject } from "../src/lib/db/bootstrap";
import { TELEGRAM_DDL, telegramStatements } from "../src/lib/telegram/ddl";
import {
  NUDGE_WINDOW_DAYS,
  accountAgeDays,
  localDayKey,
  nudgeDismissKey,
  nudgeVerdict,
  staleDismissKeys,
} from "../src/lib/telegram/nudge";

let passed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(`${name} — ${(err as Error).message}`);
    console.log(`  ✗ ${name} — ${(err as Error).message}`);
  }
}
const asyncChecks: [string, () => Promise<void>][] = [];
async function checkAsync(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(`${name} — ${(err as Error).message}`);
    console.log(`  ✗ ${name} — ${(err as Error).message}`);
  }
}
const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

console.log("\nTelegram — core logic");

check("settings: corrupt/empty JSON falls back to safe defaults", () => {
  assert.deepEqual(parseTelegramSettings(null), DEFAULT_TELEGRAM_SETTINGS);
  assert.deepEqual(parseTelegramSettings("{not json"), DEFAULT_TELEGRAM_SETTINGS);
  assert.deepEqual(parseTelegramSettings("[1,2]"), DEFAULT_TELEGRAM_SETTINGS);
});

check("settings: patch keeps only valid values (types whitelist, booleans, URL)", () => {
  const next = sanitizeSettingsPatch(
    {
      loginEnabled: "yes", // not a boolean → ignored
      signupEnabled: true, // removed setting (no automatic accounts) → dropped
      types: ["deadline_approaching", "evil_type", 5, "deadline_approaching"],
      siteUrl: "javascript:alert(1)",
      botUsername: "@Good_Bot",
      botName: "x".repeat(200),
    },
    DEFAULT_TELEGRAM_SETTINGS
  );
  assert.equal(next.loginEnabled, DEFAULT_TELEGRAM_SETTINGS.loginEnabled);
  assert.ok(!("signupEnabled" in next), "no automatic Telegram sign-up setting");
  assert.deepEqual(next.types, ["deadline_approaching"]);
  assert.equal(next.siteUrl, "");
  assert.equal(next.botUsername, "Good_Bot");
  assert.equal(next.botName.length, 64);
});

check("settings: site URL must be https (http only for localhost), path stripped", () => {
  assert.equal(normalizeSiteUrl("https://scholarbridge.uz/app?x=1"), "https://scholarbridge.uz");
  assert.equal(normalizeSiteUrl("http://scholarbridge.uz"), "");
  assert.equal(normalizeSiteUrl("http://localhost:3000/x"), "http://localhost:3000");
  assert.equal(normalizeSiteUrl("ftp://x.y"), "");
  assert.equal(normalizeSiteUrl(42), "");
});

check("bot username validation", () => {
  assert.equal(normalizeBotUsername("ScholarBridgeBot"), "ScholarBridgeBot");
  assert.equal(normalizeBotUsername("1bad"), "");
  assert.equal(normalizeBotUsername("a b"), "");
});

check("bot token: format check and masking never reveal the secret", () => {
  const tok = "123456789:AAbbCCddEEffGGhhIIjjKKllMMnnOOppQQr";
  assert.ok(looksLikeBotToken(tok));
  assert.ok(!looksLikeBotToken("123:short"));
  assert.ok(!looksLikeBotToken("abc:AAbbCCddEEffGGhhIIjjKKllMMnnOOppQQr"));
  const masked = maskToken(tok);
  assert.equal(masked, "123456789:••••QQr".replace("QQr", tok.slice(-4)));
  assert.ok(!masked.includes(tok.split(":")[1].slice(0, 20)));
  assert.equal(maskToken(null), "");
});

check("codes are 6 digits; tokens/nonces are URL-safe and unique", () => {
  const codes = new Set<string>();
  for (let i = 0; i < 500; i++) {
    const c = newCode();
    assert.match(c, /^\d{6}$/);
    codes.add(c);
  }
  assert.ok(codes.size > 480, "codes should be random");
  const t = newStartToken();
  assert.match(t, /^[A-Za-z0-9_-]{22}$/, "16 random bytes (128 bits), base64url");
  assert.notEqual(newStartToken(), t);
  assert.match(hashStartToken(t), /^[0-9a-f]{64}$/, "only a SHA-256 of the token is stored");
  assert.equal(hashStartToken(t), hashStartToken(t));
  assert.notEqual(hashStartToken(t), hashStartToken(newStartToken()));
  assert.ok(newNonce().length >= 32);
  assert.ok(MAX_CODE_ATTEMPTS >= 3 && MAX_CODE_ATTEMPTS <= 10);
});

check("HMAC + constant-time compare", () => {
  const a = hmacHex("s", "tg-code", 1, "123456");
  assert.ok(safeEqualHex(a, hmacHex("s", "tg-code", 1, "123456")));
  assert.ok(!safeEqualHex(a, hmacHex("s", "tg-code", 2, "123456")), "bound to the request id");
  assert.ok(!safeEqualHex(a, hmacHex("other", "tg-code", 1, "123456")), "bound to the secret");
  assert.ok(!safeEqualHex(a, null));
  assert.ok(!safeEqualHex(a, "zz"));
});

check("code input normalisation", () => {
  assert.equal(normalizeCodeInput("123 456"), "123456");
  assert.equal(normalizeCodeInput("123-456"), "123456");
  assert.equal(normalizeCodeInput(123456), "123456");
  assert.equal(normalizeCodeInput("12345"), "");
  assert.equal(normalizeCodeInput("12345a"), "");
  assert.equal(normalizeCodeInput({}), "");
});

check("/start payload + command parsing", () => {
  assert.deepEqual(parseStartPayload("/start login_AbCdEf123456GhIjKl"), { purpose: "login", token: "AbCdEf123456GhIjKl" });
  assert.deepEqual(parseStartPayload("/start@MyBot link_AbCdEf12AbCdEf12xy"), { purpose: "link", token: "AbCdEf12AbCdEf12xy" });
  assert.equal(parseStartPayload("/start admin_AbCdEf12AbCdEf12xy"), null);
  assert.equal(parseStartPayload("/start login_x"), null, "too short");
  assert.equal(parseStartPayload("/start login_AbCdEf12345678x"), null, "15 chars is below the minimum");
  assert.equal(parseStartPayload("/start login_AbCdEf12AbCdEf12xy; DROP"), null);
  assert.equal(parseStartPayload(null), null);
  assert.equal(parseCommand("/STOP@MyBot now"), "stop");
  assert.equal(parseCommand("hello"), null);
});

check("delivery switches: token, global, admin types, blocked, paused, muted", () => {
  const settings = { notificationsEnabled: true, types: ["deadline_approaching", "forum_reply"] };
  const link = { notifyEnabled: true, blocked: false, mutedTypes: '["forum_reply"]' };
  const base = { settings, link, type: "deadline_approaching", hasToken: true };
  assert.ok(shouldDeliver(base));
  assert.ok(!shouldDeliver({ ...base, hasToken: false }));
  assert.ok(!shouldDeliver({ ...base, settings: { ...settings, notificationsEnabled: false } }));
  assert.ok(!shouldDeliver({ ...base, link: null }));
  assert.ok(!shouldDeliver({ ...base, link: { ...link, blocked: true } }));
  assert.ok(!shouldDeliver({ ...base, link: { ...link, notifyEnabled: false } }));
  assert.ok(!shouldDeliver({ ...base, type: "forum_reply" }), "muted by the user");
  assert.ok(!shouldDeliver({ ...base, type: "scholarship_opened" }), "not allowed by the admin");
  assert.ok(shouldDeliver({ ...base, type: "brand_new_type" }), "unknown future types pass unless muted");
  assert.deepEqual(parseMutedTypes("garbage"), []);
});

check("HTML is escaped in notifications (no Telegram markup injection)", () => {
  assert.equal(escapeHtml(`<a href="x">&</a>`), `&lt;a href="x"&gt;&amp;&lt;/a&gt;`);
  const msg = formatNotification("uz", { title: "<b>hi</b>", body: "<script>" });
  assert.ok(msg.includes("&lt;b&gt;hi&lt;/b&gt;"));
  assert.ok(!msg.includes("<script>"));
});

check("in-app links stay on the site; buttons only for public https", () => {
  assert.equal(appLink("https://sb.uz", "#applications"), "https://sb.uz/#applications");
  assert.equal(appLink("https://sb.uz", "/privacy"), "https://sb.uz/privacy");
  assert.equal(appLink("https://sb.uz", "https://evil.example/phish"), "https://sb.uz/", "foreign origin rewritten");
  assert.equal(appLink("", "#x"), null);
  assert.ok(isButtonUrl("https://sb.uz/"));
  assert.ok(!isButtonUrl("http://localhost:3000/"));
  assert.ok(!isButtonUrl(null));
});

check("language pick + bot texts exist in uz/ru/en; code message warns not to share", () => {
  assert.equal(pickLang("uz-Latn"), "uz");
  assert.equal(pickLang("ru"), "ru");
  assert.equal(pickLang("kk"), "ru");
  assert.equal(pickLang("en-GB"), "en");
  assert.equal(pickLang(undefined), "uz");
  for (const lang of ["uz", "ru", "en"] as const) {
    const T = BOT_TEXTS[lang];
    const msg = T.code("123456", 5, "login");
    assert.ok(msg.includes("123456"), `${lang} code shown`);
    assert.ok(/hech kimga|никому|never share/i.test(msg), `${lang} warns not to share`);
    assert.ok(T.help.length > 20);
  }
});

check("saved unverified deadlines carry localized warnings in the Telegram bot", () => {
  for (const lang of ["uz", "ru", "en"] as const) {
    assert.ok(CMD_TEXTS[lang].deadlinesUnverified.length > 10, `${lang} warning is present`);
  }
  const bot = read("src/lib/telegram/bot.ts");
  assert.match(bot, /i\.type === "scholarship" && i\.saved && i\.verificationStatus !== "verified"/);
  assert.match(bot, /t\.deadlinesUnverified/);
});

check("placeholder email: legacy addresses recognised, never generated", () => {
  const e = "tg12345@telegram.scholarbridge.local";
  const src = ["core", "placeholder", "service", "linking", "bot", "messaging"].map((f) => read(`src/lib/telegram/${f}.ts`)).join("\n");
  assert.ok(!/export function telegramPlaceholderEmail/.test(src), "no placeholder-email generator");
  assert.ok(!/`tg\$\{[^}]+\}@/.test(src), "no template that builds a placeholder email");
  assert.ok(isTelegramPlaceholderEmail(e));
  assert.ok(isTelegramPlaceholderEmail("TG1@Telegram.ScholarBridge.local"));
  assert.ok(!isTelegramPlaceholderEmail("a@telegram.scholarbridge.local.evil.com"));
  assert.ok(!isTelegramPlaceholderEmail(null));
  assert.equal(telegramDisplayName({ firstName: "Ali", lastName: "V" }), "Ali V");
  assert.equal(telegramDisplayName({ username: "ali" }), "@ali");
  assert.equal(telegramDisplayName({}), "Telegram user");
});

console.log("\nTelegram — route security (static)");

const routes = {
  admin: read("src/app/api/admin/telegram/route.ts"),
  webhook: read("src/app/api/telegram/webhook/route.ts"),
  me: read("src/app/api/telegram/me/route.ts"),
  start: read("src/app/api/auth/telegram/start/route.ts"),
  status: read("src/app/api/auth/telegram/status/route.ts"),
  verify: read("src/app/api/auth/telegram/verify/route.ts"),
  config: read("src/app/api/config/telegram/route.ts"),
};
const service = read("src/lib/telegram/service.ts");

check("admin route: every handler goes through requireAdmin", () => {
  assert.ok(routes.admin.includes("requireAdmin("));
  const handlers = routes.admin.match(/export async function (GET|PUT|POST|DELETE)/g) || [];
  assert.ok(handlers.length >= 4, "GET/PUT/POST/DELETE present");
  const guards = routes.admin.match(/await guard\(req/g) || [];
  assert.ok(guards.length >= handlers.length, `each handler calls guard() (${guards.length}/${handlers.length})`);
});

check("admin route: never returns the raw token", () => {
  // liveInfo(token) only passes the token to Telegram; tgCall scrubs errors.
  assert.ok(read("src/lib/telegram/api.ts").includes('"Telegram API unreachable"'), "network errors never echo the URL");
  assert.ok(routes.admin.includes("maskToken("));
  assert.ok(!/token:\s*token\b/.test(routes.admin), "no `token: token` in responses");
  for (const line of routes.admin.split("\n").filter((l) => l.includes("NextResponse.json(") && /\btoken\b/.test(l.replace(/liveInfo\(token\)/g, "")))) {
    assert.ok(/token:\s*\{[^}]*masked:\s*maskToken\(/.test(line), `token only returned masked: ${line.trim().slice(0, 80)}`);
  }
});

check("webhook: secret header checked in constant time before parsing the body", () => {
  const s = routes.webhook;
  const iSecret = s.indexOf("x-telegram-bot-api-secret-token");
  const iBody = s.indexOf("await readJsonBody");
  assert.ok(iSecret > 0 && iBody > iSecret, "secret checked first");
  assert.ok(/timingSafeEqual|safeEqualHex|sameSecret/.test(s));
  assert.ok(s.includes("status: 401"));
});

check("public endpoints are rate-limited and size-limited", () => {
  // start/verify use the DB-SHARED limiter (checkSharedRateLimit) — it
  // survives across replicas and cold starts, unlike the in-process
  // checkRateLimit. The shared limiter is the stronger control, so we
  // assert on it explicitly.
  assert.ok(routes.start.includes("checkSharedRateLimit("));
  assert.ok(routes.verify.includes("checkSharedRateLimit("));
  for (const [name, src] of Object.entries(routes)) {
    if (name === "config") continue;
    assert.ok(src.includes("readJsonBody"), `${name} uses readJsonBody (size-limited)`);
  }
});

check("/api/telegram/me requires a session; config endpoint exposes no secrets", () => {
  assert.ok(routes.me.includes("authenticate(req)"));
  assert.ok(!/getBotToken\(\)[\s\S]*token[,}]/.test(routes.config) || !routes.config.includes("token:"), "config never returns the token");
  assert.ok(!routes.config.includes("siteUrl"), "config does not leak settings beyond the public flags");
});

check("login codes are never written to the delivery log", () => {
  const messaging = read("src/lib/telegram/messaging.ts");
  assert.ok(/Codes are never written to the log/.test(messaging));
  const logCall = messaging.slice(messaging.indexOf("async function sendToChat"), messaging.indexOf("function siteButton"));
  assert.ok(logCall.length > 100, "sendToChat found");
  assert.ok(!/logMessage\(\{[^}]*html/.test(logCall), "html body (with the code) not logged");
  assert.ok(service.includes('hmacHex(sessionSecret(), "tg-code"'), "only an HMAC of the code is stored");
});

check("code verification: owned attempt (nonce), login-only, single-use claim", () => {
  const i = service.indexOf("async function verifyRequest");
  assert.ok(i > 0);
  const body = service.slice(i, i + 6000);
  const iOwner = body.indexOf("loadOwnedRequest(");
  const iAttempt = body.search(/attempts\s*=\s*req\.attempts\s*\+\s*1/);
  assert.ok(iOwner > 0, "attempt bound to the browser nonce");
  assert.ok(iAttempt > 0 && iOwner < iAttempt, "ownership checked before the attempt counter");
  assert.ok(/req\.purpose !== "login"/.test(body), "codes can only sign in — linking is confirmed in the bot");
  assert.ok(/eq\(telegramLoginRequests\.status, "code_sent"\)/.test(body), "conditional code_sent → used claim");
  assert.ok(body.indexOf("getLinkByTelegramUser(") > body.indexOf("claimed"), "link re-read after the claim");
});

check("link confirmation: atomic conditional claim + UNIQUE conflict handling", () => {
  const linking = read("src/lib/telegram/linking.ts");
  const i = linking.indexOf("export async function confirmLinkAttempt");
  const body = linking.slice(i, i + 3000);
  assert.ok(body.includes("db.transaction("), "single transaction");
  for (const cond of ['eq(telegramLoginRequests.purpose, "link")', 'eq(telegramLoginRequests.status, "confirming")', "eq(telegramLoginRequests.telegramUserId, tgUserId)", "gt(telegramLoginRequests.expiresAt"]) {
    assert.ok(body.includes(cond), `claim is conditional on ${cond}`);
  }
  assert.ok(body.includes("isUniqueViolation(err)"), "unique violation → conflict, not a crash");
  assert.ok(/\.cause/.test(read("src/lib/db-errors.ts")) && read("src/lib/db-errors.ts").includes('"23505"'), "drizzle-wrapped pg errors are unwrapped");
  const ddl = read("src/lib/telegram/ddl.ts");
  assert.ok(/profile_id integer not null unique/i.test(ddl), "one Telegram per account");
  assert.ok(/telegram_user_id text not null unique/i.test(ddl), "one account per Telegram");
});

check("one account = one Telegram, in both directions", () => {
  const linking = read("src/lib/telegram/linking.ts");
  // Website side: starting a second link attempt on an account that already has
  // one is refused before a token is even minted.
  const start = linking.slice(linking.indexOf("export async function startRequest"), linking.indexOf("export async function loadOwnedRequest"));
  assert.ok(start.includes("getLinkByProfile(input.profileId)"), "start refuses an account that already has Telegram");
  assert.ok(start.includes('"already_linked"'), "and it says so");
  // Telegram side: a Telegram id that already belongs to someone else cannot
  // take over a second account, and the account's own link is never replaced.
  assert.ok(linking.includes('failAttempt(req.id, "linked_elsewhere")'), "this Telegram is already on another account");
  assert.ok(linking.includes('failAttempt(req.id, "account_has_other")'), "this account already has another Telegram");
  // The database is the last guard, so a race cannot create a second row.
  const ddl = read("src/lib/telegram/ddl.ts");
  assert.ok(/profile_id integer not null unique/i.test(ddl));
  assert.ok(/telegram_user_id text not null unique/i.test(ddl));
  const schema = read("src/db/schema.ts");
  assert.ok(/\.references\(\(\) => studentProfiles\.id, \{ onDelete: "cascade" \}\)\.notNull\(\)\.unique\(\)/.test(schema), "drizzle agrees: unique profile_id");
  assert.ok(/\.unique\(\)/.test(schema.slice(schema.indexOf("telegramUserId: text"))), "drizzle agrees: unique telegram_user_id");
});

check("the new-account reminder: a ten-day window, computed on the server", () => {
  assert.equal(NUDGE_WINDOW_DAYS, 10);
  const now = new Date("2026-10-29T12:00:00Z");
  assert.equal(accountAgeDays("2026-10-29T09:00:00Z", now), 0);
  assert.equal(accountAgeDays("2026-10-25T12:00:00Z", now), 4);
  assert.equal(accountAgeDays(null, now), null);
  // A future timestamp (clock skew) is "today", never a negative age.
  assert.equal(accountAgeDays("2026-10-30T12:00:00Z", now), 0);

  const base = { accountAgeDays: 3, linked: false, configured: true };
  assert.deepEqual(nudgeVerdict(base), { show: true, reason: "shown", daysLeft: 7 });
  assert.equal(nudgeVerdict({ ...base, linked: true }).reason, "linked");
  assert.equal(nudgeVerdict({ ...base, configured: false }).reason, "not_configured");
  assert.equal(nudgeVerdict({ ...base, dismissedToday: true }).reason, "dismissed_today");
  assert.equal(nudgeVerdict({ ...base, hasProfile: false }).reason, "no_profile");
  // The window itself: day 10 is still inside, day 11 is not.
  assert.equal(nudgeVerdict({ ...base, accountAgeDays: 10 }).show, true);
  assert.equal(nudgeVerdict({ ...base, accountAgeDays: 11 }).show, false);
  assert.equal(nudgeVerdict({ ...base, accountAgeDays: 11 }).reason, "too_old");
  // An unknown age is not an excuse to nag an account that may be years old.
  assert.equal(nudgeVerdict({ ...base, accountAgeDays: null }).show, false);

  // Dismissal is per profile per DAY — the old single flag silenced it forever.
  assert.equal(nudgeDismissKey(7, "2026-10-29"), "scholarbridge_tg_nudge_7_2026-10-29");
  assert.notEqual(nudgeDismissKey(7, "2026-10-29"), nudgeDismissKey(7, "2026-10-30"));
  assert.notEqual(nudgeDismissKey(7, "2026-10-29"), nudgeDismissKey(8, "2026-10-29"));
  assert.match(localDayKey(new Date(2026, 0, 5, 23, 59)), /^2026-01-05$/);
  assert.deepEqual(
    staleDismissKeys(
      ["scholarbridge_tg_nudge_7_2026-10-28", "scholarbridge_tg_nudge_7_2026-10-29", "scholarbridge_tg_nudge_8_2026-10-28", "unrelated"],
      7,
      "2026-10-29"
    ),
    ["scholarbridge_tg_nudge_7_2026-10-28"],
    "only this profile's older keys are pruned"
  );
});

check("the reminder is served by the API, not invented by the browser", () => {
  const route = read("src/app/api/telegram/me/route.ts");
  assert.ok(route.includes("nudgeVerdict("), "the verdict is computed server-side");
  assert.ok(route.includes("accountAgeDays(g.session.profile.createdAt)"), "from the profile's real creation date");
  assert.ok(/nudge: \{ show: nudge\.show, reason: nudge\.reason, daysLeft: nudge\.daysLeft \}/.test(route));
  const ui = read("src/components/telegram/TelegramNudge.tsx");
  assert.ok(ui.includes('d?.nudge?.show === true'), "the card obeys the server's verdict");
  assert.ok(ui.includes("nudgeDismissKey(profileId, localDayKey())"), "dismissal is keyed to the profile and today");
  assert.ok(!ui.includes("DISMISS_KEY"), "the old permanent dismissal flag is gone");
  assert.ok(ui.includes("staleDismissKeys("), "old dismissal keys are pruned");
  // And it is placed in the shell, so it meets the student on any screen.
  const home = read("src/app/HomeClient.tsx");
  const shell = home.indexOf("view === \"app\" && activeProfile && (");
  const nudgeAt = home.indexOf("<TelegramNudge");
  assert.ok(nudgeAt > 0, "rendered in the app shell");
  assert.ok(nudgeAt > shell, "inside the app view, above the tab content");
  assert.ok(home.indexOf("<PageTransition") > nudgeAt, "above the page content, so every tab shows it");
});

check("notifications API: PUT/PATCH require auth (IDOR fix stays)", () => {
  const n = read("src/app/api/notifications/route.ts");
  for (const m of ["PUT", "PATCH"]) {
    const i = n.indexOf(`export async function ${m}`);
    if (i < 0) continue;
    const body = n.slice(i, i + 800);
    assert.ok(/authenticate\(|requireProfileAccess\(|requireSession|guard/.test(body), `${m} authenticates`);
  }
});

check("reserved placeholder email cannot be claimed via the profile APIs", () => {
  assert.ok(read("src/app/api/profiles/route.ts").includes("isTelegramPlaceholderEmail("));
  assert.ok(read("src/app/api/profiles/[id]/route.ts").includes("isTelegramPlaceholderEmail("));
});

console.log("\nTelegram — degraded mode (database problems must be diagnosable)");

check("/id is answered without the database, /start is not", () => {
  assert.equal(isStaticCommand("/id"), true);
  assert.equal(isStaticCommand("/id@MyBot"), true);
  assert.equal(isStaticCommand("/chatid"), true);
  assert.equal(isStaticCommand("/start"), false);
  assert.equal(isStaticCommand("id"), false);
  assert.equal(isStaticCommand(undefined), false);
});

check("the chat-id reply exists in every language and names the field", () => {
  for (const lang of ["uz", "ru", "en"] as const) {
    const text = CMD_TEXTS[lang].chatIdText("123456789");
    assert.ok(text.includes("123456789"), `${lang}: number must be echoed`);
    assert.ok(/Admin chat ID/.test(text), `${lang}: must name the field`);
    assert.ok(CMD_TEXTS[lang].dbTrouble.length > 20, `${lang}: dbTrouble must explain the outage`);
  }
});

check("a wrapped driver error is classified, not called \"unclassified\"", () => {
  /**
   * The regression this fixes: Drizzle throws `DrizzleQueryError`, whose own
   * message is the SQL text and whose `cause` holds the Postgres error. Reading
   * only the outer message produced "unknown" for every real failure, and the
   * operator only ever saw "the bootstrap failed for an unclassified reason".
   */
  const pgError = (code: string, message: string) => Object.assign(new Error(message), { code, severity: "ERROR" });
  const wrap = (cause: unknown) => {
    // Same shape as DrizzleQueryError: query text on the outside, reason inside.
    const error = new Error('Failed query: CREATE TABLE IF NOT EXISTS "channel_plan" (...)');
    (error as { cause?: unknown }).cause = cause;
    return error;
  };

  const cases: [string, string, string][] = [
    ["42501", "permission denied for schema public", "permission_denied"],
    ["25006", "cannot execute CREATE TABLE in a read-only transaction", "read_only"],
    ["42P07", 'relation "channel_plan" already exists', "already_exists"],
    ["42703", 'column "lane" of relation "channel_plan" does not exist', "schema_outdated"],
    ["3D000", "database \"scholarbridge\" does not exist", "auth_failed"],
    ["53300", "sorry, too many clients already", "unreachable"],
    ["0A000", "extension \"pgcrypto\" is not available", "unsupported"],
    ["XX000", "something nobody has seen before", "unknown"],
  ];
  for (const [code, message, expected] of cases) {
    const { reason, detail, hint } = classifyDbError(wrap(pgError(code, message)));
    assert.equal(reason, expected, `${code}: expected ${expected}`);
    // The detail must carry the driver's sentence, not the SQL text.
    assert.equal(detail.includes("Failed query"), false, `${code}: detail must not be the query`);
    assert.ok(detail.length > 0, `${code}: detail must say something`);
    assert.ok(hint.length > 20, `${code}: needs an operator hint`);
    // Never leak a connection string, a password or a managed-host name.
    assert.equal(/postgres(ql)?:\/\//i.test(detail), false, `${code}: no DSN`);
  }

  // Nested two levels deep (pg-pool wraps the driver error again).
  const deep = wrap(Object.assign(new Error("Connection terminated unexpectedly"), { cause: pgError("57P01", "terminating connection due to administrator command") }));
  assert.equal(classifyDbError(deep).reason, "unreachable");

  // Secrets and hostnames are scrubbed from the detail.
  const leaky = classifyDbError(wrap(pgError("42501", "permission denied for postgresql://user:pw@db.abc.supabase.co:5432/postgres password=hunter2")));
  assert.equal(leaky.detail.includes("hunter2"), false, "password must be hidden");
  assert.equal(leaky.detail.includes("supabase.co"), false, "host must be hidden");
  assert.equal(leaky.detail.includes("<DATABASE_URL>"), true);

  // A missing *parent* table is not a broken bot table: both DDL sets have
  // foreign keys into the base schema, so on a fresh database the answer must
  // be "the base schema is missing", not "the bot tables failed".
  const missingParent = classifyDbError(
    wrap(pgError("42P01", 'relation "student_profiles" does not exist'))
  );
  assert.equal(missingParent.reason, "core_schema_missing");
  assert.match(missingParent.hint, /base tables|student_profiles/);
  const missingScholarship = classifyDbError(wrap(pgError("42P01", 'relation "scholarships" does not exist')));
  assert.equal(missingScholarship.reason, "core_schema_missing");

  // "Which statement?" is reported by table, never as a wall of SQL.
  assert.equal(statementSubject('CREATE TABLE IF NOT EXISTS "channel_plan" (\n  id serial'), "channel_plan");
  assert.equal(statementSubject("create table if not exists channel_posts (id serial)"), "channel_posts");
  assert.equal(statementSubject('ALTER TABLE "channel_plan" ADD COLUMN IF NOT EXISTS lane text'), "channel_plan");
  assert.equal(statementSubject("CREATE INDEX IF NOT EXISTS idx_plan_date ON channel_plan(plan_date)"), "idx_plan_date");
  assert.equal(statementSubject("SELECT 1"), null);
});

check("every gate reports why, not just that it failed", () => {
  const gate = readFileSync(join(import.meta.dirname, "..", "src/lib/schemaGate.ts"), "utf8");
  // growth/journey/core share this gate; it used to store only a boolean and
  // log `err.message`, which for a Drizzle error is the SQL text.
  assert.match(gate, /classifyDbError\(err\)/);
  assert.match(gate, /entry\.reason = reason/);
  assert.match(gate, /failed \(\$\{reason\}\): \$\{detail\}/, "the log line is the classified one");
  // The classifier lives outside bootstrap.ts so the gate can use it without a cycle.
  assert.ok(readFileSync(join(import.meta.dirname, "..", "src/lib/db/classify.ts"), "utf8").includes("export function classifyDbError"));
  assert.equal(/from "@\/lib\/db\/bootstrap"/.test(gate), false, "no import cycle");

  // The 503 body carries the reason, so the red banner is actionable…
  const growthApi = readFileSync(join(import.meta.dirname, "..", "src/lib/growth/api.ts"), "utf8");
  assert.match(growthApi, /reason: \(status as \{ reason\?: string \| null \}\)\.reason/);
  // …and the client appends it to the message it throws.
  const ui = readFileSync(join(import.meta.dirname, "..", "src/components/ui/growth.tsx"), "utf8");
  assert.match(ui, /const reason = typeof payload\?\.reason === "string"/);
});

check("the bot bootstraps the base schema it depends on", () => {
  const telegramDb = readFileSync(join(import.meta.dirname, "..", "src/lib/telegram/db.ts"), "utf8");
  const channelDb = readFileSync(join(import.meta.dirname, "..", "src/lib/channel/db.ts"), "utf8");
  // Both modules have foreign keys into student_profiles / scholarships, so
  // both must build the base schema first instead of failing on a fresh DB.
  assert.match(telegramDb, /ensureCoreSchema/, "telegram bootstraps the core schema first");
  assert.match(channelDb, /ensureCoreSchema/, "channel bootstraps the core schema first");
  const bootstrap = readFileSync(join(import.meta.dirname, "..", "src/lib/db/bootstrap.ts"), "utf8");
  assert.match(bootstrap, /if \(prerequisite\)/, "the prerequisite runs before the statements");
  assert.match(bootstrap, /prerequisite\(\)\.catch/, "a failing prerequisite never masks the real error");
});

check("a concurrent bootstrap is not reported as a broken panel", () => {
  // Two processes can create the same table at the same moment; the loser gets
  // 42P07. If the schema verifies, that is success — otherwise a duplicate
  // would turn the whole channel panel off until someone pressed Retry.
  const source = readFileSync(join(import.meta.dirname, "..", "src/lib/db/bootstrap.ts"), "utf8");
  assert.match(source, /if \(reason === "already_exists"\)/);
  assert.match(source, /if \(check\.ok\)/, "verify before declaring failure");
  assert.match(source, /treating as ready/, "…and say so in the log");
  // The failing statement is named in the log line, so the next incident is one line.
  assert.match(source, /failed \(\$\{reason\}\) at \$\{subject \?\? "\?"\}/);
});

check("database errors are classified into actionable reasons", () => {
  const cases: [string, string][] = [
    ["cannot execute CREATE TABLE in a read-only transaction", "read_only"],
    ["42501 permission denied for schema public", "permission_denied"],
    ["28P01 password authentication failed for user", "auth_failed"],
    ["53300 too many clients already", "unreachable"],
    ["connect ECONNREFUSED 10.0.0.1:5432", "unreachable"],
    ["something nobody has seen before", "unknown"],
  ];
  for (const [message, expected] of cases) {
    const { reason, hint } = classifyDbError(new Error(message));
    assert.equal(reason, expected, message);
    assert.ok(hint.length > 20, `${expected}: needs an operator hint`);
  }
  // A hint must never leak connection details.
  for (const message of ["connect ECONNREFUSED postgres://u:p@host:5432/db", "password authentication failed for user \"admin\""]) {
    const { hint } = classifyDbError(new Error(message));
    assert.ok(!/postgres:\/\/|:5432|\badmin\b/.test(hint), "hint leaked connection details");
  }
});

asyncChecks.push(["bootstrap reports ready / failed(+reason) / reset, and retries after a minute", async () => {
  let fail = true;
  const ok = createTableBootstrap("test", () => ["create table x(1)"], async () => {
    if (fail) throw new Error("42501 permission denied for schema public");
  });
  assert.equal(ok.status().state, "idle");
  assert.equal(await ok.ensure(), false);
  assert.equal(ok.status().state, "failed");
  assert.equal(ok.status().reason, "permission_denied");
  assert.match(String(ok.status().hint), /CREATE/);
  assert.ok(ok.status().at, "the failure is timestamped for the panel");
  // The failure is memoised for a minute: no repeated DDL on every request.
  fail = false;
  assert.equal(await ok.ensure(), false, "memoised failure is returned without a new attempt");
  ok.reset();
  assert.equal(await ok.ensure(), true);
  assert.equal(ok.status().state, "ready");
  assert.equal(ok.status().reason, null);
}]);

console.log("\nTelegram — schema drift");

const norm = (s: string) =>
  s
    .replace(/--.*$/gm, "")
    .replace(/\s+/g, " ")
    .replace(/\s*([(),;])\s*/g, "$1")
    .trim()
    .toLowerCase();

check("TELEGRAM_DDL matches supabase/add_telegram.sql", () => {
  const sql = read("supabase/add_telegram.sql");
  const want = telegramStatements().map(norm);
  const have = sql
    .split(";")
    .map((s) => norm(s))
    .filter((s) => s && !s.startsWith("begin") && !s.startsWith("commit"));
  for (const stmt of want) assert.ok(have.includes(stmt), `missing in SQL file: ${stmt.slice(0, 70)}…`);
});

check("every drizzle column exists in the DDL", () => {
  const schema = read("src/db/schema.ts");
  const start = schema.indexOf('export const telegramLinks = pgTable("telegram_links"');
  assert.ok(start > 0);
  // The Telegram tables form one contiguous block; stop at the first
  // non-Telegram table declared after it (e.g. the ownership tables).
  const after = schema.slice(start + 1);
  const next = /export const \w+ = pgTable\(\s*"(?!telegram_)/.exec(after);
  const block = schema.slice(start, next ? start + 1 + next.index : undefined);
  const cols = [...block.matchAll(/\b(?:text|integer|bigint|boolean|timestamp|serial)\("([a-z_]+)"/g)].map((m) => m[1]);
  assert.ok(cols.length >= 30, `found ${cols.length} columns`);
  const ddl = TELEGRAM_DDL.toLowerCase();
  for (const c of new Set(cols)) assert.ok(new RegExp(`\\b${c}\\b`).test(ddl), `column ${c} missing in DDL`);
  for (const t of ["telegram_links", "telegram_login_requests", "telegram_messages", "telegram_updates"]) assert.ok(ddl.includes(t));
});

console.log("\nTelegram — i18n");

check("new UI strings exist in en/uz/ru", () => {
  const langs = ["en", "uz", "ru"] as const;
  const msgs = Object.fromEntries(langs.map((l) => [l, JSON.parse(read(`src/i18n/messages/${l}.json`))]));
  const get = (o: any, path: string) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
  const flatten = (o: any, prefix = "", out: Record<string, string> = {}) => {
    for (const [key, value] of Object.entries(o)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === "object") flatten(value, path, out);
      else out[path] = String(value);
    }
    return out;
  };
  const required = [
    "telegram.miniApp.loading",
    "telegram.miniApp.outsideTitle",
    "telegram.miniApp.tabs.home",
    "telegram.miniApp.hello",
    "telegram.miniApp.navigationLabel",
    "telegram.miniApp.gpa",
    "telegram.miniApp.ieltsScore",
    "telegram.miniApp.toeflScore",
    "telegram.loginButton",
    "telegram.errors.wrong_code",
    "telegram.errors.generic",
    "telegram.pageTitle",
    "telegram.nudgeTitle",
    "picker.tabTelegram",
    "bell.title",
    "admin.tab.telegram",
    "admin.desc.telegram",
    "adminTelegram.tokenTitle",
    "adminTelegram.broadcastDone",
    "nav.notifications",
    "navHints.notifications",
    "help.notifications",
  ];
  const enMini = flatten(msgs.en.telegram.miniApp);
  for (const l of langs) {
    for (const k of required) assert.equal(typeof get(msgs[l], k), "string", `${l}: ${k}`);
    const mini = flatten(msgs[l].telegram.miniApp);
    assert.deepEqual(Object.keys(mini).sort(), Object.keys(enMini).sort(), `${l}: Mini App message parity`);
    for (const key of Object.keys(enMini)) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join(",");
      assert.equal(ph(mini[key]), ph(enMini[key]), `${l}: placeholders of telegram.miniApp.${key}`);
    }
    for (const type of TELEGRAM_NOTIFICATION_TYPES) {
      assert.equal(typeof get(msgs[l], `telegram.types.${type}`), "string", `${l}: telegram.types.${type}`);
      assert.equal(typeof get(msgs[l], `telegram.typeHints.${type}`), "string", `${l}: telegram.typeHints.${type}`);
    }
    // Same placeholders in every language.
    for (const k of ["telegram.errors.wrong_code", "adminTelegram.broadcastDone", "telegram.codeSent"]) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) || []).sort().join(",");
      assert.equal(ph(get(msgs[l], k)), ph(get(msgs.en, k)), `${l}: placeholders of ${k}`);
    }
  }
  const miniAppSource = read("src/components/telegram/MiniApp.tsx");
  assert.ok(miniAppSource.includes("dictionaries.en.telegram.miniApp"), "Mini App uses checked-in message dictionaries");
  assert.ok(miniAppSource.includes("formatMessage(t.hello"), "Mini App interpolation uses the shared message formatter");
  assert.match(miniAppSource, /onClick=\{state\.retry\}/, "home dashboard errors have an explicit retry action");
  assert.match(miniAppSource, /setLoadAttempt\(\(value\) => value \+ 1\)/, "catalogue and application failures can be retried in place");
  assert.ok(miniAppSource.includes("{t.retry}"), "retry actions use localized copy rather than a hardcoded label");
  assert.ok(miniAppSource.includes("/api/profiles/${profile.id}"), "Telegram profile details can be edited in-app without opening the website");
  assert.ok(miniAppSource.includes("onProfileUpdated={setProfile}"), "profile changes update the current Mini App session immediately");
  assert.ok(miniAppSource.indexOf("{t.nextSteps}") < miniAppSource.indexOf("Profile readiness summary"), "the home screen puts actionable guidance before dashboard details");
  assert.ok(miniAppSource.includes("onMemoryChange(kind, { input, filter })"), "catalogue search terms and filters survive tab changes");
  assert.ok(miniAppSource.includes("...previous, ...list.filter"), "loading another catalogue page appends rather than replaces results");
  for (const key of ["editProfile", "saveChanges", "cancelChanges", "countriesHint", "gpaScale", "profileSaved"]) {
    assert.equal(typeof enMini[key], "string", `Mini App has localized profile editor copy: ${key}`);
  }
});

check("a forwarded channel post reaches the admin, not the command list", () => {
  // Discovery lives in the Telegram layer, so it is checked here too: the whole
  // point is that it runs before `message` handling.
  const service = read("src/lib/telegram/service.ts");
  const discoveryAt = service.indexOf("await handleChannelDiscovery(update)");
  assert.ok(discoveryAt > 0, "the webhook calls the discovery handler");
  assert.ok(discoveryAt < service.indexOf("const msg = update.message;"), "it runs before message routing");
  // The reply can only go to a human's private chat: a channel has no operator.
  const handler = read("src/lib/telegram/channelDiscovery.ts");
  // The confirmation goes to the sender's private chat or the admin chat —
  // never to the channel itself.
  assert.match(handler, /candidate\.source !== "channel_post"[\s\S]{0,120}String\(senderId\)/, "reply to the sender");
  assert.match(handler, /current\.adminChatId\.trim\(\) \|\| null/, "otherwise the admin chat");
  assert.ok(!/tgSendMessage\([^)]*candidate\.id/.test(handler), "never into the channel");
  assert.ok(handler.includes("isAdmin"), "only an admin can connect a channel");
  // Its text bank is Uzbek and reviewable, not generated.
  const rules = read("src/lib/channel/discovery.ts");
  assert.ok(rules.includes("DISCOVERY_TEXTS"));
  for (const key of ["title", "candidate", "connected", "nextInPanel", "noAdminChat", "botNotAdmin", "modeApproval"]) {
    assert.ok(rules.includes(`  ${key}:`), `DISCOVERY_TEXTS.${key}`);
  }
  assert.ok(!/\bopenai\b|\bgroq\b|generateText/i.test(rules + handler), "no model call in discovery");
});

function summary() {
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    for (const f of failures) console.log(`  - ${f}`);
    process.exit(1);
  }
}

// The bootstrap state machine is async; everything else above is sync.
(async () => {
  for (const [name, fn] of asyncChecks) await checkAsync(name, fn);
  summary();
})();
