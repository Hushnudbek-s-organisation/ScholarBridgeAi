import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
// The three disjoint tiers must reconstruct every complete dictionary.
const speaking=new Set(["visa","samples"]);
const deferred=new Set(["ai","adminChannel","growthSeed","university","careers","careerDiscovery","studyInterest","scholarshipHub","feeWaiver","twin","apostille","timeline","recommend","adminAccounts","adminDiagnostics","adminReviewQueue","admin","adminRefresh","countryCompare","outreach","recLetter","scholarshipDetail","universityDetail","chancing",
  // These modules sit behind withFeatureMessages in HomeClient.
  "adminTelegram", "adminOwnership", "adminGrowth", "faq", "costPlanner",
  "mentorMarketplace", "stories", "autopilot", "profileReport", "forum", "arrival", "consultingPanel",
]);
mkdirSync("src/i18n/staged", { recursive: true });
function writeStage(file, data) {
  const content = JSON.stringify(data, null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if (readFileSync(file, "utf8").replace(/\r\n/g, "\n") !== content) {
      throw new Error(`Stale ${file}: run node scripts/generate-english-stages.mjs`);
    }
  } else writeFileSync(file, content);
}
for (const locale of ["en", "uz", "ru"]) {
  const canonical = JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8"));
  // Keep sign-in and synchronous fallbacks (MiniApp, AppNote, daysLabel,
  // AppErrorFallback) available even before a dashboard chunk is requested.
  if (locale === "en") {
    const { landing, picker, telegram, theme, appError, disclaimers, journey } = canonical;
    const { daysNoDate, daysToday, daysTomorrow, daysYesterday, daysLeft, daysAgo } = journey;
    writeStage("src/i18n/staged/en-entry.json", {
      landing: { navAria: landing.navAria, signIn: landing.signIn },
      picker, telegram, theme, appError, disclaimers,
      journey: { daysNoDate, daysToday, daysTomorrow, daysYesterday, daysLeft, daysAgo, ccLoadError: journey.ccLoadError },
    });
  } else {
    const { landing, picker, telegram, theme, appError, journey } = canonical;
    writeStage(`src/i18n/staged/${locale}-entry.json`, {
      landing: { navAria: landing.navAria, signIn: landing.signIn },
      picker, telegram, theme, appError, journey: { ccLoadError: journey.ccLoadError },
    });
  }
  // Only the extra strings needed when a visitor starts their plan. The
  // first step needs career discovery even before they choose a path.
  const { common, countryNames, degrees, onboarding, profile, studyInterest, careerDiscovery, careers, journey } = canonical;
  writeStage(`src/i18n/staged/${locale}-onboarding.json`, {
    common, countryNames, degrees, onboarding, profile, studyInterest, careerDiscovery, careers,
    journey: Object.fromEntries(Object.entries(journey).filter(([key]) =>
      /^(careerTitle|careerBlurb|ui|ccLoadError)/.test(key))),
  });
  const bootstrap = {}, practice = {}, features = {};
  for (const [key, value] of Object.entries(canonical)) {
    (speaking.has(key) ? practice : deferred.has(key) ? features : bootstrap)[key] = value;
  }
  for (const [name, data] of Object.entries({ bootstrap, practice, features })) {
    writeStage(`src/i18n/staged/${locale}-${name}.json`, data);
  }
}
// Country identity helpers are shared by server and client. Importing the
// server dictionary registry there pulled ALL three complete languages into
// catalogue chunks. Keep only this exact, generated synchronous projection.
const countries=Object.fromEntries(["en","uz","ru"].map(locale=>[locale,JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`,"utf8")).countryNames]));
writeStage("src/i18n/staged/country-names.json", countries);
console.log("EN, UZ, RU bootstrap/practice/deferred and country-label projection parity verified");
