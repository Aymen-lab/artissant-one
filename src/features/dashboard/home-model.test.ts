import { describe, expect, it } from "vitest";
import type { HomeData, HomeInvoice, HomePayment, HomeQuote } from "./dashboard.types";
import { buildActions, buildMoney } from "./home-model";

const today = "2026-12-01";
const customer = { id: "c1", name: "Clinique Ennour", address: null, phone: null, whatsapp: null };

const inv = (over: Partial<HomeInvoice>): HomeInvoice => ({
  id: "f1",
  number: "FAC-26-3101",
  quoteId: "q1",
  quoteNumber: "DEV-26-7399",
  customer,
  total: 5000,
  balance: 2000,
  dueDate: "2026-11-16",
  issueState: "issued",
  issuedAt: "2026-10-25",
  ...over,
});
const pay = (over: Partial<HomePayment>): HomePayment => ({
  id: "pm1",
  amount: 1200,
  method: "traite",
  status: "pending",
  paymentType: "payment",
  paidAt: "2026-11-25",
  expectedAt: "2026-12-15",
  reference: "T-22871",
  bank: "Attijari",
  rejectionReason: null,
  handledAt: null,
  invoiceId: "f1",
  quoteId: "q1",
  customer,
  replaced: false,
  ...over,
});
const quote = (over: Partial<HomeQuote>): HomeQuote => ({
  id: "q9",
  number: "DEV-26-7409",
  status: "sent",
  type: "initial",
  parentId: null,
  total: 999.6,
  contract: 999.6,
  workStatus: "not_started",
  createdAt: "2026-11-24T10:00:00Z",
  customer,
  revision: { no: 1, on: "2026-11-24", method: "email" },
  fulfilment: null,
  invoiced: false,
  collected: 0,
  ...over,
});
const data = (over: Partial<HomeData>): HomeData => ({
  invoices: [],
  payments: [],
  collected: [],
  quotes: [],
  followUps: [],
  ...over,
});

describe("buildMoney (prototype D.money)", () => {
  it("splits the remaining amount so the parts add up and counts only collected money", () => {
    const d = data({
      invoices: [inv({}), inv({ id: "f2", balance: 500, dueDate: "2026-12-20" })],
      payments: [pay({}), pay({ id: "pm2", status: "rejected", amount: 800 })],
      collected: [
        { amount: 3000, at: "2026-12-01" },
        { amount: 100, at: "2026-11-30" },
      ],
    });
    const m = buildMoney(d, today);
    expect(m.collected).toBe(3000);
    expect(m.prev).toBe(100);
    expect(m.overdue).toBe(2000);
    expect(m.overduePending).toBe(1200);
    expect(m.lateUncovered).toBe(800);
    expect(m.notDue).toBe(500);
    expect(m.pending).toBe(1200);
    expect(m.cash).toHaveLength(6);
    expect(m.cash[5].current).toBe(true);
  });
});

describe("buildActions (prototype D.actions)", () => {
  it("ranks overdue relances and rejected instruments first, then pending and decisions", () => {
    const d = data({
      invoices: [inv({})],
      payments: [
        pay({}),
        pay({ id: "pm2", status: "rejected", method: "cheque", rejectionReason: "Provision" }),
        pay({ id: "pm3", status: "rejected", replaced: true }),
        pay({ id: "pm4", status: "rejected", handledAt: "2026-11-30T09:00:00Z" }),
      ],
      quotes: [quote({})],
    });
    const acts = buildActions(d, today);
    expect(acts.map((a) => a.kind)).toEqual(["relance", "rejet", "decision", "cheque"]);
    expect(acts[0].prio[0]).toBe("Haute");
    expect(acts[1].title).toBe("Chèque rejeté · contacter le client");
    expect(acts.at(-1)?.bucket).toBe("later");
  });

  it("asks for the final invoice once the work is realised and not invoiced", () => {
    const d = data({
      quotes: [
        quote({
          id: "q7",
          status: "accepted",
          workStatus: "completed",
          fulfilment: { kind: "installation", date: "2026-11-28" },
        }),
      ],
    });
    const [a] = buildActions(d, today);
    expect(a.kind).toBe("invoice");
    expect(a.detail.startsWith("Posé le")).toBe(true);
    expect(buildMoney(d, today).toInvoiceCount).toBe(1);
  });
});
