import { describe, expect, it } from "vitest";

import { deriveQuoteLifecycle } from "./quote-lifecycle";
import type { QuoteWorkflowInput } from "./quote-workflow";

function input(overrides: Partial<QuoteWorkflowInput>): QuoteWorkflowInput {
  return {
    quoteStatus: "draft",
    workStatus: "not_started",
    plannedInstallationDate: null,
    quoteLines: [{ id: "line-1", quantity: 2 }],
    deposits: [],
    deliveryNotes: [],
    invoice: null,
    ...overrides,
  };
}

function stageMap(overrides: Partial<QuoteWorkflowInput>) {
  return new Map(deriveQuoteLifecycle(input(overrides)).map((stage) => [stage.key, stage]));
}

describe("deriveQuoteLifecycle", () => {
  it("marks a draft quote as current on Brouillon and keeps later stages pending", () => {
    const stages = stageMap({ quoteStatus: "draft" });

    expect(stages.get("draft")?.state).toBe("current");
    expect(stages.get("sent")?.state).toBe("pending");
    expect(stages.get("decision")?.label).toBe("Décision client");
    expect(stages.get("paid")?.state).toBe("pending");
  });

  it("marks a sent quote as waiting for customer decision", () => {
    const stages = stageMap({ quoteStatus: "sent" });

    expect(stages.get("draft")?.state).toBe("completed");
    expect(stages.get("sent")?.state).toBe("completed");
    expect(stages.get("decision")?.state).toBe("current");
  });

  it("marks commercial stages completed for an accepted quote", () => {
    const stages = stageMap({ quoteStatus: "accepted" });

    expect(stages.get("draft")?.state).toBe("completed");
    expect(stages.get("sent")?.state).toBe("completed");
    expect(stages.get("decision")).toMatchObject({ label: "Accepté", state: "completed" });
  });

  it("uses Refusé as a terminal rejected decision and inactivates operational stages", () => {
    const stages = stageMap({ quoteStatus: "rejected" });

    expect(stages.get("decision")).toMatchObject({ label: "Refusé", state: "rejected" });
    expect(stages.get("deposit")?.state).toBe("inactive");
    expect(stages.get("production")?.state).toBe("inactive");
    expect(stages.get("paid")?.state).toBe("inactive");
  });

  it("marks a positive deposit completed and production current", () => {
    const stages = stageMap({
      quoteStatus: "accepted",
      workStatus: "in_production",
      deposits: [{ amount: 100 }],
    });

    expect(stages.get("deposit")?.state).toBe("completed");
    expect(stages.get("production")?.state).toBe("current");
  });

  it("keeps paid current when work is completed and an unpaid invoice exists", () => {
    const stages = stageMap({
      quoteStatus: "accepted",
      workStatus: "completed",
      invoice: { id: "invoice-1", balance: 200, paid: 100 },
    });

    expect(stages.get("production")?.state).toBe("completed");
    expect(stages.get("delivery")?.state).toBe("completed");
    expect(stages.get("invoice")?.state).toBe("completed");
    expect(stages.get("paid")?.state).toBe("current");
  });

  it("marks all applicable stages completed when the invoice is fully paid", () => {
    const stages = deriveQuoteLifecycle(
      input({
        quoteStatus: "accepted",
        workStatus: "completed",
        deposits: [{ amount: 100 }],
        invoice: { id: "invoice-1", balance: 0, paid: 500 },
      }),
    );

    expect(stages.every((stage) => stage.state === "completed")).toBe(true);
  });
});
