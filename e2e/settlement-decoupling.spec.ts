import { createClient } from "@supabase/supabase-js";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { storageStateFor } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import {
  acceptQuote,
  amount,
  confirmSent,
  drawer,
  headPrimary,
  openTab,
  paymentRow,
  quoteReady,
  recordChequeAdvance,
  rowState,
  sendQuote,
  submitAcceptance,
} from "./fixtures/quote-flow";

// Quote-level settlement independent of the invoice (migration 20261226090000_settlement_decoupling):
// one obligation per accepted root quote (Acompte manquant / Solde à encaisser / Engagement dépassé),
// overdue only after its deadline, deposits while the invoice is a draft, "Soldé" before the invoice.
// Each scenario gets its own customer so the Clients figures are not mixed with seeded data.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 240_000 });

const env = loadEnv("qa", process.cwd(), "");
const SHOTS = "e2e/.results/settlement-decoupling";

function isoDay(offset: number) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const YESTERDAY = isoDay(-1);

function ownerClient() {
  const state = JSON.parse(readFileSync(storageStateFor("atlas-owner"), "utf8")) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  const stored = state.origins
    .flatMap((o) => o.localStorage)
    .find((item) => /^sb-.+-auth-token$/.test(item.name));
  const { access_token } = JSON.parse(stored!.value) as { access_token: string };
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${access_token}` } },
  });
}

async function newCustomer(label: string) {
  // Same role-checked RPC as the customer form (direct inserts are not granted).
  const name = `E2E Règlement ${label} ${Date.now()}`;
  const { data, error } = await ownerClient().rpc("create_customer", {
    p_payload: {
      name,
      customer_type: "particulier",
      phone: "+216 20 123 456",
      whatsapp: "+216 20 123 456",
    },
    p_allow_duplicate: true,
  });
  expect(error).toBeNull();
  const id = (data as { id?: string } | null)?.id;
  expect(id, "create_customer returned an id").toBeTruthy();
  return { id: id!, name };
}

/** quote-flow createQuote for a given customer: 1.8 m² × 300 HT, VAT 19 % = 642.600 TTC. */
async function createQuoteFor(page: Page, customer: string, project: string) {
  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#fc").selectOption({ label: customer });
  await page.locator("#fp").fill(project);
  await page.getByRole("button", { name: "Ajouter une ligne libre" }).click();
  const line = page.locator("table.editor tbody tr").last();
  await expect(line.getByLabel("Largeur en mm")).toBeFocused();
  await line.getByLabel("Largeur en mm").fill("1200");
  await line.getByLabel("Hauteur en mm").fill("1500");
  await line.getByLabel("Prix unitaire HT").fill("300");
  await line.getByLabel("Description", { exact: true }).fill("Fenêtre coulissante 2 vantaux");
  await expect(line.locator("td.amt")).toHaveText(amount("540,000"));
  await page.locator("#fvat").fill("19");
  await page.locator("header.bar").getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}$/);
  await quoteReady(page);
  return new URL(page.url()).pathname;
}

async function acceptedQuote(page: Page, customer: string, label: string) {
  const path = await createQuoteFor(page, customer, `E2E ${label} ${Date.now()}`);
  await sendQuote(page);
  await acceptQuote(page);
  const meta = (await page.locator(".dhead .meta span").first().textContent())!;
  return { path, number: meta.split(" · ")[0].trim() };
}

const moneyRow = (page: Page, label: string) =>
  page.locator(".mcard", { hasText: "Argent du chantier" }).locator(".mrow", { hasText: label });

async function setDeadlines(page: Page, advance?: string, balance?: string) {
  await openTab(page, "Finance");
  const card = page.locator(".mcard", { hasText: "Échéances de paiement" });
  if (advance !== undefined) await card.locator("#advDue").fill(advance);
  if (balance !== undefined) await card.locator("#balDue").fill(balance);
  await card.getByRole("button", { name: "Enregistrer les échéances" }).click();
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Échéances enregistrées" }).last(),
  ).toBeVisible();
}

/** Cash payment from the Finance tab (deposit before the invoice is issued). */
async function recordCash(page: Page, value: string) {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Acomptes et paiements" })
    .getByRole("button", { name: /^Enregistrer un (acompte|paiement)$/ })
    .click();
  const sheet = drawer(page);
  await sheet.locator("#pa").fill(value);
  await sheet.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(sheet).toHaveCount(0);
}

/** Traite from the Finance tab: starts "En attente" until its collection is confirmed. */
async function recordTraite(page: Page, reference: string, value: string) {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Acomptes et paiements" })
    .getByRole("button", { name: /^Enregistrer un (acompte|paiement)$/ })
    .click();
  const sheet = drawer(page);
  await sheet
    .getByRole("group", { name: "Mode de paiement" })
    .getByRole("button", { name: "Traite" })
    .click();
  await sheet.locator("#pa").fill(value);
  await sheet.locator("#pr").fill(reference);
  await sheet.locator("#pe").fill(isoDay(7));
  await sheet.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  return paymentRow(page, reference);
}
const kpi = (page: Page, label: string) => page.locator(".kpi", { hasText: label }).locator(".v");
const invoiceRow = (page: Page, label: string) => page.locator(".mcard .mrow", { hasText: label });

/** Amendment with an HT discount, sent and accepted from the root quote (as the avenant test). */
async function acceptDiscountAmendment(page: Page, path: string, discountHt: string) {
  await page.locator("header.bar").getByRole("button", { name: "Avenant", exact: true }).click();
  await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
  await settled(page);
  await page.locator("#fdisc").fill(discountHt);
  await page
    .locator("header.bar")
    .getByRole("button", { name: "Enregistrer les modifications" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${path}(\\?.*)?$`));
  await quoteReady(page);
  await page.getByRole("button", { name: "Vérifier l'avenant" }).click();
  await drawer(page).getByRole("button", { name: "Envoyer", exact: true }).click();
  await confirmSent(page, true);
  await headPrimary(page).click();
  await drawer(page).getByRole("button", { name: "Enregistrer l'acceptation" }).click();
  await submitAcceptance(page);
  await expect(page.getByRole("button", { name: "Vérifier l'avenant" })).toHaveCount(0);
}

/** Invoice money card (total, collected, pending, uncovered, rest). */
const invoiceCard = (page: Page) =>
  page.locator(".mcard", { has: page.locator(".mrow", { hasText: "Reste à payer" }) });

const financePayments = (page: Page) =>
  page.locator(".mcard", { hasText: "Acomptes et paiements" }).locator("tbody tr");
async function fulfil(page: Page) {
  await openTab(page, "Suivi");
  await page.getByRole("button", { name: "Enregistrer la réalisation" }).click();
  const sheet = drawer(page);
  await sheet.getByRole("button", { name: "Posé" }).click();
  await sheet.getByRole("button", { name: "Enregistrer la réalisation" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText(/^Posé le/)).toBeVisible();
}

async function prepareDraft(page: Page) {
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Facture et encaissement" })
    .getByRole("button", { name: "Préparer la facture finale" })
    .click();
  await drawer(page).getByRole("button", { name: "Préparer le brouillon" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
  await settled(page);
  await expect(page.getByText("Brouillon · non émise")).toBeVisible();
  return new URL(page.url()).pathname;
}

async function issueInvoice(page: Page, inspect?: (issue: Locator) => Promise<void>) {
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  const issue = drawer(page);
  if (inspect) await inspect(issue);
  const type = issue.getByRole("group", { name: "Type de client *" });
  if (await type.isVisible()) await type.getByRole("button", { name: "Particulier" }).click();
  await issue.getByRole("button", { name: "Émettre", exact: true }).click();
  await expect(issue).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^FAC-\d{2}-\d+$/ })).toBeVisible();
  return (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
}

async function actions(page: Page, k?: "relance" | "cheque" | "invoice") {
  await page.goto(k ? `/follow-ups?k=${k}` : "/follow-ups");
  await settled(page);
  await expect(page.locator("tbody td.empty", { hasText: "Chargement" })).toHaveCount(0);
}
const actionRows = (page: Page, doc: string) => page.locator("tbody tr.row", { hasText: doc });

test.describe("desktop data flow", () => {
  test.skip(({ isMobile }) => isMobile, "one viewport is enough for the data flow");

  test("50 % default advance, Acompte manquant before/after deadline, cheque, rejet, promise", async ({
    page,
  }) => {
    const c = await newCustomer("acompte");
    const { path, number } = await acceptedQuote(page, c.name, "acompte");

    // New quote asks 50 % of 642.600 by default.
    await openTab(page, "Finance");
    await expect(moneyRow(page, "Acompte demandé")).toContainText(amount("321,300"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("642,600"));

    // D17.3: the advance drawer prefills the missing advance, not the whole contract.
    await page
      .locator(".mcard", { hasText: "Acomptes et paiements" })
      .getByRole("button", { name: /^Enregistrer un (acompte|paiement)$/ })
      .click();
    await expect(drawer(page).locator("#pa")).toHaveValue("321,300");
    await drawer(page).getByRole("button", { name: "Annuler" }).click();
    await expect(drawer(page)).toHaveCount(0);

    // No deadline: to collect, not overdue; amount = missing advance only.
    await actions(page, "relance");
    let rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Acompte manquant");
    await expect(rows).toContainText("À encaisser");
    await expect(rows).not.toContainText("de retard");
    await expect(rows.locator("td.amt")).toHaveText(amount("321,300"));

    // Past advance_due_date: overdue, still only the advance.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await setDeadlines(page, YESTERDAY);
    await actions(page, "relance");
    rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Acompte manquant");
    await expect(rows).toContainText("1 j de retard");
    await expect(rows.locator("td.amt")).toHaveText(amount("321,300"));

    // Pending cheque 200 reduces the relance (121.300) and is its own cheque action.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    const reference = `CHQ-${Date.now()}`;
    const cheque = await recordChequeAdvance(page, reference);
    await expect(rowState(cheque, "En attente")).toBeVisible();
    await actions(page, "relance");
    await expect(actionRows(page, number).locator("td.amt")).toHaveText(amount("121,300"));
    await actions(page, "cheque");
    await expect(actionRows(page, `n° ${reference}`)).toHaveCount(1);
    await expect(actionRows(page, `n° ${reference}`)).toContainText(/Encaisser le chèque/);

    // Rejected cheque: one rejet action, the relance does not count the 200 a second time.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    const row = paymentRow(page, reference);
    await row.getByRole("button", { name: "Plus d'actions" }).click();
    await row.getByRole("menuitem", { name: "Marquer rejeté" }).click();
    await drawer(page).getByLabel("Motif").fill("Provision insuffisante");
    await drawer(page).getByRole("button", { name: "Marquer rejeté" }).click();
    await expect(drawer(page)).toHaveCount(0);
    await expect(rowState(row, "Rejeté")).toBeVisible();
    await actions(page);
    await expect(actionRows(page, `n° ${reference}`)).toHaveCount(1);
    await expect(actionRows(page, `n° ${reference}`)).toContainText("rejeté");
    rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Acompte manquant");
    await expect(rows.locator("td.amt")).toHaveText(amount("121,300"));

    // RelanceDrawer from the quote (no invoice): amount, then a missed promise.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await page.getByRole("button", { name: "Relancer sur WhatsApp" }).click();
    const relance = drawer(page);
    await expect(relance.getByRole("heading", { name: `Relancer ${number}` })).toBeVisible();
    // Must match Actions (121.300). Known bug: the quote page passes obligation.due without
    // subtracting open rejected cheques (QuoteDetailPage rest: m.obligation.due) -> 321.300.
    await expect
      .soft(relance.locator("dl div", { hasText: "Montant" }))
      .toContainText(amount("121,300"));
    await relance.locator("#fuP").fill(YESTERDAY);
    await relance.getByRole("button", { name: "Enregistrer le suivi" }).click();
    await expect(relance).toHaveCount(0);
    await actions(page, "relance");
    rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Engagement de paiement dépassé");
    // Uncovered 642.600 minus the 200 explained by the open rejet action.
    await expect(rows.locator("td.amt")).toHaveText(amount("442,600"));
  });

  test("full payment + completion: Soldé, separate invoice action, no relance", async ({
    page,
  }) => {
    const c = await newCustomer("solde");
    const { path, number } = await acceptedQuote(page, c.name, "solde");
    await recordCash(page, "642,600");
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("0,000"));

    // Paid before the work is realised: invoice action already offered, captioned "Soldé".
    await actions(page);
    let rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Préparer la facture finale");
    await expect(rows).toContainText("Soldé · facture non émise");

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await fulfil(page);

    await openTab(page, "Finance");
    await expect(page.getByText("Soldé", { exact: true }).first()).toBeVisible();
    await expect(
      page
        .locator(".mcard", { hasText: "Facture et encaissement" })
        .getByRole("button", { name: "Préparer la facture finale" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Relancer sur WhatsApp" })).toHaveCount(0);

    // Realised and paid: still one separate invoice action, no relance.
    await actions(page);
    rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Préparer la facture finale");

    await page.goto("/customers");
    await settled(page);
    await expect(page.locator("tbody tr.row", { hasText: c.name }).locator("td.amt")).toHaveText(
      "—",
    );

    // Invoice issued after full settlement: balance 0, Payée, quote still Soldé, no relance.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await prepareDraft(page);
    const fac = await issueInvoice(page);
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("0,000"));
    await expect(invoiceRow(page, "Déjà encaissé")).toContainText(amount("642,600"));
    await expect(page.locator(".mcard .card-h").getByText("Payée")).toBeVisible();
    await expect(page.getByRole("button", { name: "Relancer la facture" })).toHaveCount(0);

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await expect(page.getByText("Soldé", { exact: true }).first()).toBeVisible();
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("0,000"));
    await expect(page.getByRole("button", { name: "Relancer sur WhatsApp" })).toHaveCount(0);

    await actions(page);
    await expect(actionRows(page, number)).toHaveCount(0);
    await expect(actionRows(page, fac)).toHaveCount(0);
    await expect(page.locator("tbody tr.row", { hasText: c.name })).toHaveCount(0);
  });

  test("traite: pending is 'En attente' and not relanced; collected counts as paid", async ({
    page,
  }) => {
    const c = await newCustomer("traite");
    const { path, number } = await acceptedQuote(page, c.name, "traite");
    const reference = `TR-${Date.now()}`;

    // Traite for the whole requested advance (50 % of 642.600).
    const row = await recordTraite(page, reference, "321,300");
    await expect(rowState(row, "En attente")).toBeVisible();
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("0,000"));
    await expect(moneyRow(page, "En attente")).toContainText(amount("321,300"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("321,300"));
    await expect(
      page.getByText("dont 321,300 TND couverts par un chèque ou une traite non encore encaissé"),
    ).toBeVisible();

    // The pending traite covers the advance: no relance, one "Encaisser la traite" action.
    await actions(page, "relance");
    await expect(actionRows(page, number)).toHaveCount(0);
    await actions(page, "cheque");
    const chq = actionRows(page, `n° ${reference}`);
    await expect(chq).toHaveCount(1);
    await expect(chq).toContainText("Encaisser la traite");
    await expect(chq.locator("td.amt")).toHaveText(amount("321,300"));

    await page.goto("/customers");
    await settled(page);
    const listRow = page.locator("tbody tr.row", { hasText: c.name });
    await expect(listRow.locator("td.amt")).toContainText(amount("642,600"));

    // Collected: counts as paid, the cheque action disappears, still no relance.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await row.getByRole("button", { name: "Confirmer l'encaissement" }).click();
    await expect(rowState(row, "Encaissé")).toBeVisible();
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("321,300"));
    await expect(moneyRow(page, "En attente")).toContainText(amount("0,000"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("321,300"));

    await actions(page, "cheque");
    await expect(actionRows(page, `n° ${reference}`)).toHaveCount(0);
    await actions(page, "relance");
    await expect(actionRows(page, number)).toHaveCount(0);

    await page.goto(`/customers/${c.id}`);
    await settled(page);
    await expect(kpi(page, "Total encaissé")).toContainText(amount("321,300"));
    await expect(kpi(page, "Reste à payer")).toContainText(amount("321,300"));
  });

  test("correction + replacement, invoice after partial settlement: same figures everywhere", async ({
    page,
  }) => {
    const c = await newCustomer("partiel");
    const { path } = await acceptedQuote(page, c.name, "partiel");
    await recordCash(page, "100");
    const payments = page
      .locator(".mcard", { hasText: "Acomptes et paiements" })
      .locator("tbody tr");
    await expect(payments).toHaveCount(1);

    // Wrong amount: reversed and replaced by 300 cash in one step.
    const original = payments.filter({ hasText: amount("100,000") });
    await original.getByRole("button", { name: "Plus d'actions" }).click();
    await original.getByRole("menuitem", { name: "Corriger" }).click();
    const sheet = drawer(page);
    await sheet.getByLabel("Motif de la correction *").fill("Erreur de saisie");
    await sheet.getByLabel("Montant correct (TND)").fill("300");
    await sheet
      .getByRole("group", { name: "Mode de paiement" })
      .getByRole("button", { name: "Espèces" })
      .click();
    await sheet.getByRole("button", { name: "Corriger", exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(rowState(original, "Corrigé")).toBeVisible();
    const replacement = payments.filter({ hasText: amount("300,000") });
    await expect(replacement).toHaveCount(1);
    await expect(rowState(replacement, "Encaissé")).toBeVisible();
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("300,000"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("342,600"));

    // Realised, invoiced after the partial settlement: facture balance = contract − collected.
    await fulfil(page);
    const invoicePath = await prepareDraft(page);
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("342,600"));
    const fac = await issueInvoice(page);
    await expect(invoiceRow(page, "Déjà encaissé")).toContainText(amount("300,000"));
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("342,600"));
    // The replacement is listed once on the facture; the corrected 100 is not counted.
    const facPayments = page.getByRole("row").filter({ hasText: "Espèces" });
    await expect(facPayments.filter({ hasText: amount("300,000") })).toHaveCount(1);

    // Actions: exactly one relance-type row for this customer, for the uncovered rest.
    await actions(page);
    const acts = page.locator("tbody tr.row", { hasText: c.name });
    await expect(acts).toHaveCount(1);
    await expect(acts).toContainText(/Relancer la facture|Solde à encaisser/);
    await expect(acts.locator("td.amt")).toHaveText(amount("342,600"));

    // Home shows only the top 5 actions; when this one is listed it carries the same amount.
    await page.goto("/");
    await settled(page);
    const home = page.locator("tbody tr.row", { hasText: c.name });
    if (await home.count()) await expect(home).toContainText(amount("342,600"));
    else test.info().annotations.push({ type: "note", description: "not in Home top 5" });

    await page.goto("/customers");
    await settled(page);
    await expect(page.locator("tbody tr.row", { hasText: c.name }).locator("td.amt")).toHaveText(
      amount("342,600"),
    );

    await page.goto(`/customers/${c.id}`);
    await settled(page);
    await expect(kpi(page, "Total encaissé")).toContainText(amount("300,000"));
    await expect(kpi(page, "Reste à payer")).toContainText(amount("342,600"));
    await page.getByRole("tab", { name: /^Factures/ }).click();
    const facRow = page.locator("tbody tr.row", { hasText: fac });
    await expect(facRow).toHaveCount(1);
    await expect(facRow.locator("td.amt")).toContainText(amount("342,600"));

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("300,000"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("342,600"));
    await expect(payments.filter({ hasText: amount("300,000") })).toHaveCount(1);

    await page.goto(invoicePath);
    await settled(page);
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("342,600"));
  });

  test("trop-perçu (a): avenant below the collected amount, no invoice, then issue", async ({
    page,
  }) => {
    const c = await newCustomer("trop-percu");
    const { path, number } = await acceptedQuote(page, c.name, "trop-percu");
    await recordCash(page, "642,600");
    await expect(financePayments(page)).toHaveCount(1);

    // −100 HT: contract 440 × 1.19 = 523.600, 119.000 collected beyond it.
    await acceptDiscountAmendment(page, path, "100");
    await openTab(page, "Finance");
    const card = page.locator(".mcard", { hasText: "Argent du chantier" });
    await expect(card).toContainText(amount("523,600"));
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("642,600"));
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("0,000"));
    await expect(moneyRow(page, "Trop-perçu (dû au client)")).toContainText(amount("119,000"));
    await expect(page.getByRole("button", { name: "Relancer sur WhatsApp" })).toHaveCount(0);

    // Actions: one "Trop-perçu à régulariser" for the excess, never a relance; the separate
    // invoice action stays (Soldé · facture non émise, amended contract).
    await actions(page);
    const rows = actionRows(page, number);
    await expect(rows).toHaveCount(2);
    const over = rows.filter({ hasText: "Trop-perçu à régulariser" });
    await expect(over).toHaveCount(1);
    await expect(over.locator("td.amt")).toHaveText(amount("119,000"));
    await expect(rows.filter({ hasText: "Préparer la facture finale" })).toContainText(
      "Soldé · facture non émise",
    );
    await actions(page, "relance");
    await expect(actionRows(page, number)).toHaveCount(0);

    // Clients: nothing left to pay; the excess is reported, not asserted (no dedicated figure).
    await page.goto("/customers");
    await settled(page);
    const listAmt = page.locator("tbody tr.row", { hasText: c.name }).locator("td.amt");
    await expect(listAmt).toHaveText("—");
    await page.goto(`/customers/${c.id}`);
    await settled(page);
    await expect(kpi(page, "Reste à payer")).toContainText(amount("0,000"));
    await expect(kpi(page, "Total encaissé")).toContainText(amount("642,600"));
    test.info().annotations.push({
      type: "client-detail",
      description: `KPIs: ${(await page.locator(".kpi").allInnerTexts()).join(" | ").replace(/\s+/g, " ")}`,
    });

    // Invoice: total = amended contract, collected capped at it, excess shown, rest 0.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await fulfil(page);
    await prepareDraft(page);
    const fac = await issueInvoice(page, async (issue) => {
      // Advances are deducted up to the total: net 0, the excess shown as trop-perçu, never negative.
      await expect(issue).toContainText(/Net à payer après acomptes\s*0,000 TND/);
      await expect(issue).toContainText(/Trop-perçu \(dû au client\)\s*119,000 TND/);
      await expect(issue).not.toContainText("-119,000");
    });
    expect(fac).toMatch(/^FAC-\d{2}-\d+$/);
    await expect(invoiceCard(page)).toContainText(amount("523,600"));
    await expect(invoiceRow(page, "Déjà encaissé")).toContainText(amount("523,600"));
    await expect(invoiceRow(page, "Trop-perçu (dû au client)")).toContainText(amount("119,000"));
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("0,000"));
    await expect(page.getByRole("row").filter({ hasText: amount("642,600") })).toHaveCount(1);

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await expect(financePayments(page)).toHaveCount(1);
    await expect(financePayments(page)).toContainText(amount("642,600"));
    await actions(page, "relance");
    await expect(actionRows(page, number)).toHaveCount(0);
    await expect(actionRows(page, fac)).toHaveCount(0);
  });

  test("trop-perçu (b): draft rebuilt by the avenant; a pending cheque is not collected", async ({
    page,
  }) => {
    const c = await newCustomer("trop-percu-brouillon");
    const { path, number } = await acceptedQuote(page, c.name, "trop-percu-brouillon");
    const reference = `CHQ-${Date.now()}`;
    const cheque = await recordChequeAdvance(page, reference);
    await expect(rowState(cheque, "En attente")).toBeVisible();
    await recordCash(page, "442,600");
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("0,000"));
    await fulfil(page);
    const invoicePath = await prepareDraft(page);
    // Only collected money is paid: the pending cheque is still owed on the draft.
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("200,000"));

    // −300 HT: contract 240 × 1.19 = 285.600; excess counts collected money only (442.600).
    await page.goto(path);
    await quoteReady(page);
    await acceptDiscountAmendment(page, path, "300");
    await openTab(page, "Finance");
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("442,600"));
    await expect(moneyRow(page, "En attente")).toContainText(amount("200,000"));
    await expect(moneyRow(page, "Trop-perçu (dû au client)")).toContainText(amount("157,000"));
    await expect(rowState(cheque, "En attente")).toBeVisible();

    await actions(page);
    await expect(
      actionRows(page, number).filter({ hasText: "Trop-perçu à régulariser" }).locator("td.amt"),
    ).toHaveText(amount("157,000"));
    await actions(page, "relance");
    await expect(actionRows(page, number)).toHaveCount(0);

    // The existing draft follows the new contract.
    await page.goto(invoicePath);
    await settled(page);
    await expect(page.getByText("Brouillon · non émise")).toBeVisible();
    await expect(invoiceCard(page)).toContainText(amount("285,600"));
    const fac = await issueInvoice(page);
    expect(fac).toMatch(/^FAC-\d{2}-\d+$/);
    await expect(invoiceCard(page)).toContainText(amount("285,600"));
    await expect(invoiceRow(page, "Déjà encaissé")).toContainText(amount("285,600"));
    await expect(invoiceRow(page, "Trop-perçu (dû au client)")).toContainText(amount("157,000"));
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("0,000"));
    test.info().annotations.push({
      type: "invoice-money",
      description: (await invoiceCard(page).innerText()).replace(/\s+/g, " "),
    });

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await expect(financePayments(page)).toHaveCount(2);
    await expect(rowState(paymentRow(page, reference), "En attente")).toBeVisible();
  });

  test("trop-perçu (c): avenant refused once the invoice is issued", async ({ page }) => {
    const c = await newCustomer("avenant-refuse");
    const { path } = await acceptedQuote(page, c.name, "avenant-refuse");
    await recordCash(page, "642,600");
    await fulfil(page);
    const invoicePath = await prepareDraft(page);
    await issueInvoice(page);
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("0,000"));

    await page.goto(path);
    await quoteReady(page);
    const avenant = page
      .locator("header.bar")
      .getByRole("button", { name: "Avenant", exact: true });
    if (await avenant.count()) {
      await avenant.click();
      await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
      const refusal = page.locator("[data-sonner-toast][data-type='error']").last();
      await expect(refusal).toBeVisible();
      test.info().annotations.push({ type: "refusal", description: await refusal.innerText() });
      await expect(page).not.toHaveURL(/\/edit/);
    } else {
      // The UI no longer offers it (header and Devis tab); the database must refuse it too.
      await openTab(page, "Devis");
      await expect(page.getByRole("button", { name: "Créer un avenant" })).toHaveCount(0);
      const { error } = await ownerClient().rpc("create_amendment", {
        p_root_quote_id: path.split("/").pop()!,
      });
      expect(error, "create_amendment refused after issue").not.toBeNull();
      test.info().annotations.push({
        type: "refusal",
        description: `Avenant hidden in UI; RPC: ${error?.details ?? ""} ${error?.message ?? ""}`,
      });
    }

    await page.goto(invoicePath);
    await settled(page);
    await expect(invoiceCard(page)).toContainText(amount("642,600"));
    await expect(invoiceRow(page, "Déjà encaissé")).toContainText(amount("642,600"));
    await expect(invoiceRow(page, "Reste à payer")).toContainText(amount("0,000"));
    await expect(invoiceRow(page, "Trop-perçu")).toHaveCount(0);
  });

  test("deposit on a draft invoice, then issue: balance 0, no relance, one payment", async ({
    page,
  }) => {
    const c = await newCustomer("brouillon");
    const { path, number } = await acceptedQuote(page, c.name, "brouillon");
    await fulfil(page);
    const invoicePath = await prepareDraft(page);

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await recordCash(page, "642,600");
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("0,000"));
    const payments = page
      .locator(".mcard", { hasText: "Acomptes et paiements" })
      .locator("tbody tr");
    await expect(payments).toHaveCount(1);

    await page.goto(invoicePath);
    await settled(page);
    const fac = await issueInvoice(page);
    await expect(page.locator(".mrow", { hasText: "Reste à payer" })).toContainText(
      amount("0,000"),
    );

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await expect(payments).toHaveCount(1);

    await actions(page);
    await expect(actionRows(page, number)).toHaveCount(0);
    await expect(actionRows(page, fac)).toHaveCount(0);
  });

  test("accepted amendment changes the contract; same figures on every screen", async ({
    page,
  }) => {
    const c = await newCustomer("avenant");
    const { path, number } = await acceptedQuote(page, c.name, "avenant");
    await recordCash(page, "100");

    // Amendment −40 HT (−47.600 TTC): contract 595.000.
    await page.locator("header.bar").getByRole("button", { name: "Avenant", exact: true }).click();
    await drawer(page).getByRole("button", { name: "Créer l'avenant" }).click();
    await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}\/edit/);
    await settled(page);
    await page.locator("#fdisc").fill("40");
    await page
      .locator("header.bar")
      .getByRole("button", { name: "Enregistrer les modifications" })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path}(\\?.*)?$`));
    await quoteReady(page);
    await page.getByRole("button", { name: "Vérifier l'avenant" }).click();
    await drawer(page).getByRole("button", { name: "Envoyer", exact: true }).click();
    await confirmSent(page, true);
    await headPrimary(page).click();
    await drawer(page).getByRole("button", { name: "Enregistrer l'acceptation" }).click();
    await submitAcceptance(page);
    await expect(page.getByRole("button", { name: "Vérifier l'avenant" })).toHaveCount(0);

    await openTab(page, "Finance");
    await expect(page.locator(".mcard", { hasText: "Argent du chantier" })).toContainText(
      amount("595,000"),
    );
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("495,000"));

    // Realised with a past balance deadline: overdue "Solde à encaisser" of 495.000.
    await fulfil(page);
    await setDeadlines(page, undefined, YESTERDAY);
    await expect(moneyRow(page, "Non couvert")).toContainText(amount("495,000"));

    await actions(page, "relance");
    const rows = actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Solde à encaisser");
    await expect(rows).toContainText("1 j de retard");
    await expect(rows.locator("td.amt")).toHaveText(amount("495,000"));

    await page.goto("/");
    await settled(page);
    const home = page.locator("tr", { hasText: number });
    if (await home.count()) await expect.soft(home.first()).toContainText(amount("495,000"));
    else test.info().annotations.push({ type: "note", description: "not in Home top 5" });

    await page.goto("/customers");
    await settled(page);
    await expect(page.locator("tbody tr.row", { hasText: c.name }).locator("td.amt")).toHaveText(
      amount("495,000"),
    );
    await page.goto(`/customers/${c.id}`);
    await settled(page);
    await expect(page.locator("main")).toContainText(amount("495,000"));

    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await prepareDraft(page);
    await expect(page.locator(".mrow", { hasText: "Reste à payer" })).toContainText(
      amount("495,000"),
    );
    await issueInvoice(page);
    await expect(page.locator(".mrow", { hasText: "Reste à payer" })).toContainText(
      amount("495,000"),
    );
    // Still one obligation for the root (q-<root> survives the issue); its deadline is now the
    // invoice due date, so it is "to collect" again.
    await actions(page);
    const after = page.locator("tbody tr.row", { hasText: c.name });
    await expect(after).toHaveCount(1);
    await expect(after).toContainText(/Relancer la facture|Solde à encaisser/);
    await expect(after.locator("td.amt")).toHaveText(amount("495,000"));
  });
});

test("mobile 390: settlement screens fit and log no errors", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-390", "mobile screenshots at 390 px");
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  const fits = async (name: string) => {
    expect((await horizontalOverflow(page)).overflows, `${name} overflows`).toBe(false);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  };

  const c = await newCustomer("mobile");
  const { path, number } = await acceptedQuote(page, c.name, "mobile");
  await setDeadlines(page, YESTERDAY);
  await expect(page.locator(".mcard", { hasText: "Échéances de paiement" })).toBeVisible();
  await expect(moneyRow(page, "Acompte demandé")).toContainText(amount("321,300"));
  await fits("quote-finance");

  await page.getByRole("button", { name: "Relancer sur WhatsApp" }).click();
  await expect(drawer(page).getByRole("heading", { name: `Relancer ${number}` })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/relance-drawer.png` });
  expect((await horizontalOverflow(page)).overflows).toBe(false);
  await page.keyboard.press("Escape");

  await page.goto("/");
  await settled(page);
  await fits("home");

  await actions(page, "relance");
  await expect(actionRows(page, number)).toContainText("Acompte manquant");
  await fits("actions");

  await page.goto(`/customers/${c.id}`);
  await settled(page);
  await expect(page.locator("main")).toContainText(amount("642,600"));
  await fits("client-detail");

  expect(errors, "console errors").toEqual([]);
});
