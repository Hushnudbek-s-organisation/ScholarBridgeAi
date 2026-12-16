// Use one import site per screen. Independent import sites in the shell and
// lazy hub can produce different chunks for the same shared dependencies.
export const loadUniversityExplorer = () => import("@/components/UniversityExplorer").then(m => m.UniversityExplorer);
export const loadScholarshipHub = () => import("@/components/ScholarshipHub").then(m => m.ScholarshipHub);
export const loadVisaSpeakingAssistant = () => import("@/components/VisaSpeakingAssistant").then(m => m.VisaSpeakingAssistant);
