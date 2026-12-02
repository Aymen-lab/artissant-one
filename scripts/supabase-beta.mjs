#!/usr/bin/env node
// The only sanctioned way to run Supabase CLI commands against the BETA project (later production).
// The target comes from supabase/environments.json (beta.projectRef) and is passed explicitly on every call;
// the CLI link (supabase/.temp, used by QA tooling) is never changed. QA and the obsolete project are refused.
//
// Usage (password from the Cortex secret store, never committed):
//   cortex secret run --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- node scripts/supabase-beta.mjs <command>
//
//   status                    migration history of Beta
//   push --dry-run            list the migrations that would be applied
//   push --confirm=<ref>      apply pending migrations (clean tree, commit pushed; never supabase/seed.sql)
//   verify                    read-only checks: no data, settings, admins (supabase/beta/verify.sql)
//   types --check             generated API types of Beta must equal a fresh generation from QA
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertBetaTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const CLI = "supabase@3.5.0";
const [command, ...rest] = process.argv.slice(2);
const flag = (name) => rest.find((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`));
const fail = (message) => {
  console.error(`[supabase-beta] ${message}`);
  process.exit(1);
};

const usage =
  "Usage: node scripts/supabase-beta.mjs <status|push|verify|types> [--dry-run|--confirm=<ref>|--check]";
if (!["status", "push", "verify", "types"].includes(command)) {
  console.error(usage);
  process.exit(2);
}

let betaRef;
try {
  const { betaRef: configured } = loadEnvironments();
  betaRef = assertBetaTarget(
    { "beta.projectRef": configured },
    { context: `supabase-beta ${command}` },
  );
} catch (error) {
  fail(error.message);
}

const git = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout.trim();

function supabase(args, { capture = false } = {}) {
  const full = ["--yes", CLI, ...args, `--remote=${betaRef}`];
  console.error(`[supabase-beta] target: ${betaRef} -> supabase ${full.slice(2).join(" ")}`);
  const result = spawnSync("npx", full, {
    // npx is a .cmd shim on Windows. Every argument is a fixed literal, a validated ref or a repo path.
    shell: process.platform === "win32",
    stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
    encoding: "utf8",
    env: { ...process.env, SUPABASE_DB_PASSWORD: process.env.SUPABASE_BETA_DB_PASSWORD ?? "" },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  return result.stdout;
}

if (command !== "types" && !process.env.SUPABASE_BETA_DB_PASSWORD)
  fail("SUPABASE_BETA_DB_PASSWORD is not set (map the artissant_beta_db_password secret).");

if (command === "status") supabase(["migration", "list"]);

if (command === "verify")
  supabase(["db", "query", "--read-only", "-f", "supabase/beta/verify.sql"]);

if (command === "push") {
  if (flag("dry-run")) {
    supabase(["db", "push", "--dry-run"]);
  } else {
    if (flag("confirm") !== `--confirm=${betaRef}`)
      fail(`refusing to write: pass --confirm=${betaRef} (or --dry-run first).`);
    if (git("status", "--porcelain")) fail("the working tree is not clean: commit or stash first.");
    const head = git("rev-parse", "HEAD");
    const remote = spawnSync("git", ["branch", "-r", "--contains", head], {
      encoding: "utf8",
    }).stdout.trim();
    if (!remote) fail(`commit ${head.slice(0, 7)} is not on a remote branch: push it first.`);
    console.error(
      `[supabase-beta] applying supabase/migrations at ${head.slice(0, 7)} (seed.sql is never applied)`,
    );
    supabase(["db", "push", "--yes"]);
  }
}

if (command === "types") {
  if (!flag("check"))
    fail("types only supports --check: the committed types are generated from QA.");
  // The generator's nullability inference for views changes over time, so Beta is compared with a fresh
  // generation of QA (read-only), not with the committed file.
  const generate = (ref) => {
    const result = spawnSync(
      "npx",
      ["--yes", CLI, "gen", "types", "typescript", `--remote=${ref}`],
      {
        shell: process.platform === "win32",
        stdio: ["inherit", "pipe", "inherit"],
        encoding: "utf8",
      },
    );
    if (result.status !== 0) fail(`type generation failed for ${ref}.`);
    return result.stdout.replace(/\r\n/g, "\n").trim();
  };
  const beta = generate(betaRef);
  const qa = generate(loadEnvironments().testRef);
  const dir = mkdtempSync(join(tmpdir(), "artissant-types-"));
  writeFileSync(join(dir, "beta.ts"), beta);
  writeFileSync(join(dir, "qa.ts"), qa);
  const same = beta === qa;
  console.log(
    same
      ? "[supabase-beta] types: Beta API = QA API (fresh generation of both)."
      : `[supabase-beta] types DIFFER: compare ${dir}/beta.ts and ${dir}/qa.ts`,
  );
  process.exit(same ? 0 : 1);
}
