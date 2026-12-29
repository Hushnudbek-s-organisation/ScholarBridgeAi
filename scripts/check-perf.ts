/**
 * Landing-page performance guards.
 *
 * The regression this file exists for: the landing page shipped **2.2 MB of
 * JavaScript** (688 KB gzipped) because all three dictionaries (1.4 MB of JSON)
 * were imported by a client module, and every visitor parsed all of them before
 * the page could respond. On a phone that reads as "the site is frozen".
 *
 * The rules below are cheap to check and were all violated once already.
 * Run with `npm run test:perf` (the bundle-size part needs a build first).
 */
import assert from "node:assert/strict";
import { landingMessagesFor, messagesFor, onboardingMessagesFor } from "../src/i18n/messages.server";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

let passed = 0;
const failures: string[] = [];
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(`${name} — ${(err as Error).message}`);
    console.log(`  ✗ ${name} — ${(err as Error).message}`);
  }
}

console.log("\nPerformance — the landing page must stay light");

check("only English is bundled; the other locales load one at a time", () => {
  const messages = read("src/i18n/messages.ts");
  assert.ok(messages.includes('import entry from "./staged/en-entry.json"'), "sign-in and synchronous fallbacks must stay static");
  const entry = JSON.parse(read("src/i18n/staged/en-entry.json"));
  const english = messagesFor("en");
  assert.ok(Buffer.byteLength(JSON.stringify(entry)) < 20000);
  for (const [namespace, copy] of Object.entries(landingMessagesFor("en"))) {
    assert.deepEqual({ ...entry[namespace], ...copy }, entry[namespace]);
    assert.ok(entry[namespace]);
  }
  assert.equal(entry.dashboard, undefined);
  assert.deepEqual(entry.disclaimers, english.disclaimers);
  for (const key of ["daysNoDate", "daysToday", "daysTomorrow", "daysYesterday", "daysLeft", "daysAgo"] as const) {
    assert.equal(entry.journey[key], english.journey[key]);
  }
  assert.ok(!/^import\s+(?!type\b).+from\s+["']\.\/messages\/en\.json["']/m.test(messages), "the full English dictionary must not return to the landing runtime");
  const bootstrap=JSON.parse(read("src/i18n/staged/en-bootstrap.json"));
  const features=JSON.parse(read("src/i18n/staged/en-features.json"));
  const practice=JSON.parse(read("src/i18n/staged/en-practice.json"));
  assert.deepEqual(Object.keys(practice).sort(),["samples","visa"]);
  assert.ok(Object.keys(bootstrap).length>0&&Object.keys(features).length>0,"both stages must contain real namespaces");
  assert.deepEqual(Object.keys(bootstrap).filter(key=>key in features),[],"stage namespaces must not overlap");
  assert.deepEqual({...bootstrap,...practice,...features},JSON.parse(read("src/i18n/messages/en.json")),"stages must equal canonical English, without dropped strings");
  assert.match(messages,/englishMessages\s*=\s*entry/);
  assert.ok(!/^import\s+\w+\s+from\s+"\.\/messages\/(uz|ru)\.json"/m.test(messages), "uz/ru must NOT be static imports");
  for (const locale of ["en", "uz", "ru"]) {
    const shell = JSON.parse(read(`src/i18n/staged/${locale}-bootstrap.json`));
    const panels = JSON.parse(read(`src/i18n/staged/${locale}-features.json`));
    const speaking = JSON.parse(read(`src/i18n/staged/${locale}-practice.json`));
    assert.deepEqual(Object.keys(speaking).sort(), Object.keys(practice).sort());
    assert.deepEqual(Object.keys(speaking).filter(key => key in shell || key in panels), []);
    assert.deepEqual(Object.keys(shell).filter(key => key in panels), []);
    assert.ok(shell.deadlineCenter && shell.taskRoadmap && !shell.timeline);
    assert.ok(JSON.stringify(speaking).length < JSON.stringify(panels).length / 6);
    for (const tier of ["bootstrap", "practice", "features"]) {
      const path = `./staged/${locale}-${tier}.json`;
      assert.ok(messages.includes(`import("${path}")`), `${path} must be a dynamic import`);
      assert.equal(messages.split(path).length, 2, `${path} needs a single lazy import site`);
    }
    assert.ok(!messages.replace(/^import type .*$/gm, "").includes(`./messages/${locale}.json`), "do not download the full dictionary as well");
    assert.deepEqual(Object.keys(shell).sort(), Object.keys(bootstrap).sort());
    assert.deepEqual(Object.keys(panels).sort(), Object.keys(features).sort());
    assert.deepEqual({ ...shell, ...speaking, ...panels }, JSON.parse(read(`src/i18n/messages/${locale}.json`)));
  }
});

check("no client module imports the all-locales dictionary", () => {
  // messages.server.ts pulls in every language; importing it from the browser
  // bundle is exactly the 1.4 MB regression.
  const candidates = [
    "src/i18n/LocaleProvider.tsx",
    "src/app/HomeClient.tsx",
    "src/components/landing/FlightLanding.tsx",
    "src/components/AppNote.tsx",
    "src/components/telegram/MiniApp.tsx",
  ];
  let clientFiles = 0;
  for (const file of candidates) {
    const source = read(file);
    if (!source.startsWith('"use client"')) continue;
    clientFiles++;
    assert.ok(!source.includes('from "@/i18n/messages.server"'), `${file} must not import messages.server`);
  }
  assert.ok(clientFiles >= 4, "the check must actually inspect client modules");
});

check("the landing route entry passes one locale, never three", () => {
  const page = read("src/app/page.tsx");
  assert.match(page, /initialLocale === "en" \? null : landingMessagesFor\(initialLocale\)/);
  assert.match(page, /!hasSessionCookie && startNow/);
  for (const locale of ["en", "uz", "ru"]) {
    const wizard = onboardingMessagesFor(locale);
    const full = messagesFor(locale);
    assert.ok(JSON.stringify(wizard).length < JSON.stringify(full).length / 4);
    assert.equal(wizard.dashboard, undefined);
    const entry = JSON.parse(read(`src/i18n/staged/${locale}-entry.json`));
    const extra = JSON.parse(read(`src/i18n/staged/${locale}-onboarding.json`));
    if (locale !== "en") assert.deepEqual(entry, landingMessagesFor(locale));
    assert.ok(Buffer.byteLength(JSON.stringify(entry)) < 24000);
    assert.ok(Buffer.byteLength(JSON.stringify(extra)) < 85000);
    assert.deepEqual({ ...landingMessagesFor(locale), ...extra }, wizard);
    for (const key of ["common", "countryNames", "degrees", "onboarding", "profile", "studyInterest", "careerDiscovery", "careers", "telegram"] as const) {
      assert.deepEqual(wizard[key], full[key]);
    }
  }
  const home = read("src/app/HomeClient.tsx");
  assert.ok(home.includes("initialMessages={initialMessages}"), "HomeClient must forward the dictionary to LocaleProvider");
  assert.ok(
    (home.match(/<LocaleProvider initialLocale=\{initialLocale\}/g) ?? []).length ===
      (home.match(/initialMessages=\{initialMessages\}/g) ?? []).length,
    "every LocaleProvider branch must receive initialMessages (a language switch would otherwise disagree with SSR)"
  );
});

check("the locale provider stays hydration-safe", () => {
  const provider = read("src/i18n/LocaleProvider.tsx");
  // registerMessages before the first render: synchronous helpers (day labels,
  // the mini app) read `dictionaries[locale]` during render.
  assert.ok(provider.includes("registerMessages(initialLocale, initialMessages)"), "the initial dictionary must be registered in the initial state");
  assert.ok(provider.includes("englishMessages"), "a missing language must fall back to English, never to undefined");
});

check("the hub panes are code-split, not one chunk", () => {
  const hubs = read("src/components/hubs/index.tsx");
  // The one exception is PremiumGate: a tiny wrapper rendered in three places,
  // splitting it would cost more in requests than it saves.
  const staticImports = [...hubs.matchAll(/^import \{([^}]+)\} from "(@\/components\/[^"]+)";$/gm)]
    .map((m) => m[2])
    // Shared, tiny primitives that every hub needs are allowed to stay static:
    // a gate wrapper rendered three times, and the shell's own UI kit.
    .filter((from) => !["@/components/PremiumGate", "@/components/ui/journey", "@/components/ui/hubs", "@/components/ui/Button"].includes(from));
  assert.deepEqual(staticImports, [], `hub panes must be lazy: ${staticImports.join(", ")}`);
  const lazy = [...hubs.matchAll(/dynamic\(\(\) => import\("@\/components\/([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(lazy.length >= 30, `only ${lazy.length} lazy panes — the split was lost`);
});

check("the app shell asks for its configuration once", () => {
  const clients = [
    "src/components/Navbar.tsx",
    "src/components/SectionIntro.tsx",
    "src/components/BrandingImage.tsx",
    "src/app/HomeClient.tsx",
  ];
  for (const file of clients) {
    const source = read(file);
    assert.ok(!source.includes('fetch("/api/config/nav"'), `${file} must use loadBootConfig(), not its own /api/config/nav call`);
    assert.ok(!source.includes('fetch("/api/config/guide"'), `${file} must use loadBootConfig(), not its own /api/config/guide call`);
    assert.ok(!source.includes('fetch("/api/config/branding"'), `${file} must use loadBootConfig(), not its own /api/config/branding call`);
  }
  assert.ok(read("src/lib/bootConfig.ts").includes('fetch("/api/config/boot")'), "one boot request");
});

check("public visits do not mount closed auth/profile dialogs or heavyweight loading primitives", () => {
  const home = read("src/app/HomeClient.tsx");
  assert.match(home, /const profilePicker = isPickerOpen \?/);
  assert.match(home, /isProfileModalOpen && <ProfileModal/);
  assert.match(home, /import \{ ProfilePicker \} from "@\/components\/ProfilePicker"/);
  assert.doesNotMatch(home, /const ProfilePicker = dynamic/);
  assert.match(home, /from "@\/components\/ui\/PanelSkeleton"/);
});

check("the hero is visible in server HTML, without waiting for animation hydration", () => {
  const route = read("src/app/page.tsx");
  const home = read("src/app/HomeClient.tsx");
  const landing = read("src/components/landing/flight-markup.html");
  assert.match(route, /flightMarkup=\{localizedFlightMarkup\(initialLocale, preview\)\}/);
  assert.match(route, /preview = hasSessionCookie && params\.preview === "landing" && !startNow && !saveIntent/);
  assert.match(home, /<FlightLanding markup=\{flightMarkup\}/);
  assert.match(landing, /<h1[\s>]/);
  assert.doesNotMatch(landing, /<script\b|<h1[^>]*opacity\s*:\s*0/i);
});

check("theme switching does not animate every descendant and SVG", () => {
  const css = read("src/app/globals.css");
  assert.doesNotMatch(css, /html\.theme-transition \*/);
  assert.match(css, /html\.theme-transition :where\(body, header, main, nav, aside, footer\)/);
});

check("campus photos load on demand and landing effects release their observers", () => {
  const markup = read("src/components/landing/flight-markup.html");
  const landing = read("src/components/landing/FlightLanding.tsx");
  const interactions = read("src/components/landing/flight-interactions.js");
  const photos = markup.match(/<img src="\/landing\/campuses\/[^>]*>/g) ?? [];
  assert.equal(photos.length, 4);
  assert.match(photos[0], /loading="eager" fetchpriority="high"/);
  assert.equal(photos.filter(p => p.includes('loading="lazy"')).length, 3);
  for (const photo of photos) assert.match(photo, /520w,[^>]*955w" sizes=/);
  assert.match(landing, /imageSrcSet: "\/landing\/campuses\/toronto-520.avif/);
  assert.doesNotMatch(markup, /data:image\/[^;]+;base64,/);
  assert.match(landing, /import\("\.\/flight-interactions"\)/);
  assert.match(interactions, /requestAnimationFrame\(updateScroll\)/);
  assert.match(interactions, /controller\.abort\(\)/);
  assert.match(interactions, /cancelAnimationFrame\(scrollFrame\)/);
  assert.match(interactions, /cancelAnimationFrame\(fitFrame\)/);
  assert.doesNotMatch(markup, /constellationCanvas|page-grain/, "the landing must not repaint a window-sized star field");
  assert.doesNotMatch(interactions, /getContext\("2d"\)|drawCanvas|setInterval\(/);
  assert.match(interactions, /resize\?\.disconnect\(\)/);
  assert.match(interactions, /reveal\?\.disconnect\(\)/);
});

check("destination changes never wait for outgoing nested animations", () => {
  const transition = read("src/components/motion/PageTransition.tsx").split("export function SectionTransition")[0];
  assert.doesNotMatch(transition, /<AnimatePresence/);
  assert.match(transition, /key=\{transitionKey\}/);
});

check("an exiting hub cannot overwrite a newer navigation target", () => {
  assert.match(read("src/app/HomeClient.tsx"), /if \(linked && linked.section !== activeTab\) return/);
});

check("the analytics beacon stays out of the first three seconds", () => {
  const tracker = read("src/components/SiteTracker.tsx");
  assert.ok(/scheduleWhenIdle\([\s\S]*?\}, 3000, 3000\)/.test(tracker), "SiteTracker must be deferred by 3 s");
});

check("Framer Motion features are lazy, not part of the landing first load", () => {
  const provider = read("src/components/motion/MotionProvider.tsx");
  assert.match(provider, /LazyMotion/);
  assert.match(provider, /strict/);
  assert.match(provider, /import\("\.\/features"\)/);
  const features = read("src/components/motion/features.ts");
  assert.match(features, /domMax/, "layoutId shared-element pills need domMax");
  // `strict` throws at runtime if any `motion.*` component is left inside the
  // provider; catch it statically before the bundle creeps back up.
  const queue = [join(root, "src/components")];
  while (queue.length) {
    const dir = queue.pop()!;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) queue.push(full);
      else if (entry.name.endsWith(".tsx") && /<motion\./.test(readFileSync(full, "utf8"))) {
        throw new Error(`${full} still imports the full motion bundle`);
      }
    }
  }
});

/*
 * Bundle budget. `.next/diagnostics/route-bundle-stats.json` is written by
 * `next build`, so this half only runs after a build (CI runs it there).
 */
const statsPath = join(root, ".next/diagnostics/route-bundle-stats.json");
if (existsSync(statsPath)) {
  const stats = JSON.parse(readFileSync(statsPath, "utf8")) as { route: string; firstLoadUncompressedJsBytes: number }[];
  const landing = stats.find((row) => row.route === "/");
  const shell = stats.find((row) => row.route === "/privacy");
  console.log("\nPerformance — first-load JavaScript budget");

  check("the landing page stays under 1.3 MB of JavaScript (was 2.2 MB)", () => {
    assert.ok(landing, "the build must report the / route");
    const kb = Math.round(landing!.firstLoadUncompressedJsBytes / 1024);
    assert.ok(kb < 1300, `landing first-load JS is ${kb} KB — the dictionary regression is back?`);
    console.log(`    landing: ${kb} KB uncompressed`);
  });

  check("the shared shell stays under 1.2 MB", () => {
    assert.ok(shell, "the build must report the /privacy route");
    const kb = Math.round(shell!.firstLoadUncompressedJsBytes / 1024);
    assert.ok(kb < 1200, `shared shell is ${kb} KB`);
    console.log(`    shared shell: ${kb} KB uncompressed`);
  });
} else {
  console.log("\nPerformance — first-load JavaScript budget (skipped: run `npm run build` first)");
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
