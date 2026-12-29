import { reviewedProgrammeLabelUz } from "@/lib/catalogueProgrammeLabels.uz";
import { reconcileEmbeddedRank } from "@/lib/universityProse";
import { pool } from "@/db";
import type { Locale } from "@/i18n/config";
import {
  canTranslate, catalogueIdentifierLabel, catalogueKey, catalogueSource, groupCatalogueText, preserveProgrammeDegree,
  requestTranslations, scriptConfig, splitCatalogueText, validTranslation,
} from "./catalogueTranslationText.server";
import { isEnglishProse, localizeDetailPayload } from "./catalogLocalizer";

// These objects are selected by the server from the public catalogue. Never
// traverse an API payload or pass profile fields, notes or search terms here.
const published = {
  school: ["city", "universityType", "programMajor", "description", "highlights", "postStudyVisaNote", "sourceTitle"],
  schoolCard: ["city", "universityType", "programMajor"],
  award: ["title", "provider", "description", "requirements", "coverageType", "fundingType", "tuitionCoverage",
    "accommodation", "requiredDocuments", "englishRequirements", "eligibleMajors", "eligibleCountries",
    "degreeLevels", "expectedOpeningPeriod", "expectedDeadlinePeriod", "rounds", "sourceTitle"],
  awardCard: ["title", "provider", "coverageType", "fundingType"],
  programme: ["name", "field", "degree", "degreeLevel", "studyMode", "language", "description"],
  programmeCard: ["name", "field", "degree", "degreeLevel", "sourceTitle"],
  requirements: ["valueText", "ibRequirement", "aLevelRequirement", "apRequirement", "otherRequirements", "subjectRequirements", "other", "subject"],
  intake: ["applicationType", "programmeName"],
  guide: ["scope", "text"],
  course: ["title", "groups"],
  opportunity: ["title", "description", "level", "type", "fields", "provider"],
  visa: ["title", "instructions"],
} as const;

export type PublicCatalogueRows = Partial<Record<keyof typeof published, readonly object[]>>;
type CachedRow = { source_hash: string; uz: string | null; ru: string | null; en: string | null };
type Phrase = { hash: string; source: string; from: Locale; to: Locale };
type Entries = Map<string,string>;
type Entry = { expires: number; data: CachedRow };
const dictionary = new Map<string, Entry>();
const inFlight = new Map<string, Promise<void>>();
const cooledUntil = new Map<string, number>();
let blockedUntil = 0;
let unavailableUntil = 0;
let requests = 0;

function publicField(row: Record<string, unknown>, field: string, school: boolean) {
  const value = row[field];
  if (!school || (field !== "description" && field !== "highlights") || typeof value !== "string") return value;
  return typeof row.worldRanking === "number" ? reconcileEmbeddedRank(value, row.worldRanking) : value;
}

const visibleEnglish = /\b(?:of|the|with|for|and|from|master's|master’s|bachelor's|undergraduate|graduate|programme|scholarships?|engineering|science|admission|computer|studies|business|management|applied|public health|international|technology|systems|financial|environmental|general|chemical|education|course|data|requirements|additional|tuition|deadline)\b/i;
function completeLabel(original: string, label: string, locale: Locale) {
  if (label === original || !label) return false;
  if (locale === "uz" && original.length < 256 && reviewedProgrammeLabelUz(original) === label) return true;
  if (locale === "en") return catalogueSource(label) === "en";
  if (visibleEnglish.test(label) || isEnglishProse(label)) return false;
  // A partially substituted programme phrase can still contain untranslated
  // qualifiers. Leave official abbreviations, codes and names intact.
  if (locale === "ru" && /[а-яё]/i.test(label) && /[A-Z][a-z]{3,}/.test(label) && /[a-z]{3,}\s+[A-Za-z]/.test(label)) return false;
  return true;
}
// The field dictionary can translate "Engineering" yet leave "Coastal"
// unchanged. Use the complete cached programme when it covers more words.
// Retain reviewed titles and acronyms such as PPE or MIT, and never send a
// title or any student information from this formatter to a service.
function fullerProgrammeTitle(source: string, label: string, saved: string, locale: Locale) {
  if (locale === "en" || source.length > 400 || saved === source || saved === label) return label;
  if (locale === "uz" && reviewedProgrammeLabelUz(source) === label) return label;
  const subject = source.replace(/\b(?:BSc|MSc|BEng|MEng|MPhil|DPhil|PhD|MRes|MEd|Hons)\b/g, "");
  const words = subject.match(/\b[A-Za-z][a-z]{3,}\b/g);
  if (!words) return label;
  // Whole tokens avoid counting a short word inside a longer one.
  const kept = new Set(label.match(/\b[A-Za-z][a-z]{3,}\b/g));
  const other = new Set(saved.match(/\b[A-Za-z][a-z]{3,}\b/g));
  let improvement = 0;
  for (const token of words) improvement += Number(kept.has(token)) - Number(other.has(token));
  return improvement > 0 ? saved : label;
}

const maxEntries = 12000;
const maxFields = 5000;

function save(row: CachedRow, source: string) {
  // One lookup also warms the other languages. Validate each of those
  // independently before it can reach another student's page.
  const data = { ...row };
  for (const key of ["en", "uz", "ru"] as const) {
    const translation = data[key];
    if (translation && !validTranslation(source, translation)) data[key] = null;
  }
  dictionary.delete(row.source_hash);
  dictionary.set(row.source_hash, { data, expires: Date.now()+6*60*60*1000 });
  if (dictionary.size > maxEntries) dictionary.delete(dictionary.keys().next().value!);
}

function collect(rows: PublicCatalogueRows, to: Locale) {
  const phrases = new Map<string,Phrase>();
  function field(raw: unknown) {
    if (phrases.size>=maxFields || !raw) return;
    if (Array.isArray(raw)) {
      for (const value of raw) if (typeof value==="string") field(value);
      return;
    }
    if (typeof raw!=="string" || raw.length>100000) return;
    if (raw.trimStart().startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) { field(parsed); return; }
      } catch { /* ordinary prose */ }
    }
    if (raw.trimStart().startsWith("{")) return;
    for (const source of splitCatalogueText(raw)) {
      if (phrases.size>=maxFields) break;
      if (!canTranslate(source) || phrases.has(source) || catalogueIdentifierLabel(source, to)) continue;
      const from = catalogueSource(source);
      if (from===to) continue;
      const hash = catalogueKey(source,from);
      phrases.set(source,{hash,source,from,to});
    }
  }
  for (const kind of Object.keys(published) as Array<keyof typeof published>) {
    for (const item of rows[kind] ?? []) {
      const row = item as Record<string,unknown>;
      if (row.isActive === false || phrases.size>=maxFields) continue;
      for (const key of published[kind]) field(publicField(row, key, kind === "school"));
    }
  }
  return phrases;
}

async function read(phrases: Map<string,Phrase>, texts: Entries) {
  const missing = new Map<string,Phrase>();
  const now = Date.now();
  for (const phrase of phrases.values()) {
    const entry = dictionary.get(phrase.hash);
    const value = entry?.data[phrase.to];
    if (entry && value && entry.expires>now) {
      texts.set(phrase.source,value);
    } else if ((cooledUntil.get(phrase.to+phrase.hash) ?? 0)<=now) {
      missing.set(phrase.hash,phrase);
    }
  }
  if (!missing.size) return [];
  // One indexed lookup for the visible rows. The translation cache is
  // optional. Failed lookups must never take down search or trigger a refill.
  if (unavailableUntil>now) return [];
  try {
    const lookup = {
      text:"SELECT source_hash,uz,ru,en FROM public.catalogue_translations WHERE source_hash = ANY($1::text[])",
      values:[[...missing.keys()]],
      query_timeout: 1800,
    };
    const data = await pool.query<CachedRow>(lookup);
    for (const row of data.rows) {
      const phrase=missing.get(row.source_hash);
      if (!phrase) continue;
      const entry=row[phrase.to];
      if (entry && validTranslation(phrase.source,entry)) {
        texts.set(phrase.source,entry);
        save(row, phrase.source);
        missing.delete(phrase.hash);
      }
    }
    return [...missing.values()];
  } catch {
    unavailableUntil=Date.now()+30000;
    return [];
  }
}

async function fill(phrases: Phrase[], config: NonNullable<ReturnType<typeof scriptConfig>>) {
  const {from,to} = phrases[0];
  const groups = groupCatalogueText(phrases.map(item => item.source)).slice(0,6);
  if (!groups.length) return;
  try {
    const {pairs,quota,processed} = await requestTranslations(config,to,groups,18000,from);
    if (quota || processed<groups.length) blockedUntil=Date.now()+(quota?60*60000:120000);
    const accepted = pairs.filter(({source,translated})=>translated!==source);
    if (!accepted.length) return;
    const keys = accepted.map(pair=>catalogueKey(pair.source,from));
    const translations = accepted.map(pair=>pair.translated);
    // Destination identifiers are never chosen by a URL or dynamic data.
    const column = to==="uz"?"uz":to==="ru"?"ru":"en";
    const result = await pool.query<CachedRow>(
      `INSERT INTO public.catalogue_translations AS t(source_hash,${column})
       SELECT * FROM unnest($1::text[], $2::text[])
       ON CONFLICT (source_hash) DO UPDATE
       SET ${column} = excluded.${column}, updated_at = now()
       WHERE t.${column} IS NULL
       RETURNING source_hash,uz,ru,en`, [keys,translations],
    );
    const sources = new Map(phrases.map(p => [p.hash,p.source]));
    for (const row of result.rows) {
      const source = sources.get(row.source_hash);
      if (source) save(row, source);
    }
  } catch {
    // Never log the provider URL, body or credential.
    blockedUntil=Date.now()+60000;
  }
}

function replenish(unknown: Phrase[], texts: Entries, waitMs: number) {
  const config = scriptConfig();
  if (!unknown.length || !config || Date.now()<blockedUntil) return;
  const waiting = new Set<Promise<void>>();
  const queues = new Map<Locale,Phrase[]>();
  for (const item of unknown) {
    const pending = inFlight.get(item.to+item.hash);
    if (pending) { waiting.add(pending); continue; }
    const queue=queues.get(item.from) ?? [];
    if (queue.length<480) queue.push(item);
    queues.set(item.from,queue);
  }
  for (const queue of queues.values()) {
    if (requests>=2) break;
    const count=groupCatalogueText(queue.map(p=>p.source)).slice(0,6).flat().length;
    const work=queue.slice(0,count);
    if (!work.length) continue;
    requests++;
    const request=fill(work,config).finally(()=>{
      requests--;
      for (const item of work) {
        const key=item.to+item.hash;
        inFlight.delete(key);
        if (!dictionary.get(item.hash)?.data[item.to]) {
          if (cooledUntil.size>=3000) cooledUntil.delete(cooledUntil.keys().next().value!);
          cooledUntil.set(key,Date.now()+30*60000);
        }
      }
    });
    for (const item of work) inFlight.set(item.to+item.hash,request);
    waiting.add(request);
  }
  if (!waitMs || !waiting.size) return;
  return new Promise<void>(resolve=>{
    let timedOut = false;
    const timer=setTimeout(() => { timedOut = true; resolve(); },waitMs);
    void Promise.all(waiting).then(()=>{
      if (timedOut) return;
      clearTimeout(timer);
      for (const item of unknown) {
        const entry=dictionary.get(item.hash)?.data[item.to];
        if (entry) texts.set(item.source,entry);
      }
      resolve();
    });
  });
}

// A per-request read view. Only apply it AFTER eligibility, matching, sort
// and page selection. Reviewed labels and source-number corrections win.
export class CatalogueLanguage {
  constructor(readonly locale: Locale, private readonly entries: Entries) {}

  text(raw: string | null | undefined, fallback?: string | null): string {
    const original = raw ?? "";
    const current = fallback ?? original;
    if (!original) return current;
    const identifier = catalogueIdentifierLabel(original, this.locale);
    if (identifier) return identifier;
    const containsCode = this.locale !== "en" && /(?: code|Degree designation): /.test(original);
    if (!this.entries.size && !containsCode) return current;
    // Preserve reviewed labels. A Latin field name may still be English even
    // after the deterministic translator has translated surrounding text.
    if (!containsCode && completeLabel(original, current, this.locale)) return current;
    const directly = this.entries.get(original);
    if (directly && !containsCode) return directly;
    let changed = false;
    const result = splitCatalogueText(original).map(part=>{
      const translated = (containsCode && catalogueIdentifierLabel(part, this.locale)) || this.entries.get(part);
      if (!translated) return part;
      changed = true;
      return translated;
    }).join("");
    return changed ? result : current;
  }

  programme(raw: string | null | undefined, fallback?: string | null) {
    const source = raw ?? "";
    const label = this.text(raw, fallback);
    const saved = this.entries.get(source);
    const title = saved && label !== saved ? fullerProgrammeTitle(source, label, saved, this.locale) : label;
    return preserveProgrammeDegree(source, title, this.locale);
  }

  prose(original: string | null | undefined, known: {text:string; sourceLanguage:boolean}) {
    const text = this.text(original,known.text);
    return text===known.text ? known : { text, sourceLanguage:false };
  }

  original(original: string | null | undefined, displayed: string | null | undefined) {
    if (!original || !displayed || original===displayed) return null;
    if (!this.entries.size && !/(?: code|Degree designation): /.test(original)) return null;
    return this.text(original)===displayed ? original : null;
  }

  /** JSON arrays remain JSON. Avoid translating technical enums or links. */
  list(original: string, fallback: string) {
    try {
      const source: unknown = JSON.parse(original);
      const known: unknown = JSON.parse(fallback);
      if (!Array.isArray(source) || !Array.isArray(known) || source.length!==known.length) return fallback;
      const result = source.map((value,i)=>typeof value==="string" && typeof known[i]==="string"
        ? this.text(value,known[i]) : known[i]);
      return result.some((v,i)=>v!==known[i]) ? JSON.stringify(result) : fallback;
    } catch { return this.text(original,fallback); }
  }

  fields<T extends object>(kind: keyof typeof published, raw: object, fallback: T): T {
    if (!this.entries.size) return fallback;
    const source = raw as Record<string,unknown>;
    const localized = fallback as Record<string,unknown>;
    const delta: Record<string,unknown> = {};
    for (const field of published[kind]) {
      const value=publicField(source, field, kind === "school"), existing=localized[field];
      if (Array.isArray(value) && Array.isArray(existing) && value.length === existing.length) {
        const translated = value.map((part, i) => typeof part === "string" && typeof existing[i] === "string"
          ? this.text(part, existing[i]) : existing[i]);
        if (translated.some((part, i) => part !== existing[i])) delta[field] = translated;
        continue;
      }
      if (typeof value!=="string" || typeof existing!=="string") continue;
      const label = field === "name" && kind.startsWith("programme")
        ? this.programme(value, existing)
        : value.trimStart().startsWith("[") ? this.list(value,existing) : this.text(value,existing);
      if (label!==existing) delta[field]=label;
    }
    if (!Object.keys(delta).length) return fallback;
    if (delta.description) {
      delta.descriptionSourceLanguage=null;
      delta.originalDescription=publicField(source, "description", kind === "school");
    }
    if (delta.requirements && kind === "award") {
      delta.requirementsSourceLanguage=null;
      delta.originalRequirements=source.requirements;
    }
    if (delta.valueText && kind === "requirements") delta.originalValueText=source.valueText;
    if (delta.instructions && kind === "visa") delta.originalInstructions=source.instructions;
    if (delta.title && kind === "visa") delta.originalTitle=source.title;
    if (delta.highlights) delta.highlightsSourceLanguage=null;
    if (delta.name && kind.startsWith("programme")) delta.officialName=source.name;
    if (delta.title && kind.startsWith("award")) delta.officialTitle=source.title;
    return { ...fallback, ...delta };
  }
}

export async function catalogueLanguage(locale: Locale, rows: PublicCatalogueRows, options?: {detail?:boolean; readOnly?:boolean}) {
  const entries: Entries = new Map();
  const language = new CatalogueLanguage(locale,entries);
  if (!scriptConfig() && process.env.CATALOGUE_TRANSLATION_CACHE!=="1") return language;
  // English pages may also have source text in Uzbek (including award
  // cards). collect() skips same-language entries before any database I/O.
  const phrases=collect(rows,locale);
  if (!phrases.size) return language;
  const pending=await read(phrases,entries);
  // The hot catalogue path never waits for Google. A newly published detail
  // can wait briefly for a first translation. The source remains available.
  if (!options?.readOnly) await replenish(pending,entries,options?.detail && !entries.size ? 3600 : 0);
  return language;
}

// The university's cached base is shared by several users and languages.
// Project public text into a new object. Do not send or mutate the score,
// selected applicant scope, raw evidence, profile or other student fields.
type PublicDetail = Parameters<typeof localizeDetailPayload>[0];
type RecordRow = Record<string, unknown>;
const rowsOf = (value: unknown): RecordRow[] => Array.isArray(value)
  ? value.filter((row): row is RecordRow => !!row && typeof row === "object") : [];

export async function translatedDetail<T extends PublicDetail>(payload: T, locale: Locale): Promise<T> {
  const raw: PublicDetail = payload;
  const programmes = raw.programs ?? [];
  const university = raw.university;
  const cycles = raw.applicationCycles ?? raw.cycles ?? [];
  const requirements = raw.universityRequirements;
  const legacy = requirements?.recordedCatalogue;
  const reqs = programmes.flatMap(p => [...rowsOf(p.recordedRequirements), ...rowsOf(p.requirements)]);
  if (legacy && typeof legacy === "object") reqs.push(legacy as RecordRow);
  if (requirements) reqs.push(requirements);
  const language = await catalogueLanguage(locale, {
    school: university ? [university] : [],
    programme: programmes,
    intake: cycles.filter(cycle => cycle.isVerified === true).map(cycle => ({ applicationType: cycle.applicationType })),
    requirements: reqs,
    award: raw.scholarships ?? [],
  }, { detail: true });
  const known: PublicDetail = localizeDetailPayload(payload, locale);
  const result: PublicDetail = { ...known };
  if (university && known.university) result.university = language.fields("school", university, known.university);
  if (requirements && known.universityRequirements) {
    result.universityRequirements = language.fields("requirements", requirements, known.universityRequirements);
    if (legacy && typeof legacy === "object") {
      result.universityRequirements = {
        ...result.universityRequirements,
        recordedCatalogue: language.fields("requirements", legacy, legacy),
      };
    }
  }
  if (known.programs) result.programs = known.programs.map((p, i) => {
    const source = programmes[i];
    const programme = language.fields("programme", source, p);
    const localized = { ...programme };
    for (const key of ["requirements", "recordedRequirements"]) {
      const values = rowsOf(source[key]);
      if (values.length && Array.isArray(p[key])) {
        const labels = rowsOf(p[key]);
        localized[key] = values.map((value, j) => language.fields("requirements", value, labels[j] ?? value));
      }
    }
    return localized;
  });
  if (known.applicationCycles) result.applicationCycles = known.applicationCycles.map((cycle, i) => {
    const original = cycles[i];
    if (!original || original.isVerified !== true || cycle.applicationType !== original.applicationType
      || typeof original.applicationType !== "string") return cycle;
    const name = language.text(original.applicationType);
    return name === original.applicationType ? cycle : {
      ...cycle, applicationType: name, originalApplicationType: original.applicationType,
    };
  });
  if (known.scholarships) result.scholarships = known.scholarships.map((s, i) =>
    language.fields("award", raw.scholarships?.[i] ?? s, s));
  return result as T;
}
