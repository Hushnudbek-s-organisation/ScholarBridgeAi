import { expect, test } from "@playwright/test";
import en from "../src/i18n/messages/en.json";

const enabled = process.env.E2E_GOOGLE_BUTTON === "1";

// Run with E2E_GOOGLE_BUTTON=1 to exercise the optional live-config UI.
// The fake provider is confined to this browser. Server verification of
// signed credentials is exercised separately in test-verified-signup.ts.
test("Google stays off the landing page and requires a configured web client", async ({ page }) => {
  const provider = "https://accounts.google.com/gsi/client";
  const button = "Test identity provider";
  let scripts = 0;
  let starts = 0;
  let reply: "invalid" | "signup" | "link" = "invalid";
  const identity = { name: "Example Student", email: "student@example.test", proof: "a".repeat(43) };
  await page.route(provider, async route => {
    ++scripts;
    await route.fulfill({ contentType: "text/javascript", body: `
      window.google = {accounts:{id:{
        initialize({nonce, callback, client_id}) {
          if (!nonce || nonce.length !== 43 || !client_id.endsWith(".apps.googleusercontent.com")) throw Error();
          this.verify = callback;
        },
        renderButton(where) {
          const btn = document.createElement("button");
          btn.textContent = "${button}";
          btn.onclick = () => this.verify({credential:"local-only-invalid"});
          where.appendChild(btn);
        }
      }}};
    ` });
  });
  await page.route("**/api/auth/google", async route => {
    const data = route.request().postDataJSON();
    if (data.action === "begin") starts++;
    if (data.action === "verify" && reply !== "invalid") {
      return route.fulfill({ json: { kind: reply, ...identity } });
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 360, height: 780 });
  const main = await page.goto("/");
  const headers = main!.headers();
  const csp = headers["content-security-policy"] ?? headers["content-security-policy-report-only"];
  expect(csp.includes(provider)).toBe(enabled);
  expect(headers["cross-origin-opener-policy"]).toBe(enabled ? "same-origin-allow-popups" : "same-origin");
  await page.locator("[data-flight-menu]").click();
  const signIn = page.getByRole("button", { name: en.landing.signIn, exact: true }).first();
  await expect(signIn).toBeVisible();
  expect(scripts + starts).toBe(0);
  await signIn.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator('input[type="email"]')).toBeVisible();
  if (!enabled) {
    await expect(dialog.locator("[data-google-access]")).toHaveCount(0);
    expect(scripts + starts).toBe(0);
    return;
  }

  const choose = page.getByRole("button", { name: button });
  await choose.click();
  await expect(dialog.getByText(en.picker.googleUnverified)).toBeVisible();
  expect(starts).toBe(1);
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
  await dialog.getByRole("button", { name: en.picker.googleRetry }).click();
  reply = "link";
  await choose.click();
  await expect(dialog.getByText(en.picker.googleLinkTitle)).toBeVisible();
  await dialog.locator("#google-link-password").fill("Temporary local test only");
  await dialog.getByRole("button", { name: en.picker.googleLink, exact: true }).click();
  await expect(dialog.getByText(en.picker.googlePasswordError)).toBeVisible();
  await dialog.getByRole("button", { name: en.picker.googleSwitch }).click();
  reply = "signup";
  await choose.click();
  await expect(dialog).toHaveCount(0);
  for (let i = 0; i < 2; ++i) {
    await page.getByRole("button", { name: en.onboarding.continue, exact: true }).click();
  }
  await expect(page.locator("#ob-name")).toHaveValue(identity.name);
  await expect(page.getByText(identity.email, { exact: true })).toBeVisible();
  await expect(page.locator("#ob-password")).toHaveCount(0);
  await expect(page.getByRole("button", { name: en.onboarding.finish, exact: true })).toBeEnabled();
  expect(scripts).toBe(1);
  expect(starts).toBe(3);
  expect((await page.request.get("/api/auth/session")).status()).toBe(401);
  await page.getByRole("button", { name: en.onboarding.googleChange }).click();
  await expect(page.locator("#ob-email")).toHaveValue("");
  await expect(page.locator("#ob-password")).toBeVisible();
  await expect(choose).toBeVisible();
  await choose.click();
  await expect(page.getByText(en.onboarding.googleVerified)).toBeVisible();
  await expect(page.locator("#signup-email-code")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
