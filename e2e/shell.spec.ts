import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { storageStateFor } from "./fixtures/demo-users";
import { horizontalOverflow } from "./fixtures/no-overflow";
import { settled } from "./fixtures/page-ready";
import { expect, test } from "./fixtures/tap-counter";

// T140 (UXR-001, UXR-012, UXR-013, UXR-014): experience acceptance on the B+ shell (D13.2).
test.use({ storageState: storageStateFor("atlas-owner") });
test.describe.configure({ timeout: 90_000 });

const LIST_ROUTES = [
  "/dashboard",
  "/customers",
  "/quotes",
  "/work",
  "/invoices",
  "/payments",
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
  { label: "Travaux", path: /\/work$/ },
  { label: "Paiements", path: /\/payments$/ },
  { label: "Bons de livraison", path: /\/delivery-notes$/ },
  { label: "Catalogue", path: /\/settings\/catalogue$/ },
  { label: "Paramètres", path: /\/settings$/ },
];
// D13.2 sidebar, in prototype order.
const SIDEBAR = [
  "Accueil",
  "Actions",
  "Clients",
  "Devis",
  "Travaux",
  "Factures",
  "Paiements",
  "Bons de livraison",
  "Catalogue",
  "Paramètres",
];

const bottomBar = (page: Page) => page.getByRole("navigation", { name: "Navigation", exact: true });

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

  test("the sidebar holds the ten modules in order and marks the current one", async ({ page }) => {
    await page.goto("/quotes");
    await settled(page);
    const side = page.getByRole("complementary", { name: "Navigation principale" });
    const labels = await side.locator("nav a").allInnerTexts();
    expect(labels.map((l) => l.split("\n")[0].trim())).toEqual(SIDEBAR);
    await expect(side.locator('nav a[aria-current="page"]')).toHaveText(/^Devis/);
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
        // Customer initials tiles are decorative (aria-hidden) and the name text sits next to
        // them: WCAG 1.4.3 exempts pure decoration from contrast.
        .exclude('.logo[aria-hidden="true"]')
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

  test("quickstart gate: Tab shows the 2 px focus ring and no PVALUX remains", async ({ page }) => {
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
      // B+ (D13): --black (#111111) on light surfaces, --rail-ink (#F3F6FB) in the navy sidebar,
      // reported in OKLCH source form or as rgb().
      expect(ring!.color).toMatch(
        /^(oklch\(0\.1776 0 0\)|rgb\(17, 17, 17\)|oklch\(0\.9723 0\.0074 260\.73\)|rgb\(243, 246, 251\))$/,
      );
    }
  });

  test("redirects keep old links working", async ({ page }) => {
    for (const [from, to] of [
      ["/products", /\/settings\/catalogue$/],
      ["/home", /\/dashboard$/],
      ["/actions", /\/follow-ups$/],
    ] as const) {
      await page.goto(from);
      await expect(page).toHaveURL(to);
    }
  });

  test("list filters survive opening a record and coming back", async ({ page }) => {
    const accepted = page.getByRole("tab", { name: /^Acceptés/ });
    await page.goto("/quotes?filter=accepted");
    await settled(page);
    await expect(accepted).toHaveAttribute("aria-selected", "true");
    // Rows open the quote on click at every width (the "Action" link is desktop only).
    await page.locator("table.tbl tbody tr.row").first().click();
    await expect(page).toHaveURL(/\/quotes\/[0-9a-f-]{36}/);
    await settled(page);
    await page.goBack();
    await expect(page).toHaveURL(/filter=accepted/);
    await expect(accepted).toHaveAttribute("aria-selected", "true");
  });

  test("quote header: one primary action, and it is the list's next step", async ({ page }) => {
    await page.goto("/quotes");
    await settled(page);
    // Prototype rule: the "Action" column and the detail's single black button share one next step.
    // The column is hidden on phones; its links are still in the DOM.
    const actions = page.locator('table.tbl tbody tr.row a[href^="/quotes/"]');
    const count = Math.min(await actions.count(), 4);
    expect(count).toBeGreaterThan(0);
    const steps: { href: string; label: string }[] = [];
    for (let i = 0; i < count; i++) {
      const link = actions.nth(i);
      steps.push({
        href: (await link.getAttribute("href"))!,
        label: (await link.textContent())!.trim(),
      });
    }
    for (const { href, label } of steps) {
      await page.goto(href);
      await settled(page);
      const primary = page
        .locator("header.bar .btn-dark, .dhead .btn-dark")
        .filter({ visible: true });
      if (label === "Voir le devis") {
        // Nothing to do on this quote (archived or invoiced and paid): no primary at all.
        await expect(primary, href).toHaveCount(0);
        continue;
      }
      await expect(primary, href).toHaveCount(1);
      await expect(primary, href).toHaveText(label);
    }
  });
});
