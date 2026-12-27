import { expect, test } from "@playwright/test";
import { openActions } from "./fixtures/actions";
import { storageStateFor } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";

// I3: one ranked action list behind Home, Actions and the sidebar badge; Actions is a daily queue
// (Urgent open, "À venir" and "Plus tard" collapsed); the relance status is derived, not chosen.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 180_000 });

const kpi = (page: import("@playwright/test").Page, label: string) =>
  page.locator(".kpi", { hasText: label }).locator(".v");

test("daily queue: Urgent open, other groups collapsed, same figures as Home and the badge", async ({
  page,
  isMobile,
}) => {
  await page.goto("/follow-ups");
  await settled(page);
  await expect(page.getByText("Chargement…")).toHaveCount(0);

  const urgent = page.getByRole("region", { name: "Urgent" });
  await expect(urgent).toBeVisible();
  await expect(urgent.locator("tbody tr.row").first()).toBeVisible();
  for (const name of ["À venir cette semaine", "Plus tard"]) {
    const section = page.getByRole("region", { name });
    if ((await section.count()) === 0) continue;
    await expect(section.getByRole("button", { name: /^Afficher \(\d+\)$/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(section.locator("tbody tr.row")).toHaveCount(0);
  }

  // The Urgent KPI is the number of urgent rows, and the sidebar badge shows the same number.
  const urgentRows = await urgent.locator("tbody tr.row").count();
  await expect(kpi(page, "Urgent")).toHaveText(String(urgentRows));
  if (!isMobile) {
    const badge = page.locator("nav a", { hasText: "Actions" }).locator(".n");
    await expect(badge).toContainText(String(urgentRows));
  }

  // "Montant en retard" is the same figure as Home "Paiements en retard".
  const lateHere = (await kpi(page, "Montant en retard").textContent())!.trim();
  await page.goto("/dashboard");
  await settled(page);
  const homeLate = page.locator(".stat", { hasText: "Paiements en retard" });
  await expect(homeLate).toContainText(lateHere.replace(/\s*TND$/, ""));

  // Expanding shows the collapsed rows; nothing overflows at 390.
  await openActions(page);
  expect((await horizontalOverflow(page)).overflows).toBe(false);
});

test("relance drawer: no status to choose", async ({ page }) => {
  await openActions(page, "relance");
  const row = page.locator("tbody tr.row").first();
  await expect(row).toBeVisible();
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: /^Relancer / })).toBeVisible();
  await expect(sheet.getByLabel("Statut")).toHaveCount(0);
  await expect(sheet.getByLabel("Promesse de paiement")).toBeVisible();
  await page.keyboard.press("Escape");
});
