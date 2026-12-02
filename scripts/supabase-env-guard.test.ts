import { describe, expect, it } from "vitest";
import {
  assertBetaTarget,
  assertNoSecretInClientEnv,
  assertTestTarget,
  loadEnvironments,
} from "./supabase-env-guard.mjs";

const environments = {
  obsoleteRef: "aaaaaaaaaaaaaaaaaaaa",
  testRef: "bbbbbbbbbbbbbbbbbbbb",
  betaRef: "cccccccccccccccccccc",
};
const url = (ref: string) => `https://${ref}.supabase.co`;
const pooler = (ref: string) =>
  `postgresql://postgres.${ref}:pw@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`;
const opts = { context: "test", environments };

describe("QA tooling", () => {
  it("accepts the test project", () => {
    expect(
      assertTestTarget({ url: url(environments.testRef), db: pooler(environments.testRef) }, opts),
    ).toBe(environments.testRef);
  });
  it.each([
    ["obsolete", environments.obsoleteRef],
    ["beta", environments.betaRef],
  ])("refuses the %s project", (_, ref) => {
    expect(() => assertTestTarget({ url: url(ref) }, opts)).toThrow(/Refusing/);
    expect(() => assertTestTarget({ db: pooler(ref) }, opts)).toThrow(/Refusing/);
  });
  it("refuses unset or unknown values", () => {
    expect(() => assertTestTarget({ url: undefined }, opts)).toThrow(/not set/);
    expect(() => assertTestTarget({ url: "https://example.com" }, opts)).toThrow(/recognisable/);
  });
});

describe("Beta tooling", () => {
  it("accepts the Beta project", () => {
    expect(
      assertBetaTarget({ url: url(environments.betaRef), ref: environments.betaRef }, opts),
    ).toBe(environments.betaRef);
  });
  it.each([
    ["obsolete", environments.obsoleteRef],
    ["QA", environments.testRef],
  ])("refuses the %s project", (_, ref) => {
    expect(() => assertBetaTarget({ url: url(ref) }, opts)).toThrow(/Refusing/);
  });
  it("refuses to run before the Beta ref is configured", () => {
    expect(() =>
      assertBetaTarget(
        { url: url(environments.betaRef) },
        { ...opts, environments: { ...environments, betaRef: "" } },
      ),
    ).toThrow(/beta\.projectRef is not set/);
  });
  it("refuses a Beta ref equal to QA", () => {
    const same = { ...environments, betaRef: environments.testRef };
    expect(() =>
      assertBetaTarget({ url: url(same.betaRef) }, { ...opts, environments: same }),
    ).toThrow(/equals test\.projectRef/);
  });
});

describe("client bundle", () => {
  const jwt = (role: string) =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.sig`;
  it("allows publishable and anon keys", () => {
    expect(() =>
      assertNoSecretInClientEnv(
        {
          VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
          VITE_LEGACY: jwt("anon"),
          SUPABASE_SERVICE_ROLE_KEY: "server-only",
        },
        { context: "test" },
      ),
    ).not.toThrow();
  });
  it.each([
    ["secret key", { VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_x" }],
    ["service-role JWT", { VITE_SUPABASE_PUBLISHABLE_KEY: jwt("service_role") }],
    ["secret-named variable", { VITE_SUPABASE_SERVICE_ROLE_KEY: "x" }],
  ])("refuses a %s", (_, env) => {
    expect(() => assertNoSecretInClientEnv(env, { context: "test" })).toThrow(/secret/);
  });
});

describe("supabase/environments.json", () => {
  it("keeps QA, Beta and obsolete distinct", () => {
    const { obsoleteRef, testRef, betaRef } = loadEnvironments();
    expect(testRef).toMatch(/^[a-z0-9]{20}$/);
    expect(testRef).not.toBe(obsoleteRef);
    if (betaRef) {
      expect(betaRef).not.toBe(testRef);
      expect(betaRef).not.toBe(obsoleteRef);
    }
  });
});
