import { expect, type Page } from "@playwright/test";
import { settled } from "./page-ready";

/**
 * Actions page (daily queue, I3): Urgent is open, "À venir" and "Plus tard" start collapsed.
 * Opens the page (optionally on a category tab) with every group expanded, so rows can be counted.
 */
export async function openActions(page: Page, k?: "relance" | "cheque" | "invoice" | "decision") {
  await page.goto(k ? `/follow-ups?k=${k}` : "/follow-ups");
  await settled(page);
  await expect(page.getByText("Chargement…")).toHaveCount(0);
  const show = page.getByRole("button", { name: /^Afficher \(\d+\)$/ });
  while ((await show.count()) > 0) await show.first().click();
}
