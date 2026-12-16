import { test, expect, type Page } from "@playwright/test";
import { readFileSync, mkdirSync } from "node:fs";

const fixtures = JSON.parse(
  readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"),
);
const output = "test-results/master-2026-11-07/after";
mkdirSync(output, { recursive: true });

async function dashboard(
  page: Page,
  locale: string,
  theme: string,
  width: number,
) {
  await page
    .context()
    .addCookies([
      {
        name: "scholarbridge_locale",
        value: locale,
        url: process.env.E2E_BASE_URL!,
      },
    ]);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.addInitScript(
    (value) => localStorage.setItem("scholarbridge_theme", value),
    theme,
  );
  const response = await page.request.post("/api/auth/sign-in", {
    data: { email: fixtures.studentEmail, password: fixtures.studentPassword },
  });
  expect(response.status()).toBe(200);
  await page.goto("/#dashboard");
  await expect(page.getByTestId("journey-dashboard")).toBeVisible();
  await expect(page.getByTestId("grouped-dock")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}

for (const locale of ["en", "uz", "ru"]) {
  test(`actual dashboard, disclosure focus and responsive layout: ${locale}`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await dashboard(page, locale, "dark", 1440);
    const dock = page.getByTestId("grouped-dock");
    await expect(dock.getByRole("button")).toHaveCount(7); // Sidebar switch and six visible disclosures.
    const disclosures = dock.locator("button[aria-expanded]");
    await expect(disclosures).toHaveCount(6);
    await page.screenshot({
      path: `${output}/dashboard-first-${locale}.png`,
      animations: "disabled",
    });
    const plan = disclosures.nth(1);
    await plan.focus();
    await page.keyboard.press("Enter");
    const panel = page.locator(`#${await plan.getAttribute("aria-controls")}`);
    await expect(panel).toBeVisible();
    await page.screenshot({
      path: `${output}/dock-plan-${locale}.png`,
      animations: "disabled",
    });
    await page.keyboard.press("Tab");
    expect(
      await panel.evaluate((element) =>
        element.contains(document.activeElement),
      ),
    ).toBe(true);
    await page.keyboard.press("Shift+Tab");
    await expect(plan).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(plan).toBeFocused();
    await disclosures.nth(0).click();
    await expect(page.locator('[id^="dock-panel-"]')).toHaveCount(1);
    await plan.click();
    await expect(page.locator('[id^="dock-panel-"]')).toHaveCount(1);
    await page.getByTestId("journey-dashboard").locator(":scope > header").click();
    await expect(page.locator('[id^="dock-panel-"]')).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 850));
    await page.screenshot({
      path: `${output}/dashboard-scroll-${locale}.png`,
      animations: "disabled",
    });
    await page.getByRole("banner").locator('button[aria-haspopup="dialog"]').first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(dock).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `${output}/dashboard-mobile-${locale}.png`,
      animations: "disabled",
    });
    await dock.getByRole("button").last().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.screenshot({
      path: `${output}/mobile-sheet-${locale}.png`,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}

test("light dashboard and original public catalogue layouts", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await dashboard(page, "en", "light", 1440);
  await page.screenshot({
    path: `${output}/dashboard-light.png`,
    animations: "disabled",
  });
  for (const route of ["universities", "scholarships"]) {
    await page.goto(`/${route}`);
    await expect(page.locator("main")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `${output}/${route}.png`,
      animations: "disabled",
    });
  }
});

test("Navigation preferences survive reload and extras stay searchable", async ({page}) => {
  const calls: string[] = [];
  page.on("request", req => calls.push(new URL(req.url()).pathname));
  await dashboard(page, "en", "dark", 1440);
  expect(calls).not.toContain("/api/scholly/friends");
  expect(calls).not.toContain("/api/scholly/ranking");
  const dock = page.getByTestId("grouped-dock");
  const side = page.getByTestId("side-navigation");
  await dock.locator('[aria-controls="dock-panel-account"]').click();
  await page.locator('[data-sb-destination="notifications"]').click();
  const sidebar = page.locator('input[name="navigation-layout"][value="sidebar"]');
  const bottom = page.locator('input[name="navigation-layout"][value="bottom"]');
  await expect(bottom).toBeChecked();
  await expect(page.locator("[data-journey-bar]")).toHaveCount(0);
  await sidebar.check();
  await expect(side).toBeVisible();
  await expect(dock).toHaveCount(0);
  await page.reload();
  await expect(sidebar).toBeChecked();
  await expect(side).toBeVisible();
  const bounds = await side.boundingBox();
  const main = await page.locator("#main-content").boundingBox();
  expect(main!.x).toBeGreaterThanOrEqual(bounds!.width - 1);
  await side.locator('[data-sb-group="help"]').click();
  await expect(side.locator('[data-sb-destination="community"]')).toBeVisible();
  await expect(side.locator('[data-sb-destination="rewards"]')).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog").getByRole("combobox").fill("Regional ranking");
  await page.getByRole("option").filter({hasText:"Regional ranking"}).first().click();
  await expect(page.getByRole("dialog", {name:"Regional ranking"})).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:390,height:844});
  await expect(side).toHaveCount(0);
  await expect(dock).toHaveCount(0);
  await page.locator(".sb-shell-menu").click();
  await expect(page.locator('[data-sb-destination="notifications"]')).toBeVisible();
  await page.keyboard.press("Escape");
  await bottom.check();
  await expect(dock).toBeVisible();
  await expect(side).toHaveCount(0);
  await expect(page).toHaveURL(/#notifications$/);
});

test("vault self-claims, expiry, ownership and atomic failed application links", async ({
  page,
}) => {
  await dashboard(page, "en", "light", 1440);
  const initial = await (await page.request.get("/api/vault/documents")).json();
  const createdResponse = await page.request.post("/api/vault/documents", {
    data: {
      title: "FICTIONAL expired self-claim",
      docType: "passport",
      status: "verified",
      expiresAt: "2020-01-01",
    },
  });
  expect(createdResponse.status()).toBe(200);
  const created = (await createdResponse.json()).document;
  expect(created.status).toBe("self_confirmed");
  const listing = await (await page.request.get("/api/vault/documents")).json();
  const item = listing.documents.find(
    (row: { id: number }) => row.id === created.id,
  );
  expect(item.status).toBe("expired");
  expect(item.verificationProvenance).toBeNull();
  const forbiddenCreate = await page.request.post("/api/vault/documents", {
    data: { title: "must not persist", applicationIds: [2147483647] },
  });
  expect(forbiddenCreate.status()).toBe(403);
  const forbiddenPatch = await page.request.patch("/api/vault/documents", {
    data: {
      id: created.id,
      title: "must roll back",
      applicationIds: [2147483647],
    },
  });
  expect(forbiddenPatch.status()).toBe(403);
  const final = await (await page.request.get("/api/vault/documents")).json();
  expect(final.documents.length).toBe(initial.documents.length + 1);
  expect(
    final.documents.find((row: { id: number }) => row.id === created.id).title,
  ).toBe("FICTIONAL expired self-claim");
  expect(
    (
      await page.request.get(
        `/api/vault/documents?profileId=${fixtures.otherProfileId}`,
      )
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.patch("/api/vault/documents", {
        data: { id: created.id, fileUrl: "javascript:alert(1)" },
      })
    ).status(),
  ).toBe(400);
});

test("dashboard data error keeps navigation and retry functional", async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  const response=await page.request.post("/api/auth/sign-in",{data:{email:fixtures.studentEmail,password:fixtures.studentPassword}});
  expect(response.status()).toBe(200);
  await page.route("**/api/dashboard?**",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"FICTIONAL isolated upstream outage"})}));
  await page.goto("/#dashboard");
  await expect(page.getByTestId("grouped-dock")).toBeVisible();
  const retry=page.getByRole("button",{name:"Try again",exact:true});
  await expect(retry).toBeVisible();
  await page.screenshot({path:`${output}/dashboard-error.png`,animations:"disabled"});
  await page.unroute("**/api/dashboard?**");
  await retry.click();
  await expect(page.getByTestId("journey-dashboard")).toBeVisible();
});

test("Scholly mission only shows the end-of-day summary after completion", async ({ page }) => {
  test.setTimeout(120_000);
  await dashboard(page, "en", "dark", 390);
  const mission = page.getByRole("region", { name: "Today’s mission" });
  await expect(mission.getByText("Chosen by Scholly")).toBeVisible();
  await expect(mission.getByText("Complete profile details", { exact: true })).toBeVisible();
  await expect(mission.getByRole("heading", { name: "You’re done for today!" })).toHaveCount(0);
  const before = await page.request.get("/api/scholly/mission");
  expect(before.ok()).toBe(true);
  const started = await before.json();
  expect(started.mission.status).toBe("pending");

  const profile = await page.request.put(`/api/profiles/${fixtures.studentId}`, { data: { ieltsScore: 6.5 } });
  expect(profile.ok()).toBe(true);
  const profilePoints = (await profile.json()).schollyPointsAwarded ?? 0;
  expect([0, 3]).toContain(profilePoints);
  await mission.getByRole("button", { name: "Check progress" }).click();
  await expect(mission.getByRole("heading", { name: "You’re done for today!" })).toBeVisible();
  await expect(mission.getByText(/\+10 points/)).toBeVisible();
  const refreshed = await page.request.post("/api/scholly/mission", { data: { action: "refresh" } });
  expect(refreshed.ok()).toBe(true);
  expect(await refreshed.json()).toMatchObject({
    mission: { id: started.mission.id, status: "done" },
    points: started.points + profilePoints + 10,
    justCompleted: false,
  });
  await mission.getByRole("button", { name: "Done for today" }).click();
  await expect(mission.getByRole("heading", { name: "Today’s mission" })).toBeFocused();
  await page.reload();
  await expect(mission.getByText("Completed — points awarded")).toBeVisible();
  await expect(mission.getByRole("heading", { name: "You’re done for today!" })).toHaveCount(0);
});

test("Scholly streak opens an accessible calendar next to the notification bell", async ({ page }) => {
  test.setTimeout(120_000);
  const snapshot = page.waitForResponse(response => new URL(response.url()).pathname === "/api/scholly/streak");
  await dashboard(page, "en", "dark", 390);
  const response = await snapshot;
  expect(response.ok()).toBe(true);
  const { streak } = await response.json();
  const header = page.getByRole("banner");
  const chip = header.getByRole("button", { name: new RegExp(`^Daily streak · ${streak.current} day`) });
  await expect(chip).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await chip.click();
  const sheet = page.getByRole("dialog", { name: "Daily streak" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Longest", { exact: true })).toBeVisible();
  await expect(sheet.getByText("Freezes left", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("list", { name: "Activity during the last seven days" }).getByRole("listitem")).toHaveCount(7);
  await expect(sheet.locator("li[aria-current='date']")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(sheet).not.toBeVisible();
  await expect(chip).toBeFocused();
});

test("Scholly quiz awards points once and the weekly report loads on demand", async ({ page }) => {
  test.setTimeout(120_000);
  await dashboard(page, "en", "dark", 390);
  const rewardsUrl = `/api/gamification?profileId=${fixtures.studentId}`;
  const before = await page.request.get(rewardsUrl);
  expect(before.ok()).toBe(true);
  const { totalPoints } = await before.json();

  const quizRequest = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/scholly/quiz" && response.request().method() === "GET"
  );
  await page.locator(".sb-shell-menu").click();
  await page.locator('[data-sb-group="help"]').click();
  await page.locator('[data-sb-destination="extra:quiz"]').click();
  const quiz = page.getByRole("dialog", {name:"Daily mini quiz"});
  await expect(quiz).toBeVisible();
  const quizResponse = await quizRequest;
  expect(quizResponse.ok()).toBe(true);
  const { day, questions, result: initialResult } = await quizResponse.json();
  expect(initialResult).toBeNull();
  expect(questions).toHaveLength(3);
  const answers = questions.map((question: { id: string }) => {
    expect(question).not.toHaveProperty("correctIndex");
    return { questionId: question.id, selectedIndex: 0 };
  });
  for (const group of await quiz.locator("fieldset").all()) {
    await group.getByRole("radio").first().check();
  }
  const submitResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/scholly/quiz" && response.request().method() === "POST"
  );
  await quiz.getByRole("button", { name: "Check my answers" }).click();
  const submitted = await submitResponse;
  expect(submitted.ok()).toBe(true);
  const { result } = await submitted.json();
  expect([5, 8]).toContain(result.points);
  await expect(quiz.getByRole("status")).toContainText(`+${result.points} points`);
  const repeat = await page.request.post("/api/scholly/quiz", {
    data: { profileId: fixtures.studentId, locale: "en", day, answers },
  });
  expect(repeat.ok()).toBe(true);
  expect((await repeat.json()).result).toEqual(result);
  const after = await page.request.get(rewardsUrl);
  expect(after.ok()).toBe(true);
  expect((await after.json()).totalPoints).toBe(totalPoints + result.points);

  await page.keyboard.press("Escape");
  await expect(quiz).toBeHidden();
  const reportRequest = page.waitForResponse(response => new URL(response.url()).pathname === "/api/scholly/weekly-report");
  const reportSummary = page.getByText("Your week with Scholly", { exact: true });
  await reportSummary.click();
  const reportResponse = await reportRequest;
  expect(reportResponse.ok()).toBe(true);
  const { report, nextReportAt } = await reportResponse.json();
  expect(Number.isFinite(Date.parse(nextReportAt))).toBe(true);
  if (report) {
    await expect(reportSummary.locator("..").getByText("Missions completed", { exact: true })).toBeVisible();
  } else {
    await expect(reportSummary.locator("..").getByText("Your first report will be ready", { exact: false })).toBeVisible();
  }
});

test("compact header, dock switch, speaking and shared catalogue search", async ({page}) => {
  test.setTimeout(90000);
  await dashboard(page, "uz", "dark", 1366);
  const side = page.getByTestId("side-navigation");
  const dock = page.getByTestId("grouped-dock");
  const title = page.locator(".sb-shell-title");
  const openSearch = page.locator(".sb-global-search");
  const input = page.getByRole("dialog").getByRole("combobox");
  const screenshot = async (name: string) => page.screenshot({ path: output + "/" + name + ".png", animations: "disabled" });
  await expect(title).toHaveText("ScholarBridgeAI");
  await expect(page.locator(".sb-speech-photo")).toHaveCSS("background-image", /speaking-scholly.webp/);
  await dock.locator(".sb-dock-switch").click();
  await expect(side).toBeVisible();
  await expect(dock).toBeHidden();
  await expect(page.locator(".sb-scholly")).toHaveAttribute("data-no-dock", "true");
  await screenshot("new-side");
  await side.locator(".sb-return-dock").click();
  await expect(dock).toBeVisible();
  await page.locator(".sb-shell-menu").click();
  await expect(side).toBeVisible();
  await page.locator(".sb-shell-menu").click();
  await page.getByTestId("speaking-shortcut").click();
  await expect(title).toHaveText("Speaking");
  await page.getByRole("button", {name:"Speaking mashqlari", exact:true}).click();
  await expect(page.getByRole("button", {name:"Speaking mashqlari", exact:true})).toHaveAttribute("aria-pressed","true");
  await screenshot("new-speaking");
  await openSearch.click();
  await input.fill(fixtures.verifiedUniversityName);
  await page.getByRole("option").filter({hasText:fixtures.verifiedUniversityName}).filter({hasText:"Berlin"}).first().click();
  await expect(page.locator("[data-university-detail]")).toBeVisible();
  await expect(title).toContainText("Universitet");
  await openSearch.click();
  await input.fill("Germany");
  await input.press("Enter");
  await expect(page.locator(".sb-query-chip")).toHaveText("Germany");
  const card = page.locator('[data-university-id="' + fixtures.verifiedUniversityId + '"]');
  await expect(card).toBeVisible();
  await expect(page.locator(".sb-hub-banner")).toHaveCount(0);
  await expect(page.locator('[data-journey-bar="compact"]')).toBeVisible();
  await screenshot("new-catalog");
  await page.locator(".sb-query-chip").click();
  await expect(page.locator(".sb-query-chip")).toHaveCount(0);
  for (const width of [390, 320, 768, 1024]) {
    await page.setViewportSize({width,height:844});
    await expect(title).toBeVisible();
    if (width < 1024) {
      for (const selector of [".sb-shell-menu", ".sb-shell-brand", ".sb-global-search", ".sb-dock-switch"]) {
        const control = page.locator(selector);
        await expect(control).toHaveAccessibleName(/.+/);
        const box = await control.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
    }
    await screenshot("new-catalog-" + width);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  }
  await page.setViewportSize({width:390,height:844});
  await dock.locator(".sb-dock-switch").click();
  await page.getByRole("dialog").locator(".sb-return-dock").click();
  await expect(dock).toBeVisible();
  await openSearch.click();
  await input.fill(fixtures.scholarshipTitle);
  await page.getByRole("option").filter({hasText:fixtures.scholarshipTitle}).filter({hasText:"E2E Test Provider"}).first().click();
  await expect(page.locator('[data-scholarship-id="' + fixtures.scholarshipId + '"]')).toBeVisible();
  await expect(page.locator(".sb-query-chip")).toHaveText(fixtures.scholarshipTitle);
  if (fixtures.fixtureProgramId) {
    await openSearch.click();
    await input.fill("Computer Science");
    const program = page.getByRole("option").filter({hasText:"browser Computer Science programme"});
    await expect(program).toBeVisible();
    await screenshot("new-search");
    await program.click();
    await expect(input).toBeHidden();
    await expect(page.getByRole("dialog", {name:/browser Computer Science programme/})).toBeVisible();
  }
});
