import { test, expect } from "@playwright/test";

test("phone and tablet visitors can reach the landing actions and catalogue menu", async ({ page }) => {
  for (const viewport of [{ width: 320, height: 454 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const start = page.locator("#navStartBtn");
    await expect(start).toBeInViewport({ ratio: 1 });
    const menu = page.locator("[data-flight-menu]");
    await menu.click();
    const sections = page.locator("#flight-page-sections");
    if (viewport.width === 320) {
      await sections.getByRole("button", { name: "UZ", exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "uz");
    }
    const scholarships = sections.locator('a[href="/scholarships"]');
    await scholarships.scrollIntoViewIfNeeded();
    await expect(scholarships).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(sections).toBeHidden();
    await expect(menu).toBeFocused();
    await expect(page.locator("#constellationCanvas")).toBeHidden();
    await page.locator("[data-preset=jasur]").click();
    await expect(page.locator("#gpaSlider")).toHaveValue("4.5");
  }
});

test("landing hero and primary actions paint even before JavaScript runs", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const hero = page.locator("main #hero");
    await expect(hero.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(hero.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
    await expect(page.locator("[data-preset=aziza]")).toBeVisible();
  } finally { await context.close(); }
});

test("the campus deck loads one responsive photo at a time and links to real schools", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const photos = page.locator(".campus-view img");
  const choices = page.locator(".deck-dots input");
  await expect(photos).toHaveCount(4);
  for (const [index, id] of [23, 1, 6, 3].entries()) {
    const photo = photos.nth(index);
    await expect(photo).toHaveAttribute("loading", index ? "lazy" : "eager");
    await choices.nth(index).check();
    await expect(page.locator(".campus-link:visible")).toHaveCount(1);
    await expect(page.locator(".campus-link:visible")).toHaveAttribute("href", "/universities/" + id);
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    expect(await photo.evaluate((i: HTMLImageElement) => i.currentSrc)).toMatch(/-520\.avif$/);
  }
});

test("landing university and scholarship discovery work without signing up", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("Landing interactions unavailable")) failures.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/uz", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#liveMatchList .match-row").first()).toBeVisible();
  await page.locator("[data-preset=jasur]").click();
  await expect(page.locator("#gpaSlider")).toHaveValue("4.5");
  await expect(page.locator("#ieltsSlider")).toHaveValue("7");
  await expect(page.locator("#budgetSlider")).toHaveValue("0");
  const nav = page.locator("#flight-page-sections");
  await page.locator("[data-flight-menu]").click();
  await expect(nav.locator('a[href="/scholarships"]')).toBeVisible();
  await nav.locator('a[href="/universities"]').click();
  await expect(page).toHaveURL(/\/universities(?:[?#]|$)/);
  await expect(page.getByRole("main")).toBeVisible();
  expect(failures).toEqual([]);
});
