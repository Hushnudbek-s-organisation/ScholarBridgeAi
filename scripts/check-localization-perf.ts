import {execFileSync} from "node:child_process";
/**
 * Phase 3 gates — catalogue localization coverage, memo correctness, score memo.
 *
 * Three things are asserted, because all three were wrong or missing at some
 * point in this codebase's history:
 *
 *  1. COVERAGE. Every study field, degree level, study mode and programme
 *     language that actually appears in `data/programs_enriched_full.csv` must
 *     have a uz and ru translation. The file is the source the programme
 *     catalogue is seeded from, so a label with no translation is a label
 *     students see in English. This is a data-driven gate: it reads the real
 *     CSV, not a hand-written list.
 *
 *  2. MEMO CORRECTNESS. `src/lib/localizeMemo.ts` caches translated *strings*
 *     keyed on locale + id + updatedAt + the localizable fields. It must never
 *     leak a per-request value (a match score, a saved flag), must recompute
 *     when the underlying row changes, and must be faster on the second pass.
 *
 *  3. SCORE MEMO. `src/lib/matchMemo.ts` caches fit/chance results keyed on the
 *     profile fingerprint + the entity. Same inputs must give the identical
 *     result, a changed profile fingerprint a different cache entry, and the
 *     routes that score a whole catalogue must actually use it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  localizeUniversityRow,
  localizeScholarshipRow,
  localizeCoverageType,
  localizeMajorOrField,
  localizeDegreeLevel,
  localizeStudyMode,
  localizeProgramLanguage,
  localizeProgramRow,
  localizeFundingType,
  localizeHighlights,
} from "../src/lib/catalogLocalizer";
import {
  canTranslate, catalogueKey, catalogueSource, groupCatalogueText, protectedPhrase,
  splitCatalogueText, unpackCatalogueGroup, validTranslation,
} from "../src/lib/catalogueTranslationText.server";
import { formatProgrammeDuration } from "../src/lib/format";
import { orderUniversityProgrammes } from "../src/lib/universityProgrammeOrder";
import { invalidateLocalizeMemo, localizeMemoStats } from "../src/lib/localizeMemo";
import { invalidateMatchMemo, matchMemoStats, memoizeMatch, prepareMatchInput } from "../src/lib/matchMemo";
import { profileMatchFingerprint } from "../src/lib/profileMatchFingerprint";
import { AsyncTtlCache } from "../src/lib/asyncTtlCache";

const ROOT = join(__dirname, "..");
let passed = 0;
const failures: string[] = [];

function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(`${name} — ${(err as Error).message}`);
    console.log(`  ✗ ${name} — ${(err as Error).message}`);
  }
}

check("generated English stages and small country-label projection exactly match their source",()=>{
 execFileSync(process.execPath,["scripts/generate-english-stages.mjs","--check"],{cwd:ROOT,stdio:"pipe"});
 const projection=JSON.parse(readFileSync(join(ROOT,"src/i18n/staged/country-names.json"),"utf8"));
 for(const locale of ["en","uz","ru"]){const messages=JSON.parse(readFileSync(join(ROOT,`src/i18n/messages/${locale}.json`),"utf8"));assert.deepEqual(projection[locale],messages.countryNames);}
});
check("client-used country/catalogue helpers never import a full server dictionary registry",()=>{
 for(const path of ["src/lib/countries.ts","src/lib/catalogLocalizer.ts"]){const source=readFileSync(join(ROOT,path),"utf8");assert.doesNotMatch(source,/from ["'][^"']*messages\.server["']/);assert.match(source,/staged\/country-names\.json/);}
});

check("public prose keeps dates, prices, scores, names and original layout", () => {
  const line = " Send a portfolio.  Tuition is $10,500.\nSource: https://example.test/info?a=2  ";
  const pieces = splitCatalogueText(line);
  assert.equal(pieces.join(""), line);
  assert.ok(!groupCatalogueText(pieces).flat().some(part => part.includes("example.test")));
  for (const bad of ["contact@example.test", "password: do not send", "https://example.test/apply", "GPA", "1.78"]) {
    assert.equal(canTranslate(bad), false, bad);
  }
  assert.equal(localizeCoverageType("tuition", "uz"), "Kontrakt to‘lovi");
  assert.equal(localizeCoverageType("Tuition", "ru"), "Оплата обучения");
  assert.equal(localizeCoverageType("Tuition", "en"), "Tuition");
  assert.equal(catalogueSource("A scholarship to start in July."), "en");
  assert.equal(catalogueSource("Arizani kuzda topshiring."), "uz");
  assert.equal(catalogueSource("Стипендия для выпускников."), "ru");
  assert.notEqual(catalogueKey(line), catalogueKey(line + " updated"));
  assert.notEqual(catalogueKey(line, "uz"), catalogueKey(line));
  assert.equal(validTranslation("College: 未来技术学院", "Fakultet: 未来技术学院"), true);
  assert.equal(validTranslation("College: 未来技术学院", "Fakultet: língāngāng"), false);
  assert.equal(validTranslation("Excellence Scholarship", "Стипендия для優秀ных студентов"), false);
  assert.equal(validTranslation("Fee 75% of $13,000", "13 000 dollarning 75 foizi"), true);
  assert.equal(validTranslation("Apply by 11:59 p.m.", "23:59 gacha topshiring."), true);
  for (const invalid of ["To‘lov 2026.", "2027-yil. 15 dollar.", "<img onerror=unsafe>2027", "2027 http://bad.example"]) {
    assert.equal(validTranslation("Apply in 2027.", invalid), false);
  }
  const source = "Apply with IELTS 6.5 by 2027-02-19.";
  const { body, originals } = protectedPhrase(source);
  assert.ok(!body.includes("2027"));
  const html = '<p id="t0">SBV003Z gacha SBV001Z SBV002Z bilan ariza bering.</p>';
  assert.equal(unpackCatalogueGroup([source], html, [originals])[0].translated, "2027-02-19 gacha IELTS 6.5 bilan ariza bering.");
  for (const invalid of [html.replace("t0", "t1"), html + html, html.replace("001", "002"),
    html.replace("SBV002Z", ""), html.replace("SBV003Z", "<script>")]) {
    assert.deepEqual(unpackCatalogueGroup([source], invalid, [originals]), []);
  }
});
check("unverified awards translate without publishing hidden financial facts", () => {
  const award = {
    title: "Award",
    description: "Current award details are unverified.",
    requirements: "Confirm current eligibility, award coverage, required documents, and dates with the official provider.",
    amountUsdValue: null,
  };
  for (const locale of ["uz", "ru"] as const) {
    const view = localizeScholarshipRow(award, locale);
    assert.notEqual(view.description, award.description);
    assert.notEqual(view.requirements, award.requirements);
    assert.equal(view.amountUsdValue, null);
  }
});

/** Minimal CSV reader for a single column (the file has quoted commas). */
function csvColumn(file: string, column: string): string[] {
  const text = readFileSync(join(ROOT, "data", file), "utf8").replace(/\r/g, "");
  const lines = text.split("\n").filter(Boolean);
  const parse = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = !quoted;
      } else if (ch === "," && !quoted) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const header = parse(lines[0]);
  const idx = header.indexOf(column);
  assert.ok(idx >= 0, `${file} has a ${column} column`);
  return lines
    .slice(1)
    .map((line) => parse(line)[idx] ?? "")
    .filter(Boolean);
}

function untranslated(values: readonly string[], translate: (value: string) => string): string[] {
  return [...new Set(values)].filter((value) => translate(value) === value);
}

console.log("\nPhase 3 — catalogue localization (uz/ru coverage)");

/* --------------------------------------------------------------- 1. coverage */

check("every study field in the programme catalogue has a uz and a ru label", () => {
  const fields = csvColumn("programs_enriched_full.csv", "field");
  assert.ok(fields.length > 1000, `the CSV must actually be read (got ${fields.length} rows)`);
  const uzGaps = untranslated(fields, (v) => localizeMajorOrField(v, "uz"));
  const ruGaps = untranslated(fields, (v) => localizeMajorOrField(v, "ru"));
  assert.deepEqual(uzGaps, [], `uz field gaps: ${uzGaps.join(", ")}`);
  assert.deepEqual(ruGaps, [], `ru field gaps: ${ruGaps.join(", ")}`);
});

check("MIT programme labels are complete in Uzbek and matching retains the official terms", () => {
  const source = {
    id: 5900,
    name: "Data, Economics, and Design of Policy (Master’s)",
    field: "Data, Economics, and Design of Policy",
    degree: "Master's",
  };
  const translated = localizeProgramRow(source, "uz");
  assert.equal(translated.name, "Ma’lumotlar, iqtisodiyot va siyosatni ishlab chiqish (DEDP)");
  assert.equal(translated.field, "Ma’lumotlar, iqtisodiyot va siyosatni ishlab chiqish");
  const groups = orderUniversityProgrammes([translated], {
    degreeLevel: "Master",
    exactTerms: [source.name],
    fieldTerms: [source.field],
  }, "uz");
  assert.equal(groups[0]?.rows[0]?.match, "exact");
  assert.strictEqual(localizeProgramRow(source, "en"), source);
  assert.equal(localizeProgramRow({
    id: 5909, name: "MIT Sloan Master of Business Analytics", field: "Business Analytics",
  }, "uz").name, "MIT Sloan biznes analitikasi magistraturasi");
});

check("programme durations keep months and use localized units for new and legacy rows", () => {
  assert.equal(formatProgrammeDuration(8, "months", "uz"), "8 oy");
  assert.equal(formatProgrammeDuration(0.666666666666667, "years", "uz"), "8 oy");
  assert.equal(formatProgrammeDuration(1.83333333333333, "years", "uz"), "22 oy");
  assert.equal(formatProgrammeDuration(4, "years", "uz"), "4 yil");
  assert.equal(formatProgrammeDuration(3.5, "years", "uz"), "3,5 yil");
  assert.equal(formatProgrammeDuration(1, "years", "en"), "1 year");
  assert.equal(formatProgrammeDuration(null, "years", "uz"), null);
});

check("every degree level in the programme catalogue is localized", () => {
  const levels = [...csvColumn("programs_enriched_full.csv", "degree_level"), ...csvColumn("programs_enriched_full.csv", "degree")];
  const gaps = untranslated(levels, (v) => localizeDegreeLevel(v, "uz"));
  assert.deepEqual(gaps, [], `degree-level gaps: ${gaps.join(", ")}`);
});

check("every study mode and programme language is localized", () => {
  const modeGaps = untranslated(csvColumn("programs_enriched_full.csv", "study_mode"), (v) => localizeStudyMode(v, "uz"));
  assert.deepEqual(modeGaps, [], `study-mode gaps: ${modeGaps.join(", ")}`);
  const langGaps = untranslated(csvColumn("programs_enriched_full.csv", "language"), (v) => localizeProgramLanguage(v, "uz"));
  assert.deepEqual(langGaps, [], `language gaps: ${langGaps.join(", ")}`);
});

check("funding types (admin-entered) are localized, unknown values pass through", () => {
  assert.equal(localizeFundingType("Merit-based", "uz"), "Natijaga asoslangan (merit)");
  assert.equal(localizeFundingType("Need-based", "ru"), "По потребности (need-based)");
  assert.equal(localizeFundingType("Something new", "uz"), "Something new", "an unknown value is never guessed");
  assert.equal(localizeFundingType("", "uz"), "");
  assert.equal(localizeFundingType("Merit-based", "en"), "Merit-based");
});

check("an empty highlight list is not 'translated' into prose", () => {
  assert.equal(localizeHighlights("[]", "uz"), "[]");
});

/* ------------------------------------------------------- 2. memo correctness */

console.log("\nPhase 3 — localization memo");

const uniRow = {
  id: 42,
  name: "Example University",
  country: "Germany",
  city: "Munich",
  universityType: "Public",
  programMajor: "Computer Science",
  description: "Historic university renowned for academic excellence, tutorial system, and world-class AI and machine learning departments.",
  highlights: JSON.stringify(["QS Top 50", "Strong alumni network"]),
  updatedAt: "2026-10-01T00:00:00.000Z",
  matchScore: 71,
};

check("the same row is translated once and served from the memo afterwards", () => {
  invalidateLocalizeMemo();
  const first = localizeUniversityRow(uniRow, "uz");
  const afterFirst = localizeMemoStats();
  assert.equal(afterFirst.misses, 1, "the first call is a miss");
  const second = localizeUniversityRow(uniRow, "uz");
  const afterSecond = localizeMemoStats();
  assert.equal(afterSecond.hits, 1, "the second call is a hit");
  assert.deepEqual(second, first, "the memoized result is identical");
  assert.notEqual(second, first, "…but never the same object reference");
});

check("per-request extras are NOT cached (a different score is preserved)", () => {
  invalidateLocalizeMemo();
  const a = localizeUniversityRow({ ...uniRow, matchScore: 12 }, "uz");
  const b = localizeUniversityRow({ ...uniRow, matchScore: 88 }, "uz");
  assert.equal(a.matchScore, 12);
  assert.equal(b.matchScore, 88, "the match score must never come from the cache");
  assert.equal(a.description, b.description, "the translated description is shared");
  const stats = localizeMemoStats();
  assert.equal(stats.misses, 1, "both shapes share one translation entry");
});

check("a changed row (updatedAt or content) is re-translated", () => {
  invalidateLocalizeMemo();
  localizeUniversityRow(uniRow, "uz");
  localizeUniversityRow({ ...uniRow, updatedAt: "2026-10-27T00:00:00.000Z" }, "uz");
  assert.equal(localizeMemoStats().misses, 2, "updatedAt is part of the key");
  invalidateLocalizeMemo();
  localizeUniversityRow({ ...uniRow, city: "Berlin" }, "uz");
  localizeUniversityRow({ ...uniRow, city: "Munich" }, "uz");
  assert.equal(localizeMemoStats().misses, 2, "the localizable fields are part of the key");
});

check("languages never share an entry; English stays a passthrough", () => {
  invalidateLocalizeMemo();
  const uz = localizeUniversityRow(uniRow, "uz");
  const ru = localizeUniversityRow(uniRow, "ru");
  assert.notEqual(uz.description, ru.description, "uz and ru differ");
  assert.equal(localizeMemoStats().misses, 2, "one entry per language");
  const en = localizeUniversityRow(uniRow, "en");
  assert.equal(en, uniRow, "en returns the exact input reference (byte-identical payloads)");
});

check("scholarship rows keep the awarding organisation’s title and translate metadata", () => {
  invalidateLocalizeMemo();
  const row = {
    id: 7,
    title: "Fulbright Foreign Student Program",
    provider: "United States Department of State",
    country: "United States",
    coverageType: "Full Tuition + Stipend",
    degreeLevels: JSON.stringify(["Master", "PhD"]),
    eligibleMajors: JSON.stringify(["Any"]),
    description: "Covers full tuition, living stipend, roundtrip airfare, health insurance, and visa support for international graduate students studying in the USA.",
    requirements: "Bachelor's degree, strong leadership record, 3 recommendation letters, essay of intent, and commitment to return to home country.",
    statusLabel: "OPEN",
    fundingType: "Merit-based",
    updatedAt: "2026-10-01T00:00:00.000Z",
    matchScore: 55,
  };
  const localized = localizeScholarshipRow(row, "uz") as typeof row & { officialTitle?: string | null };
  assert.equal(localized.officialTitle, row.title, "the official name stays available");
  assert.equal(localized.title, row.title, "the visible title matches the awarding organisation’s title");
  assert.equal(localized.fundingType, "Natijaga asoslangan (merit)", "funding type is translated");
  assert.equal(localized.matchScore, 55, "scores pass through untouched");
  assert.match(localized.degreeLevels, /Magistratura/, "degree levels inside the JSON column are translated");
  const second = localizeScholarshipRow({ ...row, matchScore: 90 }, "uz");
  assert.equal(second.matchScore, 90);
  assert.equal(localizeMemoStats().hits, 1, "the second request reuses the translation");
});

check("memoization is actually faster than translating every time", () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({
    ...uniRow,
    id: 10_000 + i,
    city: i % 2 === 0 ? "Munich" : "Berlin",
    description: `Programme description ${i} — a long, pattern-heavy sentence that the translator has to walk.`,
  }));
  invalidateLocalizeMemo();
  const coldStart = process.hrtime.bigint();
  for (const row of rows) localizeUniversityRow(row, "uz");
  const cold = Number(process.hrtime.bigint() - coldStart) / 1e6;
  const warmStart = process.hrtime.bigint();
  for (const row of rows) localizeUniversityRow(row, "uz");
  const warm = Number(process.hrtime.bigint() - warmStart) / 1e6;
  console.log(`    cold ${cold.toFixed(1)} ms → warm ${warm.toFixed(1)} ms (${(cold / Math.max(warm, 0.001)).toFixed(1)}×)`);
  assert.ok(warm < cold, `the memoized pass must be faster (cold ${cold} ms, warm ${warm} ms)`);
});

/* ------------------------------------------------------------ 3. score memo */

console.log("\nPhase 3 — match/chance memo");

const profileA = { id: 1, gpa: 3.8, gpaScale: 4, ieltsScore: 7, targetMajor: "Computer Science", updatedAt: "2026-10-01T00:00:00.000Z" };
const profileB = { ...profileA, ieltsScore: 8, updatedAt: "2026-10-02T00:00:00.000Z" };
const uniEntity = { id: 1, minGpa: 3.5, minIelts: 6.5, worldRanking: 1, annualTuitionUsd: 59750 };

check("a repeated (profile, entity) pair is computed once", () => {
  invalidateMatchMemo();
  let calls = 0;
  const compute = () => {
    calls++;
    return { matchScore: 71, reasons: ["gpa"] };
  };
  const fp = profileMatchFingerprint(profileA);
  const first = memoizeMatch("fit", fp, 1, uniEntity, compute);
  const second = memoizeMatch("fit", fp, 1, uniEntity, compute);
  assert.equal(calls, 1, "the engine ran once");
  assert.deepEqual(first, second);
  assert.equal(matchMemoStats().hitRate, 0.5);
});

check("a changed profile fingerprint or a changed university is a new entry", () => {
  invalidateMatchMemo();
  let calls = 0;
  const compute = () => ({ matchScore: ++calls });
  memoizeMatch("fit", profileMatchFingerprint(profileA), 1, uniEntity, compute);
  memoizeMatch("fit", profileMatchFingerprint(profileB), 1, uniEntity, compute);
  memoizeMatch("fit", profileMatchFingerprint(profileA), 2, uniEntity, compute);
  memoizeMatch("fit", profileMatchFingerprint(profileA), 1, { ...uniEntity, minIelts: 7.5 }, compute);
  assert.equal(calls, 4, "each distinct key recomputes");
  // Editing one score-relevant field must produce a different fingerprint.
  assert.notEqual(profileMatchFingerprint(profileA), profileMatchFingerprint({ ...profileA, ieltsScore: 7.5 }));
});

check("prepared score inputs reuse only immutable fields and follow fresh catalogue values", () => {
  invalidateMatchMemo();
  const fp = profileMatchFingerprint(profileA);
  let calls = 0;
  const compute = () => ++calls;
  const source = { ...uniEntity };
  const row = prepareMatchInput(source);
  source.minIelts++;
  assert.equal(row.minIelts, uniEntity.minIelts);
  assert.ok(Object.isFrozen(row));
  assert.equal(memoizeMatch("fit", fp, 1, row, compute), 1);
  assert.equal(memoizeMatch("fit", fp, 1, row, compute), 1);
  assert.equal(memoizeMatch("fit", fp, 1, prepareMatchInput(source), compute), 2);
  const nested = prepareMatchInput({ requirements: [6] });
  assert.equal(memoizeMatch("fit", fp, 1, nested, compute), 3);
  nested.requirements[0] = 7;
  assert.equal(memoizeMatch("fit", fp, 1, nested, compute), 4);
});

check("kind separates fit from chance for the same row", () => {
  invalidateMatchMemo();
  let calls = 0;
  const compute = () => ({ value: ++calls });
  const fp = profileMatchFingerprint(profileA);
  memoizeMatch("fit", fp, 1, uniEntity, compute);
  memoizeMatch("chance", fp, 1, uniEntity, compute);
  assert.equal(calls, 2);
});

check("the scoring routes use the memo and admin writes invalidate it", () => {
  const routes = [
    "src/app/api/universities/route.ts",
    "src/app/api/scholarships/route.ts",
    "src/app/api/dashboard/route.ts",
    "src/app/api/chancing/route.ts",
  ];
  for (const file of routes) {
    const source = readFileSync(join(ROOT, file), "utf8");
    assert.ok(source.includes("memoizeMatch("), `${file} must memoize its scores`);
    assert.ok(source.includes("profileMatchFingerprint"), `${file} must key them on the profile fingerprint`);
  }
  const cache = readFileSync(join(ROOT, "src/lib/catalogCache.ts"), "utf8");
  assert.ok(cache.includes("invalidateMatchMemo()"), "an admin catalogue write must clear the score memo");
  assert.ok(cache.includes("invalidateLocalizeMemo()"), "…and the localization memo");
  const activities = readFileSync(join(ROOT, "src/app/api/activities/route.ts"), "utf8");
  assert.ok(activities.includes("invalidateSavedActivities"), "editing the activity portfolio must drop the cached rows");
});

// Behaviour test, not a source regex: the old assertion looked for
// `const hit = memo.get(profileId)` and failed forever after profileMapping
// correctly moved to the bounded AsyncTtlCache. Prove the ACTUAL semantics the
// scoring routes depend on instead: one in-flight load per profile, a fresh
// hit reused, expiry after the TTL, and explicit invalidation.
void (async () => {
  try {
    const mapping = readFileSync(join(ROOT, "src/lib/profileMapping.ts"), "utf8");
    assert.ok(mapping.includes("ACTIVITIES_MEMO_TTL_MS"), "loadSavedActivities must have a TTL");
    assert.ok(mapping.includes("getOrCreate(profileId"), "loadSavedActivities must use the shared bounded cache");
    let now = 0;
    let calls = 0;
    const cache = new AsyncTtlCache<number, string>(1_000, 10, () => now);
    const create = async () => { calls += 1; return `rows-${calls}`; };
    const first = cache.getOrCreate(7, create);
    const second = cache.getOrCreate(7, create);
    assert.strictEqual(first, second, "concurrent calls share one in-flight load");
    assert.equal(await first, "rows-1");
    assert.equal(calls, 1, "one DB-shaped load for two callers");
    assert.ok(cache.hasFresh(7), "the row stays fresh for the TTL");
    assert.strictEqual(cache.getOrCreate(7, create), first, "a fresh entry is reused");
    now = 1_001;
    const third = cache.getOrCreate(7, create);
    assert.notStrictEqual(third, first, "an expired entry reloads");
    assert.equal(await third, "rows-2");
    cache.invalidate(7);
    assert.equal(cache.size, 0, "an activity edit drops the cached rows");
    passed++;
    console.log("  ✓ activity rows are memoized, not queried per scoring route");
  } catch (error) {
    const message = (error as Error).message;
    failures.push(`activity rows are memoized, not queried per scoring route: ${message}`);
    console.log(`  ✗ activity rows are memoized, not queried per scoring route — ${message}`);
  }
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exit(1);
  }
})();
