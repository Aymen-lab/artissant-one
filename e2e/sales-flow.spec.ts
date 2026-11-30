import { expect, test } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// The V1 sales flow end to end on the test project: draft in mm with a 30 % advance request →
// confirm sending → record acceptance with evidence → cheque advance (pending, not paid) → confirm
// collection (paid) → correct it with a replacement entry.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 150_000 });

// 1×1 transparent PNG used as acceptance evidence.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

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
  await page.getByRole("button", { name: "En %" }).click();
  await page.locator("#quote-form-advance-value").fill("30");
  // 30 % of 642.600 TTC
  await expect(page.getByText(/192[,.]780/).first()).toBeVisible();

  await page.getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}/);
  await settled(page);
  // 1.8 m² × 300 = 540.000 HT, TVA 19 % = 102.600, TTC 642.600
  await expect(page.getByText(/642[,.]600/).first()).toBeVisible();

  // Send: explicit confirmation freezes the revision.
  await page.getByTestId("primary-action").click();
  await page.getByRole("button", { name: "E-mail" }).click();
  await page.getByRole("button", { name: "Oui, devis envoyé" }).click();
  await expect(page.getByText("Versions envoyées")).toBeVisible();
  await expect(page.getByText("R1", { exact: true })).toBeVisible();

  // Accept with a photo as evidence.
  await page.getByTestId("primary-action").click();
  await page.getByLabel(/Accepté par/).fill("M. Ben Salah");
  await page
    .getByLabel(/Justificatif/)
    .setInputFiles({ name: "devis-signe.png", mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  const url = new URL(page.url());
  await page.goto(`${url.pathname}?tab=quote`);
  await settled(page);
  await expect(page.getByText(/Acceptée le .* par M\. Ben Salah/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Voir le justificatif" })).toBeVisible();

  // Finance: requested advance shown, then a cheque that stays pending until collected.
  await page.goto(`${url.pathname}?tab=finance`);
  await settled(page);
  await expect(page.getByText("Demandé", { exact: true }).first()).toBeVisible();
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

  await row.getByRole("button", { name: "Encaissé" }).click();
  await page.getByRole("button", { name: "Confirmer l'encaissement" }).click();
  await expect(row.getByText("Encaissé", { exact: true })).toBeVisible();

  // Wrong amount: correct it with a linked replacement in one step.
  await row.getByRole("button", { name: "Corriger" }).click();
  await page.locator("#payment-action-reason").fill("Erreur de saisie");
  await page.locator("#replacement-amount").fill("180");
  await page.getByRole("button", { name: "Espèces" }).click();
  await page.getByRole("button", { name: "Corriger", exact: true }).last().click();
  await expect(row.getByText("Corrigé")).toBeVisible();
  await expect(
    page.locator("li", { hasText: "180,000" }).getByText("Encaissé", { exact: true }),
  ).toBeVisible();
});
