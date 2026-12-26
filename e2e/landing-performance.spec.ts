import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";
import uz from "../src/i18n/messages/uz.json";
import ru from "../src/i18n/messages/ru.json";

test("the first HTML contains localized calculator results without waiting for scripts", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const locale of ["en", "uz", "ru"] as const) {
      await context.addCookies([{ name: LOCALE_COOKIE, value: locale, url: baseURL! }]);
      await page.goto("/");
      await expect(page.locator("#heroRotatingWord")).toHaveText(copy[locale].rot_words[0]);
      await expect(page.locator("#liveMatchList .match-row")).toHaveCount(3);
      await expect(page.locator("#liveFitScore")).toHaveText("92%");
      await expect(page.locator("#inlineFitText")).toHaveText("92%");
      await expect(page.locator("#budgetValLabel")).toHaveText(`≤ $8k/${copy[locale].budget_unit}`);
    }
  } finally {
    await context.close();
  }
});

test("direct onboarding keeps the localized first step without the entire dictionary", async ({ page, baseURL }) => {
  for (const [locale, messages] of [["uz", uz], ["ru", ru]] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: locale, url: baseURL! }]);
    const response = await page.goto("/?start=1");
    const html = await response!.text();
    expect(html).toContain(messages.careerDiscovery.pathSubtitle);
    expect(Buffer.byteLength(html)).toBeLessThan(250_000);
    await expect(page.locator("#onboarding-path-subtitle")).toHaveText(messages.careerDiscovery.pathSubtitle);
    await expect(page.getByRole("radio")).toHaveCount(3);
  }
});

test("calculator, flight animation, scene artwork and step images survive hydration", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator("#flightJet")).toHaveAttribute("style", /translate3d/);
  const jet = page.locator("#flightJet");
  const before = await jet.getAttribute("style");
  await expect(page.locator("#liveFitScore")).toHaveText("92%");
  await page.locator('[data-preset="jasur"]').click();
  await expect(page.locator("#liveFitScore")).toHaveText("75%");
  await expect(page.locator("#budgetValLabel")).toHaveText(copy.en.budget_zero);
  await page.locator("#gpaSlider").press("End");
  await expect(page.locator("#liveFitScore")).toHaveText("87%");
  await expect(page.locator("#liveMatchList .match-row")).toHaveCount(3);
  const row = page.locator("#marqueeRowTop");
  await expect(row).toHaveCSS("animation-play-state", "paused");
  for (const [n, fraction] of [[1, 0.4], [2, 0.7], [3, 1], [0, 0]]) {
    await page.evaluate(f => window.scrollTo({
      top: (document.documentElement.scrollHeight - innerHeight) * f,
      behavior: "instant",
    }), fraction);
    const layer = page.locator(`#sceneLayer${n}`);
    await expect(layer).toHaveClass(/is-active/);
    await expect(page.locator(".scene-layer.is-active")).toHaveCount(1);
    await expect(layer).toHaveCSS("background-image", new RegExp(`bg${n}[^/]*[.]webp`));
    const image = await layer.evaluate(async element => {
      const img = new Image();
      img.src = getComputedStyle(element).backgroundImage.slice(5, -2);
      // Check the visible result of each crossfade before jumping again.
      // The slower background zoom is independent of the fade.
      const fades = element.getAnimations().filter(
        (a): a is CSSTransition => a instanceof CSSTransition && a.transitionProperty === "opacity",
      );
      await Promise.all([img.decode(), ...fades.map(fade => fade.finished)]);
      return img.naturalWidth;
    });
    expect(image).toBeGreaterThan(0);
    await expect(layer).toHaveCSS("opacity", "0.68");
    if (n === 2) await expect(row).toHaveCSS("animation-play-state", "running");
    if (n === 0) await expect(row).toHaveCSS("animation-play-state", "paused");
  }
  for (const id of ["navLogoImg", "bentoImg1", "bentoImg2", "bentoImg3", "bentoImg4"]) {
    const img = page.locator("#" + id);
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(jet).not.toHaveAttribute("style", before!);
  await expect(page.locator("#heroRotatingWord")).not.toHaveText(copy.en.rot_words[0]);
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
