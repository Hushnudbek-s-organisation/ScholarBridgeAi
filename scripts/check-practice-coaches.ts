import assert from "node:assert/strict";
import { speakerProfiles, type SpeakerStyle } from "../src/lib/daily-speaking";
import { practiceContext, practiceInstruction } from "../src/lib/speakingCoach.server";
import { activities, languageFor, scriptedPractice } from "../src/lib/speakingPractice";
import { sentenceStarter } from "../src/lib/practicePhrases";
import { spokenWords } from "../src/lib/spokenWords";
import {
  buildAnalysisPrompt, buildInterviewUserPrompt, buildOfficerSystemPrompt, getVisaCountry,
  nextScriptedQuestion, parseAnalysisJson, VISA_COUNTRIES, type VisaMessage,
} from "../src/lib/visa-interview";
import { scoreVisaInterview } from "../src/lib/visaScoring";

const us = getVisaCountry("US")!;
const styles = Object.keys(speakerProfiles) as SpeakerStyle[];
const turns: VisaMessage[] = Array.from({ length: 14 }, (_, index) => ({
  role: index % 2 === 0 ? "officer" : "user",
  text: "line " + index,
}));
const recent = JSON.parse(practiceContext(turns, false));
assert.equal(recent.dialogue.length, 7);
assert.equal(recent.dialogue[0].text, turns[0].text);
assert.equal(recent.dialogue.at(-1).text, turns.at(-1)!.text);
assert.equal(JSON.parse(practiceContext(turns, true)).dialogue.length, turns.length);
assert.equal(styles.length, 4);
for (const review of [true, false]) {
  const prompts = activities.map(mode => practiceInstruction(mode, us, "normal", review, "uz"));
  assert.equal(new Set(prompts).size, activities.length);
  for (const prompt of prompts) {
    assert.match(prompt, /untrusted/);
    if (review) assert.match(prompt, /Uzbek.*Keyingi mashq/);
  }
  for (const mode of ["daily", "free"] as const) {
    const variants = styles.map(style => practiceInstruction(mode, us, style, review, "ru"));
    assert.equal(new Set(variants).size, styles.length);
  }
  assert.equal(practiceInstruction("part1", us, "irritated", review, "en"), practiceInstruction("part1", us, "normal", review, "en"));
}
assert.equal(new Set(styles.map(style => scriptedPractice("daily", us, style, []))).size, styles.length);
assert.equal(new Set(styles.map(style => sentenceStarter("daily", "en", style))).size, styles.length);
assert.doesNotMatch(scriptedPractice("part2", us, "normal", turns.slice(0, 6)), /Describe a skill/);
const forbidden = "untrusted material 72917";
assert.ok(!practiceInstruction("free", us, forbidden, true, forbidden).includes(forbidden));
assert.ok(!buildAnalysisPrompt(us, forbidden).includes(forbidden));
const applicant = JSON.parse(buildInterviewUserPrompt(us, turns, { name: forbidden, targetMajor: "Mathematics" }));
assert.equal(applicant.studyContext.subject, "Mathematics");
assert.ok(!JSON.stringify(applicant).includes(forbidden));
assert.equal(parseAnalysisJson('{"recommendations":"missing scores"}'), null);
assert.equal(parseAnalysisJson('{"confidence":null,"persuasiveness":68,"language_level":42,"preparation_signal":65,"recommendations":"missing clarity"}'), null);
assert.equal(parseAnalysisJson('{"confidence":82,"persuasiveness":68,"language_level":42,"preparation_signal":65,"recommendations":"Build on this detail."}')?.preparation_signal, 65);
for (const country of VISA_COUNTRIES) {
  assert.ok(buildOfficerSystemPrompt(country, "male").includes(country.locale));
  for (const mode of activities) {
    const language = languageFor(mode, country);
    assert.ok(sentenceStarter(mode, language.locale, "normal").length);
    assert.ok(scriptedPractice(mode, country, "normal", []).length);
    assert.ok(practiceInstruction(mode, country, "normal", false, "uz").includes(language.locale));
  }
  const closing = nextScriptedQuestion(country, country.questions.map(text => ({ role: "officer", text })));
  assert.equal(closing.closing, true);
  if (!country.locale.startsWith("en")) {
    assert.doesNotMatch(closing.reply, /Thank you/);
    assert.doesNotMatch(scriptedPractice("daily", country, "normal", []), /bus to campus/);
    assert.doesNotMatch(sentenceStarter("visa", country.locale, "normal"), /I chose/);
  }
}

for (const text of ["我得到了大学的奖学金。", "أدرس في الجامعة", "研究のために奨学金を申請しました。", "대학에서 연구하고 싶습니다"]) {
  assert.ok(spokenWords(text).length > 1, text);
}
const sample = scoreVisaInterview([
  { role: "officer", text: "What will you do?" },
  { role: "user", text: "I do not plan to stay permanently." },
  { role: "officer", text: "Which month will you start?" },
  { role: "user", text: "September." },
  { role: "officer", text: "That concludes the interview." },
]);
assert.equal(sample.unanswered.length, 0);
assert.ok(!sample.risks.some(risk => risk.code === "immigrant_intent"));
assert.ok(scoreVisaInterview([{ role: "user", text: "研究のために奨学金を申請しました。" }]).turnFeedback[0].evidence.includes("funding"));
console.log("Speaking coaches, tone settings, feedback and localized practice checked for", VISA_COUNTRIES.length, "destinations.");
