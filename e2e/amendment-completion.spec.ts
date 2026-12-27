import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { storageStateFor } from "./fixtures/demo-users";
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

const env = loadEnv("qa", process.cwd(), "");
const SHOTS = "docs/audit/workflow-simplification/screens/i4";
mkdirSync(SHOTS, { recursive: true });
const today = () => new Date().toISOString().slice(0, 10);

function api() {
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

/**
 * Accepted job for a new customer: Porte 2 × 100 + Fenêtre 1 × 300 (piece), VAT 19 %, optional
 * billed pose. Returns the root path.
 */
async function acceptedJob(label: string, pose = 0) {
  const db = api();
  const name = `E2E I4 ${label} ${Date.now()}`;
  const customer = await db.rpc("create_customer", {
    p_payload: { name, customer_type: "particulier", phone: "+216 20 123 456" },
    p_allow_duplicate: true,
  });
  expect(customer.error).toBeNull();
  const customerId = (customer.data as { id: string }).id;
  const { data: row } = await db
    .from("customers")
    .select("company_id")
    .eq("id", customerId)
    .single();
  const companyId = row!.company_id;
  const quote = await db.rpc("create_quote_with_lines", {
    p_company_id: companyId,
    p_customer_id: customerId,
    p_project_name: name,
    p_notes: null as unknown as string,
    p_conditions: null as unknown as string,
    p_discount: 0,
    p_transport: 0,
    p_installation: pose,
    p_tax_rate: 19,
    p_created_by: null as unknown as string,
    p_quote_type: "initial",
    p_parent_quote_id: null as unknown as string,
    p_lines: [
      { unit: "piece", quantity: 2, unit_price: 100, description: "Porte" },
      { unit: "piece", quantity: 1, unit_price: 300, description: "Fenêtre" },
    ],
  });
  expect(quote.error).toBeNull();
  const id = (quote.data as { id: string }).id;
  const offered = await db.rpc("offer_quote_revision", {
    p_quote_id: id,
    p_method: "email",
    p_communicated_on: today(),
  });
  expect(offered.error).toBeNull();
  const { data: q } = await db.from("quotes").select("current_revision_id").eq("id", id).single();
  const accepted = await db.rpc("record_quote_acceptance", {
    p_revision_id: q!.current_revision_id!,
    p_acceptance_date: today(),
    p_method: "in_person",
    p_accepting_person: "M. Ben Salah",
  });
  expect(accepted.error).toBeNull();
  return { path: `/quotes/${id}`, id, name };
}

async function shot(page: Page, name: string, info: { project: { name: string } }) {
  expect((await horizontalOverflow(page)).overflows, `${name} overflows`).toBe(false);
  await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png`, fullPage: true });
}

/** Suivi: creates the full-scope delivery note, marks it delivered, and returns to the devis. */
async function deliverEverything(page: Page) {
  await openTab(page, "Suivi");
  const notes = page.locator(".mcard", { hasText: "Bons de livraison / pose" });
  await notes.getByRole("button", { name: "Créer" }).click();
  await drawer(page).getByRole("button", { name: "Créer le bon" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await notes.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/delivery-notes\/[0-9a-f-]{36}/);
  await settled(page);
  await page.locator(".dhead").getByRole("button", { name: "Marquer comme livré" }).click();
  await drawer(page).getByRole("textbox").first().fill("M. Ben Salah");
  await drawer(page).getByRole("button", { name: "Marquer comme livré" }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.locator(".dhead .meta")).toContainText("Livré");
  await page.locator(".dhead .meta").getByRole("link").click();
  await quoteReady(page);
  await openTab(page, "Suivi");
}

/** Entry to create an avenant (absent while one is open); at 390 it sits in the Devis tab. */
function amendEntry(page: Page, isMobile: boolean) {
  if (!isMobile)
    return page.locator("header.bar").getByRole("button", { name: "Avenant", exact: true });
  return page.getByRole("button", { name: "Créer un avenant" });
}

const workCard = (page: Page) => page.locator(".mcard", { hasText: "Actions opérationnelles" });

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
