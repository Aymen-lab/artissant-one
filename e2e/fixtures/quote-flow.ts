import { expect, type Page } from "@playwright/test";
import { settled } from "./page-ready";

// Steps of the B+ quote flow shared by the data-flow specs (QuoteForm, QuoteDetailPage, QuoteDrawers,
// PaymentDialog). Amounts are TND with three decimals, rendered by Intl fr-FR ("642,600").

/** fr-FR amount matcher: `amount("642,600")` matches "642,600" but not "1642,600". */
export const amount = (value: string) => new RegExp(`(^|\\D)${value}`);

/** The open drawer (BDrawer is a Radix dialog). */
export const drawer = (page: Page) => page.getByRole("dialog");

/** The one primary of the quote head (prototype `.dhead .btn-dark`). */
export const headPrimary = (page: Page) => page.locator(".dhead .head-actions .btn-dark");

/**
 * I4: an open avenant is handled from its original devis, through the one head primary named after
 * what is left to do ("Finaliser l'avenant" for a draft, "Réponse à l'avenant" once sent). Opens its
 * review drawer.
 */
export async function openAmendmentReview(page: Page, state: "draft" | "sent") {
  await expect(headPrimary(page)).toHaveText(
    state === "draft" ? "Finaliser l'avenant" : "Réponse à l'avenant",
  );
  await headPrimary(page).click();
  await expect(drawer(page).getByRole("heading", { name: "Vérifier l'avenant" })).toBeVisible();
}

/** The root banner of an open avenant ("Avenant AV-… en brouillon" / "… envoyé"). */
export const amendmentBanner = (page: Page) =>
  page.locator(".banner.info b", { hasText: /^Avenant \S+ (en brouillon|envoyé)/ });

/**
 * New quote for Clinique Ennour: one m² line 1200 × 1500 mm at 300 HT, VAT 19 %
 * (1.8 m² × 300 = 540.000 HT, 642.600 TTC). Returns the quote path.
 */
export async function createQuote(
  page: Page,
  project: string,
  extra?: (page: Page) => Promise<void>,
): Promise<string> {
  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#fc").selectOption({ label: "Clinique Ennour" });
  await page.locator("#fp").fill(project);
  await page.getByRole("button", { name: "Ajouter une ligne libre" }).click();
  const line = page.locator("table.editor tbody tr").last();
  // The editor focuses the new line's first field after a short delay; filling before that
  // lets the late focus steal the next fill (height typed into width, total 0).
  await expect(line.getByLabel("Largeur en mm")).toBeFocused();
  await line.getByLabel("Largeur en mm").fill("1200");
  await line.getByLabel("Hauteur en mm").fill("1500");
  await line.getByLabel("Prix unitaire HT").fill("300");
  await line.getByLabel("Description", { exact: true }).fill("Fenêtre coulissante 2 vantaux");
  await expect(line.locator("td.amt")).toHaveText(amount("540,000"));
  await page.locator("#fvat").fill("19");
  if (extra) await extra(page);
  await page.locator("header.bar").getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}$/);
  await quoteReady(page);
  await expect(page.locator(".dhead h1")).toHaveText(project);
  return new URL(page.url()).pathname;
}

/**
 * The quote workspace is ready once its own head is rendered: after a save the route
 * changes first and the quote, lines and revisions load afterwards (slow under parallel load).
 */
export async function quoteReady(page: Page) {
  await settled(page);
  await expect(page.locator(".dhead h1")).toBeVisible({ timeout: 45_000 });
  await expect(headPrimary(page).or(page.locator(".dhead .head-actions .btn")).first()).toBeVisible(
    { timeout: 15_000 },
  );
  await page.waitForLoadState("networkidle");
}

/** Envoyer → E-mail → "Oui, … envoyé" on the root quote (or from the amendment review). */
export async function confirmSent(page: Page, amendment = false) {
  await drawer(page)
    .getByRole("button", { name: /^E-mail/ })
    .click();
  await drawer(page)
    .getByRole("button", { name: amendment ? "Oui, avenant envoyé" : "Oui, devis envoyé" })
    .click();
  await expect(drawer(page)).toHaveCount(0);
}

export async function sendQuote(page: Page) {
  await page.locator(".dhead").getByRole("button", { name: "Envoyer" }).click();
  await confirmSent(page);
}

/** Fills and submits the acceptance drawer that is already open. */
export async function submitAcceptance(
  page: Page,
  evidence?: { name: string; mimeType: string; buffer: Buffer },
) {
  const sheet = drawer(page);
  await sheet.getByLabel("Accepté par *").fill("M. Ben Salah");
  if (evidence) await sheet.getByLabel("Joindre une photo ou un PDF").setInputFiles(evidence);
  await sheet.getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await expect(sheet).toHaveCount(0);
}

export async function acceptQuote(
  page: Page,
  evidence?: { name: string; mimeType: string; buffer: Buffer },
) {
  await expect(headPrimary(page)).toHaveText("Enregistrer l'acceptation");
  await headPrimary(page).click();
  await submitAcceptance(page, evidence);
}

export async function openTab(page: Page, name: "Aperçu" | "Devis" | "Suivi" | "Finance") {
  await page.getByRole("tab", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("tab", { name: new RegExp(`^${name}`) })).toHaveAttribute(
    "aria-selected",
    "true",
  );
}

/** Records a cheque advance from the Finance tab; returns its payment row. */
export async function recordChequeAdvance(page: Page, reference: string, value = "200") {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Acomptes et paiements" })
    .getByRole("button", { name: "Enregistrer un acompte" })
    .click();
  const sheet = drawer(page);
  await expect(sheet.getByRole("heading", { name: "Enregistrer un acompte" })).toBeVisible();
  await sheet
    .getByRole("group", { name: "Mode de paiement" })
    .getByRole("button", { name: "Chèque" })
    .click();
  await sheet.locator("#pa").fill(value);
  await sheet.locator("#pr").fill(reference);
  await sheet.locator("#pe").fill("2026-12-15");
  await sheet.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  return paymentRow(page, reference);
}

export const paymentRow = (page: Page, reference: string) =>
  page.getByRole("row").filter({ hasText: `n° ${reference}` });

/** State chip text of a payment row (the desktop "État" cell). */
export const rowState = (row: ReturnType<typeof paymentRow>, label: string) =>
  row.getByText(label, { exact: true }).filter({ visible: true });
