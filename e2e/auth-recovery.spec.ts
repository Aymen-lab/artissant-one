import { expect, test, type Page } from "@playwright/test";

// Password recovery and sign-up policy, signed out. The recovery request is intercepted: no e-mail is sent
// (the default Supabase SMTP allows only a few messages per hour).
test.use({ storageState: { cookies: [], origins: [] } });

async function openLogin(page: Page) {
  await page.goto("/login");
  // The SSR form is visible before hydration; a click before then is silently dropped.
  await page.waitForLoadState("networkidle");
}

test("Google sign-in is hidden unless enabled", async ({ page }) => {
  await openLogin(page);
  await expect(page.getByRole("button", { name: "Se connecter" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
});

test("a password reset request gets the same answer for every address", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/auth/v1/recover**", async (route) => {
    requests.push(route.request().postDataJSON()?.email);
    // An unknown address must look exactly like a known one: answer with an error the UI must not reveal.
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ code: "email_address_not_authorized", msg: "not authorized" }),
    });
  });
  await openLogin(page);
  await expect(async () => {
    await page.getByRole("button", { name: "Mot de passe oublié ?" }).click();
    await expect(page.getByRole("heading", { name: "Mot de passe oublié" })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel("E-mail").fill("inconnu@recovery.fixture.artissant.test");
  await page.getByRole("button", { name: "Envoyer le lien" }).click();
  await expect(page.locator(".banner.info")).toContainText(
    "Si un compte existe avec cette adresse",
  );
  await expect(page.locator(".banner.fault")).toHaveCount(0);
  expect(requests).toEqual(["inconnu@recovery.fixture.artissant.test"]);
  await page.getByRole("button", { name: "Retour à la connexion" }).click();
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
});

test("sign-up refuses a password below the policy before calling the server", async ({ page }) => {
  let signups = 0;
  await page.route("**/auth/v1/signup**", (route) => {
    signups += 1;
    return route.abort();
  });
  await openLogin(page);
  await expect(async () => {
    await page.getByRole("tab", { name: "Créer un compte" }).click();
    await expect(page.getByText("10 caractères minimum")).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await page.getByLabel("E-mail").fill("nouveau@recovery.fixture.artissant.test");
  await page.getByLabel("Mot de passe").fill("motdepasseseul");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.locator(".banner.fault")).toContainText("au moins une lettre et un chiffre");
  expect(signups).toBe(0);
});

for (const [label, path] of [
  ["without a recovery code", "/reset-password"],
  ["with an expired link", "/reset-password?error=access_denied&error_code=otp_expired"],
  ["with a code from another browser", "/reset-password?code=00000000-0000-4000-8000-000000000000"],
] as const) {
  test(`the reset page refuses to change a password ${label}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Lien non valide" })).toBeVisible();
    await expect(page.getByLabel("Nouveau mot de passe")).toHaveCount(0);
    await page.getByRole("link", { name: "Demander un nouveau lien" }).click();
    await expect(page).toHaveURL(/\/login/);
  });
}
