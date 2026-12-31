import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import en from "../src/i18n/messages/en.json";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";

const fixtures = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));

async function searchPage(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: LOCALE_COOKIE, value: "en", url: baseURL }]);
  await page.goto("/");
  const search = page.getByRole("combobox", { name: copy.en.search_label });
  await expect(search).toBeVisible();
  return search;
}

test("the landing form, campus deck, tools and entry buttons work before scripts load", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await context.addCookies([{ name: LOCALE_COOKIE, value: "uz", url: baseURL! }]);
    await page.goto("/");
    const field = page.getByRole("searchbox", { name: copy.uz.search_label });
    await expect(field).toHaveAttribute("placeholder", copy.uz.search_hint);
    await page.getByRole("radio", { name: "MIT", exact: true }).check();
    await expect(page.locator("#visit-mit .campus-link")).toBeVisible();
    await expect(page.locator("#visit-toronto")).toBeHidden();
    await page.getByRole("radio", { name: copy.uz.demo_d }).check();
    await expect(page.locator("#chapter-4")).toBeVisible();
    await expect(page.locator("#chapter-1")).toBeHidden();
    await field.fill("Phase12");
    await field.press("Enter");
    await expect(page).toHaveURL(/\/universities\?search=Phase12$/);
    await expect(page.getByRole("heading", { name: fixtures.verifiedUniversityName, exact: true })).toBeVisible();
    await page.goto("/");
    await page.locator("#navStartBtn").click();
    await expect(page).toHaveURL(/\/\?start=1$/);
    await page.setViewportSize({ width: 1366, height: 850 });
    await page.goto("/");
    await page.locator(".nav-bar [data-flight-sign-in]").click();
    await expect(page).toHaveURL(/\/login\??$/);
  } finally { await context.close(); }
});

test("an early Continue cannot submit the plan builder as a GET and lose the first step", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: LOCALE_COOKIE, value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  let loadScripts!: () => void;
  const delayed = new Promise<void>(resolve => { loadScripts = resolve; });
  await page.route("**/_next/static/**/*.js*", async route => {
    await delayed;
    await route.continue();
  });
  const next = page.getByRole("button", { name: en.onboarding.continue, exact: true });
  try {
    await page.goto("/?start=1", { waitUntil: "commit" });
    await expect(next).toBeVisible();
    await expect(next).toBeDisabled();
    await next.evaluate(button => (button as HTMLButtonElement).click());
    await expect(page).toHaveURL(/\/[?]start=1$/);
  } finally {
    loadScripts();
  }
  await expect(next).toBeEnabled();
  await next.click();
  await next.click();
  await expect(page.locator("#ob-name")).toBeVisible();
});

test("search is idle until typing and a keyboard suggestion opens a real university", async ({ page, baseURL }) => {
  const calls: string[] = [];
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/universities") calls.push(url.searchParams.get("term") ?? "");
  });
  const field = await searchPage(page, baseURL!);
  await field.focus();
  const example = page.getByRole("option", { name: copy.en.quick_global });
  await expect(example).toHaveAttribute("href", "/scholarships?coverage=full");
  await field.press("ArrowDown");
  await field.press("ArrowDown");
  await expect(example).toHaveAttribute("aria-selected", "true");
  await field.press("Escape");
  await expect(example).toBeHidden();
  expect(calls).toEqual([]);
  await field.fill(fixtures.verifiedUniversityName);
  const result = page.getByRole("option", { name: fixtures.verifiedUniversityName, exact: true });
  await expect(result).toBeVisible();
  expect(calls).toEqual([fixtures.verifiedUniversityName]);
  await field.press("ArrowDown");
  await expect(result).toHaveAttribute("aria-selected", "true");
  await field.press("Escape");
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(fixtures.verifiedUniversityName);
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await field.fill("Phase12 E2E Ver");
  await expect(result).toBeVisible();
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(page).toHaveURL(new RegExp("/universities/" + fixtures.verifiedUniversityId + "$"));
});

test("featured campuses are searchable even if the network is down", async ({ page, baseURL }) => {
  await page.route("**/api/universities?view=suggest*", route => route.abort());
  const field = await searchPage(page, baseURL!);
  await field.fill("M.I.T.");
  const choice = page.getByRole("option", { name: /Massachusetts Institute of Technology/ });
  await expect(choice).toHaveAttribute("href", "/universities/1");
  await field.press("ArrowDown");
  await expect(choice).toHaveAttribute("aria-selected", "true");
  await field.fill("stanford");
  await expect(choice).toBeHidden();
  await expect(page.getByRole("option", { name: "Stanford University" })).toHaveAttribute("href", "/universities/3");
  await field.fill("Stanford law");
  await expect(page.getByRole("option", { name: "Stanford University" })).toBeHidden();
});

test("a failed suggestion never blocks the scholarship catalogue or loses the query", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.route("**/api/universities?view=suggest*", route => route.fulfill({ status: 503, json: {} }));
  const field = await searchPage(page, baseURL!);
  const pending = page.waitForResponse(r => r.url().includes("view=suggest") && r.status() === 503);
  await field.fill("Arts & Design");
  await pending;
  await field.press("ArrowUp");
  await expect(page.getByRole("option", { name: copy.en.search_awards })).toHaveAttribute("aria-selected", "true");
  await field.press("Enter");
  await expect(page).toHaveURL(/\/scholarships\?search=Arts\+%26\+Design$/);
  await expect(page.getByRole("search").locator("[name=search]")).toHaveValue("Arts & Design");
});

test("late results cannot redirect a different query or replace the active choice", async ({ page, baseURL }) => {
  const field = await searchPage(page, baseURL!);
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/universities?view=suggest*", async route => {
    const term = new URL(route.request().url()).searchParams.get("term");
    if (term === "First") await slow;
    await route.fulfill({ json: { suggestions: [{ id: 12, name: term + " university" }] } });
  });
  const first = page.waitForRequest(r => r.url().includes("term=First"));
  await field.fill("First");
  await first;
  await field.fill("Second");
  const current = page.getByRole("option", { name: "Second university" });
  await expect(current).toBeVisible();
  release();
  await field.press("ArrowDown");
  await expect(current).toHaveAttribute("aria-selected", "true");
  await field.press("Tab");
  await expect(page.locator(".campus-submit")).toBeFocused();
  await expect(field).toHaveAttribute("aria-expanded", "false");
  await expect(field).not.toHaveAttribute("aria-activedescendant");
  await expect(field).toHaveValue("Second");
});

test("opening a phone keyboard leaves room to choose a result", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 375, height: 810 });
  const field = await searchPage(page, baseURL!);
  await field.fill(fixtures.verifiedUniversityName);
  const option = page.getByRole("option", { name: fixtures.verifiedUniversityName, exact: true });
  await expect(option).toBeVisible();
  await page.setViewportSize({ width: 375, height: 364 });
  await expect(option).toBeInViewport({ ratio: 1 });
  await expect(field).toBeInViewport({ ratio: 1 });
  await field.press("ArrowUp");
  await expect(page.getByRole("option", { name: copy.en.search_awards })).toBeInViewport({ ratio: 1 });
});

test("calculator bars track the labels and guide controls work with motion off", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await searchPage(page, baseURL!);
  const rows = page.locator("#liveMatchList .match-row");
  const bar = await rows.first().locator(".match-track span").elementHandle();
  await page.locator("[data-preset=jasur]").click();
  await expect(page.locator("#inlineFitText")).toHaveText("75%");
  expect(await bar?.evaluate(node => node.isConnected)).toBe(true);
  const values = await rows.evaluateAll(list => list.map(row => {
    const fill = row.querySelector(".match-track span")!;
    const score = parseInt(row.querySelector("strong")!.textContent!, 10);
    return Math.abs(score - 100 * fill.getBoundingClientRect().width / fill.parentElement!.clientWidth);
  }));
  expect(values).toHaveLength(3);
  expect(Math.max(...values)).toBeLessThan(0.6);
  const group = page.getByRole("radiogroup", { name: copy.en.nav_workspace });
  await group.getByRole("radio").first().press("ArrowRight");
  await expect(page.locator("#chapter-2")).toBeVisible();
  await expect(page.locator("#chapter-2")).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: copy.en.step_prev }).click();
  await expect(group.getByRole("radio").first()).toBeChecked();
  await page.getByRole("button", { name: copy.en.step_prev }).click();
  await expect(page.locator("#chapter-4")).toBeVisible();
});

test("preview leaves a returning student's session intact and guest entry still works", async ({ page, baseURL }) => {
  // A session-shaped cookie is enough for this SSR-only choice. The dashboard
  // will still need to verify a real cookie when the student goes back.
  const session = "preview-test-only";
  await page.context().addCookies([
    { name: "sb_session", value: session, url: baseURL!, httpOnly: true },
    { name: LOCALE_COOKIE, value: "uz", url: baseURL! },
  ]);
  await page.goto("/?preview=landing");
  await expect(page.locator("#navStartBtn")).toHaveText(copy.uz.return_short);
  await expect(page.locator("[data-flight-sign-in],[data-flight-start]")).toHaveCount(0);
  await expect(page.locator("#flight-onboarding")).toHaveAttribute("action", "/");
  await expect(page.locator("#flight-onboarding [name=start]")).toHaveCount(0);
  await expect(page.locator(".route-pass a")).toHaveCount(6);
  await expect(page.locator("#liveMatchList")).toContainText(copy.uz.match_danube);
  await page.locator('.nav-bar [data-lang="ru"]').click();
  await expect(page.locator("#navStartBtn")).toHaveText(copy.ru.return_short);
  await expect(page.locator("#liveMatchList")).toContainText(copy.ru.match_danube);
  await expect(page.locator(".pass-kr")).toContainText(copy.ru.destination_kr);
  expect((await page.context().cookies()).find(c => c.name === "sb_session")?.value).toBe(session);

  const fresh = await page.context().browser()!.newPage({ baseURL });
  try {
    await fresh.goto("/?preview=landing");
    await expect(fresh.locator("#navStartBtn")).toHaveText(copy.en.cta_start);
    await expect(fresh.locator("#flight-onboarding [name=start]")).toHaveCount(1);
    await expect(fresh.locator(".pass-de a").last()).toHaveAttribute("href", "/scholarships?search=DAAD");
  } finally {
    await fresh.close();
  }
});
