import { expect, test, type Page } from "@playwright/test";
import { openActions } from "./fixtures/actions";
import { storageStateFor } from "./fixtures/demo-users";
import { acceptedJob, amendEntry, deliverEverything, workCard } from "./fixtures/jobs";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import {
  amendmentBanner,
  amount,
  confirmSent,
  drawer,
  openAmendmentReview,
  openTab,
  quoteReady,
  submitAcceptance,
} from "./fixtures/quote-flow";

// I5: complete customer journeys at 1440 and 390, one customer each. The accepted devis is set up
// through the RPCs (Porte 2 × 100 + Fenêtre 1 × 300 HT, VAT 19 %, default advance 50 %); every
// later step goes through the UI.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 300_000 });
test.beforeEach(({ page }, info) => {
  void page;
  test.skip(!["desktop-1440", "mobile-390"].includes(info.project.name), "I5 runs at 1440 and 390");
});

const SHOTS = "docs/audit/workflow-simplification/screens/i5";
async function shot(page: Page, name: string, info: { project: { name: string } }) {
  expect((await horizontalOverflow(page)).overflows, `${name} overflows`).toBe(false);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
}

const moneyRow = (page: Page, label: string) =>
  page.locator(".mcard", { hasText: "Argent du chantier" }).locator(".mrow", { hasText: label });

async function recordCash(page: Page, value: string) {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Acomptes et paiements" })
    .getByRole("button", { name: /^Enregistrer un (acompte|paiement)$/ })
    .click();
  await drawer(page).locator("#pa").fill(value);
  await drawer(page).getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(drawer(page)).toHaveCount(0);
}

/** Finance → "Préparer la facture finale": the drawer previews the invoice; returns the draft. */
async function prepareInvoice(page: Page, rest: string) {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Facture et encaissement" })
    .getByRole("button", { name: "Préparer la facture finale" })
    .click();
  const sheet = drawer(page);
  await expect(sheet.locator("dl div", { hasText: "Reste à payer" })).toContainText(amount(rest));
  await expect(sheet.locator('input[type="date"]')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await sheet.getByRole("button", { name: "Préparer le brouillon" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
  await settled(page);
}

async function issueInvoice(page: Page) {
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  const issue = drawer(page);
  const type = issue.getByRole("group", { name: "Type de client *" });
  if (await type.isVisible()) await type.getByRole("button", { name: "Particulier" }).click();
  await issue.getByRole("button", { name: "Émettre", exact: true }).click();
  await expect(issue).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^FAC-\d{2}-\d+$/ })).toBeVisible();
  return (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
}

test("partial advance, production, delivery, Soldé without invoice, then the invoice", async ({
  page,
}, info) => {
  const job = await acceptedJob("parcours livraison");
  await page.goto(job.path);
  await quoteReady(page);

  // Partial advance (100 of 297.500): the rest of the advance is asked, with no invented date.
  await recordCash(page, "100");
  await expect(moneyRow(page, "Reste à encaisser")).toContainText(amount("495,000"));
  await openActions(page);
  const advance = page.locator("tbody tr.row", { hasText: job.name });
  await expect(advance).toHaveCount(1);
  await expect(advance).toContainText("Acompte manquant");
  await expect(advance).toContainText(amount("197,500"));
  await expect(advance).toContainText(/sans échéance/i);
  await shot(page, "journey-actions-partial-advance", info);

  // Production starts without the full advance (D17.2).
  await page.goto(job.path);
  await quoteReady(page);
  await openTab(page, "Suivi");
  await page.getByRole("button", { name: "Mettre à jour le suivi" }).click();
  await drawer(page).getByRole("button", { name: "En production" }).click();
  await drawer(page).getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(workCard(page)).toContainText("En production");

  // Delivery of the whole scope realises the job; then the rest is paid: Soldé, invoice separate.
  await deliverEverything(page);
  await expect(workCard(page)).toContainText("Livré le");
  await recordCash(page, "495");
  await expect(moneyRow(page, "Reste à encaisser")).toContainText(amount("0,000"));
  await expect(page.getByText("Soldé", { exact: true }).first()).toBeVisible();
  await openActions(page);
  const invoiceRow = page.locator("tbody tr.row", { hasText: job.name });
  await expect(invoiceRow).toHaveCount(1);
  await expect(invoiceRow).toContainText("Préparer la facture finale");

  // Fiscal invoice: previewed in one drawer, issued with an explicit confirmation.
  await page.goto(job.path);
  await quoteReady(page);
  await prepareInvoice(page, "0,000");
  const fac = await issueInvoice(page);
  await expect(page.locator(".mcard .card-h").getByText("Payée")).toBeVisible();
  await shot(page, "journey-invoice-issued", info);
  await page.goto("/invoices");
  await settled(page);
  await expect(page.locator("tbody tr.row", { hasText: fac })).toContainText("Payée");
  await openActions(page);
  await expect(page.locator("tbody tr.row", { hasText: job.name })).toHaveCount(0);
});

test("full payment, avenant below it, refund, pose, then the invoice", async ({
  page,
  isMobile,
}, info) => {
  // 500 HT + pose 150 HT = 773.500 TTC, paid in full.
  const job = await acceptedJob("parcours avenant", 150);
  await page.goto(job.path);
  await quoteReady(page);
  await recordCash(page, "773,5");

  // Avenant: one Porte less (−100 HT = −119.000 TTC), sent and accepted from the devis.
  if (isMobile) await openTab(page, "Devis");
  await amendEntry(page, isMobile).click();
  await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
  await settled(page);
  await page.locator("table.editor tbody tr").first().getByLabel("Quantité").fill("1");
  await page
    .locator("header.bar")
    .getByRole("button", { name: "Enregistrer les modifications" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${job.path}(\\?.*)?$`));
  await quoteReady(page);
  await openAmendmentReview(page, "draft");
  await drawer(page).getByRole("button", { name: "Envoyer", exact: true }).click();
  await confirmSent(page, true);
  await openAmendmentReview(page, "sent");
  await drawer(page).getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await submitAcceptance(page);
  await expect(amendmentBanner(page)).toHaveCount(0);

  // Trop-perçu 119.000 refunded; the money card stays reconciled.
  await openTab(page, "Finance");
  await expect(moneyRow(page, "Trop-perçu (dû au client)")).toContainText(amount("119,000"));
  await page.getByRole("button", { name: "Rembourser", exact: true }).click();
  await expect(drawer(page).locator("#ra")).toHaveValue("119,000");
  await drawer(page).getByRole("button", { name: "Enregistrer le remboursement" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(moneyRow(page, "Remboursé au client")).toContainText(amount("119,000"));
  await expect(moneyRow(page, "Encaissé")).toContainText(amount("654,500"));
  await expect(moneyRow(page, "Reste à encaisser")).toContainText(amount("0,000"));

  // A billed pose: delivery leaves the job open until the pose is recorded.
  await deliverEverything(page);
  await expect(workCard(page).locator("dl div", { hasText: "Réalisation" })).toHaveCount(0);
  await workCard(page).getByRole("button", { name: "Enregistrer la réalisation" }).click();
  await drawer(page).getByRole("button", { name: "Posé" }).click();
  await drawer(page).getByRole("button", { name: "Enregistrer la réalisation" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(workCard(page)).toContainText("Posé le");

  await prepareInvoice(page, "0,000");
  await issueInvoice(page);
  await expect(page.locator(".mcard .card-h").getByText("Payée")).toBeVisible();
  await shot(page, "journey-avenant-refund-invoice", info);
});
