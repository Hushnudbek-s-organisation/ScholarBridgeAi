import type {CatalogueFact} from "./evidencePolicy";
import {resolveScopedFact,type FactContext} from "./factResolver";
import {adaptLegacyField,fromCatalogueFact,isVerifiedOfficialRequirement,mayAutoReject,verifiedEvidenceDate} from "./typedEvidence";
import {presentFact,type PresentedFact} from "./factPresentation";
import {undergraduateTestApplies} from "./degreeLevels";
import { safeAcademicLink } from "./universityCardSummary";

const fields={gpa:["min_gpa","minGpa"],ielts:["min_ielts","minIelts"],toefl:["min_toefl","minToefl"],duolingo:["min_det","minDuolingo"],sat:["min_sat","minSat"],act:["min_act","minAct"],pte:["min_pte","minPte"],cambridgeEnglish:["min_cambridge_english","minCambridgeEnglish"]} as const;
export const programmeRequirementFields = [...Object.values(fields).map(([key]) => key), "requirement_group"];
export type AcademicField=keyof typeof fields;
export interface DetailRequirement {
  requirementType:string;minimumValue:number|null;valueText:string|null;
  sourceUrl:string|null;lastVerifiedAt:string|null;verificationStatus:string;
  unit?:string|null;admissionCycle?:string|null;evidence?:PresentedFact;
}
interface DetailProgramme extends Record<string,unknown>{id:number;name:string;degree:string|null;requirements:DetailRequirement[]}
const units:Record<AcademicField,readonly string[]>={gpa:[],ielts:["9","IELTS band"],toefl:["120","6"],duolingo:["160"],sat:["1600"],act:["36"],pte:["90"],cambridgeEnglish:["230"]};
function knownUnit(key:AcademicField,unit:string|null):boolean{
  if(!unit)return false;
  if(key==="gpa")return /^(?:\d+(?:\.\d+)?|GPA 4\.0)$/.test(unit)&& (unit==="GPA 4.0"||Number(unit)>0);
  return units[key].includes(unit);
}
function validNumeric(key:AcademicField,value:unknown,unit:string|null):value is number{
  if(typeof value!=="number"||!Number.isFinite(value)||value<0||!knownUnit(key,unit))return false;
  const upper=unit==="GPA 4.0"?4:unit==="IELTS band"?9:Number(unit);
  return value<=upper;
}
/** Context is supplied explicitly. No union/range across programmes, cycles,
 * applicant groups or incompatible score units is an official requirement. */
export function resolveAcademicRequirements(facts:CatalogueFact[],context:FactContext){
  const evidence={} as Record<AcademicField,PresentedFact>;
  const minima={} as Record<(typeof fields)[AcademicField][1],number|null>;
  const summary={} as Record<AcademicField,{values:number[];min:number;max:number;single:number;range:string;unit:string|null}|null>;
  for(const [key,[field,alias]] of Object.entries(fields) as [AcademicField,(typeof fields)[AcademicField]][]){
    const resolved=resolveScopedFact(facts,field,context);
    const numeric=resolved&&mayAutoReject(resolved)&&validNumeric(key,resolved.value,resolved.unit)?resolved.value:null;
    let displayed=resolved&&mayAutoReject(resolved)&&!validNumeric(key,resolved.value,resolved.unit)&&typeof resolved.value==="number"?{...resolved,trust:"official_unverified" as const,note:"Publisher value retained; the original score unit is missing/unsupported or the value lies outside that scale. No numeric cutoff inferred."}:resolved;
    if(resolved&&["not_published","not_applicable"].includes(resolved.valueType)){
      // A claimed absence/exemption is itself a publisher policy claim. Probe
      // the SAME scoped rows through the official-source/date gate without
      // ever treating the marker as a numeric cutoff or changing stored facts.
      const policy=resolveScopedFact(facts.filter(fact=>fact.fieldKey===field&&fact.valueType===resolved.valueType).map(fact=>({...fact,valueType:"official_requirement" as const})),field,context);
      displayed=policy&&isVerifiedOfficialRequirement(policy)?{...policy,valueType:resolved.valueType}:{...resolved,trust:"unknown",valueType:"unknown",note:"An unconfirmed absence/exemption claim is retained for review, not asserted as publisher policy."};
    }
    evidence[key]=presentFact(displayed??adaptLegacyField({fieldKey:field,value:null}),key);
    minima[alias]=numeric;
    summary[key]=numeric==null?null:{values:[numeric],min:numeric,max:numeric,single:numeric,range:String(numeric),unit:resolved!.unit};
  }
  const group=resolveScopedFact(facts,"requirement_group",context);
  return {evidence,minima,summary,requirementGroup:group&&isVerifiedOfficialRequirement(group)?presentFact(group,"requirement_group"):null};
}
/** Compact canonical decision envelope. Missing fields remain missing/unknown;
 * do not repeat eight 600-byte empty envelopes on every list row. */
export function academicDecisionEnvelope(resolved:ReturnType<typeof resolveAcademicRequirements>){
 return {summary:Object.fromEntries(Object.entries(resolved.summary).filter(([,value])=>value!=null)),evidence:Object.fromEntries(Object.entries(resolved.evidence).filter(([,fact])=>!fact.isUnknown||["not_published","not_applicable"].includes(fact.valueType))),requirementGroup:resolved.requirementGroup};
}

/** A catalogue-configured first-year group for viewing published requirements. */
export function defaultDetailApplicantScope(facts: CatalogueFact[], context: FactContext): string | null {
  if (context.applicantScope || context.admissionCycle || context.programName || !undergraduateTestApplies("All", context.degreeLevel ?? null)) return null;
  const configured = resolveScopedFact(facts, "default_detail_applicant_scope", context);
  if (configured?.verificationStatus !== "verified" || configured.valueType !== "evidence_coverage" || typeof configured.value !== "string") return null;
  return configured.value;
}

export interface FirstYearRange { test: string; year: string; low: number; high: number; url: string }
/** Published 25th–75th percentiles stay separate from eligibility thresholds.
 * Never assemble a pair across cohorts, scales or conflicting sources. */
export function firstYearRanges(facts: CatalogueFact[], cycle?: string | null): FirstYearRange[] {
  const rows = facts.filter(f => f.entityType === "university" && f.applicantScope === "First-year undergraduate"
    && !f.programName && f.degreeLevel === "Bachelor's" && f.unit === "points"
    && f.verificationStatus === "verified" && f.valueType === "observed_statistic" && f.publisherOfficial
    && safeAcademicLink(f.sourceUrl) && verifiedEvidenceDate(f.verifiedAt)
    && /^(sat|act)_composite_p(25|75)$/.test(f.fieldKey) && /^\d{4}-\d{4}$/.test(f.admissionCycle ?? ""));
  const year = cycle || rows.map(f => f.admissionCycle!).sort().pop();
  if (!year) return [];
  const selected = rows.filter(f => f.admissionCycle === year);
  return (["sat","act"] as const).flatMap(test => {
    const pair = selected.filter(f => f.fieldKey.startsWith(test + "_"));
    const low = pair.find(f => f.fieldKey.endsWith("_p25"));
    const high = pair.find(f => f.fieldKey.endsWith("_p75"));
    const scale = test === "sat" ? "1600" : "36";
    if (pair.length !== 2 || !low?.sourceUrl || low.sourceUrl !== high?.sourceUrl || low.entityId !== high.entityId
      || !validNumeric(test, low.valueNumeric, scale) || !validNumeric(test, high.valueNumeric, scale)
      || low.valueNumeric < (test === "sat" ? 400 : 1) || low.valueNumeric > high.valueNumeric) return [];
    return [{ test: test.toUpperCase(), year, low: low.valueNumeric, high: high.valueNumeric, url: low.sourceUrl }];
  });
}

const firstYearScope = "First-year undergraduate";
const testSubmitterScope = "First-year enrolled test submitters";
const englishTestScope = firstYearScope + " submitting this English proficiency test";
const englishTests = {
  ielts: ["min_ielts", "recommended_ielts"],
  toefl: ["min_toefl", "recommended_toefl_ibt"],
  duolingo: ["min_det", "recommended_det"],
  pte: ["min_pte", "recommended_pte"],
  cambridgeEnglish: ["min_cambridge_english", "recommended_cambridge_english"],
} as const;

/** Detail-page statistics and conditional score guidance do not enter the
 * academic-decision envelope. The published applicant groups stay distinct. */
function firstYearScoreProfile(facts: CatalogueFact[], context: FactContext) {
  if (defaultDetailApplicantScope(facts, {degreeLevel:context.degreeLevel}) !== firstYearScope ||
    ![firstYearScope, testSubmitterScope, englishTestScope, "First-year enrolled students"].includes(context.applicantScope ?? "")) return null;

  const official = facts.filter(fact => !fact.programName && fact.publisherOfficial &&
    fact.verificationStatus === "verified" && fact.sourceUrl?.startsWith("https://") && verifiedEvidenceDate(fact.verifiedAt));
  const observations = official.filter(fact => fact.applicantScope === testSubmitterScope && fact.degreeLevel === "Bachelor's" &&
    fact.valueType === "observed_statistic" && /^Fall \d{4} \/ Class of \d{4}$/.test(fact.admissionCycle ?? ""));
  const cycles = [...new Set(observations.map(fact => fact.admissionCycle!))].sort().reverse();
  const visibleCycles = context.applicantScope === englishTestScope ? [] :
    context.admissionCycle ? cycles.filter(cycle => cycle === context.admissionCycle) : cycles.slice(0,5);
  const history = visibleCycles.map(cycle => {
    const observed = (key: string, unit: string) => {
      const fact = resolveScopedFact(observations, key, {admissionCycle:cycle, applicantScope:testSubmitterScope, degreeLevel:"Bachelor's",unit});
      return typeof fact?.value === "number" && Number.isFinite(fact.value) && fact.value > 0 && fact.value <= Number(unit)
        ? {value:fact.value,sourceUrl:fact.sourceUrl!} : null;
    };
    return {
      year:Number(cycle.slice(5,9)),
      satReadingMean:observed("sat_erw_mean","800"), satMathMean:observed("sat_math_mean","800"),
      satLow:observed("sat_composite_p25","1600"), satMedian:observed("sat_composite_p50","1600"), satHigh:observed("sat_composite_p75","1600"),
      actLow:observed("act_composite_p25","36"), actMedian:observed("act_composite_p50","36"), actHigh:observed("act_composite_p75","36"),
    };
  }).filter(row => row.satLow || row.satMedian || row.satHigh || row.actLow || row.actMedian || row.actHigh || (row.satReadingMean && row.satMathMean));

  const gpaFacts = official.filter(fact => fact.fieldKey === "gpa_mean" && fact.applicantScope === "First-year enrolled students" &&
    fact.degreeLevel === "Bachelor's" && fact.valueType === "not_published" && fact.admissionCycle);
  const gpaSource = context.applicantScope === englishTestScope ? null : (context.admissionCycle
    ? gpaFacts.find(fact => fact.admissionCycle === context.admissionCycle)
    : gpaFacts.sort((a,b) => b.admissionCycle!.localeCompare(a.admissionCycle!))[0])?.sourceUrl ?? null;

  const current = !context.admissionCycle && [firstYearScope, englishTestScope].includes(context.applicantScope ?? "");
  const english = (Object.keys(englishTests) as (keyof typeof englishTests)[]).flatMap(key => {
    if (!current) return [];
    const candidates = official.filter(fact => fact.applicantScope === englishTestScope && !fact.admissionCycle);
    const variants = [englishTests[key], ...(key === "toefl" ? [["min_toefl_ibt_legacy", "recommended_toefl_ibt_legacy"] as const] : [])];
    return variants.flatMap(([minimumKey, recommendedKey]) => {
      const scope = {applicantScope:englishTestScope, degreeLevel:"Bachelor's"};
      const minimum = resolveScopedFact(candidates, minimumKey, scope);
      if (!minimum || !mayAutoReject(minimum) || !validNumeric(key,minimum.value,minimum.unit)) return [];
      const recommended = resolveScopedFact(candidates,recommendedKey,{...scope,unit:minimum.unit});
      return [{
        key, minimum:minimum.value, unit:minimum.unit, sourceUrl:minimum.sourceUrl!,
        recommended:recommended?.trust === "official_verified" && recommended.valueType === "recommended_score" && validNumeric(key,recommended.value,recommended.unit)
          ? recommended.value : null,
      }];
    });
  });
  const preparationFact = current ? resolveScopedFact(official.filter(fact => !fact.admissionCycle),"first_year_preparation_recommendation",{applicantScope:firstYearScope}) : null;
  const preparation = preparationFact?.trust === "official_verified" && preparationFact.valueType === "recommended_score" &&
    preparationFact.value === "calculus|physics|chemistry|biology|four_years_english" ? preparationFact.sourceUrl : null;
  const currentTestPolicy = current ? official.find(fact => fact.fieldKey === "min_sat" &&
    fact.applicantScope === firstYearScope && !fact.admissionCycle && fact.valueType === "not_published")?.sourceUrl ?? null : null;
  return history.length || english.length || gpaSource || preparation ? {history,english,gpaSource,preparation,currentTestPolicy} : null;
}

export type FirstYearScoreProfile = NonNullable<ReturnType<typeof firstYearScoreProfile>>;

const flags=["portfolioRequired","interviewRequired","recommendationRequired","personalStatementRequired"] as const;
/** Operates on a RESPONSE copy, not the shared public base cache. Personal or
 * query scope is never baked into that university-id-only cache. */
export function withScopedDetailRequirements(base:Record<string,unknown>,facts:CatalogueFact[],programFacts:Map<number,CatalogueFact[]>,context:FactContext&{programId?:number|null},showDefaultScope=false){
  const rawUniversity=base.university as Record<string,unknown>;
  const rawPrograms=(base.programs??[]) as DetailProgramme[];
  const programs=rawPrograms.map(p=>{
    const scope={...context,programName:p.name,degreeLevel:p.degree};
    const resolved=resolveAcademicRequirements(programFacts.get(p.id)??[],scope);
    const legacy=p.requirements.map(row=>({...row,evidence:presentFact({...adaptLegacyField({fieldKey:row.requirementType,value:row.minimumValue??row.valueText,sourceUrl:row.sourceUrl,admissionCycle:row.admissionCycle}),programName:p.name,degreeLevel:p.degree},row.requirementType)}));
    const canonical=Object.entries(resolved.evidence).filter(([,fact])=>fact.value!=null||["not_published","not_applicable"].includes(fact.valueType)).map(([key,fact])=>({requirementType:key,minimumValue:resolved.summary[key as AcademicField]?.single??null,valueText:fact.value==null?null:String(fact.value),sourceUrl:fact.sourceUrl,lastVerifiedAt:fact.verifiedAt,verificationStatus:fact.verificationStatus,unit:fact.unit,admissionCycle:fact.admissionCycle,evidence:fact}));
    return {...p,...resolved.minima,minGpaScale:resolved.evidence.gpa.unit,minToeflScale:resolved.evidence.toefl.unit,
      requirementEvidence:resolved.evidence,requirementGroup:resolved.requirementGroup,
      recordedRequirements:legacy,recordedFlags:Object.fromEntries(flags.map(key=>[key,p[key]])),
      ...Object.fromEntries(flags.map(key=>[key,null])),requirements:canonical,
    };
  });
  const selected=context.programId==null?null:programs.find(p=>p.id===context.programId)??null;
  if(context.programId!=null&&!selected)throw new Error("programme_scope_mismatch");
  const institution=resolveAcademicRequirements(facts,{...context,programName:null});
  const defaultScope=showDefaultScope&&!selected?defaultDetailApplicantScope(facts,context):null;
  const comparison=selected?resolveAcademicRequirements(programFacts.get(selected.id)??[],{...context,programName:selected.name,degreeLevel:selected.degree}):institution;
  const resolved=defaultScope?resolveAcademicRequirements(facts,{...context,programName:null,applicantScope:defaultScope}):comparison;
  const recordedCatalogue=base.universityRequirements??null;
  const requirementScope={programId:selected?.id??null,programName:selected?.name??null,degreeLevel:selected?.degree??context.degreeLevel??null,admissionCycle:context.admissionCycle??null,applicantScope:context.applicantScope??defaultScope};
  const firstYearScores = selected ? null : firstYearScoreProfile(facts, requirementScope);
  const universityRequirements={...resolved.summary,scope:requirementScope,evidence:resolved.evidence,requirementGroup:resolved.requirementGroup,recordedCatalogue,firstYearScores,
    firstYearRanges: !selected && requirementScope.applicantScope === firstYearScope ? firstYearRanges(facts, context.admissionCycle) : [],
    undergraduateTestsApply:null,
    hasUndergraduateAdmission:(recordedCatalogue as Record<string,unknown>|null)?.hasUndergraduateAdmission??null,
    satRequired:resolved.minima.minSat!=null?true:null,actRequired:resolved.minima.minAct!=null?true:null,
    satMinimumPublished:resolved.minima.minSat!=null,actMinimumPublished:resolved.minima.minAct!=null,
    ...Object.fromEntries(flags.map(key=>[key,null])),other:[],subject:[],
  };
  // Legacy university aliases no longer drive an academic verdict. Preserve
  // their values/envelopes separately; do not reinterpret a 5/100-scale GPA as 4.
  const recordedMinimums=Object.fromEntries(["minGpa","minIelts","minSat"].map(key=>[key,rawUniversity[key]??null]));
  return {...base,university:{...rawUniversity,minGpa:null,minIelts:null,minSat:null,recordedMinimums,academicRequirements:academicDecisionEnvelope(comparison)},programs,universityRequirements,
    requirementContext:requirementScope,
    requirementContexts: {
      admissionCycles: [...new Set([...facts, ...[...programFacts.values()].flat()]
        .map(f => f.admissionCycle).filter((value): value is string => Boolean(value)))].sort().reverse(),
      applicantScopes: [...new Set((selected ? programFacts.get(selected.id) ?? [] : facts)
        .filter(f => programmeRequirementFields.includes(f.fieldKey) || f.fieldKey === "sat_composite_p25" || f.fieldKey === "gpa_mean")
        .map(f => f.applicantScope).filter((value): value is string => Boolean(value)))].sort(),
    },
    resolvedFacts:facts.map(fact=>({...presentFact(fromCatalogueFact(fact),fact.fieldKey),fieldKey:fact.fieldKey})),
  };
}
