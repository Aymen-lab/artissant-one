#!/usr/bin/env node
// pgTAP runner for the hosted TEST project (research R-01, D12). Docker is not available, so
// `supabase test db` cannot run pg_prove; this runner executes the same `.test.sql` files.
//
// Each test file runs in its own transaction that is always rolled back:
//   begin; create extension pgtap; <fixtures>; <test file>; rollback;
// so pgTAP, fixtures and every row a test writes vanish afterwards. Nothing persists on the
// test project, and production is refused by the shared ref guard.
//
// Usage (password from the Cortex secret store, never committed):
//   cortex secret run --map artissant_test_db_password=SUPABASE_TEST_DB_PASSWORD -- node scripts/pgtap.mjs [files...]
// Without arguments it runs every supabase/tests/*.test.sql in name order.
// --with-pending also applies local migrations that the test project has not recorded yet, inside the
// same rolled-back transaction, so new migrations are tested before `supabase-test.mjs push`.
// A test may embed a fixture file as a dollar-quoted literal with {{fixture:<name>}}.
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const testsDir = join(root, "supabase", "tests");
const fixturesDir = join(testsDir, "fixtures");

function connectionString() {
  const { testRef } = loadEnvironments();
  const pooler = readFileSync(join(root, "supabase", ".temp", "pooler-url"), "utf8").trim();
  assertTestTarget(
    { "test.projectRef": testRef, "supabase/.temp/pooler-url": pooler },
    { context: "pgtap" },
  );
  const password = process.env.SUPABASE_TEST_DB_PASSWORD;
  if (!password) throw new Error("[pgtap] SUPABASE_TEST_DB_PASSWORD is not set.");
  const url = new URL(pooler);
  url.password = password;
  return url.toString();
}

function testFiles(args) {
  if (args.length) {
    for (const file of args) {
      if (!file.endsWith(".test.sql")) throw new Error(`[pgtap] not a .test.sql file: ${file}`);
    }
    return args.map((file) => resolve(file));
  }
  return readdirSync(testsDir)
    .filter((name) => name.endsWith(".test.sql"))
    .sort()
    .map((name) => join(testsDir, name));
}

const readSql = (file) => readFileSync(file, "utf8").replace(/^\uFEFF/, "");

// Bounded execution (override with env): connect, each statement, each lock wait, and the whole run.
const ms = (name, fallback) => Number(process.env[name]) || fallback;
const TIMEOUTS = {
  connectionTimeoutMillis: ms("PGTAP_CONNECT_TIMEOUT_MS", 15_000),
  statement_timeout: ms("PGTAP_STATEMENT_TIMEOUT_MS", 120_000),
  lock_timeout: ms("PGTAP_LOCK_TIMEOUT_MS", 10_000),
  idle_in_transaction_session_timeout: 60_000,
};
const RUN_TIMEOUT_MS = ms("PGTAP_RUN_TIMEOUT_MS", 20 * 60_000);

function withFixtureFiles(sql) {
  return sql.replace(/\{\{fixture:([\w.-]+)\}\}/g, (_, name) => {
    const content = readSql(join(fixturesDir, name));
    if (content.includes("$fx$")) throw new Error(`[pgtap] fixture ${name} contains $fx$`);
    return `$fx$${content}$fx$`;
  });
}

async function pendingMigrations(client) {
  const { rows } = await client.query("select version from supabase_migrations.schema_migrations");
  const applied = new Set(rows.map((row) => row.version));
  const dir = join(root, "supabase", "migrations");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".sql") && !applied.has(name.split("_")[0]))
    .sort()
    .map((name) => ({ name, sql: readSql(join(dir, name)) }));
}

function fixtureSql() {
  return readdirSync(fixturesDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readSql(join(fixturesDir, name)))
    .join("\n");
}

// pgTAP returns TAP text as the single column of each result row.
function tapLines(results) {
  const lines = [];
  for (const result of [results].flat()) {
    for (const row of result?.rows ?? []) {
      const value = Object.values(row)[0];
      if (typeof value === "string") lines.push(...value.split("\n"));
    }
  }
  return lines;
}

function evaluate(lines) {
  const plan = lines.map((line) => line.match(/^1\.\.(\d+)/)).find(Boolean);
  const results = lines.filter((line) => /^(not )?ok \d+/.test(line));
  const failed = results.filter((line) => line.startsWith("not ok") && !/# TODO/i.test(line));
  const planned = plan ? Number(plan[1]) : null;
  const problems = [];
  if (planned === null) problems.push("no plan line");
  else if (planned !== results.length) problems.push(`planned ${planned}, ran ${results.length}`);
  if (failed.length) problems.push(`${failed.length} failed`);
  return { passed: results.length - failed.length, total: results.length, problems };
}

const cliArgs = process.argv.slice(2);
const withPending = cliArgs.includes("--with-pending");
// --extra=<file.sql> applies an additional migration (outside supabase/migrations) after the pending ones.
const extras = cliArgs
  .filter((arg) => arg.startsWith("--extra="))
  .map((arg) => resolve(arg.slice(8)));
const files = testFiles(cliArgs.filter((arg) => !arg.startsWith("--")));
if (!files.length) {
  console.error(`[pgtap] no *.test.sql files in ${testsDir}`);
  process.exit(1);
}

const client = new pg.Client({
  connectionString: connectionString(),
  ssl: { rejectUnauthorized: false },
  ...TIMEOUTS,
});
// A hung run never holds a transaction open: the server aborts slow statements and lock waits, and the
// watchdog ends the process (the server then rolls the open transaction back when the socket closes).
const watchdog = setTimeout(() => {
  console.error(`[pgtap] aborted after ${RUN_TIMEOUT_MS / 1000}s (PGTAP_RUN_TIMEOUT_MS)`);
  process.exit(2);
}, RUN_TIMEOUT_MS);
watchdog.unref();
await client.connect();
let notices = [];
client.on("notice", (notice) => notices.push(notice.message));
const fixtures = fixtureSql();
const pending = [
  ...(withPending ? await pendingMigrations(client) : []),
  ...extras.map((file) => ({ name: basename(file), sql: readSql(file) })),
];
if (pending.length)
  console.log(
    `[pgtap] pending migrations applied inside each transaction: ${pending.map((m) => m.name).join(", ")}`,
  );
let failures = 0;
try {
  for (const file of files) {
    const name = basename(file);
    let lines = [];
    let error = null;
    notices = [];
    await client.query("begin");
    try {
      await client.query("create extension if not exists pgtap with schema extensions");
      for (const migration of pending) {
        try {
          await client.query(migration.sql);
        } catch (err) {
          throw new Error(`migration ${migration.name}: ${err.message}`);
        }
      }
      await client.query("set local search_path = public, extensions");
      await client.query(fixtures);
      lines = tapLines(await client.query(withFixtureFiles(readSql(file))));
    } catch (err) {
      error = err;
    } finally {
      await client.query("rollback");
    }
    const outcome = error
      ? { passed: 0, total: 0, problems: [`error: ${error.message}`] }
      : evaluate(lines);
    for (const line of lines)
      if (line.startsWith("not ok") || line.startsWith("#")) console.log(`  ${line}`);
    const ok = outcome.problems.length === 0;
    if (!ok) {
      failures += 1;
      for (const message of notices) console.log(`  NOTICE ${message}`);
    }
    console.log(
      `${ok ? "PASS" : "FAIL"} ${name}: ${outcome.passed}/${outcome.total}${ok ? "" : ` (${outcome.problems.join("; ")})`}`,
    );
  }
} finally {
  await client.end();
}
console.log(
  failures ? `[pgtap] ${failures} file(s) failed` : `[pgtap] all ${files.length} file(s) passed`,
);
process.exit(failures ? 1 : 0);
