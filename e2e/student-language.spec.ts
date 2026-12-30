import { expect, test, type Page, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { displayDate } from "../src/i18n/displayDate";
import { initialStudyPlan, localDay, studyCalendarFile, studyDays } from "../src/lib/studySchedule";

const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));

async function disposableClient() {
  const url = new URL(process.env.E2E_DATABASE_URL!);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toMatch(/^\/sb_e2e_\d+$/);
  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  return db;
}

async function downloaded(page: Page, button: Locator) {
  const download = page.waitForEvent("download");
  await button.click();
  const stream = await (await download).createReadStream();
  const parts: Buffer[] = [];
  for await (const part of stream) parts.push(part);
  return Buffer.concat(parts).toString("utf8").replace(/^\uFEFF/, "");
}

test("Uzbek dates are readable and study sessions stop before exam day", () => {
  const when = new Date(2026, 11, 21, 18, 0);
  expect(displayDate("uz", { dateStyle: "full" }).format(when)).toBe("Dushanba, 2026-yil 21-dekabr");
  expect(displayDate("uz", { weekday: "short" }).format(when)).toBe("Du");
  expect(displayDate("uz", { month: "long", year: "numeric" }).format(when)).toBe("Dekabr 2026");
  const utc = displayDate("uz", { dateStyle: "medium", timeZone: "UTC" });
  expect(utc.format(Date.UTC(2027, 0, 1))).toBe("1-yan, 2027");
  const plan = initialStudyPlan({ days: [1, 1, 3, 5, 8] }, when, { testType: "ielts", nextTestDate: "2026-12-28" });
  expect(studyDays(plan, when).map(localDay)).toEqual(["2026-12-23", "2026-12-25"]);
  expect(studyDays({ ...plan, time: "23:45", date: "2026-12-26" }, when).map(localDay)).toEqual(["2026-12-21", "2026-12-23"]);
  expect(initialStudyPlan(plan, when, { testType: "sat" }).date).toBe("");
  expect(studyDays({ ...plan, days: [] }, when)).toEqual([]);
  expect(studyDays({ ...plan, date: "2027-02-30" }, when)).toEqual([]);
  const file = studyCalendarFile(plan, [when], () => "Понимание текста ".repeat(6) + "\r\nEND:VEVENT; \\ ,", when);
  expect(file.split("\r\n").filter(line => line === "END:VEVENT")).toHaveLength(1);
  expect(file.split("\r\n").every(line => Buffer.byteLength(line, "utf8") <= 75)).toBe(true);
});

const languages = [
  { lang: "uz", calendar: "Tayyorgarlik taqvimi", export: "Taqvimga yuklash", topic: "O‘qish", label: "Jami foydalanuvchilar", csv: "CSV fayl sifatida yuklab olish" },
  { lang: "ru", calendar: "Календарь подготовки", export: "Экспорт календаря", topic: "Чтение", label: "Всего пользователей", csv: "Скачать CSV" },
  { lang: "en", calendar: "Study calendar", export: "Export calendar", topic: "Reading", label: "Total users", csv: "Download a CSV file" },
] as const;

test("test dates prefill a translated calendar and repeat downloads keep the same event IDs", async ({ browser, baseURL }) => {
  test.setTimeout(110_000);
  const db = await disposableClient();
  const future = new Date();
  future.setUTCDate(future.getUTCDate() + 27);
  const date = future.toISOString().slice(0, 10);
  let planId: number | undefined;
  let ids: string[] | undefined;
  try {
    const { rows } = await db.query(
      "INSERT INTO test_plans(profile_id, test_type, next_test_date, notes) VALUES ($1, 'sat', $2, 'Study calendar locale test') RETURNING id",
      [fixture.studentId, date],
    );
    planId = rows[0].id;
    for (const item of languages) {
      const width = item.lang === "uz" ? 320 : item.lang === "ru" ? 390 : 1280;
      const context = await browser.newContext({ baseURL, viewport: { width, height: 844 }, timezoneId: "Asia/Tashkent", reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        await context.addCookies([{ name: "scholarbridge_locale", value: item.lang, url: baseURL! }]);
        expect((await page.request.post("/api/auth/sign-in", { data: { email: fixture.studentEmail, password: fixture.studentPassword } })).ok()).toBe(true);
        await page.addInitScript(({ student, plan }) => localStorage.setItem("sb:test-plan:" + student, String(plan)), { student: fixture.studentId, plan: planId });
        const unexpected: number[] = [];
        page.on("response", response => {
          if (new URL(response.url()).pathname === "/api/practice-exams" && response.status() >= 400) unexpected.push(response.status());
        });
        await page.goto("/#study-plan/tests");
        const open = page.getByRole("button", { name: item.calendar, exact: true });
        await open.click();
        const modal = page.getByRole("dialog", { name: item.calendar });
        const form = modal.locator("[data-study-calendar]");
        const day = form.locator("input[type=date]");
        await expect(day).toHaveValue(date);
        await expect(form.getByRole("button", { name: "SAT", exact: true })).toHaveAttribute("aria-pressed", "true");
        expect(await modal.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
        const bounds = await form.locator("fieldset button").evaluateAll(buttons =>
          buttons.map(button => { const rect = button.getBoundingClientRect(); return [rect.left, rect.right, rect.height]; }));
        expect(bounds).toHaveLength(7);
        expect(bounds.every(([left, , height], i) => height >= 44 && (i === 0 || left >= bounds[i-1][1]))).toBe(true);
        if (item.lang === "uz") {
          await expect(form).toContainText("Cho");
          await expect(form).not.toContainText(/\b(?:Mon|Wed|Fri|M\d\d)\b/);
        }
        const action = form.getByRole("button", { name: item.export });
        const first = await downloaded(page, action);
        const second = await downloaded(page, action);
        const eventIds = (value: string) => value.split("\r\n").filter(line => line.startsWith("UID:"));
        const current = eventIds(first);
        expect(current.length).toBeGreaterThan(5);
        expect(eventIds(second)).toEqual(current);
        if (ids) expect(current).toEqual(ids);
        else ids = current;
        expect(new Set(current).size).toBe(current.length);
        expect(first).toContain("SUMMARY:SAT " + item.topic);
        if (item.lang !== "en") expect(first).not.toMatch(/SUMMARY:SAT (Reading|Math)/);
        await form.getByRole("button", { name: "IELTS", exact: true }).click();
        await expect(day).toHaveValue("");
        await expect(action).toHaveCount(0);
        await form.getByRole("button", { name: "SAT", exact: true }).click();
        await expect(day).toHaveValue(date);
        await page.keyboard.press("Escape");
        await expect(open).toBeFocused();

        const writing = page.locator('[data-tool="writing"]');
        await writing.click();
        const editor = page.getByRole("dialog").filter({ has: page.locator("progress[max]") });
        await expect(editor.locator('progress[max="250"]')).toBeVisible();
        const tasks = editor.locator("button[aria-pressed]");
        await tasks.first().click();
        await expect(editor.locator('progress[max="150"]')).toBeVisible();
        await tasks.nth(1).click();
        await expect(editor.locator('progress[max="250"]')).toBeVisible();
        expect(await editor.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
        await page.keyboard.press("Escape");
        await expect(editor).toBeHidden();
        if (process.env.E2E_CONTINUATION_SCHEMA === "1") expect(unexpected).toEqual([]);
      } finally {
        await context.close();
      }
    }
  } finally {
    if (planId) await db.query("DELETE FROM test_plans WHERE id = $1 AND profile_id = $2", [planId, fixture.studentId]);
    await db.end();
  }
});

test("localised report downloads keep the same user count as the test database", async ({ browser, baseURL }) => {
  test.setTimeout(110_000);
  const db = await disposableClient();
  try {
    for (const item of languages) {
      const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
      try {
        const page = await context.newPage();
        await context.addCookies([{ name: "scholarbridge_locale", value: item.lang, url: baseURL! }]);
        const auth = await page.request.post("/api/auth/sign-in", { data: { email: fixture.adminEmail, password: fixture.adminPassword } });
        expect(auth.ok()).toBe(true);
        const ui = JSON.parse(readFileSync("src/i18n/messages/" + item.lang + ".json", "utf8")).admin;
        await page.goto("/#admin");
        const nav = page.getByRole("navigation", { name: ui.title, exact: true });
        await nav.getByRole("button", { name: ui.tab.analytics, exact: true }).click();
        const button = page.getByTitle(item.csv, { exact: true });
        await expect(button).toBeEnabled({ timeout: 20_000 });
        const report = await downloaded(page, button);
        const row = report.split(/\r?\n/).find(line => line.startsWith(item.label + ";"));
        const { rows } = await db.query("SELECT COUNT(*) AS total FROM student_profiles");
        expect(Number(row?.split(";")[1])).toEqual(Number(rows[0].total));
      } finally {
        await context.close();
      }
    }
  } finally {
    await db.end();
  }
});
