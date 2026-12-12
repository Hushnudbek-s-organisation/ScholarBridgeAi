import assert from "node:assert/strict";
import type { CatalogueFact } from "../src/lib/evidencePolicy";
import { programmeGuide } from "../src/lib/programmeGuide";
import { firstYearRanges } from "../src/lib/universityDetailRequirements";
import { orderUniversityProgrammes, programmeAliases } from "../src/lib/universityProgrammeOrder";
import { localizeProgramName } from "../src/lib/catalogLocalizer";

const base: CatalogueFact = {
  entityType: "program", entityId: 12, fieldKey: "program_minimum_units", valueType: "official_requirement",
  verificationStatus: "verified", publisherOfficial: true, verifiedAt: "2025-01-08T00:00:00Z",
  admissionCycle: "2025-2026", sourceUrl: "https://university.example.edu/bulletin", valueNumeric: 45,
  degreeLevel: "Master's", unit: "quarter units",
};
const rows = (...parts: Partial<CatalogueFact>[]) => parts.map(part => ({ ...base, ...part }));
assert.equal(programmeGuide(rows(
  { entityId: 19 }, { verificationStatus: "review_needed" }, { publisherOfficial: false },
  { verifiedAt: null }, { sourceUrl: "javascript:alert(1)" }, { fieldKey: "staff_comment" },
  { fieldKey: "curriculum_course_list", valueText: "{broken" },
), 12).length, 0);

const guide = programmeGuide(rows(
  { notes: "internal review only" }, { applicantScope: "Duplicate listing" }, { fieldKey: "university_minimum_units", valueNumeric: 135 },
  { fieldKey: "published_tuition_scenario", valueNumeric: 2000, currency: "USD", period: "year",
    applicantScope: "Part time", valueType: "planning_estimate" },
  { fieldKey: "curriculum_course_list", valueText: JSON.stringify({
    courses: [["CS 100", "Algorithms", 3, 5, null, "javascript:invalid"], ["CS 200", "Topics", 0, 0]],
    requirements: [{section:"Systems", rules:[{ options:[{ courses:["CS 100"] }] }]},
      {section:"Core", rules:[{courses:["CS 100"]}]}],
  }) },
), 12);
assert.equal(guide.length, 4);
assert.doesNotMatch(JSON.stringify(guide), /internal review only/);
assert.equal(guide.find(row => row.section === "fees")?.estimate, true);
const courses = guide.find(row => row.courses)?.courses;
assert.equal(courses?.[0].units, "3–5");
assert.deepEqual(courses?.[0].groups, ["Systems", "Core"]);
assert.equal(courses?.[0].source, null);
assert.equal(courses?.[1].units, "0");

const observation: CatalogueFact = { ...base, entityType: "university", valueType: "observed_statistic",
  degreeLevel: "Bachelor's", applicantScope: "First-year undergraduate", unit: "points",
  fieldKey: "sat_composite_p25", valueNumeric: 1430 };
const upper = { ...observation, fieldKey: "sat_composite_p75", valueNumeric: 1540 };
assert.equal(firstYearRanges([observation, upper])[0]?.high, 1540);
for (const changed of [{ admissionCycle: "2024-2025" }, { publisherOfficial: false }, { applicantScope: "Transfer" },
  { valueNumeric: 1601 }, { valueNumeric: 1380 }, { sourceUrl: "https://other.example.edu" }]) {
  assert.deepEqual(firstYearRanges([observation, { ...upper, ...changed }]), []);
}
assert.deepEqual(firstYearRanges([observation, upper, upper]), []);
assert.deepEqual(firstYearRanges([{ ...observation, valueNumeric: 0 }, upper]), []);
assert.deepEqual(firstYearRanges([observation, { ...upper, entityId: 99 }]), []);
const [undergrad, grad] = orderUniversityProgrammes([
  { name: "BS in Electrical Engineering", field: null, degree: "Bachelor" },
  { name: "Earth Systems (BS)", field: null, degree: "Bachelor" },
  { name: "BS in Computer Science", field: null, degree: "Bachelor" },
  { name: "Computer Science (MS)", field: null, degree: "Master" },
], { exactTerms: ["Computer Science"], fieldTerms: ["Computer Science"] }, "uz");
assert.equal(undergrad.rows[0].program.name, "BS in Computer Science");
assert.equal(undergrad.rows[0].match, "exact");
assert.equal(undergrad.rows[1].match, null);
assert.equal(undergrad.rows[2].match, null);
assert.match(programmeAliases("BS in Computer Science"), /Kompyuter fanlari/);
for (const locale of ["uz", "ru"] as const) {
  assert.equal(localizeProgramName("MD / JD", locale), "MD / JD");
  assert.match(localizeProgramName("MBA / MS in Computer Science", locale), /^MBA \/ MS · /);
}
assert.equal(grad.rows[0].match, "exact");
console.log("Programme guide and first-year scope checks passed.");
