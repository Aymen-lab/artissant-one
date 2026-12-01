#!/usr/bin/env node
// The only sanctioned way to run write-capable Supabase CLI commands from this repo.
// Passes the test project from supabase/environments.json explicitly on every call, so it never
// depends on whichever project the CLI happens to be linked to, and refuses to run if the
// configured target resolves to production.
//
// Usage:
//   node scripts/supabase-test.mjs link              # point the CLI link (supabase/.temp) at the test project
//   node scripts/supabase-test.mjs status            # migration history of the test project
//   node scripts/supabase-test.mjs inspect q.sql     # run a SQL file in a read-only transaction
//   node scripts/supabase-test.mjs push --dry-run    # preview pending migrations
//   node scripts/supabase-test.mjs push              # apply pending migrations
//   node scripts/supabase-test.mjs seed              # apply migrations + supabase/seed.sql (skips if unchanged)
//   node scripts/supabase-test.mjs types             # regenerate src/integrations/supabase/types.ts
//
// pgTAP is not wrapped here: `supabase test db` runs pg_prove in Docker (research R-01).
//
// Run with the password injected from the Cortex secret store (never commit it):
//   cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/supabase-test.mjs status
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const [command, ...rest] = process.argv.slice(2);
const dryRun = rest.includes("--dry-run");
const sqlFile = rest.find((arg) => !arg.startsWith("--"));
if (command === "inspect" && !/^[\w./-]+\.sql$/.test(sqlFile ?? "")) {
  console.error("Usage: node scripts/supabase-test.mjs inspect <path/to/query.sql>");
  process.exit(2);
}

const commands = {
  link: ["link", "--project-ref"],
  status: ["migration", "list"],
  inspect: [
    "db",
    "query",
    "--read-only",
    "-f",
    sqlFile,
    ...(rest.includes("--json") ? ["--output-format", "json"] : []),
  ],
  push: ["db", "push", ...(dryRun ? ["--dry-run"] : rest.includes("--yes") ? ["--yes"] : [])],
  seed: [
    "db",
    "push",
    "--include-seed",
    ...(dryRun ? ["--dry-run"] : rest.includes("--yes") ? ["--yes"] : []),
  ],
  types: ["gen", "types", "typescript"],
};

if (!commands[command]) {
  console.error(
    `Usage: node scripts/supabase-test.mjs <${Object.keys(commands).join("|")}> [--dry-run]`,
  );
  process.exit(2);
}

let testRef;
try {
  const { testRef: configured } = loadEnvironments();
  testRef = assertTestTarget(
    { "test.projectRef": configured },
    { context: `supabase-test ${command}` },
  );
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const needsPassword = command !== "types";
if (needsPassword && !process.env.SUPABASE_TEST_DB_PASSWORD) {
  console.error("[supabase-test] SUPABASE_TEST_DB_PASSWORD is not set.");
  process.exit(1);
}

// Pinned so every run uses the same CLI (an unpinned `supabase` resolves to whatever is latest on npm).
const CLI = "supabase@3.5.0";
const args = [
  "--yes",
  CLI,
  ...commands[command],
  command === "link" ? testRef : `--remote=${testRef}`,
];
console.error(`[supabase-test] target: ${testRef} -> supabase ${args.slice(2).join(" ")}`);

const result = spawnSync("npx", args, {
  // npx is a .cmd shim on Windows. Every argument is a fixed literal or a validated 20-char ref.
  shell: process.platform === "win32",
  stdio: command === "types" ? ["inherit", "pipe", "inherit"] : "inherit",
  encoding: "utf8",
  env: {
    ...process.env,
    SUPABASE_DB_PASSWORD: process.env.SUPABASE_TEST_DB_PASSWORD ?? "",
  },
});

if (result.status === 0 && command === "types") {
  writeFileSync("src/integrations/supabase/types.ts", result.stdout);
  console.error("[supabase-test] wrote src/integrations/supabase/types.ts");
}
process.exit(result.status ?? 1);
