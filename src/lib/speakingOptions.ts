// Only fixed instructions cross the system-prompt boundary.
export function officerPressure(enabled:unknown){
 return enabled===true?"\nIntensive simulation. Ask one short, firm follow-up at a time. Compare earlier answers about the course, funding and dates. When two details actually conflict, neutrally quote them and ask for clarification. Probe a vague reply before moving on. Never invent conflicts, coach deception, insult, demand sensitive identifiers, or predict a visa result. Keep the selected interview language and the normal closing rules.":"";
}
export function languageChallenge(level:unknown){
 return level==="basic"?"\nUse plain high-frequency words and short sentences.":level==="advanced"?"\nUse advanced idiomatic vocabulary and ask for a precise justification.":"";
}
