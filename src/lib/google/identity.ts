import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";

// A shared verifier caches Google's public signing certificates. Never accept
// caller-selected signing keys, client IDs, token endpoints or profile data.
const verifier = new OAuth2Client();

export interface GoogleIdentity {
  subject: string;
  email: string;
  name: string;
  nonce: string;
}

type Claims = TokenPayload & { nonce?: unknown; azp?: string };

/** Called only after the Google library verifies the signed ID token. */
export function identityFromClaims(
  claims: Claims | undefined, audience: string, now = Math.floor(Date.now() / 1000),
): GoogleIdentity | null {
  if (!claims || !["accounts.google.com", "https://accounts.google.com"].includes(claims.iss) ||
      claims.aud !== audience || (claims.azp !== undefined && claims.azp !== audience) ||
      !Number.isSafeInteger(claims.exp) || claims.exp <= now ||
      !Number.isSafeInteger(claims.iat) || claims.iat < now - 900 || claims.iat > now + 60 ||
      typeof claims.nonce !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(claims.nonce) ||
      typeof claims.sub !== "string" || !/^[!-~]{1,255}$/.test(claims.sub) ||
      typeof claims.email !== "string" || claims.email_verified !== true) return null;

  const email = claims.email.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ||
      isTelegramPlaceholderEmail(email)) return null;
  // Google may have verified a third-party address years ago. Without a
  // separate mailbox challenge, accept only Gmail and managed Workspace.
  if (!email.endsWith("@gmail.com") && !(typeof claims.hd === "string" && claims.hd.trim())) return null;
  const name = typeof claims.name === "string" ? claims.name.trim().slice(0, 120) : "";
  return { subject: claims.sub, email, name, nonce: claims.nonce };
}

export async function verifyGoogleCredential(credential: unknown, audience: string) {
  if (typeof credential !== "string" || credential.length > 12_288 ||
      !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(credential)) return null;
  try {
    const ticket = await verifier.verifyIdToken({ idToken: credential, audience });
    return identityFromClaims(ticket.getPayload(), audience);
  } catch {
    // Provider error objects can contain the entire credential.
    return null;
  }
}
