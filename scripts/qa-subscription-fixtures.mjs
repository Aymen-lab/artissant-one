#!/usr/bin/env node
// Applies supabase/qa/subscription-fixtures.sql to the hosted TEST project in one transaction (decision D15).
// The synthetic subscription workshops are removed and recreated; existing demo companies are not touched.
//
// Usage: cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/qa-subscription-fixtures.mjs
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { testRef } = loadEnvironments();
const pooler = readFileSync(join(root, "supabase", ".temp", "pooler-url"), "utf8").trim();
assertTestTarget(
  { "test.projectRef": testRef, "supabase/.temp/pooler-url": pooler },
  { context: "qa-subscription-fixtures" },
);
const url = new URL(pooler);
url.password = process.env.SUPABASE_TEST_DB_PASSWORD ?? "";
if (!url.password) throw new Error("SUPABASE_TEST_DB_PASSWORD is not set.");

const client = new pg.Client({
  connectionString: url.toString(),
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 15_000,
  statement_timeout: 60_000,
  lock_timeout: 15_000,
});
const sql = readFileSync(join(root, "supabase", "qa", "subscription-fixtures.sql"), "utf8");
await client.connect();
client.on("notice", (n) => console.log(`[qa-subscription-fixtures] ${n.message}`));
try {
  await client.query("begin");
  await client.query(sql);
  await client.query("commit");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error(`[qa-subscription-fixtures] failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
