/** Integration cases. Call only from check-integration's disposable DB. */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, sign } from "node:crypto";
import { OAuth2Client } from "google-auth-library";
import { db, pool } from "../src/db";
import { studentProfiles } from "../src/db/schema";
import { hashPassword } from "../src/lib/password";
import { POST as signup } from "../src/app/api/profiles/route";
import { POST as google } from "../src/app/api/auth/google/route";
import { acceptGoogleIdentity, beginGoogleFlow, linkGoogleIdentity } from "../src/lib/google/flows";
import { verifyGoogleCredential } from "../src/lib/google/identity";
import { addressKey, consumeEmailProof, issueEmailCode, normalizedMailbox, verifyEmailCode } from "../src/lib/emailVerification";

export async function testVerifiedSignup() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/(?:sbtest|sb_e2e_\d+)$/);
  const schema = readFileSync("supabase/add_google_sign_in.sql", "utf8");
  await pool.query(schema);
  await pool.query(schema);
  const origin = "https://scholarbridge.example";
  function request(body: object, cookie = "") {
    return new Request(origin + "/api/test", { method: "POST", body: JSON.stringify(body),
      headers: { origin, cookie, "content-type": "application/json", "x-real-ip": "198.51.100.197" } });
  }

  const email = "email-proof+1@example.test";
  const password = "Local Signup Test 2026";
  const payload = { email, name: "Verification Test", password };
  assert.equal(normalizedMailbox(" Email-Proof+1@EXAMPLE.TEST "), email);
  for (const bad of ["x@y.z", "x\n@a.test", "a@b.test,c@d.test", "Name<abc@test.dev>", "a@telegram.scholarbridge.local"]) {
    assert.equal(normalizedMailbox(bad), null);
  }
  assert.equal((await signup(request(payload))).status, 403);
  assert.equal((await signup(request({ ...payload, emailVerified: true, code: "123456" }))).status, 403);

  const received: string[] = [];
  const send = () => issueEmailCode(email, "signup", "uz", async message => {
    assert.equal(message.to, email);
    assert.match(message.text, /10 daqiqa/);
    received.push(message.text.match(/\b\d{6}\b/)![0]);
    return { ok: true };
  });
  const first = await send();
  assert.equal(first.status, "sent");
  assert.equal((await send()).status, "cooldown");
  assert.equal(received.length, 1);
  const inspect = async () => (await pool.query(
    "select * from scholarbridge_auth.email_challenges where email_key=$1", [addressKey(email)],
  )).rows[0];
  assert.notEqual((await inspect()).code_hash, received[0]);
  assert.equal(await verifyEmailCode(email, "signup", "mismatched", received[0]), null);
  const wrong = received[0] === "111111" ? "222222" : "111111";
  await Promise.all(Array.from({ length: 6 }, () => verifyEmailCode(email, "signup", first.requestId, wrong)));
  assert.equal((await inspect()).attempts_left, 0);
  assert.equal(await verifyEmailCode(email, "signup", first.requestId, received[0]), null);
  async function elapsed() {
    await pool.query("update scholarbridge_auth.email_challenges set sent_at=now()-interval '2 minutes' where email_key=$1", [addressKey(email)]);
  }
  await elapsed();
  const second = await send();
  assert.equal(second.status, "sent");
  assert.equal(await verifyEmailCode(email, "signup", first.requestId, received[0]), null);
  await pool.query("update scholarbridge_auth.email_challenges set expires_at=now()-interval '1 second' where email_key=$1", [addressKey(email)]);
  assert.equal(await verifyEmailCode(email, "signup", second.requestId, received[1]), null);
  await elapsed();
  const latest = await send();
  assert.equal(latest.status, "sent");
  assert.equal(await verifyEmailCode(email, "change:1", latest.requestId, received[2]), null);
  const outcomes = await Promise.all([1,2].map(() => verifyEmailCode(email, "signup", latest.requestId, received[2])));
  assert.equal(outcomes.filter(Boolean).length, 1);
  const proof = outcomes.find(Boolean)!;
  assert.equal((await inspect()).code_hash, null);
  assert.equal(await db.transaction(tx => consumeEmailProof(tx, email, "change:1", proof)), false);
  assert.equal((await signup(request({ ...payload, email: "different@example.test", emailProof: proof }))).status, 403);
  const created = await signup(request({ ...payload, emailProof: proof, isAdmin: true }));
  assert.equal(created.status, 200);
  assert.ok(created.headers.get("set-cookie")?.includes("sb_session="));
  const student = (await created.json()).profile;
  assert.equal(student.email, email);
  assert.equal(student.isAdmin, false);
  assert.equal("passwordHash" in student, false);
  assert.equal((await signup(request({ ...payload, emailProof: proof }))).status, 403);
  assert.equal(await inspect(), undefined);
  const failed = await issueEmailCode(email, "signup", "en", async () => ({ ok: false, reason: "timeout" }));
  assert.equal(failed.status, "unavailable");
  assert.equal(await inspect(), undefined);

  // Exercise the actual Google SDK verifier against a local issuer fixture.
  // The only test double is its certificate fetch, never the verification.
  const original = OAuth2Client.prototype.getFederatedSignonCertsAsync;
  const clientId = "1234567890-localtest.apps.googleusercontent.com";
  const previousId = process.env.GOOGLE_CLIENT_ID;
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const unix = Math.floor(Date.now() / 1000);
  const jwt = (claims: object) => {
    const part = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const unsigned = part({ alg: "RS256", kid: "fixture" }) + "." + part({
      aud: clientId, sub: "1000012345", iss: "https://accounts.google.com", name: "Identity Test",
      email: "google-signup@example.test", hd: "example.test", email_verified: true,
      iat: unix - 1, exp: unix + 3600, ...claims,
    });
    return unsigned + "." + sign("RSA-SHA256", Buffer.from(unsigned), privateKey).toString("base64url");
  };
  try {
    process.env.GOOGLE_CLIENT_ID = clientId;
    OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => ({
      format: "PEM" as Awaited<ReturnType<typeof original>>["format"],
      certs: { fixture: publicKey.export({ format: "pem", type: "spki" }).toString() },
    });
    async function challenge() {
      const response = await beginGoogleFlow(request({}), clientId);
      const nonce = (await response.json()).nonce;
      const cookie = response.headers.get("set-cookie")!.split(";")[0];
      return { nonce, cookie };
    }
    const { nonce, cookie } = await challenge();
    for (const claims of [{ aud: "wrong" }, { iss: "wrong" }, { exp: unix - 10 },
      { email_verified: false }, { sub: "" }, { hd: undefined }, { nonce: "invalid" }, { azp: "another" }]) {
      assert.equal(await verifyGoogleCredential(jwt({ nonce, ...claims }), clientId), null);
    }
    const token = jwt({ nonce });
    assert.equal(await verifyGoogleCredential(token.slice(0,-8) + "AAAAAAAA", clientId), null);
    const signupRequest = { action: "verify", credential: token };
    assert.equal((await google(request(signupRequest))).status, 401);
    const verified = await google(request(signupRequest, cookie));
    assert.equal(verified.status, 200);
    const pending = await verified.json();
    assert.equal(pending.kind, "signup");
    assert.equal(verified.headers.has("set-cookie"), false);
    assert.equal((await google(request(signupRequest, cookie))).status, 401);
    const signupBody = { name: "Google Test", email: pending.email, googleProof: pending.proof, isAdmin: true, password };
    assert.equal((await signup(request(signupBody))).status, 403);
    assert.equal((await signup(request({ ...signupBody, email }, cookie))).status, 403);
    const enrolled = await signup(request(signupBody, cookie));
    assert.equal(enrolled.status, 200);
    const account = (await enrolled.json()).profile;
    assert.equal(account.isAdmin, false);
    assert.ok(enrolled.headers.get("set-cookie")?.includes("sb_session="));
    const fresh = await challenge();
    const returning = await verifyGoogleCredential(jwt({ nonce: fresh.nonce, email: "renamed@example.test" }), clientId);
    const login = await acceptGoogleIdentity(request({}, fresh.cookie), returning!);
    assert.equal(login?.kind, "login");
    if (login?.kind === "login") {
      assert.equal(login.profile.id, account.id);
      assert.equal(login.profile.passwordHash, null);
    }
    const [legacy] = await db.insert(studentProfiles).values({
      email: "legacy-proof@example.test", name: "Legacy Test", passwordHash: hashPassword(password),
    }).returning();
    const link = await challenge();
    const linking = await google(request({ action: "verify", credential: jwt({
      nonce: link.nonce, email: legacy.email, sub: "2000023456",
    }) }, link.cookie));
    const result = await linking.json();
    assert.equal(result.kind, "link");
    assert.equal(linking.headers.has("set-cookie"), false);
    const linkReq = request({}, link.cookie);
    assert.equal(await linkGoogleIdentity(linkReq, result.proof, legacy.email, "incorrect"), null);
    const linked = await linkGoogleIdentity(linkReq, result.proof, legacy.email, password);
    assert.equal(linked?.id, legacy.id);
    assert.equal(await linkGoogleIdentity(linkReq, result.proof, legacy.email, password), null);
  } finally {
    OAuth2Client.prototype.getFederatedSignonCertsAsync = original;
    if (previousId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = previousId;
  }
}
