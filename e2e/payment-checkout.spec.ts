import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import en from "../src/i18n/messages/en.json";

const fixture = JSON.parse(readFileSync(process.env.E2E_FIXTURE_FILE!, "utf8"));
const payments = en.payments;

test("checkout handles provider failure and opens the returned checkout URL", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.context().addCookies([{ name: "scholarbridge_locale", value: "en", url: process.env.E2E_BASE_URL! }]);
  const signIn = await page.request.post("/api/auth/sign-in", { data: {
    email: fixture.studentEmail,
    password: fixture.studentPassword,
  } });
  expect(signIn.status()).toBe(200);

  await page.addInitScript(() => {
    window.open = ((url?: string | URL) => {
      window.sessionStorage.setItem("e2e-checkout-url", String(url ?? ""));
      return null;
    }) as typeof window.open;
  });

  await page.route("**/api/payments**", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({ json: { payments: [], subscription: null, isPremium: false } });
  });
  await page.route("**/api/premium/status**", async (route) => {
    await route.fulfill({ json: {
      isPremium: false,
      plan: "free",
      packages: [
        { id: "monthly", label: "Monthly", labelUz: "Oylik", priceUzs: 59_000, days: 30, currency: "UZS" },
        { id: "season", label: "Application season", labelUz: "Ariza mavsumi", priceUzs: 149_000, days: 90, currency: "UZS" },
        { id: "yearly", label: "Yearly", labelUz: "Yillik", priceUzs: 499_000, days: 365, currency: "UZS" },
      ],
    } });
  });

  let attempts = 0;
  await page.route("**/api/payments/initiate", async (route) => {
    attempts++;
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ profileId: fixture.studentId, provider: "payme", package: "season" });
    if (attempts === 1) {
      await route.fulfill({ status: 503, json: { error: "Gateway temporarily unavailable" } });
      return;
    }
    await route.fulfill({ json: {
      payment: { id: 818, status: "pending" },
      checkoutUrl: "https://checkout.example.test/pay/818",
      amount: 149_000,
      currency: "UZS",
      purpose: "premium_season",
      package: "season",
      days: 90,
    } });
  });

  await page.goto("/#payments");
  await page.getByRole("button", { name: payments.upgrade, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: payments.checkout });
  await expect(dialog).toBeVisible();
  const paymeButton = dialog.getByRole("button", { name: /Payme/ });

  const failedResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/payments/initiate" && response.status() === 503,
  );
  await paymeButton.click();
  await failedResponse;
  await expect(dialog.getByText("Gateway temporarily unavailable")).toBeVisible();
  await expect(paymeButton).toBeEnabled();
  expect(await page.evaluate(() => sessionStorage.getItem("e2e-checkout-url"))).toBeNull();

  const successfulResponse = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/payments/initiate" && response.ok(),
  );
  await paymeButton.click();
  await successfulResponse;
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("e2e-checkout-url")))
    .toBe("https://checkout.example.test/pay/818");
  await expect(dialog).toBeHidden({ timeout: 8_000 });
  expect(attempts).toBe(2);
});
