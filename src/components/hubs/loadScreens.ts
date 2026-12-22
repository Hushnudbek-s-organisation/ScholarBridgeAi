import { withPracticeMessages } from "@/i18n/messages";

// Use one import site per screen. Independent import sites in the shell and
// lazy hub can produce different chunks for the same shared dependencies.
export const loadUniversityExplorer = () => import("@/components/UniversityExplorer").then(m => m.UniversityExplorer);
export const loadScholarshipHub = () => import("@/components/ScholarshipHub").then(m => m.ScholarshipHub);
export const loadVisaSpeakingAssistant = () => withPracticeMessages(import("@/components/VisaSpeakingAssistant").then(m => m.VisaSpeakingAssistant));
export const loadPractice = () => import("@/components/visa/SpeakingPractice");
export const loadTasks = () => import("@/components/TaskRoadmap").then(m => m.TaskRoadmap);
export const loadCalendar = () => import("@/components/calendar/CalendarScreen").then(m => m.DeadlineCenter);
