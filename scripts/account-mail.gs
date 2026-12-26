// Deploy the output of render-account-mail.ts. Scope: script.send_mail only.
const keyDigest = "REPLACE_KEY_DIGEST";
const templates = /* TEMPLATES */ [];

function authorized_(key) {
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key) || keyDigest.length !== 64) return false;
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8);
  const digest = bytes.map(b => ("0" + (b & 255).toString(16)).slice(-2)).join("");
  let mismatch = 0;
  for (let i = 0; i < 64; i++) mismatch |= digest.charCodeAt(i) ^ keyDigest.charCodeAt(i);
  return mismatch === 0;
}

// Only the code or reset token may vary. The reset origin, wording and
// subjects are pinned when this script is built. No free-form content.
function allowed_(m) {
  if (typeof m.to !== "string" || m.to.length > 254 ||
      !/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]{1,64}@(?:[a-z0-9-]+\.)+[a-z]{2,63}$/i.test(m.to)) return false;
  const t = templates.find(item => item.subject === m.subject);
  if (!t || typeof m.text !== "string") return false;
  const [before, after] = t.text.split("{value}");
  const value = m.text.slice(before.length, before.length + (t.code ? 6 : 43));
  return (t.code ? /^\d{6}$/ : /^[A-Za-z0-9_-]{43}$/).test(value) && m.text === before + value + after;
}

function receipt_(status, id) {
  return ContentService.createTextOutput(JSON.stringify({status, id})).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    if (!e || !e.postData || e.postData.contents.length > 4096) return receipt_("denied");
    const m = JSON.parse(e.postData.contents);
    if (!authorized_(m.key) || !Number.isSafeInteger(m.at) || Math.abs(Date.now() - m.at) > 60000 ||
        typeof m.id !== "string" || !/^[0-9a-f-]{36}$/.test(m.id) || !allowed_(m)) return receipt_("denied");
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return receipt_("busy", m.id);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(m.id)) return receipt_("duplicate", m.id);
      if (MailApp.getRemainingDailyQuota() < 1) return receipt_("quota", m.id);
      cache.put(m.id, "1", 180);
    } finally {
      lock.releaseLock();
    }
    MailApp.sendEmail({to: m.to, subject: m.subject, body: m.text, name: "ScholarBridgeAI"});
    return receipt_("sent", m.id);
  } catch (_) {
    return receipt_("failed");
  }
}
