import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { runInNewContext } from "node:vm";
import { codeMessage } from "../../src/lib/codeMessage";
import { deliveryConfig, mailConfigured, missingMailEnv } from "../../src/lib/mail";
import { buildResetEmail, createResetToken, resetLinkFor } from "../../src/lib/passwordReset";
import { sendScriptMail } from "../../src/lib/scriptMail";
import { accountMailSource } from "../render-account-mail";

/** Execute the exact deployable template against an in-memory Google runtime.
 * No environment values, Google APIs or student mailboxes are used. */
export async function checkAccountMail() {
  const origin = "https://app.example.test";
  const config = { url: "https://script.google.com/macros/s/" + "x".repeat(72) + "/exec", secret: randomBytes(32).toString("base64url") };
  const env = { MAIL_SCRIPT_URL: config.url, MAIL_SCRIPT_SECRET: config.secret };
  const smtp = { SMTP_HOST: "smtp.x.test", MAIL_FROM: "noreply@x.test" };
  assert.deepEqual(deliveryConfig({ ...env, ...smtp }), config);
  assert.deepEqual(missingMailEnv(env), []);
  assert.deepEqual(missingMailEnv({ ...smtp, MAIL_SCRIPT_URL: config.url }), ["MAIL_SCRIPT_SECRET"]);
  assert.equal(mailConfigured({ ...smtp, MAIL_SCRIPT_SECRET: config.secret }), false);
  for (const url of ["http://script.google.com/", config.url + "?debug=1", config.url.replace(".com", ".com.example.test")]) {
    assert.equal(mailConfigured({ ...env, MAIL_SCRIPT_URL: url }), false);
  }

  const hash = (s: string) => createHash("sha256").update(s).digest();
  const source = accountMailSource(origin, hash(config.secret).toString("hex"));
  assert.ok(!source.includes(config.secret));
  assert.doesNotMatch(source, /GmailApp|UrlFetchApp|DriveApp|console|Logger/);
  const sent: Array<{to: string; subject: string; body: string}> = [];
  const cache = new Set<string>();
  let quota = 100;
  const execute = runInNewContext(source + "\ndoPost", {
    Utilities: { DigestAlgorithm: {}, Charset: {}, computeDigest: (_: unknown, key: string) => Array.from(new Int8Array(hash(key))) },
    ContentService: { MimeType: {}, createTextOutput: (json: string) => ({ setMimeType: () => JSON.parse(json) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (id: string) => cache.has(id), put: (id: string) => cache.add(id) }) },
    MailApp: { getRemainingDailyQuota: () => quota, sendEmail: (mail: typeof sent[number]) => sent.push(mail) },
  }) as (e: object) => {status: string; id?: string};
  const post = (contents: string) => execute({ postData: { contents } });
  const to = "student+mail@example.test";
  const message = { to, ...codeMessage("001203", "en") };
  const packet = { ...message, id: randomUUID(), key: config.secret, at: Date.now() };
  for (const bad of [
    { at: Date.now() - 120_000 }, { key: "x".repeat(43) }, { key: "" }, { to: to + ",other@example.test" },
    { subject: "Unexpected mail" }, { text: message.text + "\nOther text" }, { text: message.text.replace("001203", "12x345") },
    buildResetEmail({ appName: "ScholarBridge", link: resetLinkFor("https://different.example.test", createResetToken().token)! }),
  ]) assert.equal(post(JSON.stringify({ ...packet, ...bad })).status, "denied");
  assert.equal(sent.length, 0);
  assert.equal(post(JSON.stringify(packet)).status, "sent");
  assert.equal(post(JSON.stringify(packet)).status, "duplicate");
  assert.equal(sent.length, 1);

  const receiptUrl = "https://script.googleusercontent.com/macros/echo?user_content_key=fake";
  let receipt: ReturnType<typeof post> | undefined;
  const request: typeof fetch = async (url, init) => {
    assert.equal(init?.redirect, "manual");
    assert.equal(init.cache, "no-store");
    if (init.method === "POST") {
      assert.equal(url, config.url);
      receipt = post(String(init.body));
      return Response.redirect(receiptUrl, 302);
    }
    assert.equal(String(url), receiptUrl);
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.equal(init.headers, undefined);
    return Response.json(receipt);
  };
  for (const locale of ["uz", "ru", "en"]) {
    const link = resetLinkFor(origin, createResetToken().token)!;
    for (const template of [codeMessage("000008", locale), buildResetEmail({ appName: "ScholarBridge", locale, link })]) {
      assert.deepEqual(await sendScriptMail({ to, ...template }, config, request), { ok: true });
      assert.equal(sent.at(-1)?.subject, template.subject);
      assert.equal(sent.at(-1)?.body, template.text);
      assert.equal(sent.at(-1)?.to, to);
    }
  }
  quota = 0;
  assert.deepEqual(await sendScriptMail(message, config, request), { ok: false, reason: "quota_exhausted" });
  assert.equal(sent.length, 7);
  for (const response of [Response.redirect("https://example.test", 302), Response.redirect(receiptUrl, 307),
    Response.json({ status: "sent", id: randomUUID() }), new Response("Sign in"), new Response(null, { status: 403 })]) {
    let calls = 0;
    const result = await sendScriptMail(message, config, async () => { calls++; return response; });
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
  }
  const fail = await sendScriptMail(message, config, async () => { throw Error(config.secret); });
  assert.deepEqual(fail, { ok: false, reason: "delivery_failed" });
}
