import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { loadEnv } from "vite";
import { DEMO_USERS, storageStateFor, type DemoUser } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// SC-009: every role sees its own company's data and nothing from the other company,
// both in the UI and directly against the API (RLS), using the same publishable key as the app.
const OWN_CUSTOMER = {
  "Menuiserie Atlas Alu": "Clinique Ennour",
  "Alu Carthage Fermetures": "Café Sidi Bou",
} as const;
const TENANT_TABLES = [
  "customers",
  "products",
  "quotes",
  "invoices",
  "payments",
  "follow_ups",
  "delivery_notes",
] as const;

const env = loadEnv("qa", process.cwd(), "");
test.describe.configure({ timeout: 60_000 });

// Uses the session stored by auth.setup.ts as a bearer token, so no extra sign-ins are spent.
async function signedInClient(user: DemoUser) {
  const state = JSON.parse(readFileSync(storageStateFor(user), "utf8")) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  const stored = state.origins
    .flatMap((o) => o.localStorage)
    .find((item) => /^sb-.+-auth-token$/.test(item.name));
  expect(stored, `stored session for ${user}`).toBeTruthy();
  const { access_token } = JSON.parse(stored!.value) as { access_token: string };
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${access_token}` } },
  });
}

for (const user of Object.keys(DEMO_USERS) as DemoUser[]) {
  const { company } = DEMO_USERS[user];
  const other =
    company === "Menuiserie Atlas Alu" ? "Alu Carthage Fermetures" : "Menuiserie Atlas Alu";

  test.describe(user, () => {
    test.use({ storageState: storageStateFor(user) });

    test(`UI: sees only ${company} customers`, async ({ page }) => {
      await page.goto("/customers");
      await settled(page);
      await expect(page.getByText(OWN_CUSTOMER[company]).first()).toBeVisible();
      await expect(page.getByText(OWN_CUSTOMER[other])).toHaveCount(0);
    });

    test(`API: RLS limits every tenant table to ${company}`, async () => {
      test.skip(test.info().project.name !== "desktop-1440", "API checks are viewport-independent");
      const client = await signedInClient(user);

      const { data: companies, error } = await client.from("companies").select("id, name");
      expect(error).toBeNull();
      expect(companies?.map((c) => c.name)).toEqual([company]);
      const ownId = companies![0].id;

      for (const table of TENANT_TABLES) {
        const { data, error: readError } = await client.from(table).select("company_id");
        expect(readError, table).toBeNull();
        // seed.sql gives both companies rows in every table except follow_ups (Atlas only).
        if (table !== "follow_ups" || company === "Menuiserie Atlas Alu") {
          expect(data!.length, `${table} has seeded rows`).toBeGreaterThan(0);
        }
        expect(new Set(data!.map((r) => r.company_id)), table).toEqual(
          new Set(data!.length ? [ownId] : []),
        );
      }

      const { data: foreign } = await client
        .from("customers")
        .select("id")
        .eq("name", OWN_CUSTOMER[other]);
      expect(foreign, "other company's customer is invisible").toEqual([]);
    });
  });
}

test("API: a cross-tenant insert is rejected by RLS", async () => {
  test.skip(test.info().project.name !== "desktop-1440", "API checks are viewport-independent");
  const atlas = await signedInClient("atlas-sales");
  const carthage = await signedInClient("carthage-owner");
  const { data: carthageCompany } = await carthage.from("companies").select("id").single();

  const { error } = await atlas
    .from("customers")
    .insert({ company_id: carthageCompany!.id, name: "Intrus inter-société (doit échouer)" });
  expect(error?.code, "RLS violation").toBe("42501");
});
