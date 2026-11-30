import { expect, test as setup } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { DEMO_PASSWORD, DEMO_USERS, storageStateFor, type DemoUser } from "./fixtures/demo-users";
import { settled } from "./fixtures/page-ready";

// Routes compiled on demand by the Vite dev server; visiting them once keeps cold compiles
// out of the measured tests.
const WARM_ROUTES = [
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

// The login form is always exercised for this user; others reuse a stored session while it is
// valid, which keeps repeated runs under the Supabase Auth sign-in rate limit.
const ALWAYS_FORM_LOGIN: DemoUser = "atlas-owner";

function hasFreshSession(user: DemoUser) {
  const file = storageStateFor(user);
  if (!existsSync(file)) return false;
  const state = JSON.parse(readFileSync(file, "utf8")) as {
    origins: { localStorage: { name: string; value: string }[] }[];
  };
  const token = state.origins
    .flatMap((o) => o.localStorage)
    .find((item) => /^sb-.+-auth-token$/.test(item.name));
  if (!token) return false;
  const expiresAt = (JSON.parse(token.value) as { expires_at?: number }).expires_at ?? 0;
  return expiresAt * 1000 - Date.now() > 10 * 60 * 1000;
}

for (const user of Object.keys(DEMO_USERS) as DemoUser[]) {
  setup(`sign in ${user}`, async ({ page }) => {
    setup.setTimeout(180_000);
    if (user !== ALWAYS_FORM_LOGIN && hasFreshSession(user)) {
      setup.info().annotations.push({ type: "session", description: "reused stored session" });
      return;
    }

    await page.goto("/login");
    // The SSR form is visible before hydration; a click before then is silently dropped.
    await page.waitForLoadState("networkidle");
    await expect(async () => {
      await page.locator('input[type="email"]').first().fill(DEMO_USERS[user].email);
      await page.locator('input[type="password"]').first().fill(DEMO_PASSWORD);
      await page.getByRole("button", { name: "Se connecter" }).click();
      await expect(page).not.toHaveURL(/\/login/, { timeout: 10_000 });
    }).toPass({ timeout: 45_000 });
    await page.context().storageState({ path: storageStateFor(user) });

    if (user === ALWAYS_FORM_LOGIN) {
      for (const route of WARM_ROUTES) {
        await page.goto(route);
        await settled(page);
      }
    }
  });
}
