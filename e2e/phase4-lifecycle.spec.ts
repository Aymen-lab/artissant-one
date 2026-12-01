import { expect, test } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";
import {
  quoteReady,
  acceptQuote,
  amount,
  confirmSent,
  createQuote,
  drawer,
  headPrimary,
  openTab,
  sendQuote,
  submitAcceptance,
} from "./fixtures/quote-flow";

// Phase 4 commercial lifecycle on the test project: accepted job -> full-scope amendment (discount),
// reviewed then accepted -> installation recorded -> final invoice draft -> issued with its FAC number.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 180_000 });

test("amendment, completion and final invoice", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "one viewport is enough for the data flow");

  // Accepted job: 1.8 m² × 300, VAT 19 % = 642.600 TTC.
  const rootPath = await createQuote(page, `E2E avenant ${Date.now()}`);
  await sendQuote(page);
  await acceptQuote(page);

  // Amendment: confirmation, full-scope copy, 40 TND discount.
  await page.locator("header.bar").getByRole("button", { name: "Avenant", exact: true }).click();
  await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
  await settled(page);
  await page.locator("#fdisc").fill("40");
  await page
    .locator("header.bar")
    .getByRole("button", { name: "Enregistrer les modifications" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${rootPath}(\\?.*)?$`));
  await quoteReady(page);

  // Review before offering: -40 HT = -47.600 TTC, new total 595.000.
  await page.getByRole("button", { name: "Vérifier l'avenant" }).click();
  const review = drawer(page);
  await expect(review.getByRole("heading", { name: "Vérifier l'avenant" })).toBeVisible();
  await expect(review.locator("dl div", { hasText: "Écart TTC" })).toContainText(amount("47,600"));
  await expect(review.locator("dl div", { hasText: "Contrat après avenant" })).toContainText(
    amount("595,000"),
  );
  await review.getByRole("button", { name: "Envoyer", exact: true }).click();
  await confirmSent(page, true);

  await expect(headPrimary(page)).toHaveText("Ouvrir l'avenant");
  await headPrimary(page).click();
  await drawer(page).getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await expect(
    drawer(page).getByRole("heading", { name: "Enregistrer l'acceptation de l'avenant" }),
  ).toBeVisible();
  await submitAcceptance(page);
  await expect(page.getByRole("button", { name: "Vérifier l'avenant" })).toHaveCount(0);

  // Root: contract follows the accepted amendment; record the installation.
  await openTab(page, "Suivi");
  await page.getByRole("button", { name: "Enregistrer la réalisation" }).click();
  const fulfil = drawer(page);
  await fulfil.getByRole("button", { name: "Posé" }).click();
  await fulfil.getByRole("button", { name: "Enregistrer la réalisation" }).click();
  await expect(fulfil).toHaveCount(0);
  await expect(page.getByText(/^Posé le/)).toBeVisible();

  // Final invoice draft, then issue (the historical customer type is confirmed inline).
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Facture et encaissement" })
    .getByRole("button", { name: "Préparer la facture finale" })
    .click();
  await drawer(page).getByRole("button", { name: "Préparer le brouillon" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
  await settled(page);
  await expect(page.getByText("Brouillon · non émise")).toBeVisible();
  await expect(page.locator(".mcard", { hasText: "Montant du brouillon" })).toContainText(
    amount("595,000"),
  );

  await page.getByRole("button", { name: "Émettre la facture" }).click();
  const issue = drawer(page);
  await expect(issue.getByRole("heading", { name: "Émettre la facture finale ?" })).toBeVisible();
  const type = issue.getByRole("group", { name: "Type de client *" });
  if (await type.isVisible()) await type.getByRole("button", { name: "Particulier" }).click();
  await issue.getByRole("button", { name: "Émettre", exact: true }).click();
  await expect(issue).toHaveCount(0);
  await expect(page.getByText("Brouillon · non émise")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^FAC-\d{2}-\d+$/ })).toBeVisible();
  // An issued invoice is no longer a draft: abandoning it is not offered.
  await expect(page.getByRole("button", { name: /^Abandonner/ })).toHaveCount(0);
});
