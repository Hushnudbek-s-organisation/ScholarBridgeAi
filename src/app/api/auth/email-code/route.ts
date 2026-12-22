import { authenticate } from "@/lib/auth";
import { privateNoStoreJson } from "@/lib/apiResponse";
import {
  addressKey, issueEmailCode, normalizedMailbox, verifyEmailCode, type VerificationPurpose,
} from "@/lib/emailVerification";
import { readJsonBody } from "@/lib/request";
import { clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { checkSharedRateLimit } from "@/lib/rate-limit-shared";

export const dynamic = "force-dynamic";
const fail = (code: string, status = 400) => privateNoStoreJson({ code }, { status });

export async function POST(req: Request) {
  if (!req.headers.get("origin") || !/^application\/json(?:;|$)/i.test(req.headers.get("content-type") ?? "") ||
      ![null, "same-origin"].includes(req.headers.get("sec-fetch-site"))) return fail("cross_site_request", 403);

  try {
    const parsed = await readJsonBody<Record<string, unknown>>(req, 4096);
    if (!parsed.ok) return fail(parsed.code, parsed.status);
    const { action, purpose, code, locale, requestId } = parsed.body;
    const email = normalizedMailbox(parsed.body.email);
    if (!email) return fail("invalid_email");
    if (action !== "send" && action !== "verify") return fail("invalid_request");
    let scope: VerificationPurpose = "signup";
    if (purpose === "change") {
      const user = await authenticate(req);
      if (!user.ok) return fail(user.code, user.status);
      scope = `change:${user.session.profile.id}`;
    } else if (purpose !== "signup") return fail("invalid_request");

    const sending = action === "send";
    for (const [key, limit] of [
      [`ip:${clientIp(req)}`, sending ? 15 : 40],
      [`email:${addressKey(email)}`, sending ? 5 : 20],
    ] as const) {
      const budget = await checkSharedRateLimit(`email-code:${action}:${key}`, { limit, windowMs: 3600_000 }, "closed");
      if (!budget.ok) return rateLimitedResponse(budget.retryAfterSec);
    }
    if (sending) {
      const result = await issueEmailCode(email, scope, locale);
      if (result.status === "cooldown") return rateLimitedResponse(60);
      if (result.status !== "sent") return fail("mail_unavailable", 503);
      return privateNoStoreJson(result);
    }
    const proof = await verifyEmailCode(email, scope, requestId, code);
    return proof ? privateNoStoreJson({ proof, email }) : fail("invalid_code", 400);
  } catch {
    // Do not include mail, SQL or provider details in a public response.
    return fail("unavailable", 503);
  }
}
