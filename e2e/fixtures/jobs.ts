import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { storageStateFor } from "./demo-users";
import { settled } from "./page-ready";
import { drawer, openTab, quoteReady } from "./quote-flow";

// Jobs set up through the RPCs as the signed-in atlas-owner (same tenant as the browser), so a spec
// spends its time on the journey under test (I4, I5).
const env = loadEnv("qa", process.cwd(), "");
const today = () => new Date().toISOString().slice(0, 10);

/** Supabase client authenticated as atlas-owner (its stored browser session). */
export function api() {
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
export async function acceptedJob(label: string, pose = 0) {
  const db = api();
  const name = `E2E ${label} ${Date.now()}`;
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

/** Suivi: creates the full-scope delivery note, marks it delivered, and returns to the devis. */
export async function deliverEverything(page: Page) {
  await openTab(page, "Suivi");
  const notes = page.locator(".mcard", { hasText: "Bons de livraison / pose" });
  await notes.getByRole("button", { name: "Créer" }).click();
  await drawer(page).getByRole("button", { name: "Créer le bon" }).click();
  await expect(drawer(page)).toHaveCount(0);
  // The "Bon … créé" toast can sit over the new note at 390; a resting mouse pauses its
  // auto-dismiss (no hover on touch screens), so lift the pointer as a finger would.
  await page.mouse.move(0, 0);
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
export function amendEntry(page: Page, isMobile: boolean) {
  if (!isMobile)
    return page.locator("header.bar").getByRole("button", { name: "Avenant", exact: true });
  return page.getByRole("button", { name: "Créer un avenant" });
}

export const workCard = (page: Page) =>
  page.locator(".mcard", { hasText: "Actions opérationnelles" });
