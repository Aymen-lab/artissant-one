import { expect, test } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";
import {
  acceptQuote,
  amount,
  createQuote,
  drawer,
  openTab,
  recordChequeAdvance,
  rowState,
  sendQuote,
} from "./fixtures/quote-flow";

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

  const reference = `CHQ-${Date.now()}`;
  await createQuote(page, `E2E flux ${Date.now()}`, async (p) => {
    await p.locator("#fnote").fill("Délai 3 semaines après acompte");
    await p
      .getByRole("group", { name: "Acompte demandé" })
      .getByRole("button", { name: "En %" })
      .click();
    await p.getByLabel("Pourcentage d'acompte").fill("30");
    // 1.8 m² × 300 = 540.000 HT, TVA 19 % = 102.600, TTC 642.600; 30 % = 192.780
    const totals = p.locator(".side-sticky .totals");
    await expect(totals).toContainText(amount("642,600"));
    await expect(totals).toContainText(amount("192,780"));
  });
  const sent = page.locator("ul.tl li", { hasText: "Devis envoyé" });
  await expect(sent).toHaveCount(0);
  await expect(page.locator(".mcard", { hasText: "Argent du chantier" })).toContainText(
    amount("642,600"),
  );

  // Send: explicit confirmation freezes the revision.
  await sendQuote(page);
  // I5 (D17.14): the first version carries no "R1".
  await expect(sent).toBeVisible();
  await expect(sent).not.toContainText("R1");

  // Accept with a photo as evidence.
  await acceptQuote(page, { name: "devis-signe.png", mimeType: "image/png", buffer: PNG });

  await openTab(page, "Aperçu");
  await expect(page.locator("dl.dl div", { hasText: "Accepté par" })).toContainText("M. Ben Salah");
  await openTab(page, "Devis");
  await expect(page.getByRole("heading", { name: "Justificatif d'acceptation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "devis-signe.png" })).toBeVisible();

  // Finance: requested advance shown, then a cheque that stays pending until collected.
  await openTab(page, "Finance");
  await expect(page.locator(".mrow", { hasText: "Acompte demandé" })).toContainText(
    amount("192,780"),
  );
  const row = await recordChequeAdvance(page, reference);
  await expect(rowState(row, "En attente")).toBeVisible();

  await row.getByRole("button", { name: "Confirmer l'encaissement" }).click();
  await expect(rowState(row, "Encaissé")).toBeVisible();

  // Wrong amount: correct it with a linked replacement in one step.
  await row.getByRole("button", { name: "Plus d'actions" }).click();
  await row.getByRole("menuitem", { name: "Corriger" }).click();
  const sheet = drawer(page);
  await sheet.getByLabel("Motif de la correction *").fill("Erreur de saisie");
  await sheet.getByLabel("Montant correct (TND)").fill("180");
  await sheet
    .getByRole("group", { name: "Mode de paiement" })
    .getByRole("button", { name: "Espèces" })
    .click();
  await sheet.getByRole("button", { name: "Corriger", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(rowState(row, "Corrigé")).toBeVisible();
  const replacement = page
    .getByRole("row")
    .filter({ hasText: "Espèces" })
    .filter({ hasText: amount("180,000") });
  await expect(rowState(replacement, "Encaissé")).toBeVisible();
  await settled(page);
});
