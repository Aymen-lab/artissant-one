#!/usr/bin/env node
// Applies supabase/qa/actions-fixtures.sql to the hosted TEST project in one transaction (I4, D17.12 validation).
// Only the synthetic workshop "Atelier Actions QA (démo)" is removed and recreated; the shared demo companies
// are not touched. --dry-run applies everything, prints the counts, then rolls back.
//
// Usage: cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/qa-actions-fixtures.mjs [--dry-run]
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.argv.includes("--dry-run");
const { testRef } = loadEnvironments();
const pooler = readFileSync(join(root, "supabase", ".temp", "pooler-url"), "utf8").trim();
assertTestTarget(
  { "test.projectRef": testRef, "supabase/.temp/pooler-url": pooler },
  { context: "qa-actions-fixtures" },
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
const sql = readFileSync(join(root, "supabase", "qa", "actions-fixtures.sql"), "utf8");
// Shared demo data must be identical before and after.
const OTHERS = `select count(*)::int as n from public.quotes q join public.companies c on c.id = q.company_id
                where c.name <> 'Atelier Actions QA (démo)'`;
await client.connect();
client.on("notice", (n) => console.log(`[qa-actions-fixtures] ${n.message}`));
try {
  await client.query("begin");
  const before = (await client.query(OTHERS)).rows[0].n;
  await client.query(sql);
  const after = (await client.query(OTHERS)).rows[0].n;
  if (before !== after)
    throw new Error(`other workshops changed (${before} → ${after} quotes); nothing applied`);
  const mine = await client.query(
    `select count(*)::int as n from public.quotes q join public.companies c on c.id = q.company_id
     where c.name = 'Atelier Actions QA (démo)'`,
  );
  console.log(
    `[qa-actions-fixtures] ${mine.rows[0].n} quote(s) in the fixture workshop; others unchanged (${after}).`,
  );
  await client.query(dryRun ? "rollback" : "commit");
  console.log(`[qa-actions-fixtures] ${dryRun ? "dry run: rolled back" : "committed"}.`);
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error(`[qa-actions-fixtures] failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
