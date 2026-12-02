#!/usr/bin/env node
// Builds and deploys the Beta application to Cloudflare Workers (worker `artissant-one-beta`, *.workers.dev).
//
//   node scripts/deploy-beta.mjs --dry-run           build + bundle checks + wrangler dry run (no account needed)
//   cortex secret run --map cloudflare_api_token=CLOUDFLARE_API_TOKEN --map cloudflare_account_id=CLOUDFLARE_ACCOUNT_ID \
//     -- node scripts/deploy-beta.mjs deploy          clean tree, pushed commit, build, checks, deploy
//   ... -- node scripts/deploy-beta.mjs versions      recent versions and deployments
//   ... -- node scripts/deploy-beta.mjs rollback <version-id>
//
// The build reads the public Supabase settings from .env.beta.local (see .env.beta.example); the Vite guard
// refuses QA, the obsolete project and secret keys. The deployed bundle is checked again here.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadEnvironments } from "./supabase-env-guard.mjs";

const WORKER = "artissant-one-beta";
const [command = "deploy", ...rest] = process.argv.slice(2);
const dryRun = command === "--dry-run" || rest.includes("--dry-run");
const fail = (message) => {
  console.error(`[deploy-beta] ${message}`);
  process.exit(1);
};
const run = (cmd, args, extraEnv = {}) => {
  const result = spawnSync(cmd, args, {
    // npx is a .cmd shim on Windows. Arguments are fixed literals, a validated version id or a commit hash.
    shell: process.platform === "win32",
    stdio: "inherit",
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) fail(`${cmd} ${args.join(" ")} failed (${result.status}).`);
};
const git = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout.trim();

const { obsoleteRef, testRef, betaRef } = loadEnvironments();
if (!/^[a-z0-9]{20}$/.test(betaRef)) fail("supabase/environments.json beta.projectRef is not set.");

if (command === "versions") {
  run("npx", ["wrangler", "versions", "list", "--name", WORKER]);
  run("npx", ["wrangler", "deployments", "list", "--name", WORKER]);
  process.exit(0);
}
if (command === "rollback") {
  const version = rest.find((arg) => !arg.startsWith("--"));
  if (!/^[0-9a-f-]{36}$/.test(version ?? ""))
    fail("Usage: deploy-beta.mjs rollback <version-id> (see `versions`).");
  run("npx", ["wrangler", "rollback", version, "--name", WORKER, "--message", "rollback", "--yes"]);
  process.exit(0);
}
if (command !== "deploy" && !dryRun)
  fail("Usage: deploy-beta.mjs <deploy|versions|rollback> [--dry-run]");

const head = git("rev-parse", "HEAD");
if (!dryRun) {
  if (git("status", "--porcelain"))
    fail("the working tree is not clean: deploy only committed code.");
  if (!git("branch", "-r", "--contains", head)) fail(`commit ${head.slice(0, 7)} is not pushed.`);
  if (!process.env.CLOUDFLARE_API_TOKEN) {
    // Either a `wrangler login` session or CLOUDFLARE_API_TOKEN (+ CLOUDFLARE_ACCOUNT_ID) from the secret store.
    const whoami = spawnSync("npx", ["wrangler", "whoami"], {
      shell: process.platform === "win32",
      encoding: "utf8",
    });
    if (whoami.status !== 0 || /not authenticated/i.test(whoami.stdout + whoami.stderr))
      fail("not signed in to Cloudflare: run `npx wrangler login` (or set CLOUDFLARE_API_TOKEN).");
  }
}

run("npx", ["vite", "build", "--mode", "beta"], { NITRO_PRESET: "cloudflare-module" });

// Bundle checks: Beta only, no other project, no secret key.
const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
let betaSeen = false;
for (const file of files("dist").filter((f) => /\.(m?js|html|json)$/.test(f))) {
  const text = readFileSync(file, "utf8");
  for (const [label, ref] of [
    ["QA", testRef],
    ["obsolete", obsoleteRef],
  ])
    if (text.includes(ref)) fail(`${file} references the ${label} project (${ref}).`);
  if (/sb_secret_|"role"\s*:\s*"service_role"/.test(text))
    fail(`${file} contains what looks like a secret key.`);
  betaSeen ||= text.includes(betaRef);
}
if (!betaSeen) fail(`the bundle does not reference the Beta project (${betaRef}).`);
console.error(`[deploy-beta] bundle checks passed for Beta ${betaRef} at ${head.slice(0, 7)}`);

run("npx", [
  "wrangler",
  "deploy",
  "--config",
  "dist/server/wrangler.json",
  "--name",
  WORKER,
  ...(dryRun ? ["--dry-run"] : ["--message", head.slice(0, 12), "--tag", head.slice(0, 7)]),
]);
