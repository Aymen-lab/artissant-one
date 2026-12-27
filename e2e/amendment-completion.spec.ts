import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { storageStateFor } from "./fixtures/demo-users";
import { acceptedJob, amendEntry, deliverEverything, workCard } from "./fixtures/jobs";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import {
  amendmentBanner,
  confirmSent,
  drawer,
  headPrimary,
  openAmendmentReview,
  openTab,
  quoteReady,
  submitAcceptance,
} from "./fixtures/quote-flow";

// I4 (migration 20261227110000, D17): the avenant is handled from its original devis (one head
// entry, no duplicate buttons), an edited line reads "Modifié", the avenant keeps the customer of the
// devis, and a delivery note covering the whole scope realises the job unless a pose is billed.
// Jobs are created through the RPCs as the signed-in owner (same tenant), the journeys through the UI.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 240_000 });
test.beforeEach(({ page }, info) => {
  void page;
  test.skip(!["desktop-1440", "mobile-390"].includes(info.project.name), "I4 runs at 1440 and 390");
});

const SHOTS = "docs/audit/workflow-simplification/screens/i4";
mkdirSync(SHOTS, { recursive: true });

async function shot(page: Page, name: string, info: { project: { name: string } }) {
  expect((await horizontalOverflow(page)).overflows, `${name} overflows`).toBe(false);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
}

test("avenant from the original devis: one entry, “Modifié” line, customer locked", async ({
  page,
  isMobile,
}, info) => {
  const job = await acceptedJob("avenant");
  await page.goto(job.path);
  await quoteReady(page);
  // Accepted devis: changes go through an avenant, the devis itself is not editable.
  await expect(page.getByRole("link", { name: "Modifier", exact: true })).toHaveCount(0);

  // Desktop: header "Avenant"; 390: the header actions fold away, "Créer un avenant" in the Devis tab.
  if (isMobile) await openTab(page, "Devis");
  await amendEntry(page, isMobile).click();
  await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
  await settled(page);

  // The avenant stays with the customer of its devis: no picker change, no "Nouveau client".
  await expect(page.locator("#fc")).toBeDisabled();
  await expect(page.locator("#fc option:checked")).toHaveText(job.name);
  await expect(page.getByRole("button", { name: "Nouveau client" })).toHaveCount(0);

  // Porte 2 → 3: the line is changed, not removed and re-added.
  const porte = page.locator("table.editor tbody tr").first();
  await expect(porte.getByLabel("Description", { exact: true })).toHaveValue("Porte");
  await porte.getByLabel("Quantité").fill("3");
  await shot(page, "avenant-editor", info);
  await page
    .locator("header.bar")
    .getByRole("button", { name: "Enregistrer les modifications" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${job.path}(\\?.*)?$`));
  await quoteReady(page);

  // One avenant entry on the devis: the head primary; no second button, no new "Avenant".
  await expect(amendmentBanner(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Vérifier l'avenant" })).toHaveCount(0);
  if (isMobile) await openTab(page, "Devis");
  await expect(amendEntry(page, isMobile)).toHaveCount(0);
  await shot(page, "avenant-draft-root", info);

  await openAmendmentReview(page, "draft");
  const review = drawer(page);
  const rows = review.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Modifié");
  await expect(rows.first()).toContainText("Qté 2 → 3");
  await expect(review.getByText("Retrait", { exact: true })).toHaveCount(0);
  await expect(review.getByText("Ajout", { exact: true })).toHaveCount(0);
  await shot(page, "avenant-review-modified", info);

  await review.getByRole("button", { name: "Envoyer", exact: true }).click();
  await confirmSent(page, true);
  await openAmendmentReview(page, "sent");
  for (const name of ["Retirer", "Enregistrer le refus", "Enregistrer l'acceptation"])
    await expect(drawer(page).getByRole("button", { name, exact: true })).toBeVisible();
  await shot(page, "avenant-sent-review", info);
  await drawer(page).getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await submitAcceptance(page);
  await expect(amendmentBanner(page)).toHaveCount(0);
  await expect(headPrimary(page)).not.toHaveText(/avenant/);
});

test("a delivery note covering the whole scope completes a job without pose", async ({
  page,
}, info) => {
  const job = await acceptedJob("livraison");
  await page.goto(job.path);
  await quoteReady(page);
  await deliverEverything(page);

  await expect(workCard(page).locator("dl div", { hasText: "Réalisation" })).toContainText(
    /^RéalisationLivré le /,
  );
  await expect(workCard(page).locator(".card-h")).toContainText("Réalisé");
  // Realised: no second realisation and no move back to an earlier stage.
  await expect(page.getByRole("button", { name: "Enregistrer la réalisation" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mettre à jour le suivi" })).toHaveCount(0);
  await shot(page, "delivery-completes-job", info);
});

test("a job with a billed pose stays open after delivery until the pose is recorded", async ({
  page,
}, info) => {
  const job = await acceptedJob("pose", 150);
  await page.goto(job.path);
  await quoteReady(page);
  await deliverEverything(page);

  await expect(workCard(page).locator("dl div", { hasText: "Réalisation" })).toHaveCount(0);
  const fulfil = workCard(page).getByRole("button", { name: "Enregistrer la réalisation" });
  await expect(fulfil).toBeVisible();
  await shot(page, "delivery-pose-open", info);

  await fulfil.click();
  await drawer(page).getByRole("button", { name: "Posé" }).click();
  await drawer(page).getByRole("button", { name: "Enregistrer la réalisation" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(workCard(page).locator("dl div", { hasText: "Réalisation" })).toContainText(
    "Posé le",
  );
  await expect(page.getByRole("button", { name: "Mettre à jour le suivi" })).toHaveCount(0);
});
