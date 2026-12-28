import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import en from "../src/i18n/messages/en.json";

const fixtures = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));

async function student(page: Page, locale = "en", width = 1280) {
  await page.setViewportSize({ width, height: 860 });
  await page.context().addCookies([{ name: "scholarbridge_locale", value: locale, url: process.env.E2E_BASE_URL! }]);
  const response = await page.request.post("/api/auth/sign-in", {
    data: { email: fixtures.studentEmail, password: fixtures.studentPassword },
  });
  expect(response.ok()).toBe(true);
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

test("the readiness breakdown shows recorded progress and supports keyboard navigation", async ({ page }) => {
  await student(page, "uz", 390);
  const response = await page.request.get("/api/dashboard?profileId=" + fixtures.studentId);
  expect(response.ok()).toBe(true);
  const { readiness, applications } = await response.json();
  await page.goto("/#dashboard");
  const link = page.locator(".sbOverviewReadiness button");
  await link.focus();
  await page.keyboard.press("Enter");
  const panel = page.locator(".sbOverviewTasks");
  await expect(panel).toBeFocused();
  const records = panel.locator("button[data-state]");
  await expect(records).toHaveCount(readiness.categories.length);
  expect(readiness.categories.length).toBeGreaterThan(0);
  for (const [index, entry] of readiness.categories.entries()) {
    const item = records.nth(index);
    await expect(item).toHaveAttribute("data-state", entry.state);
    await expect(item.locator("strong")).toContainText(entry.unknown ? "—" : String(entry.pct));
  }
  if (applications.total > 0) {
    const row = page.locator(".sbOverviewApplications");
    for (const [key, count] of [["preparing", applications.preparing], ["submitted", applications.submitted], ["decisions", applications.decision]] as const) {
      const percent = await row.locator(`[data-metric="${key}"] [aria-hidden] > span`).evaluate(el => parseFloat((el as HTMLElement).style.width));
      expect(percent).toBeCloseTo(count / applications.total * 100, 2);
    }
  }
  await fits(page);
});

test("the funding breakdown keeps the selected line when changing display currency locally", async ({ page }) => {
  await student(page, "uz", 390);
  await page.goto("/#funding");
  const chart = page.locator("figure:has(circle[data-cost])");
  const options = chart.getByRole("button");
  await expect(options.nth(1)).toBeVisible();
  const colors = await chart.locator("circle").evaluateAll(items => items.map(item => getComputedStyle(item).stroke));
  expect(new Set(colors).size).toBeGreaterThan(1);
  await options.nth(1).focus();
  await page.keyboard.press("Space");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  let reads = 0;
  page.on("request", request => { if (new URL(request.url()).pathname === "/api/funding") reads++; });
  const details = page.locator("details:has(option[value=UZS])");
  await details.locator("summary").click();
  await details.locator("select:has(option[value=UZS])").selectOption("UZS");
  await expect(options.first()).toContainText("so'm");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  expect(reads).toBe(0);
  await fits(page);
});

test("mobile filters and comparisons preserve missing prices and return keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/universities?search=Phase12");
  const nav = page.locator("header nav").first();
  await expect(nav.getByRole("link")).toHaveCount(3);
  expect(await nav.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const form = page.getByRole("search");
  const ielts = form.locator("input[name=ielts]");
  await expect(ielts).toBeHidden();
  await form.locator("label[for=catalogue-filters]").click();
  await ielts.fill("11");
  await form.locator("label[for=catalogue-filters]").click();
  await form.locator("button[type=submit]").click();
  await expect(ielts).toBeFocused();
  await ielts.fill("");
  const verified = page.locator("article").filter({ hasText: fixtures.verifiedUniversityName });
  const unverified = page.locator("article").filter({ hasText: fixtures.unverifiedUniversityName });
  await expect(unverified.getByTestId("evidence-note")).toContainText(en.evidence.noSource);
  await verified.locator("button[aria-pressed]").click();
  await unverified.locator("button[aria-pressed]").click();
  const trigger = page.locator("[data-compare-open]");
  await trigger.click();
  const dialog = page.getByRole("dialog");
  const chart = dialog.locator("[data-comparison]");
  await expect(chart.locator('[data-available="true"]')).toContainText("$27,000");
  await expect(chart.locator('[data-available="false"]')).toContainText(fixtures.unverifiedUniversityName);
  await chart.getByRole("button").nth(1).click();
  await expect(chart).toHaveAttribute("data-comparison", "tuition");
  await expect(chart).toContainText("$12,000");
  await chart.getByRole("button").nth(2).click();
  await expect(chart).toContainText("$15,000");
  await expect(dialog).not.toContainText(/99,999|88,888/);
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await fits(page);
  await verified.locator("h2 a").click();
  await expect(page.locator("#costs [data-annual-cost]")).toContainText("$27,000");
  await page.goto("/universities/" + fixtures.unverifiedUniversityId);
  await expect(page.locator("#costs")).toBeVisible();
  await expect(page.locator("[data-annual-cost]")).toHaveCount(0);
});

test("data-saving mode keeps campus photos optional and their titles legible in dark mode", async ({ page }) => {
  await student(page, "en", 320);
  await page.addInitScript(() => localStorage.setItem("scholarbridge_theme", "dark"));
  await page.route("**/api/universities?**", async route => {
    const response = await route.fetch();
    const data = await response.json();
    for (const row of data.universities ?? []) row.imageUrl = "/landing/flight/step2.webp";
    await route.fulfill({ response, json: data });
  });
  await page.goto("/#universities/search");
  const banner = page.locator(".sb-campus-banner").first();
  await expect(banner).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.evaluate(() => document.documentElement.setAttribute("data-sb-lite", ""));
  const load = banner.getByRole("button", { name: "Load photo" });
  await expect(load).toBeVisible();
  await expect(banner.locator("img[alt*=University]")).toHaveCount(0);
  await load.click();
  const photo = banner.locator("img[src*='step2']");
  await expect.poll(() => photo.evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await expect(banner.locator("h3")).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(banner.locator(".sb-campus-shade")).toHaveCSS("background-image", /rgba\(2, 6, 23, 0\.95\)/);
  await fits(page);
});

test("student comparisons use verified prices and the calculator caps coverage at the full cost", async ({ page }) => {
  await student(page);
  await page.goto("/#universities/search");
  const card = (id: number) => page.locator(`[data-university-id="${id}"]`);
  const verified = card(fixtures.verifiedUniversityId);
  await verified.getByRole("checkbox").check();
  await card(fixtures.unverifiedUniversityId).getByRole("checkbox").check();
  const action = page.locator("[data-compare-selected]");
  let comparisonLookups = 0;
  page.on("request", request => {
    const url = new URL(request.url());
    if (url.pathname === "/api/universities" && url.searchParams.has("ids")) comparisonLookups++;
  });
  await action.click();
  const dialog = page.getByRole("dialog").filter({ has: page.locator("table") });
  await expect(dialog.locator('[data-comparison="both"] [data-available="true"]')).toContainText("$27,000");
  await expect(dialog.locator('[data-available="false"]')).toContainText(fixtures.unverifiedUniversityName);
  await expect(dialog).not.toContainText(/99,999|88,888/);
  expect(comparisonLookups).toBe(0);
  await page.keyboard.press("Escape");
  await expect(action).toBeFocused();
  await verified.getByRole("button", { name: en.university.exViewUniversity, exact: true }).click();
  await page.locator('[data-university-detail] [role=tab][id$="-funding"]').click();
  const calc = page.locator("[data-cost-calculator]");
  await calc.locator("summary").click();
  const inputs = calc.getByRole("spinbutton");
  await inputs.nth(2).fill("300");
  await inputs.nth(3).fill("700");
  await inputs.nth(4).fill("10000");
  await expect(calc.locator("[data-annual-cost] figcaption")).toContainText("$28,000");
  await expect(calc.locator("output")).toContainText("$18,000");
  await inputs.nth(4).fill("99999");
  await expect(calc.locator("output")).toContainText("$0");
  await expect(calc.locator("progress")).toHaveAttribute("value", "28000");
  await inputs.first().fill("");
  await expect(calc.locator("[data-annual-cost]")).toHaveCount(0);
  await expect(calc.locator("progress")).toHaveCount(0);
  await fits(page);
});
