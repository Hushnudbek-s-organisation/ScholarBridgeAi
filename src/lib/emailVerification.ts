import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { sessionSecret } from "@/lib/auth";
import { isTelegramPlaceholderEmail } from "@/lib/telegram/placeholder";
import { sendMail } from "@/lib/mail";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type VerificationPurpose = "signup" | `change:${number}`;
const ttl = 600;
const newId = () => randomBytes(32).toString("base64url");
const idShape = /^[\w-]{43}$/;

export function normalizedMailbox(value: unknown): string | null {
  if (typeof value !== "string" || /[\x00-\x1f\x7f]/.test(value)) return null;
  const email = value.trim().toLowerCase();
  const parts = email.split("@");
  if (email.length > 254 || parts.length !== 2 || isTelegramPlaceholderEmail(email)) return null;
  const [local, domain] = parts;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/.test(local) ||
      local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return null;
  return email;
}

// A leaked database alone must not let someone try all six-digit codes.
function keyed(...parts: string[]) {
  return createHmac("sha256", sessionSecret()).update(JSON.stringify(["email-verification-v1", ...parts])).digest("hex");
}
export const addressKey = (address: string) => keyed("address", address);

export function codeMessage(code: string, locale: unknown) {
  const [subject, intro, expiry, safety] = locale === "uz"
    ? ["ScholarBridgeAI tasdiqlash kodi", "Tasdiqlash kodingiz", "Kod 10 daqiqa amal qiladi.", "Kodni hech kimga bermang. Kodni siz so‘ramagan bo‘lsangiz, xabarni eʼtiborsiz qoldiring."]
    : locale === "ru"
      ? ["Код подтверждения ScholarBridgeAI", "Ваш код подтверждения", "Код действует 10 минут.", "Никому не сообщайте код. Если вы его не запрашивали, проигнорируйте это письмо."]
      : ["Your ScholarBridgeAI verification code", "Your verification code", "This code expires in 10 minutes.", "Do not share it with anyone. If you didn’t request it, you can ignore this email."];
  return { subject, text: `${intro}\n\n${code}\n\n${expiry}\n${safety}\n\nScholarBridgeAI` };
}

/** Reserve the address before sending. Even two concurrent requests from
 * different servers cannot deliver two different active codes. */
export async function issueEmailCode(
  email: string, purpose: VerificationPurpose, locale: unknown, deliver = sendMail,
) {
  const key = addressKey(email);
  const requestId = newId();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const codeHash = keyed("code", purpose, key, requestId, code);
  const reserved = await db.execute(sql`
    WITH expired AS (
      DELETE FROM scholarbridge_auth.email_challenges
      WHERE expires_at <= now() AND email_key <> ${key}
    )
    INSERT INTO scholarbridge_auth.email_challenges AS pending
      (email_key, request_id, code_hash, expires_at)
    VALUES (${key}, ${requestId}, ${codeHash}, now() + interval '10 minutes')
    ON CONFLICT (email_key) DO UPDATE SET
      request_id = excluded.request_id, code_hash = excluded.code_hash, proof_hash = NULL,
      attempts_left = 5, sent_at = now(), expires_at = excluded.expires_at
    WHERE pending.sent_at <= now() - interval '60 seconds'
    RETURNING request_id`);
  if (!reserved.rows.length) return { status: "cooldown" as const };
  const result = await deliver({ to: email, ...codeMessage(code, locale) }).catch(() => ({ ok: false, reason: "failed" }));
  if (!result.ok) {
    await db.execute(sql`DELETE FROM scholarbridge_auth.email_challenges
      WHERE request_id = ${requestId}`);
    console.warn("[auth] verification delivery failed", result.reason);
    return { status: "unavailable" as const };
  }
  return { status: "sent" as const, requestId, expiresIn: ttl, resendIn: 60 };
}

export async function verifyEmailCode(
  email: string, purpose: VerificationPurpose, requestId: unknown, code: unknown,
) {
  if (typeof requestId !== "string" || !idShape.test(requestId) ||
      typeof code !== "string" || !/^[0-9]{6}$/.test(code)) return null;
  const key = addressKey(email);
  return db.transaction(async tx => {
    const { rows } = await tx.execute<{ code_hash: string }>(sql`
      SELECT code_hash FROM scholarbridge_auth.email_challenges
      WHERE email_key = ${key} AND request_id = ${requestId}
        AND code_hash IS NOT NULL AND attempts_left > 0 AND expires_at > now()
      FOR UPDATE`);
    if (!rows.length) return null;
    const candidate = keyed("code", purpose, key, requestId, code);
    if (!timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(rows[0].code_hash, "hex"))) {
      await tx.execute(sql`UPDATE scholarbridge_auth.email_challenges SET attempts_left = attempts_left - 1
        WHERE email_key = ${key}`);
      return null;
    }
    const proof = newId();
    await tx.execute(sql`UPDATE scholarbridge_auth.email_challenges SET
      code_hash = NULL, proof_hash = ${keyed("proof", purpose, key, proof)},
      expires_at = now() + interval '10 minutes' WHERE email_key = ${key}`);
    return proof;
  });
}

/** A proof may authorize exactly one database change and only for the
 * address and purpose verified. A failed profile write rolls it back. */
export async function consumeEmailProof(
  tx: Tx, email: string, purpose: VerificationPurpose, proof: unknown,
): Promise<boolean> {
  if (typeof proof !== "string" || !idShape.test(proof)) return false;
  const key = addressKey(email);
  const used = await tx.execute(sql`DELETE FROM scholarbridge_auth.email_challenges
    WHERE email_key = ${key} AND proof_hash = ${keyed("proof", purpose, key, proof)}
    AND expires_at > now() RETURNING request_id`);
  return used.rows.length === 1;
}
