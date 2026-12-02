import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { DEMO_PASSWORD, storageStateFor, type DemoUser } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// Release validation: behaviour that must hold from every entry point and for every role, on the demo
// workshops. Nothing here changes demo data: follow-ups are opened and dismissed with "Pas encore", and
// WhatsApp is stubbed so no message can leave the browser.

const env = loadEnv("qa", process.cwd(), "");
test.describe.configure({ timeout: 90_000 });

function clientFor(user: DemoUser) {
  const state = JSON.parse(readFileSync(storageStateFor(user), "utf8")) as {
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

/** An overdue, issued invoice of the signed-in workshop whose customer can receive WhatsApp. */
async function overdueInvoice(db: SupabaseClient) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date());
  const { data, error } = await db
    .from("invoices")
    .select("id, invoice_number, customer_id, balance, due_date, customers(name, phone, whatsapp)")
    .not("invoice_number", "is", null)
    .is("cancelled_at", null)
    .lt("due_date", today)
    .gt("balance", 0)
    .order("due_date");
  expect(error).toBeNull();
  const inv = (data ?? []).find((i) => {
    const c = i.customers as unknown as { phone: string | null; whatsapp: string | null } | null;
    return !!(c?.whatsapp || c?.phone);
  });
  expect(inv, "the demo workshop has an overdue invoice to follow up").toBeTruthy();
  return inv!;
}

const followUps = async (db: SupabaseClient, invoiceId: string) => {
  const { count, error } = await db
    .from("follow_ups")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId);
  expect(error).toBeNull();
  return count ?? 0;
};

/** No external navigation: window.open only records the URL it was given. */
async function stubWhatsApp(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((url?: string | URL) => {
      (window as unknown as { __opened: string[] }).__opened.push(String(url));
      return null;
    }) as typeof window.open;
  });
}

/** The relance drawer: reference, amount, tones; opening WhatsApp records nothing until confirmed. */
async function checkComposer(
  page: Page,
  invoiceNumber: string,
  db: SupabaseClient,
  invoiceId: string,
) {
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: `Relancer ${invoiceNumber}` })).toBeVisible();
  const message = drawer.locator("textarea#waMsg");
  const messages: string[] = [];
  for (const tone of ["Amical", "Ferme", "Dernier rappel"]) {
    await drawer.getByRole("button", { name: tone, exact: true }).click();
    const text = await message.inputValue();
    expect(text, tone).toContain(invoiceNumber);
    expect(text, tone).toMatch(/\d[\d\s\u202f]*,\d{3} TND/);
    messages.push(text);
  }
  expect(new Set(messages).size, "each tone has its own template").toBe(3);

  const before = await followUps(db, invoiceId);
  await drawer.getByRole("button", { name: "Ouvrir WhatsApp" }).click();
  await expect(drawer.getByRole("heading", { name: "Contact effectué ?" })).toBeVisible();
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened.at(-1)).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  expect(await followUps(db, invoiceId), "opening WhatsApp records nothing").toBe(before);
  await drawer.getByRole("button", { name: "Pas encore" }).click();
  await expect(page.getByText("Rien n'a été enregistré")).toBeVisible();
  expect(await followUps(db, invoiceId), "declining records nothing").toBe(before);
}

test.describe("follow-ups: one composer from every entry point", () => {
  test.use({ storageState: storageStateFor("atlas-owner") });

  test("invoice page, customer page, Home and Actions", async ({ page }) => {
    const db = clientFor("atlas-owner");
    const inv = await overdueInvoice(db);
    const no = inv.invoice_number!;
    await stubWhatsApp(page);

    await page.goto(`/invoices/${inv.id}`);
    await settled(page);
    await page
      .getByRole("button", { name: /^Relancer/ })
      .first()
      .click();
    await checkComposer(page, no, db, inv.id);

    await page.goto(`/customers/${inv.customer_id}`);
    await settled(page);
    await page
      .getByRole("button", { name: /Relancer/ })
      .first()
      .click();
    const customerDrawer = page
      .getByRole("dialog")
      .getByRole("heading", { name: /^Relancer FAC-/ });
    await expect(customerDrawer).toBeVisible();
    const customerNo = (await customerDrawer.textContent())!.replace("Relancer ", "").trim();
    const { data: customerInv } = await db
      .from("invoices")
      .select("id")
      .eq("invoice_number", customerNo)
      .single();
    await checkComposer(page, customerNo, db, customerInv!.id);

    for (const path of ["/dashboard", "/actions"]) {
      await page.goto(path);
      await settled(page);
      const row = page.getByRole("row", { name: /Relancer la facture/ }).first();
      await expect(row, `${path} lists an invoice follow-up`).toBeVisible();
      await row.click();
      const heading = page.getByRole("dialog").getByRole("heading", { name: /^Relancer FAC-/ });
      await expect(heading).toBeVisible();
      const rowNo = (await heading.textContent())!.replace("Relancer ", "").trim();
      const { data: rowInv } = await db
        .from("invoices")
        .select("id")
        .eq("invoice_number", rowNo)
        .single();
      await checkComposer(page, rowNo, db, rowInv!.id);
    }
  });
});

test.describe("roles in the interface", () => {
  test.describe("Sales", () => {
    test.use({ storageState: storageStateFor("atlas-sales") });
    test("no payment, member or subscription management; quotes stay available", async ({
      page,
    }) => {
      const inv = await overdueInvoice(clientFor("atlas-sales"));
      await page.goto(`/invoices/${inv.id}`);
      await settled(page);
      await expect(page.getByRole("button", { name: "Encaisser" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Paiement$/ })).toHaveCount(0);
      await page.goto("/settings");
      await settled(page);
      await expect(page.getByRole("heading", { name: "Équipe" })).toHaveCount(0);
      await page.goto("/settings/subscription");
      await settled(page);
      await expect(
        page.getByRole("button", { name: /Activer mon abonnement|Renouveler/ }),
      ).toHaveCount(0);
      await page.goto("/quotes");
      await settled(page);
      await expect(page.getByRole("link", { name: /nouveau devis/i }).first()).toBeVisible();
    });
  });

  test.describe("Admin", () => {
    test.use({ storageState: storageStateFor("atlas-admin") });
    test("records payments, but does not manage members", async ({ page }) => {
      const inv = await overdueInvoice(clientFor("atlas-admin"));
      await page.goto(`/invoices/${inv.id}`);
      await settled(page);
      await expect(page.getByRole("button", { name: "Encaisser" })).toBeVisible();
      await page.goto("/settings");
      await settled(page);
      await expect(page.getByRole("heading", { name: "Équipe" })).toHaveCount(0);
    });
  });

  test.describe("Owner", () => {
    test.use({ storageState: storageStateFor("atlas-owner") });
    test("manages members", async ({ page }) => {
      await page.goto("/settings");
      await settled(page);
      await expect(page.getByRole("heading", { name: "Équipe" })).toBeVisible();
    });
  });
});

test.describe("platform administration is separate from workshop roles", () => {
  for (const user of ["atlas-admin", "atlas-sales", "carthage-owner"] as const) {
    test.describe(user, () => {
      test.use({ storageState: storageStateFor(user) });
      test(`${user} is refused by /platform and by the platform API`, async ({ page }) => {
        await page.goto("/platform");
        await expect(page.getByRole("heading", { name: "Accès réservé" })).toBeVisible();
        const { error } = await clientFor(user).rpc("platform_dashboard");
        expect(error?.details).toBe("forbidden_role");
      });
    });
  }

  test("a platform operator sees no workshop business data and needs MFA", async () => {
    // Password session only (aal1) of the automation operator: never the personal QA operator.
    const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: signIn } = await db.auth.signInWithPassword({
      email: "platform.automation@demo.artissant.test",
      password: DEMO_PASSWORD,
    });
    expect(signIn).toBeNull();
    for (const table of ["customers", "quotes", "invoices", "payments", "follow_ups"] as const) {
      const { data, error } = await db.from(table).select("id").limit(5);
      expect(error, table).toBeNull();
      expect(data, `${table} rows visible to the operator`).toHaveLength(0);
    }
    const { error } = await db.rpc("platform_list_workshops", {
      p_search: undefined,
      p_status: undefined,
    });
    expect(error?.details).toBe("mfa_required");
    await db.auth.signOut();
  });
});

test.describe("unauthenticated access", () => {
  test("app and platform routes send to the login page, keeping the platform target", async ({
    page,
  }) => {
    for (const path of ["/dashboard", "/invoices", "/settings/subscription"]) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/login$/);
    }
    await page.goto("/platform/workshops");
    await expect(page).toHaveURL(/\/login\?redirect=%2Fplatform%2Fworkshops$/);
    await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
  });
});
