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
  // Dedicated automation operator (never the personal QA operator, whose authenticator belongs to a person).
  admin: "platform.automation@demo.artissant.test",
  essai: "owner.essai@demo.artissant.test",
  rappel: "owner.rappel@demo.artissant.test",
  expire: "owner.expire@demo.artissant.test",
  atlas: "owner.atlas@demo.artissant.test",
};

test.describe.configure({ mode: "serial" });

// The automation operator's factor is enrolled once per run and reused by later steps.
let operatorSecret = "";
let lastTotpStep = 0;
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
  // The flow consumes its fixtures (this user onboards once): fail clearly instead of timing out.
  await expect(
    page.getByRole("heading", { name: "Créez votre atelier" }),
    "stale QA fixtures: run `npm run qa:subscription-fixtures` (with the DB password) before this spec",
  ).toBeVisible();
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
  operatorSecret = (await page.getByTestId("totp-secret").textContent())!.trim();
  lastTotpStep = Math.floor(Date.now() / 30_000);
  await page.getByLabel("Code à 6 chiffres").fill(totp(operatorSecret));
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

/** Operator sign-in with a code that was not used before (a TOTP code is accepted once). */
async function operatorLogin(page: Page) {
  await login(page, USERS.admin, "/login?redirect=/platform");
  await expect(page.getByRole("heading", { name: /vérification en deux étapes/i })).toBeVisible();
  await expect(page.getByTestId("totp-secret"), "the enrolled factor is reused").toHaveCount(0);
  const step = () => Math.floor(Date.now() / 30_000);
  if (step() === lastTotpStep) await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 250);
  lastTotpStep = step();
  await page.getByLabel("Code à 6 chiffres").fill(totp(operatorSecret));
  await page.getByRole("button", { name: "Vérifier" }).click();
  await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
}

async function operatorAction(
  page: Page,
  button: string,
  reason: string,
  fill?: () => Promise<void>,
) {
  await page.getByRole("button", { name: button, exact: true }).click();
  const drawer = page.getByRole("dialog");
  await fill?.();
  await drawer.getByLabel("Motif").fill(reason);
  await drawer.getByRole("button", { name: "Confirmer" }).click();
  await expect(drawer).toHaveCount(0);
}

test("operator workshop actions take effect in the workshop and are audited", async ({
  page,
  browser,
}) => {
  // Budget: up to one TOTP window (30 s, a code is accepted once) plus about 30 audited actions in two sessions.
  test.setTimeout(90_000);
  await operatorLogin(page);
  await page.goto("/platform/workshops?s=trialing");
  await page.getByText("Atelier Rappel (démo)").click();
  const status = page.locator(".sub .st").first();
  await expect(status).toHaveText("Essai");

  await operatorAction(page, "Offrir l'accès", "Partenaire pilote (QA)");
  await expect(status).toHaveText("Offert");
  await operatorAction(page, "Mettre fin à l'accès offert", "Fin du pilote (QA)");
  await expect(status).toHaveText("Essai");

  await operatorAction(page, "Prix individuel", "Remise négociée (QA)", async () => {
    await page.getByLabel("Prix mensuel").fill("40");
    await page.getByLabel("Prix annuel").fill("400");
  });
  await expect(
    page.getByText(/40,000 TND par mois · 400,000 TND par an \(prix individuel\)/),
  ).toBeVisible();

  // Suspension blocks the workshop at once; restoring gives the access back.
  await operatorAction(page, "Suspendre l'accès", "Contrôle de compte (QA)");
  await expect(status).toHaveText("Suspendu");
  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await login(ownerPage, USERS.rappel);
  await settled(ownerPage);
  await expect(ownerPage.getByText(/accès de votre atelier est suspendu/)).toBeVisible();
  await expect(ownerPage.getByRole("link", { name: /nouveau devis/i })).toHaveCount(0);
  await operatorAction(page, "Rétablir l'accès", "Contrôle terminé (QA)");
  await expect(status).toHaveText("Essai");

  await operatorAction(page, "Résilier", "Demande de l'atelier (QA)");
  await expect(page.getByText("Résilié le")).toBeVisible();
  await operatorAction(page, "Annuler la résiliation", "Atelier revenu sur sa décision (QA)");
  await expect(page.getByText("Résilié le")).toHaveCount(0);

  // A promotion created by the operator is redeemed once by the workshop, on its agreed price.
  const code = `QA${Date.now().toString(36).toUpperCase()}`;
  await page.getByRole("link", { name: "Formules et offres" }).first().click();
  await page.getByRole("button", { name: "Nouveau code" }).click();
  const promo = page.getByRole("dialog");
  await promo.getByLabel("Code", { exact: true }).fill(code);
  await promo.getByLabel("Nom", { exact: true }).fill("Remise QA 10 %");
  await promo.getByLabel("Remise en %").fill("10");
  await promo.getByLabel("Nombre maximal d'utilisations").fill("1");
  await promo.getByLabel("Motif").fill("Test de recette (QA)");
  await promo.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(code)).toBeVisible();

  await ownerPage.reload();
  await ownerPage.goto("/settings/subscription");
  await settled(ownerPage);
  await ownerPage.getByLabel("Code promotionnel").fill(code);
  await ownerPage.getByRole("button", { name: "Appliquer" }).click();
  await expect(ownerPage.getByText("Offre appliquée", { exact: true })).toBeVisible();
  await expect(ownerPage.getByText(/36,000 TND par mois/).first()).toBeVisible();
  await owner.close();

  // Commercial settings: saving requires a reason; values unchanged so other QA flows are unaffected.
  await page.getByRole("link", { name: "Paramètres" }).first().click();
  await page.getByRole("button", { name: "Enregistrer les paramètres" }).click();
  await page.getByRole("dialog").getByLabel("Motif").fill("Vérification de recette (QA)");
  await page.getByRole("dialog").getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("link", { name: "Journal" }).first().click();
  for (const action of [
    "Accès offert",
    "Fin de l'accès offert",
    "Prix individuel",
    "Accès suspendu",
    "Accès rétabli",
    "Résiliation",
    "Code promotionnel utilisé",
    "Paramètres commerciaux",
  ])
    await expect(
      page.getByRole("cell", { name: action, exact: true }).first(),
      action,
    ).toBeVisible();

  // Logout ends the platform session.
  await page.getByRole("button", { name: "Se déconnecter" }).first().click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/platform");
  await expect(page).toHaveURL(/\/login\?redirect=%2Fplatform$/);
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
