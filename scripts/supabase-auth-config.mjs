#!/usr/bin/env node
// Supabase Auth configuration as code, through the existing CLI login (`supabase config diff/push`).
// Each environment has its own declarative file, supabase/env/<qa|beta>/supabase/config.toml, pushed only to
// its own project; properties a file does not declare are left unchanged on the project.
//
//   node scripts/supabase-auth-config.mjs --env=qa|beta            preview (config diff, read-only)
//   node scripts/supabase-auth-config.mjs --env=qa|beta --apply    push, then diff again to verify
//
// Both environments enforce the password policy on the provider (10 characters, letters and digits): the UI
// check in src/features/auth/password.ts is only a convenience. Beta also declares its site URL (taken from
// supabase/environments.json beta.siteUrl), e-mail confirmation, French templates, TOTP and Google off.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { assertBetaTarget, assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const CLI = "supabase@3.5.0";
const args = process.argv.slice(2);
const env = args.find((a) => a.startsWith("--env="))?.slice(6);
const apply = args.includes("--apply");
const fail = (message) => {
  console.error(`[auth-config] ${message}`);
  process.exit(1);
};
if (env !== "qa" && env !== "beta")
  fail("Usage: node scripts/supabase-auth-config.mjs --env=qa|beta [--apply]");

const environments = loadEnvironments();
const context = `auth-config --env=${env}`;
const ref =
  env === "qa"
    ? assertTestTarget({ "test.projectRef": environments.testRef }, { context })
    : assertBetaTarget({ "beta.projectRef": environments.betaRef }, { context });
const workdir = `supabase/env/${env}`;

if (env === "beta") {
  // The declared site URL and redirect list always follow environments.json.
  const siteUrl =
    JSON.parse(readFileSync("supabase/environments.json", "utf8")).beta?.siteUrl ?? "";
  if (!/^https:\/\/[a-z0-9.-]+$/.test(siteUrl))
    fail("supabase/environments.json beta.siteUrl must be an https origin.");
  const file = `${workdir}/supabase/config.toml`;
  const toml = readFileSync(file, "utf8")
    .replace(/^site_url = ".*"$/m, `site_url = "${siteUrl}"`)
    .replace(
      /^additional_redirect_urls = \[.*\]$/m,
      `additional_redirect_urls = ["${siteUrl}/**"]`,
    );
  writeFileSync(file, toml);
}

const cli = (sub, extra = []) => {
  const result = spawnSync(
    "npx",
    ["--yes", CLI, "config", sub, "--workdir", workdir, `--remote=${ref}`, ...extra],
    // npx is a .cmd shim on Windows. Every argument is a fixed literal, a repo path or a validated ref.
    { shell: process.platform === "win32", encoding: "utf8" },
  );
  const out = `${result.stdout}${result.stderr}`;
  if (result.status !== 0) fail(`config ${sub} failed:\n${out}`);
  return out;
};
// Declared differences only (`[update]` or `[local-only]`); `[remote-only]` lines are undeclared and untouched.
const declared = (out) => out.split(/\r?\n/).filter((line) => /\[(update|local-only)\]/.test(line));

const before = declared(cli("diff"));
console.log(`[auth-config] ${env} (${ref}): ${before.length} declared difference(s)`);
for (const line of before) console.log(`  ${line}`);
if (!apply) process.exit(0);

cli("push", ["--yes"]);
// password_requirements is write-only in the API ("not returned"): it always shows as local-only.
const after = declared(cli("diff")).filter(
  (line) => !line.startsWith("auth.password_requirements"),
);
if (after.length) fail(`still different after push:\n  ${after.join("\n  ")}`);
console.log("[auth-config] pushed and verified.");
