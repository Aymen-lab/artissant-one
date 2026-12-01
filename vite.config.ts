import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { loadEnv, type Plugin, type PluginOption } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { configDefaults, defineConfig } from "vitest/config";
import { assertTestTarget, loadEnvironments } from "./scripts/supabase-env-guard.mjs";

// T153: a local `.env.local` pointing at production must not be used by a routine `npm run dev`.
// Opt in explicitly with ALLOW_PRODUCTION_DEV=1 when production really is intended.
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
      // No server code uses the service-role key; never carry one from .env into a QA run.
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    },
  };
}

// A plain `vite build` emits TanStack Start's own client and server bundles in dist/. Set
// NITRO_PRESET (e.g. `cloudflare-module`, `node-server`) to package them for a hosting target.
async function deployPlugin(command: string): Promise<PluginOption[]> {
  const preset = process.env.NITRO_PRESET;
  if (command !== "build" || !preset) return [];
  const { nitro } = await import("nitro/vite");
  return [
    nitro({
      preset,
      output: { dir: "dist", serverDir: "dist/server", publicDir: "dist/client" },
      ...(preset === "cloudflare-module"
        ? { cloudflare: { nodeCompat: true, deployConfig: true } }
        : {}),
    }),
  ];
}

export default defineConfig(async ({ command }) => ({
  plugins: [
    productionDevGuard(),
    supabaseTestEnvGuard(),
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tanstackStart({
      // src/server.ts wraps the bundled server entry with the SSR error page.
      server: { entry: "server" },
      // Server-only code must never reach the client bundle.
      importProtection: {
        behavior: "error",
        client: { files: ["**/server/**"], specifiers: ["server-only"] },
      },
    }),
    ...(await deployPlugin(command)),
    viteReact(),
  ],
  resolve: {
    dedupe: [
      "react",
      "react-dom",
      "react/jsx-runtime",
      "react/jsx-dev-runtime",
      "@tanstack/react-query",
      "@tanstack/query-core",
    ],
  },
  server: {
    host: "::",
    port: 8080,
    // The repository lives in a synced folder; wait for writes to settle before reloading.
    watch: { awaitWriteFinish: { stabilityThreshold: 1000, pollInterval: 100 } },
  },
  // Playwright specs in e2e/ run through `npx playwright test`, not Vitest.
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
}));
