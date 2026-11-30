// Shared guard for every tool that writes to a hosted Supabase project.
// Production is identified in supabase/environments.json and is never a valid write target.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function loadEnvironments() {
  const file = resolve(root, "supabase/environments.json");
  const { production, test } = JSON.parse(readFileSync(file, "utf8"));
  if (!production?.projectRef) throw new Error(`${file}: production.projectRef is required`);
  return { productionRef: production.projectRef, testRef: test?.projectRef || "" };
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

// Throws unless every value resolves to the configured test project.
// `values` maps a label (e.g. "VITE_SUPABASE_URL") to a URL or a bare project ref.
export function assertTestTarget(values, { context }) {
  const { productionRef, testRef } = loadEnvironments();
  const fail = (msg) => {
    throw new Error(`[supabase-env-guard] ${context}: ${msg}`);
  };
  if (!testRef)
    fail("supabase/environments.json test.projectRef is empty; set the test project ref first.");
  if (testRef === productionRef) fail("test.projectRef equals production.projectRef.");

  for (const [label, raw] of Object.entries(values)) {
    if (!raw) fail(`${label} is not set.`);
    if (String(raw).includes(productionRef))
      fail(`${label} references the PRODUCTION project (${productionRef}). Refusing.`);
    const ref = /^[a-z0-9]{20}$/.test(raw) ? raw : projectRefFromUrl(raw);
    if (!ref) fail(`${label} is not a recognisable Supabase URL or project ref.`);
    if (ref !== testRef) fail(`${label} targets ${ref}, expected test project ${testRef}.`);
  }
  return testRef;
}
