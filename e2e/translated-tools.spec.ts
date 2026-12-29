import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { catalogueSamples } from "../scripts/e2e/catalogueSamples";

const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
const id = fixture.verifiedUniversityId;
const profile = String(fixture.studentId);
const chancing = "/api/chancing?profileId=" + profile;
const languages = [
  { key: "uz", i: 1, term: "Sohil muhandisligi", width: 360, refresh: "Yangilash", funding: "Faqat tasdiqlangan moliyalashtirish" },
  { key: "ru", i: 2, term: "Береговая инженерия", width: 390, refresh: "Обновить", funding: "Только подтверждённое финансирование" },
  { key: "en", i: 0, term: "Coastal Engineering", width: 1280, refresh: "Refresh", funding: "Confirmed funding only" },
] as const;

async function signIn(page: Page, baseURL: string, locale: string) {
  expect(new URL(baseURL).hostname).toBe("127.0.0.1");
  await page.context().addCookies([{ name: "scholarbridge_locale", value: locale, url: baseURL }]);
  const auth = await page.request.post("/api/auth/sign-in", {
    data: { email: fixture.studentEmail, password: fixture.studentPassword },
  });
  expect(auth.status()).toBe(200);
}

test("the public list and student search find the same school by translated programme title", async ({ browser, baseURL }) => {
  test.skip(!fixture.fixtureOtherProgramId, "Requires the disposable programme schema");
  test.setTimeout(90_000);
  let annualCost: number | undefined;
  let source = "";
  const notes = new Set<string>();
  const headings = new Set<string>();
  for (const { key, i, term, width } of languages) {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 844 }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      const params = new URLSearchParams({ search: term, locale: key });
      await context.addCookies([{ name: "scholarbridge_locale", value: key, url: baseURL! }]);
      expect((await page.goto("/universities?" + params))?.status()).toBe(200);
      await expect(page.locator('main a[href="/universities/' + id + '"]').first()).toBeVisible();
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThan(2);
      const list = await page.request.get("/api/universities?" + params);
      expect(list.ok()).toBe(true);
      expect((await list.json()).universities).toContainEqual(expect.objectContaining({ id }));
      await signIn(page, baseURL!, key);
      const search = await page.request.get("/api/search", { params: { profileId: profile, q: term, locale: key } });
      expect(search.ok()).toBe(true);
      expect((await search.json()).results).toContainEqual(expect.objectContaining({
        id: fixture.fixtureOtherProgramId, kind: "program", universityId: id, title: catalogueSamples[5][i],
      }));

      const res = await page.request.get("/api/funding", { params: { country: "Germany", locale: key, profileId: profile } });
      expect(res.ok()).toBe(true);
      const funding = await res.json();
      expect(funding.annualCost).toBeGreaterThan(0);
      expect(funding.annualCost).toBe(annualCost ?? funding.annualCost);
      annualCost = funding.annualCost;
      expect(funding.benchmarkSource.url).toBe(source || funding.benchmarkSource.url);
      source = funding.benchmarkSource.url;
      notes.add(funding.benchmarkSource.notes);

      const example = "E2E example kept in the request body";
      const response = await page.request.post("/api/recommendation-letter?locale=" + key, {
        data: { universityId: id, supportingExample: example },
      });
      expect(response.ok()).toBe(true);
      expect(response.headers()["cache-control"].split(/,\s*/)).toEqual(expect.arrayContaining(["private", "no-store"]));
      expect(response.url()).not.toContain("example");
      const brief = await response.json();
      expect(brief.outline).toContainEqual(expect.objectContaining({ draft: expect.stringContaining(example) }));
      headings.add(brief.outline[0].section);
      if (key === "en") {
        const legacy = await page.request.get("/api/recommendation-letter", { params: {
          locale: key, universityId: String(id), supportingExample: "Legacy test value",
        } });
        expect(legacy.ok()).toBe(true);
        expect((await legacy.json()).outline).toContainEqual(
          expect.objectContaining({ draft: expect.stringContaining("Legacy test value") }),
        );
      }
    } finally {
      await context.close();
    }
  }
  expect(notes.size).toBe(3);
  expect(headings.size).toBe(3);
});

test("a selected assessment keeps the full report's values and rejects a mismatched school", async ({ page, baseURL }) => {
  test.skip(!fixture.fixtureOtherProgramId, "Requires the disposable programme schema");
  await signIn(page, baseURL!, "ru");
  const target = chancing + "&locale=ru&universityId=" + id + "&programId=" + fixture.fixtureOtherProgramId;
  const full = await page.request.get(target);
  const compact = await page.request.get(target + "&view=outlook");
  expect(full.ok()).toBe(true);
  expect(compact.ok()).toBe(true);
  expect(compact.headers()["cache-control"].split(/,\s*/)).toEqual(expect.arrayContaining(["private", "no-store"]));
  const original = (await full.json()).results[0];
  const selected = (await compact.json()).results[0];
  expect(original.programmes.length).toBeGreaterThanOrEqual(2);
  expect(selected.programmes).toHaveLength(0);
  expect(selected.assessment.programme.id).toBe(fixture.fixtureOtherProgramId);
  expect(selected.programmeLabel).toBe(catalogueSamples[5][2]);
  expect(selected.assessment.eligibility).toEqual(original.assessment.eligibility);
  expect(selected.assessment.preferenceFit).toEqual(original.assessment.preferenceFit);
  expect(selected.assessment.finance).toEqual(original.assessment.finance);
  expect(selected.assessment.academicComparisons).toEqual(original.assessment.academicComparisons);
  expect(selected.assessment.admissionProbability.value).toBeNull();
  expect((await compact.body()).length).toBeLessThan((await full.body()).length);
  const wrong = chancing + "&view=outlook&universityId=" + fixture.unverifiedUniversityId;
  expect((await page.request.get(wrong + "&programId=" + fixture.fixtureOtherProgramId)).status()).toBe(404);
  expect((await page.request.get(wrong + "&programId=-1")).status()).toBe(400);
  const other = await page.request.get("/api/chancing?view=outlook&profileId=" + fixture.otherProfileId);
  expect([403, 404]).toContain(other.status());
});

test("switching programmes ignores a late report and keeps the latest selection on refresh", async ({ browser, baseURL }) => {
  test.skip(!fixture.fixtureOtherProgramId, "Requires the disposable programme schema");
  test.setTimeout(100_000);
  for (const { key, i, width, refresh, funding } of languages) {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 844 }, reducedMotion: "reduce" });
    try {
      const page = await context.newPage();
      await signIn(page, baseURL!, key);
      await page.goto("/#universities/outlook");
      const card = page.locator("[data-outlook-school='" + id + "']");
      const toggle = card.locator("button[aria-expanded]").first();
      await expect(toggle).toBeVisible();
      if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
      const select = card.locator("select").first();
      await expect(select).toBeVisible();
      const original = await select.inputValue();
      const ids = [String(fixture.fixtureProgramId), String(fixture.fixtureOtherProgramId)];
      expect(ids).toContain(original);
      const next = ids.find(program => program !== original)!;
      await expect(select.locator("option[value='" + ids[0] + "']")).toContainText(catalogueSamples[4][i]);
      await expect(select.locator("option[value='" + ids[1] + "']")).toContainText(catalogueSamples[5][i]);
      await expect(card).toContainText(funding);
      if (key !== "en") {
        await expect(card).not.toContainText("No documented requirement is recorded");
        await expect(card).not.toContainText("This is not an admission probability");
        await expect(card).toContainText(key === "uz" ? "Bu tekshiruv qabul ehtimolini" : "Эта проверка не оценивает вероятность");
        await expect(card.locator("details a")).not.toContainText(["Tuition"]);
      }
      if (key === "uz") {
        // Resolve the first request after the newer selection has taken over.
        let unblock!: () => void;
        const gate = new Promise<void>(resolve => { unblock = resolve; });
        let started!: () => void;
        const seen = new Promise<void>(resolve => { started = resolve; });
        let finished!: () => void;
        const done = new Promise<void>(resolve => { finished = resolve; });
        await page.route("**/api/chancing?*", async route => {
          try {
            const report = await route.fetch();
            started();
            await gate;
            await route.fulfill({ response: report });
          } finally {
            finished();
          }
        }, { times: 1 });
        try {
          await select.selectOption(next);
          await seen;
          await expect(card).toHaveAttribute("aria-busy", "true");
          await select.selectOption(original);
          await expect(card).toHaveAttribute("aria-busy", "false");
        } finally {
          unblock();
        }
        await done;
        await expect(card).toHaveAttribute("data-outlook-programme", original);
      }
      await select.selectOption(next);
      await expect(card).toHaveAttribute("data-outlook-programme", next);
      const chosen = catalogueSamples[next === ids[0] ? 4 : 5][i];
      await expect(toggle).toContainText(chosen);
      const loaded = page.waitForResponse(response => {
        const url = new URL(response.url());
        return url.pathname === "/api/chancing" && url.searchParams.get("choices")?.split(",").includes(next) === true;
      });
      await page.getByRole("button", { name: refresh, exact: true }).first().click();
      expect((await loaded).ok()).toBe(true);
      await expect(select).toBeEnabled();
      await expect(select).toHaveValue(next);
      await expect(card).toHaveAttribute("data-outlook-programme", next);
      expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThan(2);
    } finally {
      await context.close();
    }
  }
});
