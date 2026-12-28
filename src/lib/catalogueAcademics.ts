import type { CatalogueFact } from "./evidencePolicy";
import type { FactContext } from "./factResolver";
import { resolveAcademicRequirements } from "./universityDetailRequirements";

type Requirements = ReturnType<typeof resolveAcademicRequirements>;
// An empty catalogue has no programme, degree or applicant-specific facts.
const noFacts = resolveAcademicRequirements([], {});
const commonDegrees = new Set([null, "Bachelor", "Master", "PhD", "All"]);
const compiled = new WeakMap<CatalogueFact[], Map<string | null, { day: string; value: Requirements }>>();

/**
 * Only for read-only catalogue snapshot rows. A refreshed bundle gets new
 * arrays. Verified dates are checked again on the next UTC day. Never index
 * students, arbitrary query values or custom admission contexts.
 */
export function catalogueAcademics(facts: CatalogueFact[] | undefined, context: FactContext, day: string): Requirements {
  if (!facts?.length) return noFacts;
  const degree = context.degreeLevel ?? null;
  if (!commonDegrees.has(degree) || context.programName != null || context.admissionCycle != null ||
      context.unit != null || context.applicantScope != null) {
    return resolveAcademicRequirements(facts, context);
  }
  let byDegree = compiled.get(facts);
  if (!byDegree) {
    byDegree = new Map();
    compiled.set(facts, byDegree);
  }
  const hit = byDegree.get(degree);
  if (hit?.day === day) return hit.value;
  // A timestamp later today can become valid mid-request cycle. Leave
  // time-sensitive rows uncached until the last such timestamp has passed.
  const now = Date.now();
  if (facts.some(fact => fact.verifiedAt && Date.parse(fact.verifiedAt) > now)) {
    return resolveAcademicRequirements(facts, context);
  }
  const value = resolveAcademicRequirements(facts, { degreeLevel: degree });
  byDegree.set(degree, { day, value });
  return value;
}
