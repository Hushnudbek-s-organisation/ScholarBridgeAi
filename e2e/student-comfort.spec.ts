import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import en from "../src/i18n/messages/en.json";
import uz from "../src/i18n/messages/uz.json";
import ru from "../src/i18n/messages/ru.json";
import type { DeadlineItem } from "../src/components/calendar/dates";

const f = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));

// Fixtures only. Never point these scenarios at a user's account or database.
async function fixtureDB() {
  const url = new URL(process.env.E2E_DATABASE_URL!);
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toMatch(/^\/sb_e2e_\d+$/);
  const db = new Client({ connectionString: url.toString() });
  await db.connect();
  return db;
}

async function signIn(page: Page, locale = "en") {
  await page.context().addCookies([{ name: "scholarbridge_locale", value: locale, url: process.env.E2E_BASE_URL! }]);
  const response = await page.request.post("/api/auth/sign-in", { data: { email: f.studentEmail, password: f.studentPassword } });
  expect(response.status()).toBe(200);
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

// A month or week can fit the page while adjacent buttons cover each other.
async function checkDayTargets(grid: Locator) {
  await expect(grid.locator("button").first()).toBeVisible();
  const invalid = await grid.evaluate(element => {
    const bounds = element.getBoundingClientRect();
    const cells = Array.from(element.querySelectorAll("button"), b => b.getBoundingClientRect());
    return cells.filter((cell, i) => {
      const previous = cells[i - 1];
      return cell.height < 43.999 || cell.width < 32 ||
        cell.left < bounds.left - 0.01 || cell.right > bounds.right + 0.01 ||
        (previous && previous.bottom > cell.top && previous.right > cell.left);
    }).map(cell => [cell.x, cell.y, cell.width, cell.height]);
  });
  expect(invalid).toEqual([]);
}

test("catalogue cards keep their existing columns and wrap actions across breakpoints", async ({page}) => {
  await signIn(page);
  for (const [route, kind, wide] of [
    ["universities/search", "university", 1280],
    ["scholarships/browse", "scholarship", 1536],
  ] as const) {
    await page.goto("/#" + route);
    const card = page.locator(`[data-${kind}-id]`).first();
    for (const width of [768, 1024, 1280, 1536]) {
      await page.setViewportSize({width,height:900});
      await expect(card).toBeVisible();
      const grid = card.locator("..");
      const columns = width >= wide ? 3 : width >= 1024 ? 2 : 1;
      await expect.poll(() => grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(columns);
      await expect(card.locator("h3").first()).toBeVisible();
      await expect(card.locator(".shrink-0.border-t").last()).toHaveCSS("flex-wrap", "wrap");
      await fits(page);
    }
  }
});

test("journey details load on keyboard expansion and keep the student's choices when reopened", async ({page}) => {
  await signIn(page);
  let streakReads = 0;
  page.on("request", req => { if (new URL(req.url()).pathname === "/api/gamification") streakReads++; });
  await page.goto("/#dashboard");
  const details = page.getByTestId("journey-dashboard").locator(":scope > details");
  const summary = details.locator(":scope > summary");
  await expect(summary).toHaveText(en.journey.overviewJourneyDetails);
  const print = details.getByRole("button", {name: en.journey.printSummaryHint, includeHidden: true});
  await expect(details.locator(":scope > div")).toHaveCount(0);
  expect(streakReads).toBe(0);
  await summary.press("Enter");
  await expect(print).toBeVisible();
  const rewards = details.locator("summary").filter({hasText: en.journey.overviewRewards});
  await rewards.press("Space");
  const week = details.getByRole("region", { name: en.rewards.streakTitle });
  await expect(week).toBeVisible();
  await summary.press("Enter");
  await expect(week).toBeHidden();
  await summary.press("Enter");
  await expect(week).toBeVisible();
  expect(streakReads).toBe(1);
});

test("a slower dashboard keeps the footer below the mobile viewport while its data arrives", async ({page}) => {
  await signIn(page, "uz");
  await page.setViewportSize({width:390,height:844});
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/dashboard?*", async route => {
    await blocked;
    await route.continue();
  });
  try {
    await page.goto("/#dashboard", {waitUntil:"domcontentloaded"});
    await expect(page.locator("[data-sb-shell-header]")).toBeVisible();
    await expect(page.locator("#main-content")).toHaveAttribute("aria-busy","true");
    const footer = page.locator("footer.sb-dock-clearance");
    await expect(footer).toBeAttached();
    await expect(footer).not.toBeInViewport();
  } finally {
    release();
  }
  await expect(page.getByTestId("journey-dashboard")).toBeVisible();
  await expect(page.locator("#main-content")).not.toHaveAttribute("aria-busy","true");
  await fits(page);
});

test("the mobile menu stays above the keyboard and returns to its original position", async ({ page }) => {
  await signIn(page, "uz");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#dashboard");
  const dock = page.getByTestId("grouped-dock");
  await expect(dock).toBeVisible();
  await expect.poll(() => dock.evaluate(el => {
    const style = document.documentElement.style;
    const scale = parseFloat(getComputedStyle(document.body).zoom) || 1;
    return parseFloat(style.getPropertyValue("--sb-dock-height")) -
      Math.ceil(el.getBoundingClientRect().height / scale);
  })).toBe(0);
  const gap = () => dock.evaluate(el => Math.round(innerHeight - el.getBoundingClientRect().bottom));
  const original = await gap();
  // Simulate the keyboard reducing the visual viewport, then scrolling it.
  for (const [inset, top] of [[224, 0], [224, 50], [0, 0]]) {
    await page.evaluate(({ inset, top }) => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", { configurable: true, value: innerHeight - inset });
      Object.defineProperty(viewport, "offsetTop", { configurable: true, value: top });
      viewport.dispatchEvent(new Event(top ? "scroll" : "resize"));
    }, { inset, top });
    await expect.poll(gap).toBe(original + inset - top);
  }
});

test("opening the mobile inbox marks its whole snapshot, retries failures and leaves new arrivals unread", async ({page}) => {
  await signIn(page);
  await page.setViewportSize({width: 320, height: 720});
  const db = await fixtureDB();
  const label = randomUUID();
  const student = f.studentId;
  // Suppress unrelated scheduled messages so the badge has an exact value.
  await page.route("**/api/notifications/sweep", route => route.fulfill({json: {ok:true, created:0}}));
  await page.route("**/api/roadmap/generate", route => route.fulfill({json: {ok:true, generated:0}}));
  try {
    const { rows: tasks } = await db.query(
      "insert into application_tasks(profile_id,title,category,due_date) select $1,$2,'Other',(current_date+i)::text from generate_series(1,9) i returning id,due_date",
      [student,label]);
    const reminder = tasks.sort((a,b) => b.due_date.localeCompare(a.due_date))[0];
    await db.query("insert into notifications(profile_id,type,title,body,link) select $1,'milestone_due',$2,'Task '||i,'/tasks?task='||i from generate_series(1,25) i", [student,label]);
    await db.query("insert into notifications(profile_id,type,title,body) values ($1,'milestone_due',$3,'Other student'),($2,'muted:milestone_due',$3,'Hidden')", [f.otherProfileId,student,label]);
    const count = async (filter: string) => Number((await db.query(
      "select count(*) from notifications where title=$1 and not is_read and body like $2", [label,filter])).rows[0].count);
    let attempts = 0;
    await page.route("**/api/notifications", async route => {
      if (route.request().method() !== "PATCH") return route.continue();
      const payload = route.request().postDataJSON();
      expect(payload).toMatchObject({ profileId: student, all: true, throughId: expect.any(Number) });
      if (++attempts === 1) return route.fulfill({status:503,json:{success:false}});
      if (attempts === 2) await db.query("insert into notifications(profile_id,type,title,body,link) values ($1,'milestone_due',$2,'Late arrival',$3)", [student,label,`/tasks?task=${reminder.id}&due=${reminder.due_date}&r=10`]);
      await route.continue();
    });
    await page.goto("/#dashboard");
    const bell = page.locator('[data-scholly-help="notifications"]');
    const badge = bell.locator("[data-notification-badge]");
    await expect(badge).toHaveText("9+");
    expect(await count("Task %")).toBe(25);
    await bell.click();
    const panel = page.locator("[data-notification-panel]");
    await expect(panel.getByRole("alert")).toBeVisible();
    await expect(panel.getByText("Hidden")).toHaveCount(0);
    await expect(panel.getByText("Other student")).toHaveCount(0);
    await expect(panel.getByText(en.bell.markAll)).toHaveCount(0);
    expect(await count("Task %")).toBe(25);
    await expect(badge).toHaveText("9+");
    const box = await panel.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(320);
    await panel.getByRole("button", {name:"Try again"}).click();
    await expect(badge).toHaveText("1");
    expect(await count("Task %")).toBe(0);
    expect(await count("Late arrival")).toBe(1);
    await page.keyboard.press("Escape");
    await expect(bell).toBeFocused();
    await bell.click();
    await expect(panel.getByText("Late arrival")).toBeVisible();
    await expect(badge).toHaveCount(0);
    expect(await count("%")).toBe(2);
    await panel.getByText("Late arrival").click();
    await expect(page).toHaveURL(/#tasks\/tasks$/);
    await expect(panel).toHaveCount(0);
    const target = page.locator(`#task-${student}-${reminder.id}`);
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
    expect(attempts).toBe(3);
    expect((await page.request.patch("/api/notifications", {data:{profileId:student,all:true,throughId:-1}})).status()).toBe(400);
    expect([401,403,404]).toContain((await page.request.patch("/api/notifications", {data:{profileId:f.otherProfileId,all:true}})).status());
  } finally {
    await db.query("delete from notifications where title=$1", [label]);
    await db.query("delete from application_tasks where title=$1", [label]);
    await db.end();
  }
});

test("calendar retains the selected day, creates one task, and shows its completion without reloading saved lists", async ({page}) => {
  await signIn(page, "uz");
  const db = await fixtureDB();
  const title = "Calendar test " + randomUUID();
  const requests: string[] = [];
  page.on("request", r => requests.push(new URL(r.url()).pathname));
  await page.route("**/api/roadmap/generate", route => route.fulfill({json:{ok:true,generated:0}}));
  try {
    await page.setViewportSize({width:390, height:844});
    const personal = page.waitForResponse(res => res.url().includes("/api/deadlines?") && res.url().includes("view=personal"));
    await page.goto("/#dashboard");
    // On a phone the calendar starts below the fold. It must not compete
    // with first paint. Scrolling it into view should trigger one shared read.
    const panel = page.locator(".sbOverviewCalendar");
    await expect(panel).toBeVisible();
    await expect(panel.locator("[data-date]")).toHaveCount(0);
    expect(requests.filter(path => path === "/api/deadlines")).toHaveLength(0);
    await panel.scrollIntoViewIfNeeded();
    expect((await personal).ok()).toBe(true);
    const today = page.locator('.sbOverviewCalendar button[aria-current="date"]');
    await checkDayTargets(panel.locator(".sb-month-days"));
    await today.click();
    await page.keyboard.press("ArrowRight");
    const selected = page.locator('.sb-month-days [aria-pressed="true"]');
    const date = await selected.getAttribute("data-date");
    expect(date).toMatch(/^\d{4}-\d\d-\d\d$/);
    // The dashboard's read has finished. The full calendar should use it on
    // its first render, without even a one-frame loading announcement.
    const checkLoading = await page.evaluateHandle(label => {
      let announced = false;
      const observer = new MutationObserver(() => {
        if (Array.from(document.querySelectorAll('[role="status"]')).some(el => el.textContent === label)) announced = true;
      });
      observer.observe(document.body, { childList: true, subtree: true });
      return () => { observer.disconnect(); return announced; };
    }, uz.deadlineCenter.loading);
    await page.locator(".sb-agenda-open").click();
    await expect(page.locator(".sb-dates-panel")).toBeVisible();
    await expect(selected).toHaveAttribute("data-date", date!);
    expect(await checkLoading.evaluate(check => check())).toBe(false);
    await checkLoading.dispose();
    expect(requests.filter(path => path === "/api/deadlines")).toHaveLength(1);
    await fits(page);
    await page.setViewportSize({width:320, height:740});
    await checkDayTargets(page.locator(".sb-dates-panel .sb-month-days"));
    await fits(page);
    await page.setViewportSize({width:390, height:844});
    const toolbar = page.locator(".sb-calendar-scopes");
    const refresh = toolbar.getByRole("button", { name: uz.deadlineCenter.refresh });
    await expect(refresh).toBeVisible();
    // A translated panel can report 43.9999847 for a 44px target in Chromium.
    // Round only the sub-thousandth noise, keeping the 44px minimum on both axes.
    const box = await refresh.boundingBox();
    for (const side of [box!.width, box!.height]) {
      expect(Number(side.toFixed(3))).toBeGreaterThanOrEqual(44);
    }
    requests.length = 0;
    await page.locator(".sb-agenda-add").click();
    const form = page.getByRole("dialog");
    await expect(form.locator('input[type="date"]')).toHaveValue(date!);
    await form.getByRole("textbox", {name:uz.taskRoadmap.taskTitle, exact:true}).fill(title);
    await form.getByRole("button", {name:uz.taskRoadmap.saveTask}).click();
    await expect(form).toBeHidden();
    const entry = page.locator(".sb-agenda-event").filter({hasText:title});
    await entry.click();
    await page.getByRole("button",{name:uz.deadlineCenter.taskComplete}).click();
    await expect(entry).toContainText(uz.deadlineCenter.groups.done);
    await expect(entry).toBeFocused();
    await expect(entry).toBeInViewport();
    expect(requests.filter(url => url.startsWith("/api/saved-"))).toEqual([]);
    const saved = await db.query("select due_date, is_completed from application_tasks where title=$1",[title]);
    expect(saved.rows).toEqual([{due_date:date,is_completed:true}]);
    await page.setViewportSize({width:1280,height:850});
    const language = page.locator(".sb-home-language select");
    for (const [locale, copy] of [["ru",ru],["en",en]] as const) {
      await language.selectOption(locale);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator(".sb-dates-heading")).toContainText(copy.deadlineCenter.monthCalendar);
      await expect(page.locator(".sb-month-nav")).toContainText(copy.deadlineCenter.today);
    }
    await page.route("**/api/deadlines?*", route => route.request().url().includes("view=personal")
      ? route.continue() : route.fulfill({status:503,json:{error:"temporary"}}));
    await toolbar.getByRole("button",{name:en.deadlineCenter.scope.catalogue}).click();
    await expect(toolbar.getByRole("button",{name:en.deadlineCenter.scope.catalogue})).toHaveAttribute("aria-pressed","true");
    await expect(page.getByText(en.deadlineCenter.loadFailed).first()).toBeVisible();
    await toolbar.getByRole("button",{name:en.deadlineCenter.scope.mine}).click();
    await page.unroute("**/api/deadlines?*");
    await expect(page.locator("[data-deadline-list]")).toBeVisible();
    await page.getByRole("button",{name:en.deadlineCenter.backwardsPlan}).click();
    await expect(page.getByRole("button",{name:en.deadlineCenter.backwardsPlan})).toHaveAttribute("aria-expanded","true");
    await expect(page.getByText("timeline.title",{exact:true})).toHaveCount(0);
  } finally {
    await db.query("delete from application_tasks where title=$1",[title]);
    await db.end();
  }
});

test("the monthly overview uses the visible dates, jumps to its busiest day and stays in sync across months", async ({ page }) => {
  await signIn(page, "uz");
  await page.setViewportSize({width:1366,height:880});
  const first = await page.evaluate(() => {
    const now = new Date();
    return Date.UTC(now.getFullYear(), now.getMonth(), 1);
  });
  const day = (index: number) => new Date(first + (index - 1) * 86400000).toISOString().slice(0,10);
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth()+1);
  const nextDay = next.toISOString().slice(0,10);
  const dates = [day(4),day(14),day(14),day(22),nextDay,null];
  const items = dates.map((date,i) => ({
    id: "plan-"+i, date, type:"milestone", saved:true, title:"Event "+i,
    status:i===2?"COMPLETED":"PENDING", daysRemaining:null, subtitle:"", source:null,
  }));
  let requests=0;
  await page.route("**/api/deadlines?*", route => {
    requests++;
    return route.fulfill({ json: {items} });
  });
  await page.goto("/#tasks/deadlines");
  const overview=page.locator(".sb-month-overview");
  const summary=overview.locator(".sb-month-ring strong");
  await expect(summary).toHaveText("4");
  const month=page.locator(".sb-dates-panel");
  const agenda=page.locator(".sb-agenda");
  const list=page.locator("[data-deadline-list]");
  expect((await month.boundingBox())!.y).toBeLessThan((await list.boundingBox())!.y);
  expect((await overview.boundingBox())!.x).toBeGreaterThan((await agenda.boundingBox())!.x);
  const completed = overview.locator('button[data-status="done"]');
  await expect(completed.locator("b")).toHaveText("1");
  await completed.click();
  await expect(completed).toHaveAttribute("aria-pressed","true");
  await expect(agenda.locator(".sb-agenda-event strong")).toHaveText(["Event 2"]);
  await expect(month.locator(".sb-month-days [data-match]")).toHaveAttribute("data-date",day(14));
  await overview.locator(".sb-peak-day").click();
  await expect(completed).toHaveAttribute("aria-pressed","false");
  await expect(month.locator('[aria-pressed="true"][data-date]')).toHaveAttribute("data-date",day(14));
  await expect(agenda.locator(".sb-agenda-event strong")).toHaveText(["Event 1","Event 2"]);
  await expect(agenda.locator("h3")).toBeFocused();
  const nextMonth=month.getByRole("button",{name:uz.deadlineCenter.calendarNext,exact:true});
  await nextMonth.click();
  await expect(summary).toHaveText("1");
  await expect(agenda.locator(".sb-agenda-event strong")).toHaveText(["Event 4"]);
  await nextMonth.click();
  await expect(summary).toHaveText("0");
  await expect(overview.locator(".sb-peak-day")).toHaveCount(0);
  await expect(overview).toContainText(uz.deadlineCenter.monthEmpty);
  await page.setViewportSize({width:320,height:740});
  await fits(page);
  expect(requests).toBe(1);
});

test("dock tracks the mouse without moving targets, opens from its trigger and respects both motion settings", async ({page}) => {
  await signIn(page);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:1366, height:850});
  await page.goto("/#tasks/deadlines");
  await expect(page.locator(".sb-month-overview")).toBeVisible();
  const dock=page.getByTestId("grouped-dock");
  const plan=dock.locator('[aria-controls="dock-panel-plan"]');
  const explore=dock.locator('[aria-controls="dock-panel-explore"]');
  const panel=page.locator("#dock-panel-plan .sb-dock-popover");
  const placement=() => dock.locator(".sb-dock-trigger").evaluateAll(els => els.map(el => {
    const {x,y,width,height} = el.getBoundingClientRect();
    return [x,y,width,height].map(Math.round);
  }));
  const intensity=(el: Locator) => el.evaluate(button => Number(button.style.getPropertyValue("--sb-proximity")));
  await page.evaluate(() => document.fonts.ready);
  const before=await placement();
  await plan.hover();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("animation-name","sb-dock-open");
  const links = panel.locator(".sb-dock-links [data-sb-destination]");
  const delays = await links.evaluateAll(items => items.slice(0, 4).map(item =>
    Math.round(parseFloat(getComputedStyle(item).animationDelay) * 1000)));
  expect(delays).toEqual([0, 25, 50, 75]);
  await expect.poll(() => intensity(plan)).toBeGreaterThan(.9);
  expect(await intensity(explore)).toBeGreaterThan(0);
  expect(await intensity(explore)).toBeLessThan(await intensity(plan));
  expect(await placement()).toEqual(before);
  await explore.hover();
  await expect(page.locator("#dock-panel-explore")).toBeVisible();
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");
  await page.emulateMedia({reducedMotion:"reduce"});
  await plan.hover();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("animation-name","none");
  await expect(links.last()).toHaveCSS("animation-name","none");
  await expect(plan.locator("svg")).toHaveCSS("transform","none");
  await page.keyboard.press("Escape");
  await page.mouse.move(10,10);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(() => document.documentElement.toggleAttribute("data-sb-still",true));
  await plan.focus();
  await plan.press("ArrowDown");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("animation-name","none");
  await expect(links.last()).toHaveCSS("animation-name","none");
  await expect(plan.locator("svg")).toHaveCSS("transform","none");
  await page.keyboard.press("Escape");
  await expect(plan).toBeFocused();
});

test("task shortcuts and week chart stay in sync after a failed save", async ({page}) => {
  await signIn(page);
  const db = await fixtureDB();
  const title = "Week test " + randomUUID();
  try {
    await page.setViewportSize({width:320,height:740});
    await page.goto("/#tasks/tasks");
    await page.getByRole("button",{name:en.taskRoadmap.addTask,exact:true}).click();
    const field = page.locator("#task-roadmap-title");
    await expect(field).toBeFocused();
    await field.fill(title);
    await page.getByRole("button",{name:en.deadlineCenter.tomorrow,exact:true}).click();
    const day = await page.locator("#task-roadmap-due-date").inputValue();
    let saves = 0;
    await page.route("**/api/tasks", route => {
      if (route.request().method() === "POST" && ++saves === 1) return route.fulfill({status:503,json:{error:"temporary"}});
      return route.continue();
    });
    const save = page.getByRole("button",{name:en.taskRoadmap.saveTask});
    await save.click();
    await expect(page.getByRole("alert").filter({hasText:en.taskRoadmap.saveFailed})).toBeVisible();
    await expect(field).toHaveValue(title);
    await save.click();
    await expect(field).toHaveCount(0);
    const chart = page.getByRole("group",{name:en.taskRoadmap.thisWeek});
    await checkDayTargets(chart);
    await chart.locator("button").nth(1).click();
    await expect(page.getByText(title,{exact:true}).last()).toBeVisible();
    await fits(page);
    expect((await db.query("select due_date from application_tasks where title=$1",[title])).rows).toEqual([{due_date:day}]);
  } finally {
    await db.query("delete from application_tasks where title=$1",[title]);
    await db.end();
  }
});

test("speaking shows the actual opening prompt and reply lengths with reduced motion on a small phone", async ({page}) => {
  await signIn(page);
  await page.setViewportSize({width:320,height:740});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.route("**/api/visa/tts", route => route.fulfill({status:204}));
  await page.route("**/api/visa/chat", route => route.fulfill({json:{reply:"Tell me more.",aiUsed:false}}));
  await page.goto("/#visa/speaking");
  await expect(page.locator(".sb-practice-countries button")).toHaveCount(8);
  await expect(page.locator(".sb-practice-intro")).toHaveCSS("animation-name","none");
  await page.locator('[data-practice-group="ielts"]').click();
  await page.locator('[data-mode="part2"]').click();
  const prompt = await page.locator(".sb-prompt-preview p").innerText();
  expect(prompt.length).toBeGreaterThan(20);
  await page.locator(".sb-practice-start").click();
  const room = page.locator("dialog[data-speaking-room][open]");
  await expect(room.getByRole("log")).toContainText(prompt);
  await room.getByRole("textbox",{name:"Answer",exact:true}).fill("I learned to cook");
  await page.keyboard.press("Control+Enter");
  await expect(room.getByRole("log")).toContainText("Tell me more.");
  await expect(room.locator(".sb-answer-history")).toContainText("4");
  await fits(page);
  await page.keyboard.press("Escape");
  await expect(room).toHaveCount(0);
  await page.locator(".sb-practice-docs").click();
  await expect(page.locator("#hub-tab-visa")).toBeVisible();
});

async function openLiveSpeaking(page: Page, providerAvailable = false) {
  await signIn(page);
  const calls = { tokens: 0, setup: 0, closed: 0 };
  // Exercise the real browser SDK without contacting a provider.
  await page.routeWebSocket(/^wss:/, socket => {
    socket.onClose(() => { calls.closed++; });
    socket.onMessage(message => {
      if (JSON.parse(String(message)).setup) {
        calls.setup++;
        socket.send(JSON.stringify({ setupComplete: {} }));
      }
    });
  });
  await page.route("**/api/visa/live-token", route => {
    calls.tokens++;
    if (!providerAvailable) return route.fulfill({ status: 503, json: { error: "Unavailable" } });
    return route.fulfill({ json: {
      token: "auth_tokens/test-only", model: "gemini-live-test", apiVersion: "v1beta",
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    } });
  });
  await page.route("**/api/visa/tts", route => route.fulfill({ status: 204 }));
  await page.addInitScript(() => {
    for (const property of ["SpeechRecognition", "webkitSpeechRecognition", "speechSynthesis"]) {
      Object.defineProperty(window, property, { value: undefined, configurable: true });
    }
  });
  await page.goto("/#visa/speaking");
  // A silent, synthetic track. The test never requests hardware permission.
  const mic = await page.evaluateHandle(() => {
    const audio = new AudioContext();
    const source = audio.createMediaStreamDestination();
    const stream = source.stream;
    let started = false;
    let allow!: () => void;
    const gate = new Promise<void>(resolve => { allow = resolve; });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => { started = true; await gate; return stream; },
    });
    return {
      started: () => started, allow, state: () => stream.getAudioTracks()[0].readyState,
      dispose: () => { source.stream.getTracks().forEach(track => track.stop()); return audio.close(); },
    };
  });
  await page.getByRole("button", { name: /United States/ }).first().click();
  await page.getByRole("button", { name: en.visa.voiceTones.Puck, exact: true }).click();
  const start = page.getByRole("button", { name: en.visa.start, exact: true });
  await start.click();
  await page.getByRole("button", { name: "John", exact: true }).click();
  await expect.poll(() => mic.evaluate(m => m.started())).toBe(true);
  return {
    calls, start,
    allow: () => mic.evaluate(m => m.allow()),
    state: () => mic.evaluate(m => m.state()),
    leave: () => page.getByRole("button", { name: en.visa.changeSetup, exact: true }).click(),
    dispose: async () => { await mic.evaluate(m => m.dispose()); await mic.dispose(); },
  };
}

test("leaving Speaking releases a delayed microphone and never starts a cancelled live session", async ({ page }) => {
  const room = await openLiveSpeaking(page);
  try {
    await room.leave();
    await expect(room.start).toBeVisible();
    await room.allow();
    await expect.poll(room.state).toBe("ended");
    expect(room.calls.tokens).toBe(0);
    await expect(room.start).toBeFocused();
  } finally {
    await room.dispose();
  }
});

test("live Speaking sends one setup, then releases the microphone and connection on exit", async ({ page }) => {
  const room = await openLiveSpeaking(page, true);
  try {
    await room.allow();
    await expect.poll(() => room.calls.setup).toBe(1);
    await expect(page.getByText(en.visa.connected, { exact: true }).first()).toBeVisible();
    await expect.poll(room.state).toBe("live");
    await room.leave();
    await expect.poll(room.state).toBe("ended");
    await expect.poll(() => room.calls.closed).toBe(1);
    expect(room.calls.tokens).toBe(1);
    await expect(room.start).toBeFocused();
  } finally {
    await room.dispose();
  }
});

test("Speaking keeps typed replies available if live voice cannot connect", async ({ page }) => {
  const room = await openLiveSpeaking(page);
  try {
    await room.allow();
    await expect(page.getByText(en.visa.liveFallback, { exact: true })).toBeVisible();
    await expect.poll(room.state).toBe("ended");
    expect(room.calls).toEqual({ tokens: 1, setup: 0, closed: 0 });
    const typed = page.getByPlaceholder(en.visa.typePlaceholder).first();
    await typed.fill("I study computing");
    await expect(typed).toHaveValue("I study computing");
    await room.leave();
    await expect(room.start).toBeFocused();
  } finally {
    await room.dispose();
  }
});

test("simultaneous roadmap requests add one set of tasks for a saved university", async ({page}) => {
  await signIn(page);
  const db = await fixtureDB();
  const label = randomUUID();
  const generate = async () => {
    const res = await page.request.post("/api/roadmap/generate",{data:{profileId:f.studentId}});
    expect(res.ok()).toBe(true);
    return (await res.json()).generated as number;
  };
  try {
    await generate();
    const {rows:[uni]} = await db.query(
      "insert into universities(name,country,description,website_url) values ($1,'Canada','Test','https://example.org') returning id",[label]);
    await db.query("insert into saved_universities(profile_id,university_id) values ($1,$2)",[f.studentId,uni.id]);
    const counts = await Promise.all([generate(),generate()]);
    expect(counts.sort()).toEqual([0,3]);
    expect(await generate()).toBe(0);
    const tasks = await db.query("select title, due_date from application_tasks where profile_id=$1 and university_id=$2",[f.studentId,uni.id]);
    expect(tasks.rows).toHaveLength(3);
    expect(new Set(tasks.rows.map(t => t.title)).size).toBe(3);
    for (const task of tasks.rows) expect(task.due_date).toBeTruthy();
    const response = await page.request.get(`/api/deadlines?profileId=${f.studentId}&view=personal&locale=uz`);
    const calendar = (await response.json()).items as DeadlineItem[];
    expect(calendar.find(item => item.id === `uni-${uni.id}`)).toMatchObject({
      date: null, daysRemaining: null, status: "NO DEADLINE ON FILE",
    });
    expect(calendar.filter(item => item.type === "milestone" && item.title.includes(label)).map(item => item.title))
      .toContain(`${label} uchun maqsad xatini tayyorlash`);
  } finally {
    await db.query("delete from application_tasks where profile_id=$1 and university_id in (select id from universities where name=$2)",[f.studentId,label]);
    await db.query("delete from universities where name=$1",[label]);
    await db.end();
  }
});

test("an offer saved in the application workspace refreshes the calendar immediately", async ({page}) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/roadmap/generate", route => route.fulfill({ json: { ok: true, generated: 0 } }));
  const db = await fixtureDB();
  const name = "Offer calendar " + randomUUID();
  const reads: string[] = [];
  page.on("request", req => { if (req.url().includes("/api/deadlines?")) reads.push(req.url()); });
  try {
    await db.query("insert into applications(profile_id,university_name,status) values ($1,$2,'submitted')", [f.studentId,name]);
    // Real time spent in the form must not let a 15-second cache timeout
    // accidentally make the test pass on a slow runner.
    await page.clock.setFixedTime(new Date());
    await page.goto("/#tasks/deadlines");
    await expect(page.locator(".sb-dates-panel")).toBeVisible();
    expect(reads).toHaveLength(1);
    await page.evaluate(() => { location.hash = "#applications"; });
    await page.getByRole("searchbox", { name: en.applications.trackerSearch }).fill(name);
    const row = page.locator("li").filter({ has: page.getByRole("heading", { name, exact: true }) });
    await row.getByRole("button", { name: en.applications.openWorkspace }).click();
    await page.getByRole("combobox", { name: en.journey.awTabsAria }).selectOption("decision");
    await page.getByRole("combobox", { name: en.journey.opStatus, exact: true }).selectOption("accepted");
    await page.getByLabel(en.journey.opRespondBy).fill("2099-05-01");
    await page.getByLabel(en.journey.opDepositDue).fill("2099-05-18");
    await page.getByRole("button", { name: en.journey.opSaveOffer }).click();
    await expect(page.getByText(en.journey.awOfferSaved, { exact: true })).toBeVisible();
    await page.evaluate(() => { location.hash = "#tasks/deadlines"; });
    await expect(page.locator(".sb-dates-panel")).toBeVisible();
    expect(reads).toHaveLength(2);
    for (const kind of ["offer","deposit"]) {
      await page.getByRole("combobox", { name: en.deadlineCenter.kindLabel }).selectOption(kind);
      await expect(page.locator("[data-deadline-list]")).toContainText(name);
    }
  } finally {
    await db.query("delete from applications where profile_id=$1 and university_name=$2", [f.studentId,name]);
    await db.end();
  }
});

test("personal dates follow owned records and skip duplicate, rejected and withdrawn dates", async ({page}) => {
  await signIn(page);
  const db = await fixtureDB();
  const title = randomUUID();
  const day = new Date(Date.now()+14*86400000).toISOString().slice(0,10);
  const student = f.studentId;
  const query = async () => {
    const result = await page.request.get(`/api/deadlines?profileId=${student}&view=personal`);
    expect(result.status()).toBe(200);
    expect(result.headers()["cache-control"]).toContain("no-store");
    return (await result.json()).items as DeadlineItem[];
  };
  try {
    const { rows: [app] } = await db.query(
      "insert into applications(profile_id,university_name,deadline) values($1,$2,$3) returning id",[student,title,day]);
    await db.query("insert into user_documents(profile_id,doc_type,title,expires_at,status) values ($1,'passport',$3,$4,'uploaded'),($2,'passport',$3,$4,'uploaded'),($1,'other',$3,$4,'rejected')",[student,f.otherProfileId,title,day]);
    await db.query("insert into admission_offers(profile_id,application_id,response_deadline,deposit_due_date) values($1,$2,$3,$3)",[student,app.id,day]);
    await db.query("insert into recommendation_requests(profile_id,application_id,recommender_name,due_date) values($1,$2,'private contact',$3)",[student,app.id,day]);
    await db.query("insert into application_requirements(profile_id,application_id,title,section,item_key,due_date,verification_status) values($1,$2,$3,'documents','verified',$4,'verified'),($1,$2,$3,'documents','estimate',$4,'unverified')",[student,app.id,title,day]);
    await db.query("insert into journey_deadlines(profile_id,title,kind,due_date) values($1,$2,'departure',$3)",[student,title,day]);
    await db.query("insert into test_bookings(profile_id,test_type,test_date,location) values($1,'toefl',$2,$3)",[student,day,title]);
    const { rows: [plan] } = await db.query("insert into test_plans(profile_id,test_type,next_test_date,notes) values($1,'toefl',$2,$3) returning id",[student,day,title]);
    const items = await query();
    expect(items.some(item => item.recommended)).toBe(false);
    expect(items.filter(item => item.title === title).map(item => item.type).sort()).toEqual(["application","departure","deposit","document","offer","recommendation","requirement"]);
    expect(items.some(item => item.testLocation === title)).toBe(true);
    expect(items.some(item => item.id.startsWith(`test-plan-${plan.id}-`))).toBe(false);
    expect(JSON.stringify(items)).not.toContain("private contact");
    await db.query("update applications set status='accepted' where id=$1",[app.id]);
    await page.goto("/#tasks/deadlines");
    const groups = page.getByRole("group",{name:en.deadlineCenter.groupLabel});
    await groups.getByRole("button",{name:new RegExp(en.deadlineCenter.groups.done)}).click();
    await expect(page.locator('[data-deadline-kind="application"]').filter({hasText:title})).toContainText(en.deadlineCenter.statuses.accepted);
    await db.query("update applications set status='rejected' where id=$1",[app.id]);
    expect((await query()).filter(item => item.title === title).map(item => item.type).sort()).toEqual(["application","departure","document"]);
    await db.query("update applications set status='withdrawn' where id=$1",[app.id]);
    await db.query("update user_documents set expires_at=null where title=$1",[title]);
    await db.query("update journey_deadlines set due_date=due_date+1 where title=$1",[title]);
    const changed = (await query()).filter(item => item.title === title);
    expect(changed).toHaveLength(1);
    expect(changed[0].date).not.toBe(day);
    const foreign = await page.request.get(`/api/deadlines?profileId=${f.otherProfileId}&view=personal`);
    expect([401,403,404]).toContain(foreign.status());
    expect((await page.request.post("/api/tasks",{data:{profileId:student,title,dueDate:"2027-02-29"}})).status()).toBe(400);
  } finally {
    await db.query("delete from applications where university_name=$1", [title]);
    await db.query("delete from user_documents where title=$1", [title]);
    await db.query("delete from journey_deadlines where title=$1", [title]);
    await db.query("delete from test_bookings where location=$1", [title]);
    await db.query("delete from test_plans where notes=$1", [title]);
    await db.end();
  }
});
