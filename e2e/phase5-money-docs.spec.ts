import { expect, test, type Page } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";
import {
  quoteReady,
  acceptQuote,
  amount,
  createQuote,
  drawer,
  paymentRow,
  recordChequeAdvance,
  rowState,
  sendQuote,
} from "./fixtures/quote-flow";

// Phase 5 money and documents on the test project: undo a confirmed collection (toast and kebab),
// close a rejected-cheque action without touching the debt, and the document layout settings.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 180_000 });
test.skip(({ isMobile }) => isMobile, "one viewport is enough for the data flow");

async function acceptedQuote(page: Page, label: string) {
  const path = await createQuote(page, `E2E ${label} ${Date.now()}`);
  await sendQuote(page);
  await acceptQuote(page);
  return path;
}

test("Annuler l'encaissement: from the toast, then from the row menu", async ({ page }) => {
  await acceptedQuote(page, "annulation");
  const reference = `CHQ-${Date.now()}`;
  const row = await recordChequeAdvance(page, reference);
  await expect(rowState(row, "En attente")).toBeVisible();

  // Undo straight from the confirmation toast.
  await row.getByRole("button", { name: "Confirmer l'encaissement" }).click();
  await expect(rowState(row, "Encaissé")).toBeVisible();
  const toast = page.locator("[data-sonner-toast]", { hasText: "Chèque encaissé" });
  await toast.getByRole("button", { name: "Annuler" }).click();
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Encaissement annulé" }),
  ).toBeVisible();
  await expect(rowState(row, "En attente")).toBeVisible();
  await expect(row.getByRole("button", { name: "Confirmer l'encaissement" })).toBeVisible();

  // Later: the row menu, with a reason.
  await row.getByRole("button", { name: "Confirmer l'encaissement" }).click();
  await expect(rowState(row, "Encaissé")).toBeVisible();
  await row.getByRole("button", { name: "Plus d'actions" }).click();
  await row.getByRole("menuitem", { name: "Annuler l'encaissement" }).click();
  const sheet = drawer(page);
  await expect(sheet.getByRole("heading", { name: "Annuler l'encaissement" })).toBeVisible();
  await sheet.getByRole("button", { name: "Annuler l'encaissement" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Indiquez le motif.");
  await sheet.getByLabel("Motif *").fill("Chèque pas encore crédité");
  await sheet.getByRole("button", { name: "Annuler l'encaissement" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(rowState(row, "En attente")).toBeVisible();
  await expect(row.getByRole("button", { name: "Confirmer l'encaissement" })).toBeVisible();
});

test("Marquer comme traité closes the rejected-cheque action, the debt stays", async ({ page }) => {
  const path = await acceptedQuote(page, "rejet");
  const reference = `CHQ-${Date.now()}`;
  const row = await recordChequeAdvance(page, reference);

  await row.getByRole("button", { name: "Plus d'actions" }).click();
  await row.getByRole("menuitem", { name: "Marquer rejeté" }).click();
  const reject = drawer(page);
  await reject.getByLabel("Motif").fill("Provision insuffisante");
  await reject.getByRole("button", { name: "Marquer rejeté" }).click();
  await expect(reject).toHaveCount(0);
  await expect(rowState(row, "Rejeté")).toBeVisible();
  // The rejected cheque no longer covers anything: the whole 642.600 TTC is owed again.
  const uncovered = page.locator(".mrow", { hasText: "Reste à encaisser" });
  await expect(uncovered).toContainText(amount("642,600"));
  const owed = await uncovered.textContent();

  await page.goto("/follow-ups?k=cheque");
  await settled(page);
  await expect(page.getByRole("tab", { name: /^Encaissements/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const action = page.getByRole("row").filter({ hasText: `n° ${reference}` });
  await expect(action).toHaveCount(1);
  await action.click();
  const flow = drawer(page);
  await expect(flow.getByRole("heading", { name: new RegExp(`n° ${reference}`) })).toBeVisible();
  await flow.getByRole("button", { name: "Marquer comme traité" }).click();
  await expect(flow).toHaveCount(0);
  await expect(action).toHaveCount(0);

  // Closing the action is not a payment: the quote still owes the same amount.
  await page.goto(`${path}?tab=finance`);
  await quoteReady(page);
  await expect(rowState(paymentRow(page, reference), "Rejeté")).toBeVisible();
  await expect(paymentRow(page, reference)).toContainText(/Traité le/);
  await expect(page.locator(".mrow", { hasText: "Reste à encaisser" })).toHaveText(owed!);
});

test("Mise en page des documents: template and colour persist", async ({ page }) => {
  const model = (p: Page) => p.getByRole("group", { name: "Modèle" });
  const colours = (p: Page) => p.getByRole("group", { name: "Couleur des documents" });
  const preview = (p: Page) => p.locator("#pv article.a4");
  const saved = (p: Page) =>
    expect(
      p.locator("[data-sonner-toast]", { hasText: "Mise en page enregistrée" }).last(),
    ).toBeVisible();

  await page.goto("/settings/documents");
  await settled(page);
  await expect(preview(page)).toBeVisible();
  try {
    await model(page).getByRole("button", { name: "Moderne" }).click();
    await colours(page).getByRole("button", { name: "Pétrole" }).click();
    await expect(model(page).getByRole("button", { name: "Moderne" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(preview(page)).toHaveClass(/\bt-moderne\b/);
    await expect
      .poll(() => preview(page).evaluate((el) => el.style.getPropertyValue("--acc").trim()))
      .toMatch(/^#0e6e6e$/i);
    await saved(page);

    await page.reload();
    await settled(page);
    await expect(preview(page)).toHaveClass(/\bt-moderne\b/);
    await expect(colours(page).getByRole("button", { name: "Pétrole" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await preview(page).evaluate((el) => el.style.getPropertyValue("--acc").trim())).toMatch(
      /^#0e6e6e$/i,
    );
  } finally {
    // Leave the shared QA company on its defaults.
    await model(page).getByRole("button", { name: "Classique" }).click();
    await colours(page).getByRole("button", { name: "Bleu nuit" }).click();
    await expect(preview(page)).toHaveClass(/\bt-classique\b/);
    await saved(page);
    await page.reload();
    await settled(page);
    await expect(colours(page).getByRole("button", { name: "Bleu nuit" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(model(page).getByRole("button", { name: "Classique" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  }
});
