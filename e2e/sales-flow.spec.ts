import { expect, test } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// The V1 sales flow end to end on the test project: draft in mm → confirm sending → record
// acceptance → cheque advance (pending, not paid) → confirm collection (paid).
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 120_000 });

test("quote to collected advance", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "one viewport is enough for the data flow");

  await page.goto("/quotes/new");
  await settled(page);

  await page.locator("#quote-form-client").click();
  await page.getByRole("option", { name: "Clinique Ennour" }).click();
  await page.locator("#quote-form-nom-du-projet").fill(`E2E flux ${Date.now()}`);

  await page.locator("#line-0-dim-width").fill("1200");
  await page.locator("#line-0-dim-height").fill("1500");
  await expect(page.getByText("= 1,800 m²")).toBeVisible();
  await page.getByLabel(/Prix unitaire/).fill("300");
  await page.locator("#quote-totals-card-tva").fill("19");
  await page.locator("#quote-form-customer-notes").fill("Délai 3 semaines après acompte");

  await page.getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}/);
  await settled(page);
  // 1.8 m² × 300 = 540.000 HT, TVA 19 % = 102.600, TTC 642.600
  await expect(page.getByText(/642[,.]600/).first()).toBeVisible();

  // Send: explicit confirmation freezes the revision.
  await page.getByTestId("primary-action").click();
  await page.getByRole("button", { name: "E-mail" }).click();
  await page.getByRole("button", { name: "Oui, devis envoyé" }).click();
  await expect(page.getByText("Devis envoyé", { exact: false }).first()).toBeVisible();

  // Accept: who, how, when.
  await page.getByTestId("primary-action").click();
  await page.getByLabel(/Accepté par/).fill("M. Ben Salah");
  await page.getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // Cheque advance: pending, so not paid yet.
  const url = new URL(page.url());
  await page.goto(`${url.pathname}?tab=finance`);
  await settled(page);
  await page.getByRole("button", { name: "Enregistrer un acompte" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Chèque" }).click();
  await sheet.locator("#payment-amount").fill("200");
  await sheet.locator("#payment-ref").fill("CHQ-0042");
  await sheet.locator("#payment-expected").fill("2026-12-15");
  await sheet.getByRole("button", { name: "Enregistrer" }).click();
  await expect(sheet).toHaveCount(0);

  const row = page.locator("li", { hasText: "N° CHQ-0042" });
  await expect(row.getByText("En attente")).toBeVisible();

  // Collect it.
  await row.getByRole("button", { name: "Encaissé" }).click();
  await page.getByRole("button", { name: "Confirmer l'encaissement" }).click();
  await expect(row.getByText("Encaissé", { exact: true })).toBeVisible();
});
