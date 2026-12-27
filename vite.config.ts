import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { existsSync, readFileSync } from "node:fs";
import { loadEnv, type Plugin, type PluginOption } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { configDefaults, defineConfig } from "vitest/config";
import {
  assertBetaTarget,
  assertNoSecretInClientEnv,
  assertTestTarget,
  loadEnvironments,
} from "./scripts/supabase-env-guard.mjs";

// T153: a local `.env.local` pointing at the obsolete project or at Beta must not be used by a routine
// `npm run dev`. Opt in explicitly with ALLOW_PRODUCTION_DEV=1 when that really is intended.
function productionDevGuard(): Plugin {
  return {
    name: "artissant:production-dev-guard",
    enforce: "pre",
    config(_, { command, mode }) {
      if (command !== "serve" || mode === "qa" || mode === "test") return;
      if (process.env.ALLOW_PRODUCTION_DEV === "1") return;
      if (!existsSync(".env.local")) return;
      const { obsoleteRef, betaRef } = loadEnvironments();
      const local = readFileSync(".env.local", "utf8");
      const hit = [obsoleteRef, betaRef].find((ref) => ref && local.includes(ref));
      if (!hit) return;
      throw new Error(
        `[production-dev-guard] .env.local targets a non-QA Supabase project (${hit}). ` +
          "Use `npm run dev:qa` for the isolated test project, or set ALLOW_PRODUCTION_DEV=1 deliberately.",
      );
    },
  };
}

// `vite --mode qa` runs against the QA project (.env.qa.local); `vite --mode beta` against Beta (.env.beta.local
// or the deploy environment). Each fails fast if any Supabase setting resolves to another project.
function supabaseEnvGuard(): Plugin {
  return {
    name: "artissant:supabase-env-guard",
    enforce: "pre",
    config(_, { command, mode }) {
      const env = loadEnv(mode, process.cwd(), "");
      if (command === "build") {
        assertNoSecretInClientEnv(env, { context: `vite build --mode ${mode}` });
        // A deploy build must say which environment it is for.
        if (process.env.NITRO_PRESET && mode !== "qa" && mode !== "beta")
          throw new Error(
            `[supabase-env-guard] NITRO_PRESET is set but mode is "${mode}": deploy builds use --mode beta (or qa).`,
          );
      }
      if (mode !== "qa" && mode !== "beta") return;
      const values = {
        VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
        VITE_SUPABASE_PROJECT_ID: env.VITE_SUPABASE_PROJECT_ID,
        SUPABASE_URL: env.SUPABASE_URL,
      };
      const context = `vite --mode ${mode}`;
      if (mode === "qa") assertTestTarget(values, { context });
      else assertBetaTarget(values, { context });
      // Server rendering reads process.env, which may already hold other values from .env.
      process.env.SUPABASE_URL = env.SUPABASE_URL;
      process.env.SUPABASE_PUBLISHABLE_KEY = env.SUPABASE_PUBLISHABLE_KEY;
      // No server code uses the service-role key; never carry one into a QA or Beta build.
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
        ? {
            cloudflare: {
              nodeCompat: true,
              deployConfig: true,
              // Workers Logs (included in the Free plan) record CPU time per request.
              wrangler: { name: "artissant-one-beta", observability: { enabled: true } },
            },
          }
        : {}),
    }),
  ];
}

// Paths the dev server never needs to watch (see server.watch below). Vitest (mode "test") keeps its own
// watch behaviour, so editing a unit test still re-runs it.
const NOT_APP_SOURCES = [
  "**/e2e/**",
  "**/docs/**",
  "**/supabase/**",
  "**/*.test.{ts,tsx}",
  "**/Artissant-One-Specification/**",
  "**/prototype/**",
  "**/mockups/**",
  "**/design/**",
  "**/dist/**",
  "**/.cortex/**",
  "**/.claude/**",
];

export default defineConfig(async ({ command, mode }) => ({
  plugins: [
    productionDevGuard(),
    supabaseEnvGuard(),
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
    // Only app sources are watched. A write to anything else — a unit test, a Playwright spec, the HTML
    // report (`.html` under the root forces a reload), docs or screenshots — used to full-reload every
    // open page and drop in-flight drawers in parallel browser tests (I4 investigation).
    watch: {
      awaitWriteFinish: { stabilityThreshold: 1000, pollInterval: 100 },
      ignored: mode === "test" ? [] : NOT_APP_SOURCES,
    },
  },
  // Playwright specs in e2e/ run through `npx playwright test`, not Vitest.
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
}));
