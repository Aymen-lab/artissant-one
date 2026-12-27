#!/usr/bin/env node
// Read-only comparison of the QA and Beta schemas (scripts/sql/schema-fingerprint.sql): tables and columns,
// constraints, indexes, RLS policies, functions with their grants, triggers, table grants, enums, buckets.
// Exit code 1 when the schemas differ. Extension versions are listed but do not fail the check.
//
//   cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD \
//     --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/schema-fingerprint.mjs
import { spawnSync } from "node:child_process";
import { assertBetaTarget, assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const CLI = "supabase@3.5.0";
const SQL = "scripts/sql/schema-fingerprint.sql";

const envs = loadEnvironments();
const targets = {
  qa: {
    ref: assertTestTarget({ "test.projectRef": envs.testRef }, { context: "schema-fingerprint" }),
    password: process.env.SUPABASE_TEST_DB_PASSWORD,
  },
  beta: {
    ref: assertBetaTarget({ "beta.projectRef": envs.betaRef }, { context: "schema-fingerprint" }),
    password: process.env.SUPABASE_BETA_DB_PASSWORD,
  },
};

function fingerprint(label, { ref, password }) {
  if (!password) {
    console.error(`[schema-fingerprint] password for ${label} is not set.`);
    process.exit(1);
  }
  const result = spawnSync(
    "npx",
    [
      "--yes",
      CLI,
      "db",
      "query",
      "--read-only",
      "-f",
      SQL,
      "--output-format",
      "json",
      `--remote=${ref}`,
    ],
    {
      // npx is a .cmd shim on Windows. Every argument is a fixed literal or a validated 20-char ref.
      shell: process.platform === "win32",
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, SUPABASE_DB_PASSWORD: password },
    },
  );
  if (result.status !== 0) {
    console.error(result.stderr);
    process.exit(result.status ?? 1);
  }
  const output = JSON.parse(result.stdout);
  const rows = Array.isArray(output) ? output : output?.rows;
  if (!Array.isArray(rows) || rows.length === 0) {
    console.error(`[schema-fingerprint] ${label} returned no fingerprint rows.`);
    process.exit(1);
  }
  return new Map(rows.map((row) => [`${row.kind} ${row.name}`, row.h]));
}

const qa = fingerprint("qa", targets.qa);
const beta = fingerprint("beta", targets.beta);
const keys = [...new Set([...qa.keys(), ...beta.keys()])].sort();
const differences = keys.filter((key) => qa.get(key) !== beta.get(key));
const isExtension = (key) => key.startsWith("extension ");
const schemaDiffs = differences.filter((key) => !isExtension(key));

const counts = {};
for (const key of beta.keys()) counts[key.split(" ")[0]] = (counts[key.split(" ")[0]] ?? 0) + 1;
console.log(
  `[schema-fingerprint] QA ${targets.qa.ref}: ${qa.size} objects, Beta ${targets.beta.ref}: ${beta.size} objects`,
);
console.log(`[schema-fingerprint] Beta objects by kind: ${JSON.stringify(counts)}`);
for (const key of differences) {
  const state = !qa.has(key) ? "only in Beta" : !beta.has(key) ? "only in QA" : "different";
  console.log(
    `  ${isExtension(key) ? "(info) " : ""}${key}: ${state}${isExtension(key) ? ` (QA ${qa.get(key) ?? "-"}, Beta ${beta.get(key) ?? "-"})` : ""}`,
  );
}
console.log(
  schemaDiffs.length
    ? `[schema-fingerprint] ${schemaDiffs.length} schema difference(s).`
    : "[schema-fingerprint] schemas are identical.",
);
process.exit(schemaDiffs.length ? 1 : 0);
