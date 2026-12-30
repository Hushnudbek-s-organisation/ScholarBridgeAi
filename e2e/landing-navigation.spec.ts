import { expect, test } from "@playwright/test";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";

test("the current section follows scrolling in the menu without a duplicate header panel", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  await expect(page.locator(".nav-bar")).toHaveCount(1);
  await expect(page.locator(".nav-shell")).toHaveCount(1);
  const menu = page.locator("#flight-page-sections");
  for (const id of ["calculator", "steps", "workspace", "start", "hero"]) {
    await page.locator("[data-flight-menu]").click();
    await menu.locator(`a[href="#${id}"]`).click();
    await expect(menu).toBeHidden();
    await expect(menu.locator('a[aria-current="location"]')).toHaveAttribute("href", "#" + id);
  }
  await page.locator("#steps").evaluate(el => el.scrollIntoView());
  await expect(menu.locator('a[aria-current="location"]')).toHaveAttribute("href", "#steps");
  await expect(page.locator(".directory-grid")).toHaveClass(/flight-arrive/);
});

test("landing language, title size and header fit before and after hydration", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const lang of ["uz", "ru", "en"] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: lang, url: baseURL! }]);
    const response = await page.goto("/");
    const html = await response!.text();
    expect(html).not.toMatch(/nav-center-pill|data-scene=/);
    expect(html).toContain(`data-lang="${lang}" aria-pressed="true"`);
    await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
    await expect(page.locator('[data-lang].is-active')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 640, 820, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator("#navStartBtn")).toBeInViewport({ ratio: 1 });
      const startLabel = page.locator("#navStartBtn [data-i18n]");
      expect(await startLabel.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(1.1);
      for (const link of await page.locator(".hero-actions > *, .campus-submit").all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      expect(overflow, lang + " at " + width).toBe(false);
      const title = page.locator("#path-title");
      await expect(title).toContainText(copy[lang].s1_h1_suffix);
      expect(await title.evaluate(el => el.scrollWidth - el.clientWidth), lang + " " + width).toBeLessThan(3);
      await expect(page.locator(".campus-link:visible")).toHaveCount(1);
    }
  }
});

test("the campus deck wraps, keeps one active link and preserves focus across breakpoints", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  const radios = page.locator(".deck-dots input");
  await page.locator('[data-turn="-1"]').click();
  await expect(radios.last()).toBeChecked();
  await expect(page.locator(".campus-link:visible")).toHaveAttribute("href", "/universities/3");
  await radios.last().press("ArrowRight");
  await expect(radios.first()).toBeChecked();
  await page.locator('[data-turn="1"]').click();
  await expect(radios.nth(1)).toBeChecked();
  const link = page.locator("#visit-mit a");
  await link.focus();
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      await page.emulateMedia({ reducedMotion });
      await expect(page.locator(".campus-link:visible")).toHaveCount(1);
      await expect(link).toBeFocused();
      await expect(radios.nth(1)).toBeChecked();
    }
  }
});

test("pausing landing motion stops the effects and preserves calculator inputs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  await page.locator('.hero-actions a[href="#calculator"]').click();
  await expect(page.locator("#calculatorTitle")).toBeInViewport({ ratio: 1 });
  await page.locator("[data-preset=jasur]").click();
  await page.locator("[data-flight-menu]").click();
  const motion = page.locator("[data-flight-motion]");
  await expect(motion).toHaveAccessibleName(copy.en.pause_motion);
  await motion.click();
  await expect(motion).toHaveAccessibleName(copy.en.play_motion);
  await expect(page.locator("#visit-toronto")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".sky-field svg")).toHaveAttribute("style", /0px, 0px, 0px/);
  await motion.click();
  await expect(page.locator("#visit-toronto")).toHaveCSS("animation-name", "campus-in");
  await expect(page.locator("#budgetSlider")).toHaveValue("0");
  await expect(page.locator("#liveFitScore")).toHaveText("75%");
});

test("phone theme, sample budget, interactive tools and keyboard access", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".sb-flight-landing")).toHaveAttribute("data-ready", "");
  const card = page.locator(".calculator-split");
  const background = await card.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.locator("[data-flight-theme]").click();
  await expect(card).not.toHaveCSS("background-color", background);
  await page.locator("[data-preset=jasur]").click();
  await expect(page.locator("[data-preset=jasur]")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#liveMatchList")).toContainText(copy.en.match_over_budget);
  await page.locator("#budgetSlider").press("End");
  await expect(page.locator("#liveMatchList")).not.toContainText(copy.en.match_over_budget);
  await expect(page.locator('[data-preset][aria-pressed="true"]')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("[data-flight-menu]").click();
  await expect(page.locator("#flight-page-sections")).toHaveCSS("animation-name", "none");
  await page.locator('#flight-page-sections [href="#workspace"]').click();
  await expect(page.locator("#flight-page-sections")).toBeHidden();
  await expect(page.locator('#flight-page-sections a[aria-current="location"]')).toHaveAttribute("href", "#workspace");
  const group = page.locator(".chapter-switch input");
  const visible = page.locator(".work-demo:visible");
  await expect(visible).toHaveCSS("animation-name", "none");
  const task = page.locator(".task-widget input").nth(1);
  await task.check();
  await expect(task).toBeChecked();
  for (let index = 1; index <= 3; index++) {
    await group.nth(index - 1).press("ArrowRight");
    await expect(group.nth(index)).toBeChecked();
    await expect(visible).toHaveCount(1);
    await expect(visible).toHaveAttribute("id", "chapter-" + (index + 1));
    const toggle = visible.locator(".pair-switch input");
    await toggle.first().press("ArrowRight");
    await expect(toggle.last()).toBeChecked();
    if (index === 1) await expect(visible.locator("blockquote:visible")).toHaveText(copy.en.edited_line);
    if (index === 2) await expect(visible.locator("blockquote:visible")).toHaveCount(1);
    if (index === 3) await expect(visible.getByText("$0", { exact: true })).toBeVisible();
  }
  await group.last().press("ArrowRight");
  await expect(task).toBeChecked();
  await visible.locator(".window-action").press("Enter");
  await expect(page.getByRole("heading", { name: "Build your study plan" })).toBeInViewport();
});
