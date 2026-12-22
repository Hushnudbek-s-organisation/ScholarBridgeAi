import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import en from "../src/i18n/messages/en.json";

const email = "onboarding-mail@example.test";
const password = "Disposable-Profile-Only-2026";

async function toIdentity(page: Page) {
  await page.goto("/?start=1");
  await page.getByRole("button", { name: en.onboarding.continue, exact: true }).click();
  await page.getByRole("button", { name: en.onboarding.continue, exact: true }).click();
  await expect(page.locator("#ob-name")).toBeVisible();
}

test("no email-only signup or cross-site code delivery", async ({ request, baseURL }) => {
  const body = { email, password, emailVerified: true, googleId: "untrusted", name: "Fixture" };
  for (const data of [body, { ...body, emailProof: "a".repeat(43) }, { ...body, googleProof: "b".repeat(43) }]) {
    const res = await request.post("/api/profiles", { data });
    expect(res.status()).toBe(403);
    expect(res.headers()["set-cookie"]).toBeUndefined();
  }
  for (const route of ["email-code", "google"]) {
    const crossSite = await request.post("/api/auth/" + route, {
      data: { action: "send", email, purpose: "signup" }, headers: { origin: "https://wrong.example.test" },
    });
    expect(crossSite.status()).toBe(403);
  }
  const change = await request.post("/api/auth/email-code", {
    data: { action: "send", email, purpose: "change" }, headers: { origin: baseURL! },
  });
  expect(change.status()).toBe(401);
});

test("a new account needs a delivered email code, then signs in again with its password", async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toIdentity(page);
  await page.locator("#ob-name").fill("Student Mail");
  await page.locator("#ob-email").fill(email);
  await page.locator("#ob-password").fill(password);
  const finish = page.locator(".sb-access-finish");
  await expect(finish).toBeDisabled();
  await expect(finish).toBeHidden();
  const sent = page.waitForResponse("**/api/auth/email-code");
  await page.locator("#signup-email-code").click();
  const response = await sent;
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  const delivery = await response.json();
  expect(delivery).toMatchObject({ status: "sent", expiresIn: 600, resendIn: 60 });
  expect(delivery.code).toBeUndefined();
  const message = readFileSync(process.env.E2E_MAIL_FILE!, "utf8");
  expect(message).toContain("To: " + email);
  expect(message).toContain("10 minutes");
  const code = message.match(/^\d{6}\r?$/m)![0].trim();
  const field = page.getByLabel(en.onboarding.codeLabel, { exact: true });
  await expect(field).toBeFocused();
  await expect(page.locator(".sb-code-slots > span")).toHaveCount(6);
  await expect(page.locator("#ob-email")).toBeHidden();
  await page.getByRole("button", { name: en.onboarding.editDetails }).click();
  await expect(page.locator("#ob-email")).toBeFocused();
  await expect(page.locator("#ob-email")).toHaveValue(email);
  await expect(page.locator("#ob-password")).toHaveValue(password);
  await expect(page.locator("#signup-email-code")).toBeDisabled();
  await field.fill(code === "012345" ? "654321" : "012345");
  await expect(page.getByText(en.onboarding.codeInvalid)).toBeVisible();
  await expect(finish).toBeDisabled();
  await field.fill(code);
  await expect(page.getByText(en.onboarding.emailVerified)).toBeVisible();
  await expect(finish).toHaveAccessibleName(en.onboarding.finish);
  await expect(finish).toBeVisible();
  await expect(finish).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const signup = page.waitForResponse("**/api/profiles");
  await finish.click();
  expect((await signup).status()).toBe(200);
  await expect(page.locator("#main-content")).toBeVisible({ timeout: 30000 });
  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session.profile.email).toBe(email);
  const changed = await page.request.put("/api/profiles/" + session.profile.id, {
    data: { email: "unchecked@example.test" },
  });
  expect(changed.status()).toBe(403);
  await page.request.post("/api/auth/sign-out");
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
  const login = await page.request.post("/api/auth/sign-in", { data: { email, password } });
  expect(login.status()).toBe(200);
  expect((await login.json()).session.profileId).toBe(session.profile.id);

  const replacement = "updated-student@example.test";
  const path = "/api/profiles/" + session.profile.id;
  const changeCode = (fields: object) => page.request.post("/api/auth/email-code", {
    headers: { origin: baseURL! }, data: { purpose: "change", email: replacement, locale: "uz", ...fields },
  });
  const sendChange = await changeCode({ action: "send" });
  expect(sendChange.status()).toBe(200);
  const mail = readFileSync(process.env.E2E_MAIL_FILE!, "utf8");
  expect(mail).toContain("To: " + replacement);
  expect(mail).toContain("10 daqiqa");
  const verifyChange = await changeCode({
    action: "verify", requestId: (await sendChange.json()).requestId, code: mail.match(/^\d{6}\r?$/m)![0].trim(),
  });
  expect(verifyChange.status()).toBe(200);
  const emailProof = (await verifyChange.json()).proof;
  const different = await page.request.put(path, { data: { email: "different@example.test", emailProof } });
  expect(different.status()).toBe(403);
  const updated = await page.request.put(path, { data: { email: replacement, emailProof } });
  expect(updated.status()).toBe(200);
  expect((await updated.json()).profile.email).toBe(replacement);
  await page.request.post("/api/auth/sign-out");
  const signIn = await page.request.post("/api/auth/sign-in", { data: { email: replacement, password } });
  expect((await signIn.json()).session.profileId).toBe(session.profile.id);
});
