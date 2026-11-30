import { expect, test, type Page } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// Phase 4 commercial lifecycle on the test project: accepted job -> full-scope amendment (discount),
// reviewed then accepted -> installation recorded -> final invoice draft -> issued with its FAC number.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 180_000 });

async function sendAndAccept(page: Page) {
  await page.getByTestId("primary-action").click();
  await page.getByRole("button", { name: "E-mail" }).click();
  await page.getByRole("button", { name: "Oui, devis envoyé" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.getByTestId("primary-action").click();
  await page.getByLabel(/Accepté par/).fill("M. Ben Salah");
  await page.getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
}

test("amendment, completion and final invoice", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "one viewport is enough for the data flow");

  // Accepted job: 1.8 m² × 300, VAT 19 % = 642.600 TTC.
  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#quote-form-client").click();
  await page.getByRole("option", { name: "Clinique Ennour" }).click();
  await page.locator("#quote-form-nom-du-projet").fill(`E2E avenant ${Date.now()}`);
  await page.locator("#line-0-dim-width").fill("1200");
  await page.locator("#line-0-dim-height").fill("1500");
  await page.getByLabel(/Prix unitaire/).fill("300");
  await page.locator("#quote-totals-card-tva").fill("19");
  await page.getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}/);
  await settled(page);
  const rootPath = new URL(page.url()).pathname;
  await sendAndAccept(page);

  // Amendment: confirmation, full-scope copy, 40 TND discount.
  await page.getByRole("button", { name: "Autres actions sur le devis" }).click();
  await page.getByRole("menuitem", { name: "Avenant" }).click();
  await page.getByRole("button", { name: "Créer l'avenant" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
  await settled(page);
  await page.locator("#quote-totals-card-remise-tnd").fill("40");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}(\?.*)?$/);
  await settled(page);

  // Review before offering: -40 HT = -47.600 TTC, new total 595.000.
  await expect(page.getByRole("heading", { name: "Vérifier l'avenant" })).toBeVisible();
  await expect(page.getByText(/47[,.]600/).first()).toBeVisible();
  await expect(page.getByText(/595[,.]000/).first()).toBeVisible();
  await sendAndAccept(page);

  // Root: contract follows the accepted amendment; record the installation.
  await page.goto(`${rootPath}?tab=work`);
  await settled(page);
  await page.getByRole("button", { name: "Enregistrer la réalisation" }).first().click();
  await page.getByRole("button", { name: "Posé" }).click();
  await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText(/^Posé le/)).toBeVisible();

  // Final invoice draft, then issue (the historical customer type is confirmed inline).
  await page.goto(`${rootPath}?tab=finance`);
  await settled(page);
  await page.getByRole("button", { name: "Créer la facture" }).click();
  await page.getByRole("button", { name: "Préparer le brouillon" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
  await settled(page);
  await expect(page.getByText("Brouillon · non émise")).toBeVisible();
  await expect(page.getByText(/595[,.]000/).first()).toBeVisible();

  await page.getByRole("button", { name: "Émettre la facture" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Émettre" }).click();
  const particulier = dialog.getByRole("button", { name: "Particulier" });
  if (
    await particulier.waitFor({ timeout: 10_000 }).then(
      () => true,
      () => false,
    )
  ) {
    await particulier.click();
    await dialog.getByRole("button", { name: "Émettre" }).click();
  }
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Brouillon · non émise")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^FAC-\d{2}-\d+$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abandonner le brouillon" })).toBeDisabled();
});
