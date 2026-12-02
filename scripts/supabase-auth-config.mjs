#!/usr/bin/env node
// Supabase Auth configuration as code, through the Management API (needs a personal access token).
// Shows the difference between the desired and the current configuration; --apply writes it.
//
//   cortex secret run --map supabase_access_token=SUPABASE_ACCESS_TOKEN -- node scripts/supabase-auth-config.mjs --env=beta [--apply]
//
// Both environments enforce the password policy on the provider (10 characters, letters and digits): the UI
// check in src/features/auth/password.ts is only a convenience. Beta additionally gets its site URL, redirect
// allow-list, e-mail confirmation, French e-mail templates (supabase/templates) and Google sign-in off.
import { readFileSync } from "node:fs";
import { assertBetaTarget, assertTestTarget, loadEnvironments } from "./supabase-env-guard.mjs";

const args = process.argv.slice(2);
const env = args.find((a) => a.startsWith("--env="))?.slice(6);
const apply = args.includes("--apply");
const fail = (message) => {
  console.error(`[auth-config] ${message}`);
  process.exit(1);
};
if (env !== "qa" && env !== "beta")
  fail("Usage: node scripts/supabase-auth-config.mjs --env=qa|beta [--apply]");
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) fail("SUPABASE_ACCESS_TOKEN is not set (map the supabase_access_token secret).");

const environments = loadEnvironments();
const context = `auth-config --env=${env}`;
const ref =
  env === "qa"
    ? assertTestTarget({ "test.projectRef": environments.testRef }, { context })
    : assertBetaTarget({ "beta.projectRef": environments.betaRef }, { context });

const PASSWORD_POLICY = {
  password_min_length: 10,
  password_required_characters: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ:0123456789",
};

function betaConfig() {
  const siteUrl =
    JSON.parse(readFileSync("supabase/environments.json", "utf8")).beta?.siteUrl ?? "";
  if (!/^https:\/\/[a-z0-9.-]+$/.test(siteUrl))
    fail("supabase/environments.json beta.siteUrl must be an https origin.");
  const template = (name) => readFileSync(`supabase/templates/${name}.html`, "utf8");
  return {
    ...PASSWORD_POLICY,
    site_url: siteUrl,
    uri_allow_list: `${siteUrl}/**`,
    disable_signup: false,
    external_email_enabled: true,
    mailer_autoconfirm: false,
    mailer_secure_email_change_enabled: true,
    mailer_otp_exp: 3600,
    external_google_enabled: false,
    external_anonymous_users_enabled: false,
    mfa_totp_enroll_enabled: true,
    mfa_totp_verify_enabled: true,
    mailer_subjects_confirmation: "Confirmez votre adresse e-mail – Artissant-One",
    mailer_templates_confirmation_content: template("confirmation"),
    mailer_subjects_recovery: "Réinitialisation de votre mot de passe – Artissant-One",
    mailer_templates_recovery_content: template("recovery"),
    mailer_subjects_email_change: "Confirmez votre nouvelle adresse e-mail – Artissant-One",
    mailer_templates_email_change_content: template("email_change"),
  };
}

const desired = env === "qa" ? PASSWORD_POLICY : betaConfig();
const url = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

async function current() {
  const response = await fetch(url, { headers });
  if (!response.ok) fail(`GET ${response.status}: ${await response.text()}`);
  return response.json();
}

const show = (value) => {
  const text = JSON.stringify(value);
  return text && text.length > 70 ? `${text.slice(0, 67)}…` : text;
};

const before = await current();
const diff = Object.fromEntries(
  Object.entries(desired).filter(([key, value]) => before[key] !== value),
);
console.log(`[auth-config] ${env} (${ref}): ${Object.keys(diff).length} setting(s) to change`);
for (const [key, value] of Object.entries(diff))
  console.log(`  ${key}: ${show(before[key])} -> ${show(value)}`);

if (!apply || Object.keys(diff).length === 0) {
  if (!apply && Object.keys(diff).length)
    console.log("[auth-config] dry run: re-run with --apply to write.");
  process.exit(0);
}
const response = await fetch(url, { method: "PATCH", headers, body: JSON.stringify(diff) });
if (!response.ok) fail(`PATCH ${response.status}: ${await response.text()}`);
const after = await current();
const remaining = Object.keys(desired).filter((key) => after[key] !== desired[key]);
if (remaining.length) fail(`not applied: ${remaining.join(", ")}`);
console.log("[auth-config] applied and verified.");
