import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { storageStateFor } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";

// T002a: authenticated "before" baseline at 1440, 390 and 360 px.
// It records the current state as evidence (screenshot + findings JSON per route). Accessibility and
// overflow findings are data for the UX phases, not failures here; the gates live in T140 onward.
// The test fails only if the page cannot be reached or does not render.
const ROUTES = [
  "/dashboard",
  "/customers",
  "/products",
  "/quotes",
  "/quotes/new",
  "/work",
  "/invoices",
  "/delivery-notes",
  "/follow-ups",
  "/settings",
];
// List rows navigate through onClick handlers (not links), so open a known seeded record by its text.
const DETAILS: { list: string; row: string }[] = [
  { list: "/customers", row: "Clinique Ennour" },
  { list: "/quotes", row: "Clinique Ennour : façade principale" },
  { list: "/invoices", row: "FAC-26-3101" },
  { list: "/delivery-notes", row: "BL-26-5101" },
];
const SHOTS =
  "Artissant-One-Specification/specs/001-commercial-readiness/ux-audit/screenshots/baseline";

test.use({ storageState: storageStateFor("atlas-owner") });
// axe + full-page capture per route is slow under parallel workers.
test.describe.configure({ timeout: 60_000 });

async function record(page: Page, name: string, projectName: string) {
  await settled(page);
  const dir = `${SHOTS}/${projectName}`;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });

  const overflow = await horizontalOverflow(page);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const findings = {
    route: new URL(page.url()).pathname,
    viewport: page.viewportSize(),
    overflow,
    axe: axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })),
  };
  writeFileSync(`${dir}/${name}.json`, JSON.stringify(findings, null, 2) + "\n");
  test.info().annotations.push({
    type: "findings",
    description: `overflow=${overflow.overflows} axe=${findings.axe.map((a) => a.id).join(",") || "none"}`,
  });
}

for (const route of ROUTES) {
  test(`baseline ${route}`, async ({ page }, info) => {
    await page.goto(route);
    await record(page, route.slice(1).replaceAll("/", "-"), info.project.name);
  });
}

for (const { list, row } of DETAILS) {
  test(`baseline ${list}/:id`, async ({ page }, info) => {
    await page.goto(list);
    await settled(page);
    await page.getByText(row, { exact: false }).first().click();
    await expect(page).toHaveURL(new RegExp(`${list}/[0-9a-f-]{36}`));
    await record(page, `${list.slice(1)}-detail`, info.project.name);
  });
}
