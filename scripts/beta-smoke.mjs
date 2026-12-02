#!/usr/bin/env node
// Hosted smoke test of the Beta deployment with the synthetic account (no real data).
//
//   cortex secret run --map artissant_beta_synthetic_password=SYNTHETIC_PASSWORD -- node scripts/beta-smoke.mjs <phase>
//
//   blocked    sign-in works; in invitation mode the onboarding refuses to create a workshop (not admitted)
//   workshop   after admission: creates "Atelier Test Synthétique", checks the app shell, logout and login again,
//              the neutral password-reset answer, at 1440 px and 390 px
//
// Records console errors, failed requests and requests to any host other than the Worker and Beta Supabase.
// Screenshots go to e2e/.results/beta-smoke/.
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

const phase = process.argv[2];
if (phase !== "blocked" && phase !== "workshop") {
  console.error("Usage: node scripts/beta-smoke.mjs <blocked|workshop>");
  process.exit(2);
}
const { beta } = JSON.parse(readFileSync("supabase/environments.json", "utf8"));
const BASE = beta.siteUrl;
const SUPABASE_HOST = `${beta.projectRef}.supabase.co`;
const EMAIL = "atelier.test@beta.synthetic.artissant.test";
const PASSWORD = process.env.SYNTHETIC_PASSWORD;
const WORKSHOP = "Atelier Test Synthétique";
if (!/^https:\/\//.test(BASE) || !PASSWORD) {
  console.error("[beta-smoke] beta.siteUrl and SYNTHETIC_PASSWORD are required.");
  process.exit(1);
}
const OUT = "e2e/.results/beta-smoke";
mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

async function session(browser, viewport, label) {
  const context = await browser.newContext({
    viewport,
    locale: "fr-FR",
    timezoneId: "Africa/Tunis",
    ...(viewport.width < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {}),
  });
  const page = await context.newPage();
  const problems = { console: [], failed: [], foreign: new Set() };
  page.on("console", (m) => m.type() === "error" && problems.console.push(m.text().slice(0, 160)));
  page.on("requestfailed", (r) =>
    problems.failed.push(`${r.failure()?.errorText} ${r.url().slice(0, 100)}`),
  );
  page.on("request", (r) => {
    const host = new URL(r.url()).host;
    if (host && host !== new URL(BASE).host && host !== SUPABASE_HOST) problems.foreign.add(host);
  });
  const shot = (name) => page.screenshot({ path: `${OUT}/${label}-${name}.png`, fullPage: false });
  return { context, page, problems, shot };
}

async function signIn(page) {
  await page.goto(`${BASE}/login`);
  await page.waitForLoadState("networkidle");
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.getByLabel("E-mail").fill(EMAIL);
    await page.getByLabel("Mot de passe").fill(PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).last().click();
    try {
      await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 8000 });
      return true;
    } catch {
      /* SSR form before hydration: retry */
    }
  }
  return false;
}

const browser = await chromium.launch();
try {
  for (const [viewport, label] of [
    [{ width: 1440, height: 900 }, "desktop"],
    [{ width: 390, height: 844 }, "m390"],
  ]) {
    const { context, page, problems, shot } = await session(browser, viewport, `${phase}-${label}`);
    check(`${label}: sign-in`, await signIn(page));

    if (phase === "blocked") {
      await page.getByLabel("Nom de l'entreprise").fill("Atelier non admis (synthétique)");
      await page.getByRole("button", { name: "Créer l'atelier" }).click();
      const alert = page.locator(".banner.fault");
      await alert.waitFor({ timeout: 15000 }).catch(() => {});
      check(
        `${label}: workshop refused before admission`,
        /bêta sur invitation/.test(await alert.innerText().catch(() => "")),
      );
      await shot("onboarding-refused");
    } else {
      const onboardingHeading = page.getByRole("heading", { name: "Créez votre atelier" });
      const shell = page.locator("nav, aside nav, [role=navigation]").first();
      await Promise.race([
        onboardingHeading.waitFor({ timeout: 20000 }),
        shell.waitFor({ timeout: 20000 }),
      ]).catch(() => {});
      if (await onboardingHeading.isVisible()) {
        await page.getByLabel("Nom de l'entreprise").fill(WORKSHOP);
        await page.getByLabel("Téléphone").fill("+216 70 000 000");
        await page.getByRole("button", { name: "Créer l'atelier" }).click();
        await onboardingHeading.waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
      }
      await page.waitForLoadState("networkidle");
      const onboardingGone = !(await onboardingHeading.isVisible());
      const body = await page.locator("body").innerText();
      check(
        `${label}: workshop created, app shell shown`,
        onboardingGone && body.includes(WORKSHOP),
        await page.title(),
      );
      check(
        `${label}: no horizontal overflow`,
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      );
      await shot("dashboard");
      for (const path of ["/customers", "/quotes", "/invoices", "/settings"]) {
        await page.goto(`${BASE}${path}`);
        await page.waitForLoadState("networkidle");
        const onboarding = await page
          .getByRole("heading", { name: "Créez votre atelier" })
          .isVisible();
        check(
          `${label}: ${path} renders inside the workshop`,
          !/\/login/.test(page.url()) && !onboarding && (await page.locator("h1").count()) > 0,
          `${page.url().replace(BASE, "")} h1="${(
            await page
              .locator("h1")
              .first()
              .innerText()
              .catch(() => "")
          ).slice(0, 40)}"`,
        );
      }
      // Logout through the auth client, then the app must send /dashboard back to /login.
      await page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith("sb-"))
          .forEach((k) => localStorage.removeItem(k)),
      );
      await page.goto(`${BASE}/dashboard`);
      await page.waitForURL(/\/login/, { timeout: 15000 }).catch(() => {});
      check(`${label}: signed out -> /login`, /\/login/.test(page.url()));
      check(`${label}: sign-in again`, await signIn(page));
      // Password reset request (desktop only: the Free e-mail provider rate-limits these). The synthetic domain is
      // undeliverable, so Supabase rejects it; the UI must still give the neutral answer.
      if (label === "desktop") {
        await page.evaluate(() =>
          Object.keys(localStorage)
            .filter((k) => k.startsWith("sb-"))
            .forEach((k) => localStorage.removeItem(k)),
        );
        await page.goto(`${BASE}/login`);
        await page.waitForLoadState("networkidle");
        await page.getByRole("button", { name: "Mot de passe oublié ?" }).click();
        await page.getByLabel("E-mail").fill(EMAIL);
        await page.getByRole("button", { name: "Envoyer le lien" }).click();
        await page
          .locator(".banner.info, .banner.fault")
          .first()
          .waitFor({ timeout: 15000 })
          .catch(() => {});
        const info = await page
          .locator(".banner.info")
          .innerText()
          .catch(() => "");
        const fault = await page
          .locator(".banner.fault")
          .innerText()
          .catch(() => "");
        check(
          `${label}: neutral reset answer`,
          info.includes("Si un compte existe") || /Trop de tentatives/.test(fault),
          info || fault,
        );
        await shot("reset-requested");
      }
    }

    // Expected: in the refused onboarding, the 403 and the app's log of it; in the reset request to the
    // undeliverable synthetic domain, Supabase's 400/429 and the app's log of it (the UI stays neutral).
    const expected = (text) =>
      (phase === "blocked" && /admission_required|bêta sur invitation|status of 403/.test(text)) ||
      (phase === "workshop" && /password reset request failed|status of (400|429)/.test(text));
    const consoleErrors = problems.console.filter((text) => !expected(text));
    // ERR_ABORTED = a request cancelled by the browser because the page navigated (e.g. after sign-in).
    const aborted = problems.failed.filter((text) => text.startsWith("net::ERR_ABORTED"));
    const failedRequests = problems.failed.filter((text) => !text.startsWith("net::ERR_ABORTED"));
    if (problems.console.length > consoleErrors.length)
      console.log(
        `INFO  ${label}: ${problems.console.length - consoleErrors.length} expected console message(s) (refusal / undeliverable reset)`,
      );
    if (aborted.length)
      console.log(`INFO  ${label}: ${aborted.length} request(s) cancelled by navigation`);
    check(
      `${label}: no unexpected console errors`,
      consoleErrors.length === 0,
      consoleErrors.join(" | "),
    );
    check(`${label}: no failed requests`, failedRequests.length === 0, failedRequests.join(" | "));
    check(
      `${label}: only Worker and Beta Supabase contacted`,
      problems.foreign.size === 0,
      [...problems.foreign].join(", "),
    );
    await context.close();
  }
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok).length;
console.log(`[beta-smoke] ${phase}: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
