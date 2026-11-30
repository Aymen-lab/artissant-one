import { expect, type Page } from "@playwright/test";

// The SSR shell renders "Chargement." and the client router then re-commits the same URL.
// Wait for that hand-over so assertions (especially absence checks) run against the hydrated page.
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByText(/^Chargement/)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("h1, h2").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}
