import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { catalogueSamples as sample } from "../scripts/e2e/catalogueSamples";

const notices = {
  en: "Current award details are unverified.",
  uz: "Grantning amaldagi shartlari hali tasdiqlanmagan.",
  ru: "Действующие условия стипендии пока не подтверждены.",
};

test("public translations respect locale, keep originals available and leave unverified award data hidden", async ({ browser, baseURL }) => {
  test.setTimeout(100_000);
  const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
  // Warm one locale, switch to another and then return to the source.
  for (const locale of ["uz", "ru", "en"] as const) {
    const i = locale === "uz" ? 1 : locale === "ru" ? 2 : 0;
    const context = await browser.newContext({
      baseURL, viewport: { width: i === 1 ? 390 : 1366, height: 844 }, reducedMotion: "reduce",
    });
    try {
      await context.addCookies([{ name: "scholarbridge_locale", value: locale, url: baseURL! }]);
      const page = await context.newPage();
      expect((await page.goto("/scholarships"))?.status()).toBe(200);
      await expect(page.locator("main").first()).toContainText(sample[0][i]);
      for (const term of new Set([sample[0][0], sample[0][i]])) {
        const query = new URLSearchParams({ locale, search: term });
        const list = await page.request.get("/api/scholarships?" + query);
        expect(list.status()).toBe(200);
        const { scholarships } = await list.json();
        expect(scholarships).toContainEqual(expect.objectContaining({ id: fixture.scholarshipId, title: sample[0][i] }));
      }
      const params = new URLSearchParams({ search: sample[0][i] });
      expect((await page.goto("/scholarships?" + params))?.status()).toBe(200);
      await expect(page.locator("main").first()).toContainText(sample[0][i]);
      expect((await page.goto("/scholarships/" + fixture.scholarshipId))?.status()).toBe(200);
      const main = page.locator("main").first();
      await expect(main).toContainText(notices[locale]);
      await expect(main).not.toContainText(sample[1][i]);
      await expect(main).not.toContainText(sample[2][i]);
      await expect(main).not.toContainText(sample[1][0]);
      expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThan(2);

      const university = "/universities/" + fixture.verifiedUniversityId;
      expect((await page.goto(university))?.status()).toBe(200);
      const level = { en: "Degree level", uz: "Ta’lim bosqichi", ru: "Уровень обучения" };
      await expect(main.getByText(level[locale], { exact: true }).first()).toBeVisible();
      await expect(main).toContainText(sample[3][i]);
      const campus = { en: "Berlin, Germany", uz: "Berlin, Germaniya", ru: "Берлин, Германия" };
      const location = { en: "Location", uz: "Joylashuv", ru: "Расположение" };
      const card = main.locator("section").filter({ has: page.getByRole("heading", { name: location[locale], exact: true }) }).last();
      await expect(card.getByText(campus[locale], { exact: true })).toBeVisible();
      if (fixture.fixtureProgramId) await expect(main).toContainText(sample[4][i]);
      expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThan(2);
      if (locale !== "en") {
        const original = main.locator("details").filter({ hasText: sample[3][0] }).first();
        await expect(original.getByText(sample[3][0], { exact: true })).toBeHidden();
        await original.locator("summary").click();
        await expect(original.getByText(sample[3][0], { exact: true })).toBeVisible();
      }
      const data = await page.request.get("/api" + university + "?locale=" + locale);
      expect(data.status()).toBe(200);
      const json = await data.json();
      expect(json.university.description).toBe(sample[3][i]);
      if (fixture.fixtureProgramId) expect(json.programs.some((row: { name: string }) => row.name === sample[4][i])).toBe(true);
    } finally {
      await context.close();
    }
  }
});
