import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import { expect, test } from "./fixtures/tap-counter";

// T140 (UXR-001, UXR-012, UXR-013, UXR-014): Phase 1B experience acceptance on the shell.
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 90_000 });

const LIST_ROUTES = [
  "/dashboard",
  "/customers",
  "/quotes",
  "/invoices",
  "/follow-ups",
  "/delivery-notes",
  "/settings/catalogue",
];
const BOTTOM: { label: string; path: RegExp }[] = [
  { label: "Accueil", path: /\/dashboard$/ },
  { label: "Clients", path: /\/customers$/ },
  { label: "Devis", path: /\/quotes$/ },
  { label: "Factures", path: /\/invoices$/ },
];
const MORE: { label: string; path: RegExp }[] = [
  { label: "Actions", path: /\/follow-ups$/ },
  { label: "Catalogue", path: /\/settings\/catalogue$/ },
  { label: "Documents", path: /\/delivery-notes$/ },
  { label: "Paramètres", path: /\/settings$/ },
];

const isMobile = (name: string) => name.startsWith("mobile");
const bottomBar = (page: Page) =>
  page.getByRole("navigation", { name: "Navigation principale" }).last();

test.describe("mobile shell", () => {
  test.skip(({ isMobile }) => !isMobile, "bottom bar is mobile only");

  test("each primary module is one tap from the bottom bar", async ({ page, budget }) => {
    await page.goto("/settings");
    await settled(page);
    for (const item of BOTTOM) {
      await budget.reset();
      await bottomBar(page).getByRole("link", { name: item.label, exact: true }).click();
      await expect(page).toHaveURL(item.path);
      await settled(page);
      expect(await budget.taps(), `${item.label} taps`).toBe(1);
    }
  });

  test("the Plus sheet opens in one tap, lists the other modules and closes with Esc", async ({
    page,
    budget,
  }) => {
    await page.goto("/dashboard");
    await settled(page);
    const plus = bottomBar(page).getByRole("button", { name: /^Plus/ });
    await expect(plus).toHaveAttribute("aria-expanded", "false");
    // Closed drawer: none of its links exist, so nothing in it is focusable.
    await expect(page.getByRole("link", { name: /^Catalogue/ })).toHaveCount(0);

    for (const item of MORE) {
      await budget.reset();
      await plus.click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      expect(await budget.taps()).toBe(1);
      await sheet.getByRole("link", { name: new RegExp(`^${item.label}`) }).click();
      await expect(page).toHaveURL(item.path);
      await settled(page);
      expect(await budget.taps(), `${item.label} taps`).toBe(2);
    }

    await plus.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(plus).toHaveAttribute("aria-expanded", "false");
  });

  test("shell targets are at least 44 px", async ({ page }) => {
    await page.goto("/quotes");
    await settled(page);
    const targets = [];
    for (const target of [
      ...(await bottomBar(page).locator("a, button").all()),
      ...(await page.locator("header a, header button").all()),
    ]) {
      if (await target.isVisible()) targets.push(target);
    }
    expect(targets.length).toBeGreaterThanOrEqual(6);
    for (const target of targets) {
      const name = (await target.getAttribute("aria-label")) ?? (await target.innerText());
      const box = await target.boundingBox();
      expect(box, name).not.toBeNull();
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
      expect(box!.width, name).toBeGreaterThanOrEqual(44);
    }
    await bottomBar(page).getByRole("button", { name: /^Plus/ }).click();
    for (const item of await page.getByRole("dialog").locator("a, button").all()) {
      const box = await item.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("desktop shell", () => {
  test.skip(({ isMobile }) => isMobile, "rail is desktop only");

  test("the rail holds the six modules and marks the current one", async ({ page }) => {
    await page.goto("/quotes");
    await settled(page);
    const rail = page.getByRole("navigation", { name: "Navigation principale" }).first();
    for (const label of ["Accueil", "Clients", "Devis", "Factures", "Actions"]) {
      await expect(rail.getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Paramètres", exact: true })).toBeVisible();
    await expect(rail.getByRole("link", { name: "Devis", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("every width", () => {
  test("one page header: a single h1 on each list route", async ({ page }) => {
    for (const route of LIST_ROUTES) {
      await page.goto(route);
      await settled(page);
      await expect(page.locator("h1"), route).toHaveCount(1);
      await expect(page.locator("h1")).toBeVisible();
    }
  });

  test("no horizontal overflow on list routes", async ({ page }) => {
    for (const route of LIST_ROUTES) {
      await page.goto(route);
      await settled(page);
      const overflow = await horizontalOverflow(page);
      expect(overflow.overflows, `${route} ${overflow.scrollWidth}/${overflow.clientWidth}`).toBe(
        false,
      );
    }
  });

  test("axe: no contrast or label violations on the shell and lists", async ({ page }) => {
    for (const route of LIST_ROUTES) {
      await page.goto(route);
      await settled(page);
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      const blocking = result.violations.filter((v) =>
        [
          "color-contrast",
          "label",
          "button-name",
          "link-name",
          "aria-command-name",
          "select-name",
          "nested-interactive",
        ].includes(v.id),
      );
      expect(
        blocking.map(
          (v) => `${route} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
      ).toEqual([]);
    }
  });

  test("quickstart gate: Tab shows the 2 px teal focus ring and no PVALUX remains", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    for (const route of LIST_ROUTES) {
      await page.goto(route);
      await settled(page);
      expect(await page.content(), route).not.toContain("PVALUX");
    }
    await expect(page).toHaveTitle(/Artissant-One/);
    await page.goto("/quotes");
    await settled(page);
    // First Tab reaches the skip link; the next ones walk real controls.
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Tab");
      // Rail links animate colours (transition-colors): read the ring once it has settled.
      await page.waitForTimeout(250);
      const ring = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        return { width: style.outlineWidth, style: style.outlineStyle, color: style.outlineColor };
      });
      expect(ring, `Tab ${i + 1}`).not.toBeNull();
      expect(ring!.style).toBe("solid");
      expect(ring!.width).toBe("2px");
      // --teal (#0E7C66), reported in its OKLCH source form.
      expect(ring!.color).toMatch(/^(oklch\(0\.5246 0\.0966 174\.06\)|rgb\(14, 124, 102\))$/);
    }
  });

  test("redirects keep old links working", async ({ page }) => {
    for (const [from, to] of [
      ["/work", /\/quotes\?filter=accepted$/],
      ["/products", /\/settings\/catalogue$/],
      ["/home", /\/dashboard$/],
      ["/actions", /\/follow-ups$/],
    ] as const) {
      await page.goto(from);
      await expect(page).toHaveURL(to);
    }
  });

  test("list filters survive opening a record and coming back", async ({ page }) => {
    await page.goto("/quotes?filter=accepted");
    await settled(page);
    await expect(page.getByRole("button", { name: /^Acceptés/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.locator('section[aria-label="Liste des devis"] li a').first().click();
    await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}/);
    await settled(page);
    await page.goBack();
    await expect(page).toHaveURL(/filter=accepted/);
    await expect(page.getByRole("button", { name: /^Acceptés/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("quote header: the primary action and the next step agree", async ({ page }) => {
    await page.goto("/quotes");
    await settled(page);
    const links = page.locator('section[aria-label="Liste des devis"] li a[href^="/quotes/"]');
    const count = Math.min(await links.count(), 4);
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      await page.goto("/quotes");
      await settled(page);
      await links.nth(i).click();
      await settled(page);
      const summary = page.getByRole("region", { name: "Synthèse du devis" });
      const step = (await summary.getByTestId("next-step").innerText()).trim();
      const primary = summary.getByTestId("primary-action");
      // One primary at most; when present, the next-step text is its label (T135).
      expect(await primary.count()).toBeLessThanOrEqual(1);
      if ((await primary.count()) === 1) expect((await primary.innerText()).trim()).toBe(step);
      else expect(step.length).toBeGreaterThan(0);
    }
  });
});
