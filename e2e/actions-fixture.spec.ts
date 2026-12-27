import { expect, test, type Page } from "@playwright/test";
import { openActions } from "./fixtures/actions";
import { DEMO_PASSWORD } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";

// I4 validation of the daily queue (D17.12) on a clean, isolated workshop: "Atelier Actions QA (démo)",
// created by `node scripts/qa-actions-fixtures.mjs` (supabase/qa/actions-fixtures.sql), one customer per
// scenario. Opt-in: QA_ACTIONS_FIXTURE=1 (the regular suite does not depend on the fixture).
test.skip(
  process.env.QA_ACTIONS_FIXTURE !== "1",
  "set QA_ACTIONS_FIXTURE=1 after applying the fixture",
);
test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 180_000 });

const SHOTS = "docs/audit/workflow-simplification/screens/i5";
const GROUPS = ["Urgent", "À venir cette semaine", "Plus tard"] as const;
type Group = (typeof GROUPS)[number];

// Expected queue per D17.4 / D17.7 / D17.12: customer → the titles of its rows, by group.
const EXPECTED: Record<string, Partial<Record<Group, RegExp[]>>> = {
  "S01 Décision attendue": { "À venir cette semaine": [/décision/i] },
  "S02 Acompte sans échéance": { "Plus tard": [/acompte/i] },
  "S03 Acompte en retard": { Urgent: [/acompte|relance/i] },
  "S04 Acompte cette semaine": { "À venir cette semaine": [/acompte/i] },
  "S05 Acompte plus tard": { "Plus tard": [/acompte/i] },
  // The pending cheque covers the advance; no balance is asked before the work is realised.
  "S06 Chèque à encaisser": { Urgent: [/chèque/i] },
  "S07 Chèque rejeté": { Urgent: [/rejeté/i] },
  "S08 Promesse non tenue": { Urgent: [/promesse/i] },
  "S09 Facture à émettre": { "À venir cette semaine": [/facture/i] },
  "S10 Brouillon de facture": { "À venir cette semaine": [/facture/i], "Plus tard": [/solde/i] },
  "S11 Chantier annulé": { Urgent: [/rembourser/i] },
  "S12 Avenant envoyé": { "À venir cette semaine": [/avenant/i], "Plus tard": [/acompte/i] },
  "S13 Brouillon": {},
  "S14 Refusé": {},
};

async function signIn(page: Page) {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await page.locator('input[type="email"]').first().fill("owner.actions@demo.artissant.test");
    await page.locator('input[type="password"]').first().fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
  }).toPass({ timeout: 45_000 });
  await settled(page);
}

async function queue(page: Page) {
  const out: { group: Group; text: string }[] = [];
  for (const group of GROUPS) {
    const region = page.getByRole("region", { name: group });
    if ((await region.count()) === 0) continue;
    for (const text of await region.locator("tbody tr.row").allInnerTexts())
      out.push({ group, text: text.replace(/\s+/g, " ").trim() });
  }
  return out;
}

test("clean workshop: every scenario lands in its D17.12 group, nothing else", async ({
  page,
}, info) => {
  test.skip(!["desktop-1440", "mobile-390"].includes(info.project.name), "1440 and 390");
  await signIn(page);
  await openActions(page);
  const rows = await queue(page);
  await info.attach("queue.json", {
    body: JSON.stringify(rows, null, 2),
    contentType: "application/json",
  });
  console.log(
    `[${info.project.name}] queue:\n${rows.map((r) => `  ${r.group} | ${r.text}`).join("\n")}`,
  );

  // Every row belongs to a fixture scenario and matches one expected title in the expected group.
  const seen = new Map<string, number>();
  for (const r of rows) {
    const customer = Object.keys(EXPECTED).find((c) => r.text.includes(c));
    expect(customer, `row of an unknown customer: ${r.text}`).toBeTruthy();
    const wanted = EXPECTED[customer!][r.group] ?? [];
    expect(
      wanted.some((re) => re.test(r.text)),
      `${customer}: unexpected row in ${r.group}: ${r.text}`,
    ).toBe(true);
    seen.set(customer!, (seen.get(customer!) ?? 0) + 1);
  }
  // And every expected row is there.
  for (const [customer, groups] of Object.entries(EXPECTED)) {
    const n = Object.values(groups).reduce((s, list) => s + (list?.length ?? 0), 0);
    expect(seen.get(customer) ?? 0, `${customer}: row count`).toBe(n);
  }

  // I5: a broken promise before realisation asks for the missing advance only (595, not 1 190).
  const promise = rows.find((r) => r.text.includes("S08 Promesse non tenue"))!;
  expect(promise.text).toMatch(/595,000$/);
  // I5: no invented date: undated amounts read "Sans échéance"; real dates stay.
  const noDeadline = /sans échéance/i;
  for (const r of rows.filter((x) => x.group === "Plus tard")) {
    const undated = !r.text.includes("S05 Acompte plus tard");
    expect(noDeadline.test(r.text), `${r.text}`).toBe(undated);
  }
  expect(rows.find((r) => r.text.includes("S04 Acompte cette semaine"))!.text).not.toMatch(
    noDeadline,
  );

  expect((await horizontalOverflow(page)).overflows).toBe(false);
  await page.screenshot({
    path: `${SHOTS}/${info.project.name}-actions-queue.png`,
    fullPage: true,
  });

  // The Urgent KPI and the Home figures agree with the queue.
  const urgent = rows.filter((r) => r.group === "Urgent").length;
  await expect(page.locator(".kpi", { hasText: "Urgent" }).locator(".v")).toHaveText(
    String(urgent),
  );
});
