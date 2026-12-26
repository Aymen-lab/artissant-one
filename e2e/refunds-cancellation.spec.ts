import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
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
  quoteReady,
  sendQuote,
  submitAcceptance,
} from "./fixtures/quote-flow";

// I2 (migration 20261227090000): job-specific refunds and job cancellation (D17.6, D17.7, D06.5).
// Refunds are separate from payments and issued invoices; the retained amount of a cancelled job is
// entered explicitly, never inferred. Each scenario has its own customer.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 240_000 });

const env = loadEnv("qa", process.cwd(), "");

function client(user: "atlas-owner") {
  const state = JSON.parse(readFileSync(storageStateFor(user), "utf8")) as {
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
  const name = `E2E Remboursement ${label} ${Date.now()}`;
  const { data, error } = await client("atlas-owner").rpc("create_customer", {
    p_payload: { name, customer_type: "particulier", phone: "+216 20 123 456" },
    p_allow_duplicate: true,
  });
  expect(error).toBeNull();
  return { id: (data as { id: string }).id, name };
}

/** 1.8 m² × 300 HT, VAT 19 % = 642.600 TTC, sent and accepted. */
async function acceptedQuote(page: Page, customer: string, label: string) {
  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#fc").selectOption({ label: customer });
  await page.locator("#fp").fill(`E2E ${label} ${Date.now()}`);
  await page.getByRole("button", { name: "Ajouter une ligne libre" }).click();
  const line = page.locator("table.editor tbody tr").last();
  await expect(line.getByLabel("Largeur en mm")).toBeFocused();
  await line.getByLabel("Largeur en mm").fill("1200");
  await line.getByLabel("Hauteur en mm").fill("1500");
  await line.getByLabel("Prix unitaire HT").fill("300");
  await line.getByLabel("Description", { exact: true }).fill("Fenêtre coulissante");
  await page.locator("#fvat").fill("19");
  await page.locator("header.bar").getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}$/);
  await quoteReady(page);
  await sendQuote(page);
  await acceptQuote(page);
  const meta = (await page.locator(".dhead .meta span").first().textContent())!;
  return { path: new URL(page.url()).pathname, number: meta.split(" · ")[0].trim() };
}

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

const moneyRow = (page: Page, label: string) =>
  page.locator(".mcard", { hasText: "Argent du chantier" }).locator(".mrow", { hasText: label });

async function actionRows(page: Page, doc: string) {
  await page.goto("/follow-ups");
  await settled(page);
  await expect(page.locator("tbody td.empty", { hasText: "Chargement" })).toHaveCount(0);
  return page.locator("tbody tr.row", { hasText: doc });
}

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "one viewport is enough for the data flow");

  test("trop-perçu: planned refund, then completed; actions and figures follow", async ({
    page,
  }) => {
    const c = await newCustomer("trop-percu");
    const { path, number } = await acceptedQuote(page, c.name, "refund");
    await recordCash(page, "642,600");
    // −100 HT: contract 523.600, 119.000 collected beyond it.
    await acceptDiscountAmendment(page, path, "100");
    await openTab(page, "Finance");
    await expect(moneyRow(page, "Trop-perçu (dû au client)")).toContainText(amount("119,000"));

    // Planned refund: a liability, no cash change, no more regularisation action.
    await page.getByRole("button", { name: "Rembourser", exact: true }).click();
    const sheet = drawer(page);
    await expect(sheet.locator("#ra")).toHaveValue("119,000");
    await expect(sheet).toContainText("Les factures émises ne sont pas modifiées");
    await sheet.locator("#ra").fill("120");
    await sheet.getByRole("checkbox", { name: "Déjà remboursé" }).uncheck();
    await sheet.getByRole("button", { name: "Enregistrer le remboursement" }).click();
    await expect(sheet.getByRole("alert")).toContainText("dépasse le montant à rembourser");
    await sheet.locator("#ra").fill("119");
    await sheet.getByRole("button", { name: "Enregistrer le remboursement" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(moneyRow(page, "Remboursement prévu")).toContainText(amount("119,000"));
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("642,600"));
    await expect(page.getByRole("button", { name: "Rembourser", exact: true })).toHaveCount(0);
    let rows = await actionRows(page, number);
    await expect(rows.filter({ hasText: "Trop-perçu à régulariser" })).toHaveCount(0);

    // Completed: cash net of the refund, nothing left to regularise.
    await page.goto(`${path}?tab=finance`);
    await quoteReady(page);
    await page.getByRole("button", { name: "Marquer remboursé" }).click();
    await expect(moneyRow(page, "Remboursé au client")).toContainText(amount("119,000"));
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("523,600"));
    await expect(moneyRow(page, "Trop-perçu")).toHaveCount(0);
    rows = await actionRows(page, number);
    await expect(rows.filter({ hasText: /Trop-perçu|Rembourser/ })).toHaveCount(0);
  });

  test("cancellation: explicit retained amount, closed job, refund of the rest", async ({
    page,
    browser,
  }) => {
    const c = await newCustomer("annulation");
    const { path, number } = await acceptedQuote(page, c.name, "cancel");
    await recordCash(page, "200");

    // Sales does not see the cancellation (D06.7).
    const salesCtx = await browser.newContext({ storageState: storageStateFor("atlas-sales") });
    const sales = await salesCtx.newPage();
    await sales.goto(`${path}?tab=finance`);
    await expect(sales.locator(".dhead h1")).toBeVisible({ timeout: 45_000 });
    await expect(sales.locator(".mcard", { hasText: "Argent du chantier" })).toBeVisible();
    await expect(sales.getByRole("button", { name: "Annuler le chantier" })).toHaveCount(0);
    await salesCtx.close();

    await openTab(page, "Finance");
    await page.locator("main").getByRole("button", { name: "Annuler le chantier" }).click();
    const sheet = drawer(page);
    await expect(sheet).toContainText(amount("642,600"));
    await expect(sheet.locator("#cjr")).toHaveValue(""); // never prefilled
    await sheet.locator("#cjm").fill("Le client renonce au projet");
    await sheet.getByRole("button", { name: "Annuler le chantier" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Indiquez le montant conservé");
    await sheet.locator("#cjr").fill("50");
    await expect(sheet).toContainText(/À rembourser au client\s*150,000 TND/);
    await sheet.getByRole("button", { name: "Annuler le chantier" }).click();
    await expect(sheet).toHaveCount(0);

    await expect(page.getByText(/Chantier annulé le .* Le client renonce au projet/)).toBeVisible();
    await expect(page.getByText("Montant conservé : 50,000 TND")).toBeVisible();
    await openTab(page, "Finance");
    await expect(
      page.getByRole("button", { name: /^Enregistrer un (acompte|paiement)$/ }),
    ).toHaveCount(0);
    let rows = await actionRows(page, number);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Rembourser le client");
    await expect(rows.locator("td.amt")).toHaveText(amount("150,000"));

    await page.goto(path);
    await quoteReady(page);
    await page.locator(".dhead").getByRole("button", { name: "Rembourser le client" }).click();
    await expect(drawer(page).locator("#ra")).toHaveValue("150,000");
    await drawer(page).getByRole("button", { name: "Enregistrer le remboursement" }).click();
    await expect(drawer(page)).toHaveCount(0);
    await openTab(page, "Finance");
    await expect(moneyRow(page, "Remboursé au client")).toContainText(amount("150,000"));
    await expect(moneyRow(page, "Encaissé")).toContainText(amount("50,000"));
    rows = await actionRows(page, number);
    await expect(rows).toHaveCount(0);
  });
});

test("mobile 390: refund and cancellation drawers fit", async ({ page }, info) => {
  test.skip(!info.project.name.startsWith("mobile"), "mobile only");
  const c = await newCustomer("mobile");
  const { path } = await acceptedQuote(page, c.name, "mobile");
  await recordCash(page, "100");
  await page.goto(path);
  await quoteReady(page);
  // Reachable in the workspace itself (the header actions are desktop-only on this page).
  await openTab(page, "Finance");
  await page.locator("main").getByRole("button", { name: "Annuler le chantier" }).click();
  await expect(drawer(page).locator("#cjr")).toBeVisible();
  expect((await horizontalOverflow(page)).overflows).toBe(false);
  await drawer(page).locator("#cjr").fill("0");
  await drawer(page).locator("#cjm").fill("Test mobile");
  await drawer(page).getByRole("button", { name: "Annuler le chantier" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await page.locator(".dhead").getByRole("button", { name: "Rembourser le client" }).click();
  await expect(drawer(page).locator("#ra")).toHaveValue("100,000");
  expect((await horizontalOverflow(page)).overflows).toBe(false);
});
