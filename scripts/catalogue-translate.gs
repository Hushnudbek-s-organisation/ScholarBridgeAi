// ScholarBridgeAI public catalogue only. Use a separate, unshared web app.
// Replace the verifier with the SHA-256 hex digest, never the server secret.
const verifier = "REPLACE_KEY_DIGEST";
function accept_(m) {
  if (!m || typeof m.key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(m.key) ||
      !Number.isSafeInteger(m.at) || Math.abs(Date.now()-m.at)>90000 ||
      !/^[a-f0-9-]{36}$/.test(m.id) || !["uz","ru","en"].includes(m.to) ||
      !["en","ru","uz"].includes(m.from) || m.from === m.to ||
      !Array.isArray(m.groups) || !m.groups.length || m.groups.length>12) return false;
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,m.key,Utilities.Charset.UTF_8);
  const digest = bytes.map(b => ("0"+(b&255).toString(16)).slice(-2)).join("");
  let diff = digest.length ^ verifier.length;
  for (let i=0;i<64;i++) diff |= digest.charCodeAt(i) ^ verifier.charCodeAt(i);
  return !diff;
}
function reserve_(m) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return "busy";
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get(m.id)) return "duplicate";
    const store = PropertiesService.getScriptProperties();
    const hour = Math.floor(Date.now()/3600000);
    const slots = JSON.parse(store.getProperty("usage") || "{}");
    let count = m.groups.length;
    for (const h of Object.keys(slots)) {
      if (+h < hour-24) delete slots[h];
      else count += slots[h];
    }
    if (count>4500) return "quota";
    slots[hour] = (slots[hour]||0)+m.groups.length;
    store.setProperty("usage",JSON.stringify(slots));
    cache.put(m.id,"1",210);
    return "";
  } finally { lock.releaseLock(); }
}
function pack_(group) {
  if (!Array.isArray(group) || !group.length || group.length>100) throw Error();
  const html = group.map((v,i)=>{
    if (typeof v!=="string" || !v.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) throw Error();
    const safe = v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    return '<p id="t'+i+'">'+safe+'</p>';
  }).join("");
  if (html.length>4800) throw Error();
  return html;
}
function reply_(status,id,groups) {
  return ContentService.createTextOutput(JSON.stringify({status,id,groups})).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  try {
    if (!e || !e.postData || e.postData.contents.length>90000) return reply_("denied");
    const m = JSON.parse(e.postData.contents);
    if (!accept_(m)) return reply_("denied");
    const packs = m.groups.map(pack_);
    const reason = reserve_(m);
    if (reason) return reply_(reason,m.id);
    const result = [];
    for (const pack of packs) {
      try { result.push(LanguageApp.translate(pack,m.from,m.to,{contentType:"html"})); }
      catch (_) { return reply_("unavailable",m.id,result); }
    }
    return reply_("ok",m.id,result);
  } catch (_) { return reply_("invalid"); }
}
