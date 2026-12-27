import { describe, expect, it } from "vitest";
import { quoteNextStep, quoteStage } from "./quote-next-step";

const base = { role: "owner" as const };

describe("quoteNextStep (prototype D.nextStep)", () => {
  it("follows the commercial states", () => {
    expect(quoteNextStep({ ...base, status: "draft" }).label).toBe("Continuer le devis");
    expect(quoteNextStep({ ...base, status: "sent" }).label).toBe("Enregistrer l'acceptation");
    expect(quoteNextStep({ ...base, status: "rejected" }).label).toBe("Dupliquer le devis");
    expect(quoteNextStep({ ...base, status: "draft", archived: true }).allowed).toBe(false);
  });

  it("puts an open amendment and the invoice before the work stages", () => {
    const accepted = { ...base, status: "accepted", workStatus: "in_production" };
    expect(quoteNextStep({ ...accepted, openAmendmentId: "a1" })).toMatchObject({
      id: "open-amendment",
      amendmentId: "a1",
    });
    // I4: one avenant entry, named after what is left to do on it.
    expect(
      quoteNextStep({ ...accepted, openAmendmentId: "a1", openAmendmentStatus: "draft" }).label,
    ).toBe("Finaliser l'avenant");
    expect(
      quoteNextStep({ ...accepted, openAmendmentId: "a1", openAmendmentStatus: "sent" }).label,
    ).toBe("Réponse à l'avenant");
    expect(quoteNextStep({ ...accepted, invoice: { id: "f1", issue_state: "draft" } }).label).toBe(
      "Émettre la facture",
    );
    expect(
      quoteNextStep({ ...accepted, invoice: { id: "f1", issue_state: "issued", balance: 10 } })
        .label,
    ).toBe("Encaisser");
    expect(
      quoteNextStep({ ...accepted, invoice: { id: "f1", issue_state: "issued", balance: 0 } })
        .label,
    ).toBe("Voir la facture");
  });

  it("asks for the requested advance before starting, then walks the stages", () => {
    const start = { ...base, status: "accepted", workStatus: "not_started" };
    expect(quoteNextStep({ ...start, advanceRequested: 300, advanceRecorded: 100 }).id).toBe(
      "pay-advance",
    );
    expect(quoteNextStep({ ...start, advanceRequested: 300, advanceRecorded: 300 })).toMatchObject({
      id: "stage",
      to: "in_production",
    });
    expect(quoteNextStep({ ...start, workStatus: "in_production" }).label).toBe(
      "Marquer comme prêt",
    );
    expect(quoteNextStep({ ...start, workStatus: "ready" }).id).toBe("plan");
    expect(quoteNextStep({ ...start, workStatus: "installation_scheduled" }).id).toBe("fulfil");
    expect(quoteNextStep({ ...start, workStatus: "completed" }).id).toBe("prepare-invoice");
  });

  it("never promotes another step when the role may not run it", () => {
    const n = quoteNextStep({
      role: "sales",
      status: "accepted",
      workStatus: "not_started",
      advanceRequested: 300,
    });
    expect(n).toMatchObject({ id: "pay-advance", allowed: false });
  });

  it("maps work statuses to the prototype stages", () => {
    expect(quoteStage({ status: "sent", hasInvoice: false })).toBeNull();
    expect(
      quoteStage({ status: "accepted", workStatus: "materials_purchase", hasInvoice: false }),
    ).toBe("prod");
    expect(quoteStage({ status: "accepted", workStatus: "completed", hasInvoice: true })).toBe(
      "invoiced",
    );
  });

  it("follows the settlement, not the invoice: Soldé, pending cheques and Facture à émettre", () => {
    const done = { ...base, status: "accepted", workStatus: "completed" };
    expect(quoteStage({ ...done, hasInvoice: false, settled: true })).toBe("settled");
    // Settled without an issued invoice: the invoice is still to issue.
    expect(quoteNextStep({ ...done, settled: true }).id).toBe("prepare-invoice");
    const issued = { id: "f1", issue_state: "issued", balance: 400 };
    // Only a pending cheque remains: nothing to collect now.
    expect(quoteNextStep({ ...done, invoice: issued, uncovered: 0 }).label).toBe("Voir la facture");
    expect(quoteNextStep({ ...done, invoice: issued, uncovered: 400 }).id).toBe("pay-invoice");
  });
});

describe("cancelled job (I2) and production without the full advance (D17.2)", () => {
  it("a cancelled job only asks to refund what is owed back", () => {
    const base = { status: "accepted", workStatus: "cancelled", role: "owner" as const };
    expect(quoteNextStep({ ...base, cancelled: true, refundable: 150 })).toMatchObject({
      id: "refund",
      label: "Rembourser le client",
      allowed: true,
    });
    expect(quoteNextStep({ ...base, cancelled: true, refundable: 0 })).toMatchObject({
      id: "none",
      allowed: false,
    });
    expect(
      quoteNextStep({ ...base, cancelled: true, refundable: 150, role: "sales" }).allowed,
    ).toBe(false);
  });

  it("a started job with a missing advance follows its stage, not the advance", () => {
    const n = quoteNextStep({
      status: "accepted",
      workStatus: "in_production",
      advanceRequested: 500,
      advanceRecorded: 0,
      role: "owner",
    });
    expect(n.id).toBe("stage");
    expect(n.to).toBe("ready");
  });
});
