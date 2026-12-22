import { after } from "next/server";
import { checkSessionRecord, sessionCookieFromToken, signSessionToken } from "@/lib/auth";
import { privateNoStoreJson } from "@/lib/apiResponse";
import { ensureCoreSchema } from "@/lib/core/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { googleClientId } from "@/lib/google/config";
import { beginGoogleFlow, acceptGoogleIdentity, linkGoogleIdentity } from "@/lib/google/flows";
import { verifyGoogleCredential } from "@/lib/google/identity";
import { sanitizeProfile } from "@/lib/password";
import { LIMITS, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { checkSharedRateLimit, clearSharedRateLimit } from "@/lib/rate-limit-shared";
import { readJsonBody } from "@/lib/request";
import { sendLoginAlert } from "@/lib/telegram/service";
import type { studentProfiles } from "@/db/schema";

export const dynamic = "force-dynamic";

const fail = (code: string, status = 400) => privateNoStoreJson({ code }, { status });

async function signedIn(req: Request, profile: typeof studentProfiles.$inferSelect) {
  const token = signSessionToken(profile);
  const state = await checkSessionRecord(token, profile.id, {
    scope: "web", userAgent: req.headers.get("user-agent"), ip: clientIp(req),
  });
  if (state !== "ok") return fail("unavailable", 503);
  after(() => sendLoginAlert(profile.id));
  const response = privateNoStoreJson({
    profile: sanitizeProfile(profile),
    session: { profileId: profile.id, isAdmin: Boolean(profile.isAdmin) },
  });
  response.headers.set("Set-Cookie", sessionCookieFromToken(token, req));
  return response;
}

export async function POST(req: Request) {
  const clientId = googleClientId();
  if (!clientId) return fail("unavailable", 503);
  // Only same-origin JSON requests from our UI. The proxy also checks Origin.
  if (!req.headers.get("origin") || !/^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "") ||
      ![null, "same-origin"].includes(req.headers.get("sec-fetch-site"))) return fail("cross_site_request", 403);
  try {
    const parsed = await readJsonBody<Record<string, unknown>>(req, 16 * 1024);
    if (!parsed.ok) return fail(parsed.code, parsed.status);
    const { action, credential, proof, email, password } = parsed.body;
    const ip = clientIp(req);
    if (action === "link") {
      if (typeof proof !== "string" || typeof email !== "string" || email.length > 320 ||
          typeof password !== "string" || !password.trim() || password.length > 1024) return fail("invalid_credentials", 401);
      // Share the password budget with ordinary sign-in. A second front door
      // must not double the number of password guesses.
      const normalized = email.trim().toLowerCase();
      const keys = [`signin:ip:${ip}`, `signin:email:${normalized}`];
      for (const key of keys) {
        const limit = await checkSharedRateLimit(key, LIMITS.signIn, "closed");
        if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec);
      }
      const profile = await linkGoogleIdentity(req, proof, normalized, password);
      if (!profile) return fail("invalid_credentials", 401);
      await Promise.all(keys.map(key => clearSharedRateLimit(key)));
      return await signedIn(req, profile);
    }

    if (action !== "begin" && action !== "verify") return fail("invalid_request");
    const limit = await checkSharedRateLimit(`google:${action}:${ip}`, {
      limit: action === "begin" ? 60 : 20, windowMs: 15 * 60_000,
    }, "closed");
    if (!limit.ok) return rateLimitedResponse(limit.retryAfterSec);
    if (action === "begin") return await beginGoogleFlow(req, clientId);

    const identity = await verifyGoogleCredential(credential, clientId);
    if (!identity) return fail("google_unverified", 401);
    await ensureCoreSchema();
    const result = await acceptGoogleIdentity(req, identity);
    if (!result) return fail("google_expired", 401);
    if (result.kind === "login") return await signedIn(req, result.profile);
    return privateNoStoreJson(result);
  } catch (error) {
    if (isUniqueViolation(error)) return fail("google_conflict", 409);
    // Never log raw provider or SQL errors containing credentials or claims.
    return fail("unavailable", 503);
  }
}
