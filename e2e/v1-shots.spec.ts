import { expect, test } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// Visual check of the V1 screens on a phone after data has loaded (not part of the regression).
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 120_000 });

test("phone shots", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-390");
  const dir = "e2e/.results/v1-shots";
  page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 300)));
  page.on(
    "response",
    (r) => r.status() >= 400 && console.log("HTTP", r.status(), r.url().slice(0, 200)),
  );
  await page.goto("/dashboard");
  await settled(page);
  await expect(page.getByRole("heading", { name: /traiter/i })).toBeVisible({ timeout: 45_000 });
  await page.screenshot({ path: `${dir}/home.png` });

  await page.goto("/quotes/new");
  await settled(page);
  await page.locator("#line-0-dim-width").fill("1200");
  await page.locator("#line-0-dim-height").fill("1500");
  await page.locator("#line-0-dim-width").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${dir}/quote-line.png` });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.goto("/invoices");
  await settled(page);
  await page.locator("a[href^='/invoices/']").first().click();
  await settled(page);
  await expect(page.getByText("Encaissé").first()).toBeVisible();
  await page.screenshot({ path: `${dir}/invoice.png`, fullPage: true });
});
