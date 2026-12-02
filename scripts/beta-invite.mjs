#!/usr/bin/env node
// Invites a selected beta tester without e-mail delivery (no SMTP on Beta).
//
//   cortex secret run --map artissant_beta_db_password=SUPABASE_BETA_DB_PASSWORD -- \
//     node scripts/beta-invite.mjs --email=<tester address> --confirm=<beta-ref>
//
// 1. Creates the account, e-mail marked confirmed, WITHOUT a password (nobody knows one; no sign-in possible yet).
// 2. Admits the address to the beta allowlist (audited as admission.added, actor "Système").
// 3. Generates a single-use link to /reset-password where the tester chooses their own password. The link expires
//    after auth.email.otp_expiry (1 hour); re-run the command for a fresh one.
// The link is copied to the Windows clipboard and never printed. The project's secret API key is read through the
// logged-in Supabase CLI, kept in memory for this run only and never printed or stored. No e-mail is sent.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { assertBetaTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const CLI = "supabase@3.5.0";
const args = process.argv.slice(2);
const value = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const fail = (message) => {
  console.error(`[beta-invite] ${message}`);
  process.exit(1);
};

const { betaRef: configured } = loadEnvironments();
const ref = assertBetaTarget({ "beta.projectRef": configured }, { context: "beta-invite" });
const origin = JSON.parse(readFileSync("supabase/environments.json", "utf8")).beta?.siteUrl ?? "";
if (!/^https:\/\/[a-z0-9.-]+$/.test(origin))
  fail("supabase/environments.json beta.siteUrl is not set.");

const email = (value("email") ?? "").trim().toLowerCase();
// Strict on purpose: the address is also used as a SQL literal below.
if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email))
  fail("pass --email=<address>.");
if (value("confirm") !== ref) fail(`refusing to write: pass --confirm=${ref}.`);
if (!process.env.SUPABASE_BETA_DB_PASSWORD) fail("SUPABASE_BETA_DB_PASSWORD is not set.");

const cli = (cliArgs, { capture = false } = {}) => {
  const result = spawnSync("npx", ["--yes", CLI, ...cliArgs], {
    // npx is a .cmd shim on Windows. Arguments are fixed literals, a validated ref or a temporary file path.
    shell: process.platform === "win32",
    stdio: capture ? ["ignore", "pipe", "pipe"] : ["ignore", "ignore", "pipe"],
    encoding: "utf8",
    env: { ...process.env, SUPABASE_DB_PASSWORD: process.env.SUPABASE_BETA_DB_PASSWORD },
  });
  if (result.status !== 0) fail(`supabase ${cliArgs[0]} ${cliArgs[1] ?? ""} failed.`);
  return result.stdout;
};

// Secret key, in memory only.
const keys = JSON.parse(
  cli(["projects", "api-keys", "--project-ref", ref, "--reveal", "--output-format", "json"], {
    capture: true,
  }),
);
const secret = keys.keys?.find((k) => k.type === "secret")?.api_key;
if (!secret?.startsWith("sb_secret_")) fail("no secret API key found for the Beta project.");
const admin = createClient(`https://${ref}.supabase.co`, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// 1. Account without password, e-mail confirmed by the operator's invitation.
const created = await admin.auth.admin.createUser({ email, email_confirm: true });
if (created.error && created.error.code !== "email_exists")
  fail(`account: ${created.error.code ?? created.error.message}`);
console.log(
  `[beta-invite] account ${created.error ? "already exists" : "created (confirmed, no password)"}`,
);

// 2. Beta admission with an audit entry.
const dir = mkdtempSync(join(tmpdir(), "artissant-invite-"));
try {
  const file = join(dir, "admission.sql");
  writeFileSync(
    file,
    `with added as (
  insert into public.beta_admissions (email, note) values ('${email}', 'Testeur invité (lien à usage unique)')
  on conflict (email) do nothing returning email
)
select public.platform_audit('admission.added', null, 'beta_admission', email, null, null, 'Invitation testeur (CLI opérateur)')
from added;\n`,
  );
  cli(["db", "query", "--yes", "-f", file, `--remote=${ref}`]);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log("[beta-invite] address admitted to the beta");

// 3. Single-use link to choose a password (no e-mail is sent by generateLink).
const link = await admin.auth.admin.generateLink({ type: "recovery", email });
const hashed = link.data?.properties?.hashed_token;
if (link.error || !hashed) fail(`link: ${link.error?.code ?? "no token returned"}`);
const url = `${origin}/reset-password?token_hash=${encodeURIComponent(hashed)}&type=recovery&welcome=1`;

if (process.platform !== "win32") fail("clipboard hand-over is implemented for Windows only.");
const clip = spawnSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    "Set-Clipboard -Value $env:INVITE_LINK; if ((Get-Clipboard) -ceq $env:INVITE_LINK) { 'ok' }",
  ],
  { encoding: "utf8", env: { ...process.env, INVITE_LINK: url } },
);
if (clip.stdout.trim() !== "ok") fail("could not copy the link to the clipboard.");
console.log(
  "[beta-invite] one-time link copied to the clipboard (single use, expires after 1 hour). Not printed.",
);
