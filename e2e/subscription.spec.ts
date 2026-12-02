import { createHmac } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { DEMO_PASSWORD } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// Subscriptions and platform administration (decision D15), against the synthetic QA workshops of
// supabase/qa/subscription-fixtures.sql. Reset them before each run:
//   cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/qa-subscription-fixtures.mjs
//   npx playwright test e2e/subscription.spec.ts --project=desktop-1440
// The flow changes state (a payment is declared, then confirmed), so the steps run in order.

const SHOTS = "e2e/.results/subscription-shots";
const USERS = {
  admin: "platform.admin@demo.artissant.test",
  essai: "owner.essai@demo.artissant.test",
  rappel: "owner.rappel@demo.artissant.test",
  expire: "owner.expire@demo.artissant.test",
  atlas: "owner.atlas@demo.artissant.test",
};

test.describe.configure({ mode: "serial" });
test.skip(
  ({ isMobile }) => isMobile,
  "stateful flow: desktop project only (mobile layout is captured below)",
);

async function login(page: Page, email: string, path = "/login") {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.locator('input[type="email"]').first().fill(email);
    await page.locator('input[type="password"]').first().fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
  }).toPass({ timeout: 45_000 });
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s), as produced by authenticator apps. */
function totp(secret: string, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secret.replace(/=+$/, "").toUpperCase())
    bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
}

test("onboarding gives a new workshop the configured trial", async ({ page }) => {
  await login(page, USERS.essai);
  await page.getByLabel(/nom de l'entreprise/i).fill("Atelier Essai (démo)");
  await page.getByRole("button", { name: /créer/i }).click();
  await settled(page);
  await page.goto("/settings/subscription");
  await settled(page);
  await expect(page.getByText("Essai", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/60 jours restants|59 jours restants/)).toBeVisible();
});

test("a trial ending soon shows one unobtrusive notice on Home", async ({ page }) => {
  await login(page, USERS.rappel);
  await settled(page);
  await expect(page.getByText("Votre période d'essai se termine dans 7 jours.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/workshop-home-trial-notice.png` });
  await page.goto("/customers");
  await settled(page);
  await expect(page.getByText(/se termine dans 7 jours/)).toHaveCount(0);
});

test("an expired workshop reads its data, cannot create, and declares a payment", async ({
  page,
}) => {
  await login(page, USERS.expire);
  await settled(page);
  await expect(page.getByText(/n'est plus actif/)).toBeVisible();
  await page.goto("/customers");
  await settled(page);
  await expect(page.getByText("Résidence Les Pins")).toBeVisible();
  await expect(page.getByRole("button", { name: /nouveau client/i })).toHaveCount(0);
  await page.goto("/quotes");
  await settled(page);
  await expect(page.getByText("Fenêtres façade nord").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /nouveau devis/i })).toHaveCount(0);

  await page.goto("/settings");
  await settled(page);
  await expect(page.getByRole("link", { name: /nouveau devis/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^client$/i })).toHaveCount(0);
  await page.goto("/settings/subscription");
  await settled(page);
  await expect(page.getByText("Consultation seule")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/workshop-subscription-expired.png`, fullPage: true });
  await page.getByRole("button", { name: "Activer mon abonnement" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Mensuel" }).click();
  await drawer.getByLabel("Référence du paiement").fill("VIR-QA-0001");
  await page.screenshot({ path: `${SHOTS}/workshop-declare-payment.png` });
  await drawer.getByRole("button", { name: "Déclarer le paiement" }).click();
  await expect(page.getByText("Paiement déclaré, en attente de confirmation")).toBeVisible();
  await expect(page.getByText("En attente de confirmation").first()).toBeVisible();
});

test("a workshop owner is refused by the platform portal", async ({ page }) => {
  await login(page, USERS.atlas);
  await page.goto("/platform");
  await expect(page.getByRole("heading", { name: "Accès réservé" })).toBeVisible();
});

test("the operator enrols MFA, confirms the payment and extends a trial", async ({ page }) => {
  await login(page, USERS.admin, "/login?redirect=/platform");
  await expect(page).toHaveURL(/\/platform/);
  await expect(page.getByRole("heading", { name: /vérification en deux étapes/i })).toBeVisible();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();
  await page.getByLabel("Code à 6 chiffres").fill(totp(secret));
  await page.getByRole("button", { name: "Vérifier" }).click();

  await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
  await expect(page.getByText("Revenu mensuel récurrent (MRR)")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/platform-dashboard.png`, fullPage: true });

  await page.getByRole("link", { name: "Ateliers" }).first().click();
  await expect(page.getByText("Atelier Expiré (démo)")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/platform-workshops.png`, fullPage: true });

  await page.getByRole("link", { name: "Paiements" }).first().click();
  const row = page.getByRole("row", { name: /Atelier Expiré/ });
  await expect(row).toContainText("En attente de confirmation");
  await row.getByRole("button", { name: /plus d'actions/i }).click();
  await page.getByRole("menuitem", { name: "Confirmer la réception" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByText("Modification enregistrée")).toBeVisible();

  await page.getByRole("link", { name: "Ateliers" }).first().click();
  await page.getByText("Atelier Rappel (démo)").click();
  await expect(page.getByRole("heading", { name: "Atelier Rappel (démo)" })).toBeVisible();
  await page.getByRole("button", { name: "Prolonger l'essai" }).click();
  const drawer = page.getByRole("dialog");
  const inThirty = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  await drawer.getByLabel("Nouvelle fin d'essai").fill(inThirty);
  await expect(drawer.getByRole("button", { name: "Confirmer" })).toBeDisabled();
  await drawer.getByLabel("Motif").fill("Démarrage retardé par le client (QA)");
  await drawer.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByText("Essai prolongé")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/platform-workshop-detail.png`, fullPage: true });

  await page.getByRole("link", { name: "Journal" }).first().click();
  await expect(page.getByText("Paiement confirmé").first()).toBeVisible();
});

test("after confirmation the workshop writes again", async ({ page }) => {
  await login(page, USERS.expire);
  await settled(page);
  await expect(page.getByText(/n'est plus actif/)).toHaveCount(0);
  await page.goto("/settings/subscription");
  await settled(page);
  await expect(page.getByText("Actif", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Confirmé", { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/workshop-subscription-active.png`, fullPage: true });
  await page.goto("/customers");
  await settled(page);
  await expect(page.getByRole("button", { name: /nouveau client/i }).first()).toBeVisible();
});

test("mobile layout of the subscription page and the platform portal", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await login(page, USERS.rappel);
  await page.goto("/settings/subscription");
  await settled(page);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await page.screenshot({ path: `${SHOTS}/mobile-workshop-subscription.png`, fullPage: true });
  await context.close();
});
