import { createHash, randomUUID } from "node:crypto";

export type CatalogueLocale = "uz" | "ru" | "en";
export type TextPair = { source: string; translated: string };
export const BATCH_LIMIT = 4600;
export const CHUNK_LIMIT = 80;

// Public identifiers must survive even if the translation cache is empty or
// a provider would try to expand an acronym or translate a course URL slug.
const identifierHeadings = {
  "Course code": ["Kurs kodi", "Код курса"],
  "Programme code": ["Dastur kodi", "Код программы"],
  "Program code": ["Dastur kodi", "Код программы"],
  "Module code": ["Modul kodi", "Код модуля"],
  "Subject code": ["Fan kodi", "Код дисциплины"],
  "Degree designation": ["Daraja belgisi", "Обозначение степени"],
} as const;
export function catalogueIdentifierLabel(source: string, locale: CatalogueLocale): string | null {
  if (locale === "en" || source.length > 300) return null;
  const at = source.indexOf(": ");
  if (at < 1 || at > 20) return null;
  const heading = source.slice(0, at) as keyof typeof identifierHeadings;
  if (!Object.hasOwn(identifierHeadings, heading)) return null;
  const value = source.slice(at + 2);
  if (!/^[A-Za-z0-9+&#.,()_' /-]+$/.test(value)) return null;
  if (heading !== "Degree designation" && /\s/.test(value)) return null;
  if (heading === "Degree designation" && /[.?!]\s+[A-Z][a-z]{3}/.test(value)) return null;
  // Source records sometimes append punctuation after an abbreviated degree.
  const label = identifierHeadings[heading][locale === "uz" ? 0 : 1];
  const id = value.replace(/\.\.$/, ".");
  if (heading === "Degree designation" && id.startsWith("Joint ")) {
    return (locale === "uz" ? "Qo‘shma daraja belgisi" : "Обозначение совместной степени") + ": " + id.slice(6);
  }
  return label + ": " + id;
}

// A catalogue name can include a qualification in the same field as the
// subject. Older translations sometimes interpreted MA as Massachusetts or
// PhD as a dissertation. Use only for programme titles, never free-form notes.
const degreeAtEnd = /\((PhD|DPhil|MPhil|MSc|BSc|BA|BS|MS|MA|MFA|MBA|BFA|BEng|MEng|MEd|MRes|LLM|LLB|MD|JD|DDS|EdD|MArch|BArch|MPH|MMus|BMus|BBA|BASc)\)\s*$/;
const degreeInBrackets = /\((?:(?:докторск|кандидатск|магистерск|доктор |магистр|бакалавр|кандидат |аспирант|докторант|для аспирант|bakalavr)[^()]{0,42}|МС|БС|БА|ИС|МРес|МРе|МИД|Массачусетс|JSS|EducationD)\)\.?\s*$/iu;
const reviewedProgrammeTitlesRu = new Map([
  ["Langue et littérature françaises (avec mémoire) (M.A.)", "Французский язык и литература (с защитой диссертации) (MA)"],
  ["French PhD", "Французский язык (PhD)"],
  ["German PhD", "Немецкий язык (PhD)"],
  ["PhD track in Economics", "Экономика (программа PhD)"],
  ["Film Studies MPhil/PhD", "Киноведение (MPhil/PhD)"],
  ["Security Science MRes + MPhil/PhD", "Наука о безопасности (MRes + MPhil/PhD)"],
  ["Iberian & Latin American Cultures (PhD Minor)", "Культуры Пиренейского полуострова и Латинской Америки (дополнительная специализация PhD)"],
  ["Management (PhD) (PhD)", "Менеджмент (PhD)"],
]);
// Both display and translated search use these corrections. Keep academic
// abbreviations even when the translator expanded them, including MPhil/PhD,
// or a degree followed by study mode or campus. Do not infer a degree.
const programmeAward = /\b(?:PhD|DPhil|MPhil|MSc|BSc|BA|BS|MS|MA|MFA|MBA|BFA|BEng|MEng|MEd|MRes|LLM|LLB|MD|JD|DDS|EdD|MArch|BArch|MPH|MMus|BMus|BBA|BASc)\b/g;

export function preserveProgrammeDegree(source: string, translated: string, locale: CatalogueLocale) {
  if (locale === "en" || !translated || source === translated || source.length > 400) return translated;
  let label = normalizedProgrammeTitle(source, translated, locale);
  if (locale === "uz" && !/^[-–—]/.test(source)) label = label.replace(/^[-–—]\s+/, "");
  if (/\bMajor\b/.test(source) && locale === "uz") {
    label = label.replace(/\bMajor(?=\s*(?:[),.·—–]|$))/g, "asosiy yo‘nalish");
  }
  if (/\bMinor\b/.test(source)) {
    // "Minor" denotes a secondary field of study here. A literal rendition
    // can otherwise refer to size, importance, or an underage student.
    if (locale === "uz") {
      label = label
        .replace(/\b(?:kichik|minor)\s+(mutaxassislik|yo[‘'ʻʼ]nalish|dastur|ta[’'ʻʼ]lim)/gi, "qo‘shimcha $1")
        .replace(/\b(?:kichik|minor)\s+(?:konsentratsiya(?:si)?|concentration)\b/gi, "qo‘shimcha yo‘nalish")
        .replace(/(^|,\s*|\(|PhD\s+)(?:kichik|minor|voyaga yetmagan(?:lar)?)(?=\s*(?:[),.·—–]|$))/gi, "$1qo‘shimcha yo‘nalish");
    } else {
      label = label
        .replace(/\bMinor Concentration\b/g, "дополнительная специализация")
        .replace(/(^|,\s*|\()(?:минор|незначительн(?:ый|ая|ое)|второстепенн(?:ая|ый|ое)|несовершеннолетн(?:ий|яя|ее|ие)|minor)(?=\s*(?:[),.·—–]|$))/giu, "$1дополнительная специализация");
    }
  }
  if (/\b(?:thesis|dissertation)\b/i.test(source)) return label;
  const canonical = source.replace(/\b(?:PHD|Ph\.D\.?)(?![a-z])/g, "PhD");
  // A title may genuinely specify a thesis. Only repair the educational level
  // when the source explicitly names a degree and does not refer to a thesis.
  if (/\b(?:PhD|DPhil|Doctor(?:al|ate)?|MPhil|MSc|MRes)\b/i.test(canonical)) {
    if (locale === "uz") {
      label = label.replace(/\bdoktorlik dissertatsiyasi/gi, "doktorantura dasturi");
    } else {
      label = label
        .replace(/магистерская и докторская диссертации/giu, "магистратура и докторантура")
        .replace(/(докторская|кандидатская|магистерская) диссертация/giu, (_, level: string) => {
          const master = /^магистерская$/iu.test(level);
          const name = master ? "магистерская программа" : "докторская программа";
          return level[0] === level[0].toUpperCase() ? name[0].toUpperCase() + name.slice(1) : name;
        });
    }
  }
  const awards = canonical.match(programmeAward);
  if (!awards) return label;
  // The field dictionary expands BS/MS to BSc/MSc. Display the school's
  // own abbreviation once and preserve genuine combined qualifications.
  if (awards.length === 1 && (awards[0] === "BS" || awards[0] === "MS")) {
    label = label.replace(awards[0] === "BS" ? /\(BSc\)/g : /\(MSc\)/g, "(" + awards[0] + ")");
  }
  label = label.replace(/\((PhD|BS|MS|BSc|MSc)\)(?:\s+\(\1\))+/g, "($1)");
  const present = new Set(label.replace(/\b(?:PHD|Ph\.D\.?)(?![a-z])/g, "PhD").match(programmeAward));
  const missing = [...new Set(awards)].filter(code => !present.has(code));
  if (!missing.length) return label;
  return label.replace(/\.$/, "") + " (" + missing.join("/") + ")";
}

function normalizedProgrammeTitle(source: string, translated: string, locale: CatalogueLocale) {
  if (locale === "ru") {
    const reviewed = reviewedProgrammeTitlesRu.get(source);
    if (reviewed) return reviewed;
  }
  const suffix = source.match(degreeAtEnd)?.[1];
  if (suffix) {
    if (translated.endsWith("(" + suffix + ")")) return translated;
    if (source.endsWith("(MSc / PhD) (" + suffix + ")") && translated.endsWith("(магистр/докторская степень)")) {
      return translated.replace("(магистр/докторская степень)", "(MSc / PhD) (" + suffix + ")");
    }
    if (source === "Mechanical Engineering Sandwich (BEng)" && locale === "ru") {
      return "Машиностроение с производственной практикой (BEng)";
    }
    if (source === "Global Development (BS)" && locale === "uz") return "Global rivojlanish (BS)";
    if (degreeInBrackets.test(translated)) return translated.replace(degreeInBrackets, "(" + suffix + ")");
    if (!translated.split(/[^A-Za-z]+/).includes(suffix)) {
      return translated.replace(/\.$/, "") + " (" + suffix + ")";
    }
  }
  if (/\b(?:thesis|dissertation)\b/i.test(source)) return translated;
  const degree = source.match(/\b(PhD|DPhil)\b/)?.[1];
  if (!degree || translated.includes(degree)) return translated;
  if (locale === "uz") {
    return translated
      .replace(/\bdoktorlik dissertatsiyasi(?=[\s.,;:()–—-]|$)/gi, degree + " dasturi")
      .replace(/\bfalsafa doktori(?=[\s.,;:()–—-]|$)/gi, degree)
      .replace(/\bdoktorlik darajasi(?=[\s.,;:()–—-]|$)/gi, degree + " darajasi");
  }
  return translated
    .replace(/(?:докторская|кандидатская) диссертация(?=[\s.,;:()–—-]|$)|докторская степень|кандидат наук|доктор философии/giu,
      (match, at: number) => (at === 0 || match.startsWith("Д") ? "Программа " : "программа ") + degree)
    .replace(/(?:докторской|кандидатской) диссертации(?=[\s.,;:()–—-]|$)/giu, "программы " + degree);
}

// This module handles public text only. No browser-supplied fields are passed
// to the provider. Never interpret either the catalogue or the reply as HTML.
const localNotices = new Set([
  "Current award details are unverified.",
  "Confirm current eligibility, award coverage, required documents, and dates with the official provider.",
]);
// A small set of official names for which automatic translation changes
// the identity of a person, product or institution. Keep their spelling.
const properNames = new Set([
  "ETH Zurich eApply", "Caltech LIGO SURF", "Vrije Universiteit Amsterdam (VU Amsterdam)",
  "École des Ponts ParisTech", "MBA (Alliance Manchester Business School)", "Zora Neale Hurston",
]);
const omit = /https?:\/\/|www\.|\b\S+@\S+\.\S+|(?:^|[?&])(?:token|code|api_key|key|sig)=|\b(?:bearer|password|secret|api_key)\s*[:=]/i;
export function canTranslate(source: string) {
  return !!source && !localNotices.has(source) && !properNames.has(source) && !omit.test(source) && /[A-Za-zА-Яа-яЁё]{2}/.test(source)
    && !/^[\d\s.,%/:+\-()#≤≥€£$]*[A-Z]{2,7}[\d\s.,%/:+\-()#≤≥€£$]*$/.test(source)
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(source);
}

// Keep layout separators, links, and addresses intact. Sentence keys are
// shared by thousands of near-identical admissions records. A changed
// sentence gets a different key and cannot reuse an old offer or deadline.
export function splitCatalogueText(source: string) {
  const parts: string[] = [];
  for (const part of source.split(/(https?:\/\/[^\s<>"]+|www\.[^\s<>"]+|[^\s<>"]+@[^\s<>"]+\.[^\s<>"]+|[\r\n]+|(?<=[.!?])[ \t]+(?=[A-Z]))/gi)) {
    if (!part) continue;
    if (!part.trim() || omit.test(part)) { parts.push(part); continue; }
    const left = part.trimStart();
    if (left.length < part.length) parts.push(part.slice(0,part.length-left.length));
    let rest = left.trimEnd();
    while (rest.length > 3800) {
      const space = rest.lastIndexOf(" ",3800);
      if (space < 1) break;
      parts.push(rest.slice(0,space)," ");
      rest = rest.slice(space+1);
    }
    if (rest) parts.push(rest);
    if (left.trimEnd().length < left.length) parts.push(left.slice(left.trimEnd().length));
  }
  return parts;
}

// Most programme records are English. A few departments publish guidance
// in Uzbek or Russian. Only route strong language signals differently.
export function catalogueSource(source: string): CatalogueLocale {
  if (/[а-яё]{3,}/iu.test(source)) return /[ўқғҳ]/iu.test(source) ? "uz" : "ru";
  const native = source.replace(/[‘’ʻʼ']/g,"‘");
  if (/\b(?:the|requires|awarded|normally|for applicants|equivalent|qualifications|applicants|accepted|graduation|with a|calculated|students|completion)\b/i.test(native) && /\b(?:and|from|the|for|of|is|to|or|with|by|a)\b/i.test(native)) return "en";
  if (/[og]‘(?!s\b|neill?\b)[a-z]{2,}/iu.test(native) && !/\b(?:the|for|from|with|of)\b/i.test(native)) return "uz";
  if (/\b(?:universitetdan|bakalavr|ariza\w*|nomzod\w*|kontrakt\w*|stipendiya\w*|talabgor\w*|kredit[i]\w*|magistratura\w*|doktorantura\w*|yordam\w*|dastur\w+|miqdori|qatnasha|kunduzgi|belgila\w*|davlat|singapurda|beradi|ajratila\w+|suhbat\w+|tanlov\w*|tanlanadi|tanlang|yil\w*|haqini|boshlanadi|oyida|avgust|oygacha|imkoniyati|hamkor\w*|qabul\w+|beradigan|ilmiy|talab\w+|olish\w*|fanlar|foiz|marta|kirmaydi|qiling|bor|qisman|tajriba\w*|qobiliyat|natija\w*|taklif\w*|istisnolar|afzal|diplomi|darslar|tilida|ulushi|topshiring|tadqiqot|asosan|tayinlanadi|saralash|qo‘shimcha|nufuzli|doirasida|oylik|toifasi|olinmaydi|o‘zgartiriladi|qoplanadi|bitirganlar|yashash|aholisi|joylashish|ko‘rsatilgan|belgilangan|haqidagi|narxi|badali|ijarasi|ishlash|qolgan|davomiyligi|suhbatdan|qismi|shaklida|to‘lovi|majburiyati|bo‘lish|oxirgi|sifatidagi|qisman|tavsiya|tilini|oshiriladi|o‘quv|yoshdan|arizalar|bo‘lishi|mablag‘|cheklov|shartli|belgilang|boshqa|zarur|barcha|bahola\w*|yetarli|mamlakatlar|mumkin|bitiruv\w+|ixtiyoriy|yangi|iqtisod\w+|hamda|bakalavriat\w*|xarajatlar\w*|diplomli|birlik|dastlabki|muddati)\b/iu.test(native)) return "uz";
  if (/\b(?:va|ham|bir|shu|jami|bitta|ikki|faqat|agar|boshqaruv|birga|oxirida|fan|berish|soha|fanlar|xarajatlari|toifa|ballar|xalqaro|lozim|amal|sohada|mos|oy|safar|bor)\b/u.test(native) && /[a-z]{4,}/.test(native) && !/\b(?:the|for|is|of|a|and|or|to|in)\b/i.test(native)) return "uz";
  return /\b(?:uchun|talab(?:lar\w*)?|qilinadi|kamida|kerak|sifatida|bo‘yicha|majburiy|topshiriladi|qabul|alohida|maktab|hujjat|talabalar|mavjud|shart|qiladi|qilish|olinadi|emas|bilan|hamda|kuni|dastur|taqdim|talaba|fanidan|ball(?:dan|i)?\s+(?:olish|kerak|talab|bo‘lishi|to‘plash|yoki)|o‘qish|natijalar|tavsiya|muddati|yo‘nalishi|beriladi|toifada|orqali|yoki|suhbat|qilinmaydi|yillik|topshirish|ta‘lim|iyulgacha|bosqich|fanlari|muhim|darajasi|bo‘ladi|malakasi|sinfi|sinov|xalqaro|baholari|litsenziya|imtiyoz|xorijiy|kafolatlanmaydi|o‘rniga|bo‘lishi)\b/iu.test(native) ? "uz" : "en";
}
export function catalogueKey(source: string, from: CatalogueLocale = "en") {
  return createHash("sha256").update(from+":v1\n").update(source).digest("hex");
}

export function packedLength(text: string) {
  return text.length + 18 + 4*(text.match(/&/g)?.length ?? 0) + 3*(text.match(/[<>]/g)?.length ?? 0);
}

// Protect amounts, exact scores, programme codes, dates, clock times and
// original Chinese names. In particular, "7.0" must not become "7", nor a
// university's numeric code turn into a date. Reject missing/duplicate tags.
export function protectedPhrase(text: string) {
  const originals: string[] = [];
  const body = text.replace(/SBV\d+Z|\b(?:PhD|DPhil|MPhil|MBA|MSc|BSc|LLM|LLB|MEng|BEng|MRes|BMus|MMus|MArch|BArch|TOEFL|IELTS|GPA|GMAT|GRE)\b|[\u3400-\u9fff]+|(?:USD|EUR|GBP|CAD|AUD|SGD|CNY|[$€£¥₩])?[\d]+(?:[,\u00a0\u202f ]\d{3}(?!\d))*(?:[.:,/–-]\d+)*(?:%|‰)?/gi, value => {
    originals.push(value);
    return "SBV" + String(originals.length).padStart(3, "0") + "Z";
  });
  return { body, originals };
}

function restoreValues(text: string, values: string[]) {
  if (!values.length) return text;
  const tokens = text.match(/SBV\d+Z/gi) ?? [];
  if (tokens.length !== values.length || new Set(tokens.map(v => v.toUpperCase())).size !== values.length) return "";
  let valid = true;
  const restored = text.replace(/SBV(\d+)Z/gi, (_, n: string) => {
    if (!values[Number(n)-1] || String(Number(n)).padStart(3, "0") !== n) valid = false;
    return values[Number(n)-1] ?? "";
  });
  return valid ? restored : "";
}

function requestLength(text: string) {
  return Math.max(packedLength(text), packedLength(protectedPhrase(text).body));
}

export function groupCatalogueText(texts: Iterable<string>) {
  const groups: string[][] = [];
  let current: string[] = [];
  let length = 0;
  for (const text of texts) {
    if (!canTranslate(text)) continue;
    const size = requestLength(text);
    if (size > BATCH_LIMIT) continue;
    if (size+length>BATCH_LIMIT || current.length>=CHUNK_LIMIT) {
      groups.push(current);
      current = [];
      length = 0;
    }
    length += size;
    current.push(text);
  }
  if (current.length) groups.push(current);
  return groups;
}

function asText(text: string) {
  return text.replace(/&(amp|gt|lt|quot|apos|nbsp|#x[\da-f]+|#\d+);/gi, (all, name: string) => {
    if (name.startsWith("#")) {
      const code = name[1].toLowerCase()==="x" ? parseInt(name.slice(2),16) : Number(name.slice(1));
      if (code>=32 && code<=0x10ffff && !(code>=0xd800 && code<=0xdfff)) return String.fromCodePoint(code);
      return all;
    }
    return ({amp:"&",gt:">",lt:"<",quot:'"',apos:"'",nbsp:" "} as Record<string,string>)[name.toLowerCase()] ?? all;
  }).trim();
}

// Date order and decimal/group separators can legitimately change in
// Russian or Uzbek. Reject insertions, omissions and value changes.
function numbers(text: string) {
  const normalized = text
    .replace(/\\u(?:2018|2019|201c|201d|00a0|2013|2014)/gi, " ")
    .replace(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b\.?/gi,
      (_, hour, minute, suffix) => String(Number(hour) % 12 + (suffix.toLowerCase() === "p" ? 12 : 0)) + ":" + (minute ?? "00"));
  const years = normalized.replace(/\b((?:19|20)\d{2})\s*[-–—/]\s*(\d{2})\b/g, (range, start, end) =>
    (Number(start)+1)%100 === Number(end) ? start+"-"+(Number(start)+1) : range);
  return (years.replace(/(\d)[ ,.\u00a0\u202f](?=\d{3}(?!\d))/g,"$1")
    .match(/\d+(?:[.,]\d+)?/g) ?? []).map(v=>v.replace(",",".")).sort().join("|");
}
function retainsOriginalNames(source: string, target: string) {
  const script = /[\u3400-\u9fff]+/g;
  const names = source.match(script);
  const translated = target.match(script);
  if (!names || !translated) return names === translated;
  return names.length === translated.length && names.sort().join("|") === translated.sort().join("|");
}

export function validTranslation(source: string, target: string) {
  return !!target && target.length <= source.length*5+75 && !omit.test(target)
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|<\/?[a-z][^>]*>/i.test(target)
    && (source.match(/%/g)?.length ?? 0) <= (target.match(/%|foiz|процент/gi)?.length ?? 0)
    && (source.length < 75 || target.length >= source.length / 3)
    && !/(?:j[iíìīǐ]n|[gj]íng?){3,}/iu.test(target)
    && retainsOriginalNames(source, target)
    && numbers(source) === numbers(target);
}

export function unpackCatalogueGroup(group: string[], html: string, originals?: string[][]): TextPair[] {
  if (typeof html!=="string" || html.length>40000) return [];
  const matches = Array.from(html.matchAll(/<p id="t(\d+)">([^<]*)<\/p>/gi));
  if (matches.length!==group.length || matches.some((match,i)=>Number(match[1])!==i)) return [];
  return matches.flatMap((match,i)=>{
    const translated = restoreValues(asText(match[2]), originals?.[i] ?? []);
    return validTranslation(group[i], translated) ? [{source:group[i],translated}] : [];
  });
}

export type ScriptConfig = { endpoint: string; secret: string };
export function scriptConfig(): ScriptConfig | null {
  const endpoint = process.env.CATALOGUE_TRANSLATE_URL?.trim() ?? "";
  const secret = process.env.CATALOGUE_TRANSLATE_SECRET?.trim() ?? "";
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{40,128}\/exec$/.test(endpoint)
    && /^[\w-]{43}$/.test(secret) ? {endpoint,secret} : null;
}

export async function requestTranslations(config: ScriptConfig, locale: CatalogueLocale, groups: string[][], timeoutMs: number, from: CatalogueLocale = "en") {
  if (from === locale || !groups.length || groups.length>12 || groups.some(g=>!g.length || g.length>CHUNK_LIMIT ||
      g.some(t=>!canTranslate(t)) || g.reduce((n,t)=>n+requestLength(t),0)>BATCH_LIMIT)) throw Error("Invalid public translation batch");
  const protectedGroups = groups.map(group => group.map(protectedPhrase));
  const outbound = protectedGroups.map(group => group.map(item => item.body));
  const id = randomUUID();
  const signal = AbortSignal.timeout(timeoutMs);
  const response = await fetch(config.endpoint,{
    method:"POST", redirect:"manual", cache:"no-store", headers:{"content-type":"application/json"},
    body:JSON.stringify({id,at:Date.now(),key:config.secret,from,to:locale,groups:outbound}),signal
  });
  // Apps Script replies via ContentService. Follow only a Google GET. Never
  // let a redirect replay the credential or the request body to another host.
  let result = response;
  if ([302,303].includes(response.status)) {
    const address = new URL(response.headers.get("location") ?? "",config.endpoint);
    await response.body?.cancel();
    if (address.origin!=="https://script.googleusercontent.com" || address.username || address.password) throw Error("Unexpected translation host");
    result = await fetch(address,{redirect:"error",cache:"no-store",signal});
  }
  if (!result.ok || !result.body) throw Error("Translation unavailable");
  const reader = result.body.getReader();
  const decoder = new TextDecoder();
  let body = "";
  for (;;) {
    const { done,value } = await reader.read();
    if (done) break;
    body += decoder.decode(value,{stream:true});
    if (body.length>400000) {
      await reader.cancel();
      throw Error("Oversized translation response");
    }
  }
  const data: unknown = JSON.parse(body+decoder.decode());
  if (!data || typeof data!=="object" || !("id" in data) || data.id!==id || !("status" in data)) throw Error("Invalid translation receipt");
  if (data.status==="quota") return {quota:true,pairs:[],processed:0};
  if ((data.status!=="ok" && data.status!=="unavailable") || !("groups" in data) || !Array.isArray(data.groups) || data.groups.length>groups.length) throw Error("Translation unavailable");
  const pairs = data.groups.flatMap((html,i)=>unpackCatalogueGroup(groups[i],html,protectedGroups[i].map(item => item.originals)));
  return {quota:false,pairs,processed:data.groups.length};
}
