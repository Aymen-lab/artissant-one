import { describe, expect, it } from "vitest";

import { can } from "@/shared/lib/permissions";
import { noticeText, taxLabel } from "./subscription.copy";
import { endOfTunisDay, parseAmount } from "@/features/platform/platform.helpers";

describe("subscription access in the permission check (decision D15.4)", () => {
  it("keeps business actions for a full subscription", () => {
    expect(can("quote.draft", "sales", "full")).toBe(true);
    expect(can("payment.record", "owner", "full")).toBe(true);
  });

  it("removes business actions when the subscription is read-only", () => {
    for (const action of [
      "quote.draft",
      "customer.create",
      "payment.record",
      "invoice.issue",
      "products.manage",
      "followup.manage",
    ] as const)
      expect(can(action, "owner", "read_only")).toBe(false);
  });

  it("keeps account management and renewal while read-only", () => {
    expect(can("members.manage", "owner", "read_only")).toBe(true);
    expect(can("settings.company_basic", "admin", "read_only")).toBe(true);
    expect(can("subscription.manage", "admin", "read_only")).toBe(true);
  });

  it("still applies the role: sales cannot manage the subscription", () => {
    expect(can("subscription.manage", "sales", "full")).toBe(false);
    expect(can("subscription.manage", "sales", "read_only")).toBe(false);
  });

  it("does not block while the subscription is unknown (the database decides)", () => {
    expect(can("quote.draft", "sales", null)).toBe(true);
  });
});

describe("subscription wording", () => {
  it("never invents a tax treatment", () => {
    expect(taxLabel(null)).toBe("régime de TVA à confirmer");
    expect(taxLabel("included")).toBe("TTC");
    expect(taxLabel("excluded")).toBe("HT");
  });

  it("announces the end of the trial in days", () => {
    expect(noticeText({ kind: "trial_ending", days_left: 7 })).toBe(
      "Votre période d'essai se termine dans 7 jours.",
    );
    expect(noticeText({ kind: "trial_ending", days_left: 1 })).toBe(
      "Votre période d'essai se termine dans 1 jour.",
    );
    expect(noticeText({ kind: "trial_ending", days_left: 0 })).toBe(
      "Votre période d'essai se termine aujourd'hui.",
    );
  });

  it("explains that data stays available after expiry", () => {
    expect(noticeText({ kind: "expired", days_left: null })).toMatch(
      /données restent consultables/,
    );
  });
});

describe("platform input helpers", () => {
  it("parses TND amounts with a comma and 3 decimals", () => {
    expect(parseAmount("49,5")).toBe(49.5);
    expect(parseAmount("1 234.5678")).toBe(1234.568);
    expect(Number.isNaN(parseAmount("abc"))).toBe(true);
  });

  it("ends a Tunisian calendar day at 23:59:59 local time", () => {
    expect(new Date(endOfTunisDay("2026-12-31")).toISOString()).toBe("2026-12-31T22:59:59.000Z");
  });
});
