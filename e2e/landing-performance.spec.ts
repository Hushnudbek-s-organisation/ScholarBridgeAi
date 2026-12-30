import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";
import en from "../src/i18n/messages/en.json";
import uz from "../src/i18n/messages/uz.json";
import ru from "../src/i18n/messages/ru.json";

test("the first HTML contains localized calculator results without waiting for scripts", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const locale of ["en", "uz", "ru"] as const) {
      await context.addCookies([{ name: LOCALE_COOKIE, value: locale, url: baseURL! }]);
      await page.goto("/");
      await expect(page.locator("#path-title em")).toHaveText(copy[locale].s1_h1_suffix);
      await expect(page.locator("#visit-toronto img")).toHaveAttribute("alt", copy[locale].photo_toronto);
      await expect(page.locator("#liveMatchList .match-row")).toHaveCount(3);
      await expect(page.locator("#liveFitScore")).toHaveText("92%");
      await expect(page.locator("#inlineFitText")).toHaveText("92%");
      await expect(page.locator("#budgetValLabel")).toHaveText(copy[locale].budget_line.replace("{n}", "8"));
      await expect(page.locator("#workspace .window-action")).toHaveCount(4);
      await expect(page.locator("#workspace .window-action").first()).toContainText(copy[locale].hero_start);
      const map = page.locator("#steps");
      await expect(map.getByRole("link", { name: copy[locale].browse_unis })).toHaveAttribute("href", "/universities");
      await expect(map.getByRole("link", { name: copy[locale].browse_awards })).toHaveAttribute("href", "/scholarships");
    }
  } finally {
    await context.close();
  }
});

test("direct onboarding keeps the localized first step without the entire dictionary", async ({ page, baseURL }) => {
  for (const [locale, messages] of [["en", en], ["uz", uz], ["ru", ru]] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: locale, url: baseURL! }]);
    const response = await page.goto("/?start=1");
    const html = await response!.text();
    expect(html).toContain(messages.careerDiscovery.pathSubtitle);
    expect(Buffer.byteLength(html)).toBeLessThan(250_000);
    // Streaming can briefly expose both the hidden server fragment and its
    // replacement. Check the server copy, then the single interactive form.
    expect(html.match(/id="onboarding-path-subtitle"/g)).toHaveLength(1);
    const destination = page.locator('form[aria-busy="false"] #onboarding-path-subtitle');
    await expect(destination).toBeVisible();
    await expect(page.locator("#onboarding-path-subtitle")).toHaveCount(1);
    await expect(destination).toHaveText(messages.careerDiscovery.pathSubtitle);
    await expect(page.getByRole("radio")).toHaveCount(3);
  }
});

test("changing landing language downloads just the public labels and preserves the study choices", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  for (const [locale, messages] of [["uz", uz], ["ru", ru], ["en", en]] as const) {
    const start = await page.evaluate(() => performance.now());
    await page.locator(`.nav-bar [data-lang="${locale}"]`).click();
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator(".nav-bar [data-flight-sign-in]")).toHaveText(messages.landing.signIn);
    await expect(page.locator(".hero-h1")).toContainText(copy[locale].s1_h1_prefix);
    const scripts = await page.evaluate(since => performance.getEntriesByType("resource")
      .filter((r): r is PerformanceResourceTiming => r.startTime > since && /\.js(?:\?|$)/.test(r.name))
      .map(r => r.decodedBodySize), start);
    expect(scripts.every(size => size < 90_000)).toBe(true);
  }
  await page.locator('.nav-bar [data-lang="uz"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "uz");
  await page.locator(".hero-copy [data-flight-start]").click();
  await expect(page.locator("#onboarding-path-subtitle")).toHaveText(uz.careerDiscovery.pathSubtitle);
  await expect(page.getByRole("radio").first()).toContainText(uz.careerDiscovery.path.goal.title);
});

test("only the visible campus downloads and the progress indicator follows the page", async ({ page }) => {
  const images: string[] = [];
  page.on("request", r => {
    if (r.resourceType() === "image" && r.url().includes("/landing/campuses/")) images.push(new URL(r.url()).pathname);
  });
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  const photo = page.locator("#visit-toronto img");
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(images).toHaveLength(1);
  expect(images[0]).toContain("toronto-");
  await page.locator('[data-turn="1"]').click();
  await expect.poll(() => images.length).toBe(2);
  expect(images[1]).toContain("mit-");
  await expect(page.locator("#visit-mit")).toHaveCSS("animation-name", "campus-in");
  const silk = page.locator(".sky-field svg");
  const before = await silk.getAttribute("style");
  await expect(page.locator("#liveFitScore")).toHaveText("92%");
  await page.locator('[data-preset="jasur"]').click();
  await expect(page.locator("#liveFitScore")).toHaveText("75%");
  await expect(page.locator("#budgetValLabel")).toHaveText(copy.en.budget_zero);
  await page.locator("#gpaSlider").press("End");
  await expect(page.locator("#liveFitScore")).toHaveText("87%");
  await expect(page.locator("#liveMatchList .match-row")).toHaveCount(3);
  await expect(silk).not.toHaveAttribute("style", before!);
  const line = page.locator(".read-line");
  for (const fraction of [.4, .7, 1, 0]) {
    await page.evaluate(f => window.scrollTo({
      top: (document.documentElement.scrollHeight - innerHeight) * f,
      behavior: "instant",
    }), fraction);
    await expect.poll(() => line.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a))
      .toBeCloseTo(fraction, 2);
    await expect(page.locator('#flight-page-sections [aria-current="location"]')).toHaveCount(1);
  }
  expect(images).toHaveLength(2);
  await expect.poll(() => page.locator("#navLogoImg").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test("restoring a dashboard shares its reads and leaves saved lists alone after roadmap generation", async ({ page, baseURL }) => {
  const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
  const login = await page.request.post("/api/auth/sign-in", {
    data: { email: fixture.studentEmail, password: fixture.studentPassword },
  });
  expect(login.ok()).toBeTruthy();
  await page.context().addCookies([{ name: LOCALE_COOKIE, value: "uz", url: baseURL! }]);
  const reads: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === "GET") reads.push(path);
  });
  const roadmap = page.waitForResponse(response => new URL(response.url()).pathname === "/api/roadmap/generate");
  await page.goto("/#dashboard");
  await expect(page.getByTestId("journey-dashboard")).toBeVisible();
  expect((await roadmap).ok()).toBeTruthy();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  for (const path of ["/api/auth/session", "/api/dashboard", "/api/saved-universities", "/api/saved-scholarships"]) {
    expect(reads.filter(url => url === path), path).toHaveLength(1);
  }
  expect(reads.indexOf("/api/dashboard")).toBeGreaterThan(reads.indexOf("/api/auth/session"));
});

test("returning students get their localized search controls on cold and repeat visits", async ({ page, baseURL }) => {
  const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
  const response = await page.request.post("/api/auth/sign-in", {
    data: { email: fixture.studentEmail, password: fixture.studentPassword },
  });
  expect(response.ok()).toBeTruthy();
  for (const [locale, messages] of [["uz", uz], ["ru", ru]] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: locale, url: baseURL! }]);
    // Check both paths: dashboard -> lazy catalogue and direct deep link.
    await page.goto(`/?visit=${locale}#dashboard`);
    await expect(page.getByTestId("journey-dashboard")).toBeVisible();
    await page.evaluate(() => { location.hash = "#universities/search"; });
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    const sort = page.getByRole("combobox", { name: messages.university.exSortLabel, exact: true });
    await expect(sort).toBeVisible();
    await page.reload();
    await expect(sort).toBeVisible();
  }
});
