import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "vite";
import { assertTestTarget } from "./scripts/supabase-env-guard.mjs";

// Browser tests run only against the isolated Supabase test project (.env.qa.local).
const env = loadEnv("qa", process.cwd(), "");
assertTestTarget(
  {
    VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PROJECT_ID: env.VITE_SUPABASE_PROJECT_ID,
    SUPABASE_URL: env.SUPABASE_URL,
  },
  { context: "playwright" },
);

const port = 5174;
const chromium = devices["Desktop Chrome"];
const mobile = { ...chromium, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };

export default defineConfig({
  testDir: "e2e",
  outputDir: "e2e/.results",
  fullyParallel: true,
  // The Vite dev server compiles routes on demand; more workers mostly add contention.
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  // Detail pages load their records after the route commits (quote, payments, revisions); under
  // parallel workers on the dev server that can exceed the 5 s default.
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { outputFolder: "e2e/.report", open: "never" }]],
  use: {
    baseURL: `http://localhost:${port}`,
    locale: "fr-FR",
    timezoneId: "Africa/Tunis",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "desktop-1440",
      use: { ...chromium, viewport: { width: 1440, height: 900 } },
      dependencies: ["setup"],
    },
    {
      name: "mobile-390",
      use: { ...mobile, viewport: { width: 390, height: 844 } },
      dependencies: ["setup"],
    },
    {
      name: "mobile-360",
      use: { ...mobile, viewport: { width: 360, height: 780 } },
      dependencies: ["setup"],
    },
  ],
  // Dev server by default (edits apply live). For the full regression run use E2E_SERVER=preview: the
  // dev server serves ~200 unbundled modules on every full page load, which under parallel workers
  // costs 15-25 s per navigation here and made multi-page tests overrun (I4 investigation); the QA
  // production build is what ships and loads in a few bundled requests.
  webServer: {
    command:
      process.env.E2E_SERVER === "preview"
        ? `npx vite build --mode qa --outDir e2e/.build && npx vite preview --mode qa --port ${port} --strictPort --outDir e2e/.build`
        : `npx vite dev --mode qa --port ${port} --strictPort`,
    url: `http://localhost:${port}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
