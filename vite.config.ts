// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, nitro (build-only using cloudflare as a default target),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { existsSync, readFileSync } from "node:fs";
import { loadEnv, type Plugin } from "vite";
import { configDefaults } from "vitest/config";
import { assertTestTarget, loadEnvironments } from "./scripts/supabase-env-guard.mjs";

// T153: a local `.env.local` pointing at production must not be used by a routine `npm run dev`.
// The Lovable sandbox has no `.env.local`, so it is unaffected. Opt in explicitly with
// ALLOW_PRODUCTION_DEV=1 when production really is intended.
function productionDevGuard(): Plugin {
  return {
    name: "artissant:production-dev-guard",
    enforce: "pre",
    config(_, { command, mode }) {
      if (command !== "serve" || mode === "qa" || mode === "test") return;
      if (process.env.ALLOW_PRODUCTION_DEV === "1") return;
      if (!existsSync(".env.local")) return;
      const { productionRef } = loadEnvironments();
      if (!readFileSync(".env.local", "utf8").includes(productionRef)) return;
      throw new Error(
        `[production-dev-guard] .env.local targets the PRODUCTION Supabase project (${productionRef}). ` +
          "Use `npm run dev:qa` for the isolated test project, or set ALLOW_PRODUCTION_DEV=1 to work against production deliberately.",
      );
    },
  };
}

// `vite --mode qa` runs the app against the isolated Supabase test project (.env.qa.local).
// Fails fast if any browser- or server-side Supabase setting resolves to production.
function supabaseTestEnvGuard(): Plugin {
  return {
    name: "artissant:supabase-test-env-guard",
    enforce: "pre",
    config(_, { mode }) {
      if (mode !== "qa") return;
      const env = loadEnv(mode, process.cwd(), "");
      assertTestTarget(
        {
          VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
          VITE_SUPABASE_PROJECT_ID: env.VITE_SUPABASE_PROJECT_ID,
          SUPABASE_URL: env.SUPABASE_URL,
        },
        { context: "vite --mode qa" },
      );
      // Server functions read process.env, which may already hold production values from .env.
      process.env.SUPABASE_URL = env.SUPABASE_URL;
      process.env.SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_PUBLISHABLE_KEY;
      if (env.SUPABASE_SERVICE_ROLE_KEY)
        process.env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
      else delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    },
  };
}

export default defineConfig({
  plugins: [productionDevGuard(), supabaseTestEnvGuard()],
  vite: {
    // Playwright specs in e2e/ run through `npx playwright test`, not Vitest.
    test: { exclude: [...configDefaults.exclude, "e2e/**"] },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
