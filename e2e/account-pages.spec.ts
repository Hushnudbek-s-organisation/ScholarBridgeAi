import { expect, test } from "@playwright/test";
import en from "../src/i18n/messages/en.json";
import uz from "../src/i18n/messages/uz.json";
import ru from "../src/i18n/messages/ru.json";

test("the phone form is readable from the first frame of its entrance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/login");
  const panel = page.locator(".sb-access-panel");
  await expect(panel.locator('input[type="email"]')).toBeVisible();
  await expect(panel.locator(".sb-access-inner")).toHaveCSS("animation-name", "none");
  const firstOpacity = await panel.evaluate(element => {
    const animation = element.getAnimations().find(item => item instanceof CSSAnimation);
    const effect = animation?.effect as KeyframeEffect | null;
    return Number(effect?.getKeyframes()[0]?.opacity ?? 1);
  });
  expect(firstOpacity).toBeGreaterThanOrEqual(0.8);
});

test("account pages switch without exposing any form data in the URL", async ({ page }) => {
  await page.goto("/login");
  const dialog = page.getByRole("dialog");
  const address = "new-student@example.test";
  const password = dialog.locator("#sb-login-password");
  await dialog.getByLabel(en.picker.email, { exact: true }).fill(address);
  await password.fill("temporary example");
  await dialog.getByRole("button", { name: en.picker.showPassword }).click();
  await expect(password).toHaveAttribute("type", "text");
  await dialog.getByRole("button", { name: en.picker.hidePassword }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(dialog.getByRole("link", { name: en.picker.forgotPassword })).toHaveAttribute("href", "/forgot-password");
  await dialog.getByRole("button", { name: en.picker.createAccount }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.locator("#ob-email")).toHaveValue(address);
  const pass = page.locator("#ob-password");
  await expect(pass).toHaveValue("");
  await pass.fill("12345678");
  await expect(page.locator("#ob-password-help")).toHaveText(en.onboarding.passwordTooCommon);
  await pass.fill("This is a disposable fixture only");
  await expect(page.locator(".sb-password-gauge [data-lit]")).toHaveCount(4);
  await page.getByRole("button", { name: en.picker.signIn, exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(dialog.locator("#sb-login-email")).toHaveValue(address);
  await expect(password).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/$/);
  await expect(dialog).toHaveCount(0);
});

test("small screens keep the controls and localized labels visible with reduced motion", async ({page, baseURL}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [language, copy, width] of [["uz", uz, 320], ["ru", ru, 375], ["en", en, 1280]] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.context().addCookies([{ name: "scholarbridge_locale", value: language, url: baseURL! }]);
    for (const screen of ["login", "signup"]) {
      await page.goto("/" + screen);
      const panel = page.locator(".sb-access-panel");
      await expect(panel).toHaveCSS("animation-name", "none");
      await expect(panel.locator("h2").first()).toHaveText(screen === "login" ? copy.picker.title : copy.onboarding.createAccount);
      await expect(panel.locator(".sb-access-scene")).toHaveCount(1);
      await expect(panel.locator(".sb-access-scene")).toBeVisible({visible: width > 800});
      expect(await panel.evaluate(p => p.scrollWidth <= p.clientWidth + 1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      await expect(panel.locator(screen === "login" ? "#sb-login-password" : "#signup-email-code")).toBeVisible();
      const controls = panel.locator(".sb-access-close,.sb-access-reveal,.sb-access-input input,.sb-access-label a,.sb-access-primary:visible,.sb-access-methods button,#signup-email-code");
      for (const element of await controls.all()) {
        const rect = await element.boundingBox();
        expect(rect!.height).toBeGreaterThanOrEqual(44);
        expect(rect!.width).toBeGreaterThanOrEqual(44);
      }
      const picture = panel.locator(width > 800 ? ".sb-access-landscape" : ".sb-access-top");
      // A cached background can paint without a Resource Timing entry on
      // later navigations. Decode the actual sources on the visible element.
      const images = await picture.evaluate(async (el, mobile) => {
        const style = getComputedStyle(el, mobile ? "::before" : null);
        const sources = Array.from(style.backgroundImage.matchAll(/url\("([^"]+)"\)/g), match => match[1]);
        return Promise.all(sources.map(async source => {
          const img = new Image();
          img.src = source;
          await img.decode();
          return [new URL(img.src).pathname, img.naturalWidth];
        }));
      }, width <= 800);
      const standard = ["/tower-bridge-dusk.webp", 520];
      expect(images).toEqual(width > 800 ? [standard, ["/tower-bridge-dusk@2x.webp", 960]] : [standard]);
      if (width > 800) {
        const textBox = await panel.locator(".sb-access-copy").boundingBox();
        const photo = await picture.boundingBox();
        // The highest spire begins 41% down the photograph.
        expect(photo!.y + photo!.height * 0.41).toBeGreaterThanOrEqual(textBox!.y + textBox!.height + 10);
      }
    }
  }
});

test("short phones leave room for credentials without downloading the decorative photo", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const photos: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/tower-bridge-dusk")) photos.push(request.url());
  });
  await page.goto("/login");
  await expect(page.locator(".sb-access-primary")).toBeInViewport();
  expect(photos).toEqual([]);
});
