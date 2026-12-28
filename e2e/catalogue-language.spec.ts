import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { catalogueKey } from "../src/lib/catalogueTranslationText.server";

const sample = [
  ['Phase12 E2E Unverified Scholarship','Phase12 E2E tasdiqlanmagan grant','Неподтверждённая стипендия Phase12 E2E'],
  ['Disposable unverified scholarship fixture.','Grantning sinov tavsifi.','Описание тестовой стипендии.'],
  ['E2E fixture only.','Faqat E2E sinovi uchun.','Только для теста E2E.'],
  ['Disposable browser-test university record.','Universitetning sinov tavsifi.','Тестовая запись университета.'],
  ['FICTIONAL browser Computer Science programme','Informatika bo‘yicha sinov dasturi','Тестовая программа по информатике'],
] as const;

const notices = {
  en: "Current award details are unverified.",
  uz: "Grantning amaldagi shartlari hali tasdiqlanmagan.",
  ru: "Действующие условия стипендии пока не подтверждены.",
};

test("public translations respect locale, keep originals available and leave unverified award data hidden", async ({ browser, baseURL }) => {
  test.setTimeout(100_000);
  const url = new URL(process.env.E2E_DATABASE_URL!);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toMatch(/^\/sb_e2e_\d+$/);
  const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    for (const [text, uz, ru] of sample) {
      await client.query("INSERT INTO public.catalogue_translations (source_hash,uz,ru) VALUES ($1,$2,$3)", [catalogueKey(text), uz, ru]);
    }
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
  } finally {
    await client.end();
  }
});
