import { describe, expect, it } from "vitest";
import { isOnBoard, workNext, workStage, workTab } from "./work-board";

describe("workStage", () => {
  it("maps work status, fulfilment and invoice to the prototype stages", () => {
    const s = (workStatus: string, fulfilled = false, invoiceIssued = false) =>
      workStage({ workStatus, fulfilled, invoiceIssued });
    expect(s("not_started")).toBe("start");
    expect(s("materials_purchase")).toBe("prod");
    expect(s("in_production")).toBe("prod");
    expect(s("ready")).toBe("ready");
    expect(s("installation_scheduled")).toBe("planned");
    expect(s("installation_scheduled", true)).toBe("done");
    expect(s("completed")).toBe("done");
    expect(s("completed", true, true)).toBe("invoiced");
    expect(s("cancelled")).toBeNull();
  });
});

describe("workNext", () => {
  const base = { invoice: null, advanceRequested: 0, advanceRecorded: 0 };
  it("follows the stage when there is no invoice", () => {
    expect(workNext({ ...base, stage: "start" })).toBe("Démarrer le travail");
    expect(workNext({ ...base, stage: "prod" })).toBe("Marquer comme prêt");
    expect(workNext({ ...base, stage: "ready" })).toBe("Planifier la pose");
    expect(workNext({ ...base, stage: "planned" })).toBe("Enregistrer la réalisation");
    expect(workNext({ ...base, stage: "done" })).toBe("Préparer la facture finale");
  });
  it("asks for the requested advance before starting", () => {
    expect(workNext({ ...base, stage: "start", advanceRequested: 500 })).toBe(
      "Enregistrer un acompte",
    );
    expect(workNext({ ...base, stage: "start", advanceRequested: 500, advanceRecorded: 500 })).toBe(
      "Démarrer le travail",
    );
  });
  it("points to the invoice once it exists", () => {
    expect(workNext({ ...base, stage: "done", invoice: { issued: false, rest: 10 } })).toBe(
      "Émettre la facture",
    );
    expect(workNext({ ...base, stage: "invoiced", invoice: { issued: true, rest: 10 } })).toBe(
      "Encaisser",
    );
    expect(workNext({ ...base, stage: "invoiced", invoice: { issued: true, rest: 0 } })).toBe(
      "Voir la facture",
    );
  });
});

describe("board membership and tab", () => {
  it("drops paid invoiced jobs and cancelled ones", () => {
    expect(isOnBoard("invoiced", { rest: 0 })).toBe(false);
    expect(isOnBoard("invoiced", { rest: 5 })).toBe(true);
    expect(isOnBoard(null, null)).toBe(false);
    expect(isOnBoard("start", null)).toBe(true);
  });
  it("opens finance once the work is done", () => {
    expect(workTab("planned")).toBe("work");
    expect(workTab("done")).toBe("finance");
    expect(workTab("invoiced")).toBe("finance");
  });
});
