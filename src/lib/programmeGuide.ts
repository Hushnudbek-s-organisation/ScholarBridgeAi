import type { CatalogueFact } from "./evidencePolicy";
import { safeAcademicLink } from "./universityCardSummary";
import { verifiedEvidenceDate } from "./typedEvidence";

const categories = {
  curriculum: ["program_minimum_units", "university_minimum_units", "curriculum_course_list",
    "curriculum_component", "curriculum_structure", "curriculum_unit_source_conflict",
    "curriculum_course_credit_restriction", "joint_residency_range", "published_program_length"],
  fees: ["annual_tuition", "published_program_tuition", "program_tuition", "published_tuition_scenario",
    "published_tuition_component", "tuition_billing_rule", "coterminal_application_fee", "application_fee"],
  entry: ["admission_route", "application_eligibility", "undergraduate_admissions", "first_year_application_materials",
    "graduate_application_materials", "international_applicant_language_policy", "graduate_english_test_exemption",
    "gre_general_policy", "instruction_language", "graduate_registration_mode", "application_deadline",
    "published_application_window", "admission_decision_window", "coterm_application_schedule"],
  funding: ["programme_funding_policy", "doctoral_funding_conditions", "fellowship_nomination_eligibility",
    "joint_degree_funding_policy"],
} as const;

export const programmeGuideFields = Object.values(categories).flat();
export type GuideSection = keyof typeof categories;
export interface GuideCourse {
  code: string;
  title: string;
  officialTitle?: string;
  units: string;
  source: string | null;
  groups: string[];
}
export interface GuideRecord {
  field: string;
  section: GuideSection;
  year: string;
  source: string;
  scope: string;
  originalText?: string;
  originalScope?: string;
  estimate: boolean;
  amount: number | null;
  currency: string;
  period: string;
  unit: string;
  text: string;
  courses?: GuideCourse[];
}

function readCourses(text: string) {
  let list;
  try { list = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(list?.courses)) return null;
  const groups = new Map<string, Set<string>>();
  // A course can be shared by tracks. Keep every association without treating
  // the combined list as a student's mandatory study plan.
  function visit(node: unknown, group: string, depth = 0) {
    if (!node || typeof node !== "object" || depth > 15) return;
    const item = node as Record<string, unknown>;
    if (Array.isArray(item.courses)) for (const code of item.courses) {
      if (typeof code !== "string") continue;
      const found = groups.get(code) ?? new Set<string>();
      found.add(group);
      groups.set(code, found);
    }
    for (const nested of [item.rules, item.options]) {
      if (Array.isArray(nested)) for (const sub of nested) visit(sub, group, depth + 1);
    }
  }
  const notes: string[] = [];
  if (Array.isArray(list.requirements)) for (const rule of list.requirements) {
    if (typeof rule === "string") notes.push(rule);
    else if (typeof rule?.section === "string") visit(rule, rule.section);
  }
  const courses: GuideCourse[] = [];
  for (const row of list.courses) {
    if (!Array.isArray(row)) continue;
    const [code, title, min, max, , link] = row;
    if (typeof code !== "string" || !code.trim() || typeof title !== "string") continue;
    const units = Number.isFinite(min) && min >= 0
      ? Number.isFinite(max) && max > min ? min + "–" + max : String(min)
      : "";
    courses.push({ code, title, units, source: typeof link === "string" ? safeAcademicLink(link) : null,
      groups: [...(groups.get(code) ?? [])] });
  }
  return courses.length ? { courses, text: notes.join(" ") } : null;
}

export function programmeGuide(facts: CatalogueFact[], id: number): GuideRecord[] {
  const entries: GuideRecord[] = [];
  const seen = new Set<string>();
  for (const f of facts) {
    if (f.entityType !== "program" || f.entityId !== id || f.verificationStatus !== "verified"
      || !f.publisherOfficial || !verifiedEvidenceDate(f.verifiedAt)) continue;
    const source = safeAcademicLink(f.sourceUrl);
    const section = (Object.keys(categories) as GuideSection[]).find(
      key => (categories[key] as readonly string[]).includes(f.fieldKey));
    if (!source || !section) continue;
    const estimate = f.valueType === "planning_estimate";
    if (estimate ? section !== "fees" : f.valueType !== "official_requirement"
      && !(f.valueType === "evidence_coverage" && f.fieldKey === "curriculum_unit_source_conflict")) continue;
    const year = f.admissionCycle ?? "";
    const field = f.fieldKey;
    const raw = f.valueText?.trim() ?? "";
    const courseList = field === "curriculum_course_list" ? readCourses(raw) : null;
    if (field === "curriculum_course_list" && !courseList) continue;
    const amount = f.valueNumeric != null && Number.isFinite(f.valueNumeric) ? f.valueNumeric : null;
    if (!raw && amount == null) continue;
    if (section === "fees" && amount != null && (!f.currency || !/^[A-Z]{3}$/.test(f.currency))) continue;
    if (!courseList && /^[{[]/.test(raw)) continue;
    const scope = f.applicantScope ?? "";
    const key = JSON.stringify([field, year, f.currency, f.period, amount,
      field.endsWith("minimum_units") ? null : [scope, raw, source]]);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ section, field, year, source, scope, amount, estimate,
      currency: f.currency ?? "", period: f.period ?? "", unit: f.unit ?? "",
      text: courseList?.text ?? raw, courses: courseList?.courses });
  }
  return entries.sort((a, b) => b.year.localeCompare(a.year, "en", { numeric: true }));
}
