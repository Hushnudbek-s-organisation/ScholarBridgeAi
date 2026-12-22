import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { studentProfiles } from "@/db/schema";
import { isSecureContext } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { privateNoStoreJson } from "@/lib/apiResponse";
import type { GoogleIdentity } from "./identity";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Pending = { subject: string; email: string; link_profile_id: number | null };

const freshId = () => randomBytes(32).toString("base64url");
const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
const digest = (binding: string) => createHash("sha256").update(binding).digest("hex");
const cookieName = (req: Request) => isSecureContext(req) ? "__Host-sb_google" : "sb_google";

function bindingCookie(req: Request): string | null {
  const prefix = cookieName(req) + "=";
  const cookie = req.headers.get("cookie")?.split(";").map(part => part.trim()).find(part => part.startsWith(prefix));
  const value = cookie?.slice(prefix.length);
  return isId(value) ? value : null;
}

/** Challenges are bound to this browser and unique per button, including
 * when several tabs share a browser. No provider tokens are stored. */
export async function beginGoogleFlow(req: Request, clientId: string) {
  const binding = bindingCookie(req) ?? freshId();
  const nonce = freshId();
  await db.execute(sql`WITH expired AS (
    DELETE FROM scholarbridge_auth.google_flows WHERE expires_at <= now()
  )
  INSERT INTO scholarbridge_auth.google_flows (id, browser_hash, expires_at)
    VALUES (${nonce}, ${digest(binding)}, now() + interval '15 minutes')`);
  const response = privateNoStoreJson({ clientId, nonce });
  response.cookies.set(cookieName(req), binding, {
    httpOnly: true, secure: isSecureContext(req), sameSite: "strict", path: "/", maxAge: 3600,
  });
  return response;
}

export async function acceptGoogleIdentity(req: Request, identity: GoogleIdentity) {
  const binding = bindingCookie(req);
  if (!binding) return null;
  const browserHash = digest(binding);
  const { nonce, subject, email, name } = identity;
  return db.transaction(async tx => {
    // A signed credential is usable exactly once, even across app instances.
    const used = await tx.execute(sql`DELETE FROM scholarbridge_auth.google_flows
      WHERE id = ${nonce} AND browser_hash = ${browserHash} AND expires_at > now()
      AND subject IS NULL RETURNING id`);
    if (!used.rows.length) return null;

    const linked = await tx.execute<{ profile_id: number }>(sql`SELECT profile_id
      FROM scholarbridge_auth.google_identities WHERE subject = ${subject}`);
    if (linked.rows[0]) {
      const [profile] = await tx.select().from(studentProfiles)
        .where(eq(studentProfiles.id, linked.rows[0].profile_id)).limit(1);
      return profile ? { kind: "login" as const, profile } : null;
    }

    // Legacy registration did not check mailbox ownership. An email match
    // can only select the account for an explicit password challenge.
    const [existing] = await tx.select({ id: studentProfiles.id }).from(studentProfiles)
      .where(sql`lower(${studentProfiles.email}) = ${email}`).limit(1);
    const proof = freshId();
    await tx.execute(sql`INSERT INTO scholarbridge_auth.google_flows
      (id, browser_hash, expires_at, subject, email, link_profile_id)
      VALUES (${proof}, ${browserHash}, now() + interval '30 minutes', ${subject}, ${email}, ${existing?.id ?? null})`);
    return { kind: existing ? "link" as const : "signup" as const, proof, email, name };
  });
}

async function lockedProof(tx: Tx, req: Request, proof: unknown): Promise<Pending | null> {
  const binding = bindingCookie(req);
  if (!binding || !isId(proof)) return null;
  const result = await tx.execute<Pending>(sql`SELECT subject, email, link_profile_id
    FROM scholarbridge_auth.google_flows WHERE id = ${proof} AND browser_hash = ${digest(binding)}
    AND subject IS NOT NULL AND expires_at > now() FOR UPDATE`);
  return result.rows[0] ?? null;
}

async function attach(tx: Tx, proof: string, subject: string, profileId: number) {
  await tx.execute(sql`INSERT INTO scholarbridge_auth.google_identities (subject, profile_id)
    VALUES (${subject}, ${profileId})`);
  await tx.execute(sql`DELETE FROM scholarbridge_auth.google_flows WHERE id = ${proof}`);
}

export async function linkGoogleIdentity(
  req: Request, proof: string, email: string, password: string,
) {
  return db.transaction(async tx => {
    const pending = await lockedProof(tx, req, proof);
    if (!pending?.link_profile_id || pending.email !== email) return null;
    const [profile] = await tx.select().from(studentProfiles)
      .where(and(eq(studentProfiles.id, pending.link_profile_id), sql`lower(${studentProfiles.email}) = ${email}`))
      .for("update");
    if (!profile?.passwordHash || !verifyPassword(password, profile.passwordHash)) return null;
    await attach(tx, proof, pending.subject, profile.id);
    return profile;
  });
}

/** Insert the student and consume the verified identity in the same commit.
 * If a concurrent registration wins, neither an orphan account nor a new
 * password can be left behind. The email comes from the verified Google ID. */
export async function createGoogleProfile(
  req: Request, proof: unknown, values: typeof studentProfiles.$inferInsert,
) {
  if (!isId(proof)) return null;
  return db.transaction(async tx => {
    const pending = await lockedProof(tx, req, proof);
    if (!pending || pending.link_profile_id !== null || pending.email !== values.email) return null;
    const [existing] = await tx.select({ id: studentProfiles.id }).from(studentProfiles)
      .where(sql`lower(${studentProfiles.email}) = ${pending.email}`).limit(1);
    if (existing) return "taken" as const;
    const [profile] = await tx.insert(studentProfiles).values({
      ...values, email: pending.email, passwordHash: null, passwordChangedAt: null, isAdmin: false,
    }).returning();
    await attach(tx, proof, pending.subject, profile.id);
    return profile;
  });
}
