import { expect, test } from "@playwright/test";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";

test("the current section follows scrolling in the menu without a duplicate header panel", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await expect(page.locator(".altimeter-tick").first()).toBeAttached();
  const orbit = page.locator("#sceneLayer0");
  await expect(orbit).toHaveCSS("background-image", /bg0[^/]*\.webp/);
  await expect(page.locator(".nav-center-pill, .scene-pills, [data-scene]")).toHaveCount(0);
  await expect(page.locator(".nav-bar > *")).toHaveCount(2);
  const menu = page.locator("#flight-page-sections");
  for (const id of ["calculator", "steps", "workspace", "start", "hero"]) {
    await page.locator("[data-flight-menu]").click();
    await menu.locator(`a[href="#${id}"]`).click();
    await expect(menu).toBeHidden();
    await expect(menu.locator('a[aria-current="location"]')).toHaveAttribute("href", "#" + id);
  }
  await page.locator("#steps").evaluate(el => el.scrollIntoView());
  await expect(menu.locator("a.is-active")).toHaveAttribute("href", "#steps");
  await expect(page.locator(".bento-card").first()).toHaveClass(/flight-arrive/);
});

test("landing language, title size and header fit before and after hydration", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const lang of ["uz", "ru", "en"] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: lang, url: baseURL! }]);
    const response = await page.goto("/");
    const html = await response!.text();
    expect(html).not.toMatch(/nav-center-pill|data-scene=/);
    expect(html).toContain(`data-lang="${lang}" aria-pressed="true"`);
    await expect(page.locator(".altimeter-tick").first()).toBeAttached();
    await expect(page.locator('[data-lang].is-active')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 640, 820, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator("#navStartBtn")).toBeInViewport({ ratio: 1 });
      const startLabel = page.locator("#navStartBtn [data-i18n]");
      expect(await startLabel.evaluate(el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(1.1);
      for (const link of await page.locator(".hero-map a,.hero-actions a[href='#calculator']").all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      expect(overflow, lang + " at " + width).toBe(false);
      const heights = await page.locator("#heroRotatingWord").evaluate((word, texts) => {
        const initial = word.textContent;
        const values = texts.map(text => {
          word.textContent = text;
          return word.closest("h1")!.getBoundingClientRect().height;
        });
        word.textContent = initial;
        return values;
      }, copy[lang].rot_words);
      expect(Math.max(...heights) - Math.min(...heights), lang + " " + width).toBeLessThan(1);
    }
  }
});

test("only the moving desktop rows need copies, and changing modes preserves keyboard focus", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const originals = page.locator("#workspace .ui-window-card:not([aria-hidden]) .window-action");
  const copies = page.locator('#workspace .ui-window-card[aria-hidden="true"] .window-action');
  await expect(originals).toHaveCount(6);
  await expect(copies).toHaveCount(0);
  await originals.first().focus();
  await page.setViewportSize({ width: 1366, height: 900 });
  await expect(copies).toHaveCount(6);
  expect(await copies.evaluateAll(buttons => buttons.every(button => button.tabIndex === -1))).toBeTruthy();
  await expect(originals.first()).toBeFocused();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(copies).toHaveCount(0);
  await expect(originals.first()).toBeFocused();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(copies).toHaveCount(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(copies).toHaveCount(0);
  await expect(originals).toHaveCount(6);
  await expect(originals.first()).toBeFocused();
});

test("the landing motion switch stops looping previews without changing calculator inputs", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto("/");
  await expect(page.locator(".altimeter-tick").first()).toBeAttached();
  await page.locator('.hero-actions a[href="#calculator"]').click();
  await expect(page.locator("#calculatorTitle")).toBeInViewport({ ratio: 1 });
  await page.locator("[data-preset=jasur]").click();
  await page.locator("[data-flight-menu]").click();
  const motion = page.locator("[data-flight-motion]");
  await expect(motion).toHaveAccessibleName(copy.en.pause_motion);
  await motion.click();
  await expect(motion).toHaveAccessibleName(copy.en.play_motion);
  await expect(page.locator("#marqueeRowTop")).toHaveCSS("animation-name", "none");
  await expect(page.locator(".ui-window-card")).toHaveCount(6);
  await motion.click();
  await expect(page.locator(".ui-window-card")).toHaveCount(12);
  await expect(page.locator("#budgetSlider")).toHaveValue("0");
  await expect(page.locator("#liveFitScore")).toHaveText("75%");
});

test("phone theme, sample budget and keyboard access to all six tools", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator(".window-action").first()).toBeAttached();
  const card = page.locator(".calc-card").first();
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
  await expect(page.locator("#flight-page-sections a.is-active")).toHaveAttribute("href", "#workspace");
  await expect(page.locator(".bento-card").first()).toHaveCSS("animation-name", "none");
  const tools = page.locator("#workspace").getByRole("button");
  await expect(tools).toHaveCount(6);
  await tools.first().focus();
  for (let index = 1; index < 6; index++) {
    await page.keyboard.press("Tab");
    await expect(tools.nth(index)).toBeFocused();
    await expect(tools.nth(index)).toBeInViewport({ ratio: 0.9 });
  }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Build your study plan" })).toBeInViewport();
});
