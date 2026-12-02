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
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  "Usage: node scripts/supabase-beta.mjs <status|push|verify|accounts|bootstrap-admin|synthetic-user|types> [--dry-run|--confirm=<ref>|--check]";
if (
  ![
    "status",
    "push",
    "verify",
    "accounts",
    "platform-check",
    "bootstrap-admin",
    "synthetic-user",
    "types",
  ].includes(command)
) {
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

if (command === "accounts")
  supabase(["db", "query", "--read-only", "-f", "supabase/beta/accounts.sql"]);

if (command === "platform-check")
  supabase(["db", "query", "--read-only", "-f", "supabase/beta/platform-check.sql"]);

// One-time bootstrap of a platform administrator (docs/operations/beta-deployment.md section 7). Later
// administrators are added from the portal (audited). Only a confirmed address is accepted.
if (command === "bootstrap-admin") {
  const email = flag("email")?.slice("--email=".length).trim().toLowerCase() ?? "";
  if (!/^[^@\s'"\\]+@[^@\s'"\\]+\.[a-z]{2,}$/.test(email))
    fail("pass --email=<confirmed address>.");
  if (flag("confirm") !== `--confirm=${betaRef}`)
    fail(`refusing to write: pass --confirm=${betaRef}.`);
  const dir = mkdtempSync(join(tmpdir(), "artissant-admin-"));
  const file = join(dir, "bootstrap.sql");
  // The address is validated above (no quotes or backslashes), so it is safe as a literal.
  writeFileSync(
    file,
    `insert into public.platform_admins (user_id, note)
select id, 'Initial platform administrator (bootstrap)' from auth.users
where lower(email) = '${email}' and email_confirmed_at is not null
on conflict (user_id) do nothing
returning user_id;\n`,
  );
  supabase(["db", "query", "--yes", "-f", file]);
}

// Synthetic, pre-confirmed account for hosted smoke tests. Only the reserved, undeliverable domain
// beta.synthetic.artissant.test is accepted (the Free e-mail provider cannot confirm such addresses). The
// password comes from SYNTHETIC_PASSWORD (Cortex secret) and is written only to a temporary file.
if (command === "synthetic-user") {
  const email = flag("email")?.slice("--email=".length).trim().toLowerCase() ?? "";
  if (!/^[a-z0-9.]+@beta\.synthetic\.artissant\.test$/.test(email))
    fail("pass --email=<name>@beta.synthetic.artissant.test.");
  if (flag("confirm") !== `--confirm=${betaRef}`)
    fail(`refusing to write: pass --confirm=${betaRef}.`);
  const password = process.env.SYNTHETIC_PASSWORD ?? "";
  if (!/^[A-Za-z0-9]{20,}$/.test(password))
    fail("SYNTHETIC_PASSWORD must be set (20+ letters/digits).");
  const dir = mkdtempSync(join(tmpdir(), "artissant-synthetic-"));
  const file = join(dir, "user.sql");
  writeFileSync(
    file,
    `do $$
declare v_id uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users where lower(email) = '${email}') then
    raise notice 'synthetic user exists'; return;
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token,
    reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', '${email}',
    extensions.crypt('${password}', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
    '{"full_name":"Compte synthétique"}', now(), now(), '', '', '', '', '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, 'email',
    json_build_object('sub', v_id::text, 'email', '${email}', 'email_verified', true), now(), now(), now());
end $$;\n`,
  );
  try {
    supabase(["db", "query", "--yes", "-f", file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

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
