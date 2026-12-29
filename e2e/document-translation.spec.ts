import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { OFFICIAL_DOCUMENT_TEMPLATES } from "../src/lib/samples/exemplars";

const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));

test("document templates open in the site language and copy exactly the chosen version", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  expect(new URL(baseURL!).hostname).toBe("127.0.0.1");
  for (const [locale, english, copyLabel, width] of [
    ["uz", "Inglizcha", "Nusxa olish", 360],
    ["ru", "Английский", "Копировать текст", 390],
    ["en", "English", "Copy text", 1280],
  ] as const) {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 820 }, reducedMotion: "reduce" });
    try {
      // Capture the text in the disposable page. Never touch the system clipboard.
      await context.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: {
          writeText: async (text: string) => sessionStorage.setItem("test-doc-copy", text),
        } });
      });
      await context.addCookies([{ name: "scholarbridge_locale", value: locale, url: baseURL! }]);
      const page = await context.newPage();
      expect((await page.request.post("/api/auth/sign-in", {
        data: { email: fixture.studentEmail, password: fixture.studentPassword },
      })).ok()).toBe(true);
      await page.goto("/#materials/documents");
      const panel = page.locator("[data-document-templates]").first();
      await expect(panel).toBeVisible();
      await expect(panel.locator("select")).toHaveCount(0);
      await panel.locator(":scope > summary").click();
      const picker = panel.locator("select");
      const view = panel.locator("[data-template-language]");
      await expect(view).toHaveAttribute("data-template-language", locale);
      await expect(picker.locator("option")).toHaveCount(OFFICIAL_DOCUMENT_TEMPLATES.length);
      for (const doc of OFFICIAL_DOCUMENT_TEMPLATES) {
        await picker.selectOption(doc.id);
        const content = locale === "uz" ? doc.textUz! : locale === "ru" ? doc.textRu! : doc.text;
        await expect(view).toHaveAttribute("data-template-language", locale);
        await expect(view).toContainText(content.split("\n")[0]);
        await expect(view.locator("mark").filter({ hasText: /^\[/ })).toHaveCount((content.match(/\[/g) ?? []).length);
        await panel.getByRole("button", { name: copyLabel, exact: true }).click();
        expect(await page.evaluate(() => sessionStorage.getItem("test-doc-copy"))).toBe(content);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(2);
      }
      if (locale !== "en") {
        await panel.getByRole("button", { name: english, exact: true }).click();
        await expect(view).toHaveAttribute("data-template-language", "en");
        await panel.getByRole("button", { name: copyLabel, exact: true }).click();
        expect(await page.evaluate(() => sessionStorage.getItem("test-doc-copy"))).toBe(
          OFFICIAL_DOCUMENT_TEMPLATES[OFFICIAL_DOCUMENT_TEMPLATES.length - 1].text,
        );
      }
    } finally {
      await context.close();
    }
  }
});
