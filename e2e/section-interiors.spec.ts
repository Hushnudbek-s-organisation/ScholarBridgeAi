import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import uz from "../src/i18n/messages/uz.json";
import ru from "../src/i18n/messages/ru.json";

const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
const layouts = [
  { width: 390, height: 844, locale: "uz", theme: "dark", copy: uz },
  { width: 1366, height: 900, locale: "ru", theme: "light", copy: ru },
] as const;

for (const { width, height, locale, theme, copy } of layouts) {
  test(`FAQ topics and notification settings at ${width}px in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((value) => localStorage.setItem("scholarbridge_theme", value), theme);
    await page.context().addCookies([{ name: "scholarbridge_locale", value: locale, url: process.env.E2E_BASE_URL! }]);
    const session = await page.request.post("/api/auth/sign-in", {
      data: { email: fixture.studentEmail, password: fixture.studentPassword },
    });
    expect(session.ok()).toBe(true);

    await page.goto("/#guidance/faq");
    const faq = page.getByRole("region", { name: copy.faq.title, exact: true });
    await faq.getByRole("button", { name: copy.faq.categories.visa, exact: true }).click();
    const question = faq.locator("summary").filter({ hasText: copy.faq.items.documentApostille.question });
    await question.click();
    await expect(faq.getByText(copy.faq.items.documentApostille.answer, { exact: true })).toBeVisible();
    await faq.getByRole("button", { name: copy.faq.categories.platform, exact: true }).click();
    await expect(question).toBeHidden();
    await expect(faq.getByText(copy.faq.items.product.question, { exact: true })).toBeVisible();
    await expect(page.getByTestId("grouped-dock")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

    await page.goto("/#notifications");
    const settings = page.getByRole("group", { name: copy.hubs.notificationPanes });
    await settings.getByRole("button", { name: copy.hubs.devicesPane }).click();
    await expect(page.getByRole("heading", { name: copy.sessions.title })).toBeVisible();
    await settings.getByRole("button", { name: "Telegram", exact: true }).click();
    await expect(page.getByRole("heading", { name: copy.sessions.title })).toBeHidden();
    await expect(page.getByTestId("grouped-dock")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
