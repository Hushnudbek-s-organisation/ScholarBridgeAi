import { expect, test } from "@playwright/test";
import copy from "../src/components/landing/flight-copy.json";
import { LOCALE_COOKIE } from "../src/i18n/config";

test("the current section follows scrolling and stays independent of manual backgrounds", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  await expect(page.locator(".altimeter-tick").first()).toBeAttached();
  const orbit = page.locator("#sceneLayer0");
  await expect(orbit).toHaveCSS("background-image", /bg0[^/]*\.webp/);
  const original = await orbit.evaluate(el => getComputedStyle(el).backgroundImage);
  await page.locator('[data-scene="1"]').click();
  await expect(page.locator("#sceneLayer1")).toHaveCSS("background-image", /bg1[^/]*\.webp/);
  await page.locator('[data-scene="0"]').click();
  await expect(orbit).toHaveCSS("background-image", original);
  await expect(page.locator('[data-scene][aria-pressed="true"]')).toHaveAttribute("data-scene", "0");
  for (const id of ["steps", "workspace", "start", "hero"]) {
    await page.locator(`.nav-link[href="#${id}"]`).click();
    await expect(page.locator('.nav-link[aria-current="location"]')).toHaveAttribute("href", "#" + id);
    await expect(page.locator("#flight-page-sections a.is-active")).toHaveAttribute("href", "#" + id);
  }
  await page.locator("#steps").evaluate(el => el.scrollIntoView());
  await expect(page.locator(".nav-link.is-active")).toHaveAttribute("href", "#steps");
  await expect(page.locator(".bento-card").first()).toHaveClass(/flight-arrive/);
});

test("landing language, title size and header fit before and after hydration", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const lang of ["uz", "ru", "en"] as const) {
    await page.context().addCookies([{ name: LOCALE_COOKIE, value: lang, url: baseURL! }]);
    const response = await page.goto("/");
    expect(await response!.text()).toContain(`data-lang="${lang}" aria-pressed="true"`);
    await expect(page.locator(".altimeter-tick").first()).toBeAttached();
    await expect(page.locator('[data-lang].is-active')).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 640, 820, 1280, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(page.locator("#navStartBtn")).toBeInViewport({ ratio: 1 });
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
  await expect(page.locator(".nav-link.is-active")).toHaveAttribute("href", "#workspace");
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
