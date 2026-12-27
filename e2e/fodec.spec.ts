import { expect, test, type Page } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { api, deliverEverything } from "./fixtures/jobs";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import { acceptQuote, amount, drawer, openTab, quoteReady, sendQuote } from "./fixtures/quote-flow";

// D18: FODEC on a mixed devis, entered in the editor (the shared Atlas company keeps FODEC 0 %, so
// no other spec changes). Goods 1 000 HT subject to FODEC, a service line 500 HT not subject, discount
// 150: FODEC base 900 → FODEC 9, TVA 19 % on 1 359 = 258.210, TTC 1 617.210, 50 % advance 808.605.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 240_000 });
test.beforeEach(({ page }, info) => {
  void page;
  test.skip(
    !["desktop-1440", "mobile-390"].includes(info.project.name),
    "FODEC runs at 1440 and 390",
  );
});

const SHOTS = "docs/audit/workflow-simplification/screens/fodec";
async function shot(page: Page, name: string, info: { project: { name: string } }) {
  expect((await horizontalOverflow(page)).overflows, `${name} overflows`).toBe(false);
  await page.screenshot({
    path: `${SHOTS}/${info.project.name}-${name}.png`,
    fullPage: true,
    // Evidence only: confirmation toasts would cover the totals in the picture.
    style: "[data-sonner-toaster] { display: none !important; }",
  });
}

async function newCustomer(label: string) {
  const name = `E2E ${label} ${Date.now()}`;
  const { error } = await api().rpc("create_customer", {
    p_payload: { name, customer_type: "particulier", phone: "+216 20 123 456" },
    p_allow_duplicate: true,
  });
  expect(error).toBeNull();
  return name;
}

async function addLine(page: Page, price: string, description: string) {
  await page.getByRole("button", { name: "Ajouter une ligne libre" }).click();
  const line = page.locator("table.editor tbody tr").last();
  await expect(line.getByLabel("Largeur en mm")).toBeFocused();
  await line.getByLabel("Largeur en mm").fill("1000");
  await line.getByLabel("Hauteur en mm").fill("1000");
  await line.getByLabel("Prix unitaire HT").fill(price);
  await line.getByLabel("Description", { exact: true }).fill(description);
  return line;
}

const fodecRow = (scope: ReturnType<Page["locator"]>) =>
  scope.locator("tr, div", { hasText: /^FODEC (\(1 %\)|1 %)/ }).last();

test("mixed devis with FODEC 1 %: editor, document, 50 % advance, issued invoice", async ({
  page,
}, info) => {
  const customer = await newCustomer("FODEC");
  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#fc").selectOption({ label: customer });
  await page.locator("#fp").fill(customer);
  // Company default 0 %: the field is prefilled with it and no FODEC line is shown.
  await expect(page.locator("#ffodec")).toHaveValue("0");
  await addLine(page, "1000", "Fenêtre alu fabriquée à l'atelier");
  const service = await addLine(page, "500", "Dépose de l'ancienne menuiserie");
  await expect(page.getByText("Soumis au FODEC")).toHaveCount(0);

  await page.locator("#ffodec").selectOption("1");
  await expect(page.getByText("Soumis au FODEC")).toHaveCount(2);
  await service.getByLabel("Soumis au FODEC").uncheck();
  await page.locator("#fvat").fill("19");
  await page.locator("#fdisc").fill("150");
  const totals = page.locator(".side-sticky .totals");
  await expect(fodecRow(totals)).toContainText(amount("9,000"));
  await expect(totals.locator(".t")).toContainText(amount("617,210"));
  await expect(totals).toContainText(amount("808,605"));
  await shot(page, "editor-fodec", info);

  await page.locator("header.bar").getByRole("button", { name: "Créer le devis" }).click();
  await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}$/);
  await quoteReady(page);
  const path = new URL(page.url()).pathname;

  // The devis document prints the FODEC line between Total HT and TVA.
  await openTab(page, "Devis");
  const doc = page.locator("table.d-tot").filter({ visible: true }).first();
  await expect(fodecRow(doc)).toContainText(amount("9,000"));
  await expect(doc).toContainText(amount("258,210"));
  await shot(page, "devis-document", info);

  // Reopened, the editor keeps the devis rate and the service line outside the base.
  await page.goto(`${path}/edit`);
  await settled(page);
  await expect(page.locator("#ffodec")).toHaveValue("1");
  await expect(
    page.locator("table.editor tbody tr").nth(1).getByLabel("Soumis au FODEC"),
  ).not.toBeChecked();
  await page.goto(path);
  await quoteReady(page);

  await sendQuote(page);
  await acceptQuote(page);

  await deliverEverything(page);

  // Invoice: same contract amount through the existing settlement; the issued document shows FODEC.
  await openTab(page, "Finance");
  await page
    .locator(".mcard", { hasText: "Facture et encaissement" })
    .getByRole("button", { name: "Préparer la facture finale" })
    .click();
  await expect(drawer(page).locator("dl div", { hasText: "Reste à payer" })).toContainText(
    amount("617,210"),
  );
  await drawer(page).getByRole("button", { name: "Préparer le brouillon" }).click();
  await expect(page).toHaveURL(/\/invoices\/[0-9a-f-]{36}/);
  await settled(page);
  await page.getByRole("button", { name: "Émettre la facture" }).click();
  const issue = drawer(page);
  const type = issue.getByRole("group", { name: "Type de client *" });
  if (await type.isVisible()) await type.getByRole("button", { name: "Particulier" }).click();
  await issue.getByRole("button", { name: "Émettre", exact: true }).click();
  await expect(issue).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: /^FAC-\d{2}-\d+$/ })).toBeVisible();
  await page.getByRole("tab", { name: /^Facture/ }).click();
  const invoice = page.locator("table.d-tot").filter({ visible: true }).first();
  await expect(fodecRow(invoice)).toContainText(amount("9,000"));
  await expect(invoice).toContainText(amount("617,210"));
  await shot(page, "invoice-issued", info);
});
