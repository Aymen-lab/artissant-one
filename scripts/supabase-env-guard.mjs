// Shared guard for every tool that talks to a hosted Supabase project.
// supabase/environments.json names three projects: `obsolete` (never a target), `test` (QA: migrations, seeds,
// fixtures, automated tests) and `beta` (real releases, later production). QA tooling must never reach Beta and
// Beta tooling must never reach QA.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REF = /^[a-z0-9]{20}$/;

export function loadEnvironments(file = resolve(root, "supabase/environments.json")) {
  const { obsolete, test, beta } = JSON.parse(readFileSync(file, "utf8"));
  if (!obsolete?.projectRef) throw new Error(`${file}: obsolete.projectRef is required`);
  return {
    obsoleteRef: obsolete.projectRef,
    testRef: test?.projectRef || "",
    betaRef: beta?.projectRef || "",
  };
}

// Extracts the project ref from an API URL (https://<ref>.supabase.co),
// a direct DB URL (db.<ref>.supabase.co) or a pooler URL (user postgres.<ref>).
export function projectRefFromUrl(value) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.match(/^(?:db\.)?([a-z0-9]{20})\.supabase\.(?:co|in)$/);
  if (host) return host[1];
  const poolerUser = decodeURIComponent(url.username).match(/^[a-z_]+\.([a-z0-9]{20})$/);
  if (poolerUser) return poolerUser[1];
  return null;
}

function assertTarget(target, values, { context, environments }) {
  const envs = environments ?? loadEnvironments();
  const expected = target === "test" ? envs.testRef : envs.betaRef;
  const forbidden = {
    obsolete: envs.obsoleteRef,
    ...(target === "test" ? { beta: envs.betaRef } : { test: envs.testRef }),
  };
  const fail = (msg) => {
    throw new Error(`[supabase-env-guard] ${context}: ${msg}`);
  };
  if (!REF.test(expected)) fail(`supabase/environments.json ${target}.projectRef is not set.`);
  for (const [name, ref] of Object.entries(forbidden))
    if (ref && ref === expected) fail(`${target}.projectRef equals ${name}.projectRef.`);

  for (const [label, raw] of Object.entries(values)) {
    if (!raw) fail(`${label} is not set.`);
    for (const [name, ref] of Object.entries(forbidden))
      if (ref && String(raw).includes(ref))
        fail(`${label} references the ${name.toUpperCase()} project (${ref}). Refusing.`);
    const ref = REF.test(raw) ? raw : projectRefFromUrl(raw);
    if (!ref) fail(`${label} is not a recognisable Supabase URL or project ref.`);
    if (ref !== expected) fail(`${label} targets ${ref}, expected ${target} project ${expected}.`);
  }
  return expected;
}

// QA tooling: every value must resolve to the test project (never obsolete, never Beta).
export function assertTestTarget(values, options) {
  return assertTarget("test", values, options);
}

// Beta tooling: every value must resolve to the Beta project (never obsolete, never QA).
export function assertBetaTarget(values, options) {
  return assertTarget("beta", values, options);
}

// A browser bundle must only carry the publishable key. Refuses VITE_* values that look like a secret key
// (`sb_secret_…`) or a service-role JWT.
export function assertNoSecretInClientEnv(env, { context }) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith("VITE_") || typeof value !== "string") continue;
    let role = null;
    const parts = value.split(".");
    if (parts.length === 3 && value.startsWith("eyJ")) {
      try {
        role = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role ?? null;
      } catch {
        role = null;
      }
    }
    if (
      value.startsWith("sb_secret_") ||
      role === "service_role" ||
      /SERVICE_ROLE|SECRET/i.test(name)
    )
      throw new Error(
        `[supabase-env-guard] ${context}: ${name} looks like a secret or service-role key. ` +
          "Only the publishable key may reach the browser.",
      );
  }
}
