import assert from "node:assert/strict";
import {
  policyGpa,
  documentSignals,
  milestoneDates,
  costTotal,
  conflicts,
  draftDifferences,
  flags,
  fundingGap,
  numberField,
  offerLines,
  options,
  schoolProgress,
} from "../src/lib/studentDecisions";
import {
  costShade,
  defaultFilters,
  distanceKm,
  filterSchool,
  logo,
} from "../src/lib/atlasTools";
import {
  referenceQuestion,
  tuitionSchool,
  reviewed,
  normalizeQuestion,
} from "../src/lib/ai/publicAnswers";
import { speechCost } from "../src/lib/ai/speechCost";

const stanford = {
  id: 3,
  name: "Stanford University",
  tuition: 50000,
  living: 20000,
  grants: 1,
  rank: 3,
  fee: 100,
  subjects: ["Computer Science"],
};
const mit = { id: 1, name: "Massachusetts Institute of Technology (MIT)" };
const schools = [stanford, mit];
assert.equal(
  tuitionSchool("Stanfordning kontrakti qancha?", schools),
  stanford,
);
assert.equal(tuitionSchool("tuition at MIT", schools), mit);
assert.equal(tuitionSchool("стоимость обучения в MIT", schools), mit);
assert.equal(tuitionSchool("Cambridge tuition", schools), undefined);
assert.equal(
  tuitionSchool("MIT tuition", [...schools, { ...mit, id: 90 }]),
  undefined,
);
assert.equal(
  tuitionSchool("MIT tuition", [{ ...mit, isActive: false }]),
  undefined,
);
assert.equal(referenceQuestion("Common App nima?"), true);
assert.equal(referenceQuestion("What is my IELTS score?"), false);
assert.ok(
  reviewed.every(
    ([r, , , , source]) =>
      source.startsWith("https://") &&
      !r.test(normalizeQuestion("SAT nima? My GPA is 3.0")),
  ),
);

assert.equal(filterSchool(mit, { ...defaultFilters, cap: "0" }), false);
assert.ok(
  filterSchool(
    stanford,
    {
      ...defaultFilters,
      rank: "3",
      field: "computer science",
      saved: true,
      aid: true,
    },
    new Set([3]),
  ),
);
assert.equal(filterSchool(stanford, { ...defaultFilters, rank: "2" }), false);
assert.equal(
  filterSchool(stanford, { ...defaultFilters, saved: true }, new Set()),
  false,
);
assert.equal(logo("javascript:alert(1)"), undefined);
assert.equal(
  logo("https://example.edu/other"),
  "https://example.edu/favicon.ico",
);
assert.notEqual(costShade(0), costShade(27000));
assert.equal(
  Math.round(distanceKm({ lat: 0, lng: 179 }, { lat: 0, lng: -179 })),
  222,
);

assert.equal(numberField(""), null);
assert.equal(numberField("-1"), null);
assert.equal(numberField("0"), 0);
assert.equal(fundingGap(null, 100, 50, 10, 0), null);
assert.deepEqual(fundingGap(1000, 100, 200, 50, 300), { need: 950, gap: 650 });
assert.deepEqual(fundingGap(1000, 100, 2000, 50, 300), { need: 0, gap: 0 });
assert.deepEqual(options(schools, 70000, 100, "computer science", false), [
  stanford,
]);
assert.deepEqual(options(schools, 69999, 100, "", false), []);
assert.deepEqual(options(schools, 0, 0, "", true), []);
assert.equal(schoolProgress({ budgetAnnualUsd: 0 }, 0).done, 1);
assert.deepEqual(flags("100% grant, crypto, hoziroq SMS kod"), [
  true,
  true,
  true,
  true,
]);
assert.deepEqual(conflicts("Full name: Anna\nGPA 3.8\nGPA 3,8", "Nina"), [
  true,
  false,
  false,
]);
assert.ok(
  offerLines("Tuition due by May 1. Must maintain GPA. Grant offered.").every(
    (a) => a.length,
  ),
);

const model = "gemini-3.8-flash-lite-tts";
const tokens = { total_input_tokens: 100, total_output_tokens: 500 };
assert.equal(
  speechCost(model, Buffer.alloc(0), "", tokens, Date.UTC(2026, 11, 31))
    .costEstimate,
  0.00305,
);
assert.equal(
  speechCost(model, Buffer.alloc(0), "", tokens, Date.UTC(2027, 0, 1))
    .costEstimate,
  0.0061,
);
assert.equal(
  speechCost("unknown", Buffer.alloc(0), "", tokens).costStatus,
  "usage_unreported",
);
const wav = Buffer.alloc(48044);
wav.write("fmt ", 12);
wav.writeUInt32LE(48000, 28);
assert.equal(speechCost(model, wav, "").completionTokens, 25);
assert.equal(policyGpa("5=4;4=3", "5 3;4 1"), 3.75);
assert.equal(policyGpa("5=4", "5 3;4 1"), null);
assert.equal(policyGpa("5=4;5=3", "5 2"), null);
assert.equal(policyGpa("5=4", "5 0"), null);
assert.deepEqual(documentSignals("Paid 2026-12-12"), [
  undefined,
  undefined,
  "Paid 2026-12-12",
]);
assert.ok(
  documentSignals("Application ID: X92\nStatus: submitted\n2026-12-01").every(
    Boolean,
  ),
);

const today = new Date(2026,11,30);
const planDates = milestoneDates(today,"2027-02-15",6);
assert.equal(planDates.length,6);
assert.equal(planDates[0].getDate(),30);
assert.equal(planDates[5].getDate(),8);
assert.ok(planDates.every((date,i)=>!i || date>=planDates[i-1]));
assert.equal(milestoneDates(today,"2026-12-29",5).length,0);
assert.equal(milestoneDates(today,"2027-02-29",5).length,0);
assert.equal(milestoneDates(today,"2026-12-30",4)[3].getDate(),30);
assert.equal(milestoneDates(today,"",5)[1].getMonth(),0);
assert.equal(costTotal(["","25"]),null);
assert.equal(costTotal(["-1","100"]),null);
assert.equal(costTotal(["0.1","0.2","0"]),0.3);
assert.deepEqual(draftDifferences(["IELTS 6.5","IELTS: 7","SAT 1420"],{satScore:1430}).exams,["IELTS · 6.5 ↔ 7","SAT · 1420 ↔ 1430"]);
assert.deepEqual(draftDifferences(["Full name: Lee  Kim\nDOB: 2006.2.2\nGPA 3.8","DOB: 2006-02-02\nGPA 3,8"],{name:"Lee Kim",gpa:3.8}),{name:false,birth:false,exams:[]});
assert.ok(draftDifferences(["GPA 4.0","GPA 3.2"]).exams.length);
console.log("Connected journey tests passed");
