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
    // Urgent first (larger amount first within a rank), then this week, then routine.
    expect(acts.map((a) => a.kind)).toEqual(["rejet", "relance", "decision", "cheque"]);
    expect(acts.map((a) => a.group)).toEqual(["urgent", "urgent", "upcoming", "routine"]);
    expect(acts[0].prio[0]).toBe("Haute");
    expect(acts.at(-1)?.prio[0]).toBe("Basse");
    expect(acts[0].title).toBe("Chèque rejeté · contacter le client");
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

describe("obligations per accepted root quote", () => {
  const accepted = (over: Partial<HomeQuote>) =>
    quote({ id: "q1", number: "DEV-1", status: "accepted", contract: 2000, total: 2000, ...over });
  const qp = (amount: number, status: string, extra: Record<string, unknown> = {}) => ({
    id: `p-${amount}-${status}`,
    amount,
    status,
    quote_id: "q1",
    ...extra,
  });
  const fu = (over: Record<string, unknown>) =>
    ({
      id: "fu1",
      company_id: "co",
      customer_id: "c1",
      invoice_id: null,
      quote_id: "q1",
      status: "promise",
      language: "fr",
      tone: null,
      message: null,
      note: null,
      promised_date: null,
      next_action_date: null,
      sent_at: null,
      created_at: "2026-11-10T09:00:00Z",
      ...over,
    }) as HomeData["followUps"][number];
  const relances = (d: HomeData) => buildActions(d, today).filter((a) => a.kind === "relance");

  it("shows a lowered contract below collected money as trop-perçu, never as a relance", () => {
    const q = accepted({
      contract: 595,
      workStatus: "completed",
      payments: [qp(1000, "collected"), qp(190, "pending")],
    });
    const acts = buildActions(data({ quotes: [q] }), today);
    expect(acts.filter((a) => a.kind === "relance")).toHaveLength(0);
    expect(acts.find((a) => a.kind === "overpayment")).toMatchObject({
      id: "o-q1",
      title: "Trop-perçu à régulariser",
      amount: 405,
    });
  });

  it("asks for a missing advance before any invoice, overdue only after its deadline", () => {
    const q = accepted({ advanceRequested: 1000, payments: [qp(300, "collected")] });
    const [a] = relances(data({ quotes: [q] }));
    expect(a).toMatchObject({ id: "q-q1", title: "Acompte manquant", amount: 700, rank: 6 });
    expect(a.obligation).toMatchObject({ kind: "advance", overdue: false, invoiceId: null });
    expect(a.bucket).toBe("week");
    expect(buildMoney(data({ quotes: [q] }), today)).toMatchObject({ overdue: 0, notDue: 1700 });

    const late = accepted({ ...q, advanceDueDate: "2026-11-25" });
    const [b] = relances(data({ quotes: [late] }));
    expect(b).toMatchObject({ rank: 1, tone: "fault", bucket: "today" });
    expect(buildMoney(data({ quotes: [late] }), today)).toMatchObject({
      overdue: 700,
      lateUncovered: 700,
      notDue: 1000,
      overdueCount: 1,
    });
  });

  it("groups an amount by its deadline: none → Plus tard, within 7 days → À venir, past → Urgent (D17.12)", () => {
    const q = accepted({ advanceRequested: 1000 });
    const group = (advanceDueDate: string | null) =>
      relances(data({ quotes: [accepted({ ...q, advanceDueDate })] }))[0].group;
    expect(group(null)).toBe("routine");
    expect(group("2026-12-04")).toBe("upcoming");
    expect(group("2026-12-08")).toBe("upcoming");
    expect(group("2026-12-21")).toBe("routine");
    expect(group("2026-11-25")).toBe("urgent");
  });

  it("shows nothing to collect during the work once the advance is paid (partial payment)", () => {
    const q = accepted({
      workStatus: "in_production",
      advanceRequested: 1000,
      payments: [qp(1000, "collected")],
    });
    expect(relances(data({ quotes: [q] }))).toHaveLength(0);
  });

  it("asks for the balance after fulfilment and the invoice separately", () => {
    const q = accepted({
      workStatus: "completed",
      fulfilment: { kind: "delivery", date: "2026-11-28" },
      payments: [qp(500, "collected")],
      balanceDueDate: "2026-11-30",
    });
    const acts = buildActions(data({ quotes: [q] }), today);
    expect(acts.map((a) => [a.kind, a.title])).toEqual([
      ["relance", "Solde à encaisser"],
      ["invoice", "Préparer la facture finale"],
    ]);
    expect(acts[0]).toMatchObject({ amount: 1500, tone: "fault" });
    const m = buildMoney(data({ quotes: [q] }), today);
    expect(m).toMatchObject({ lateUncovered: 1500, toInvoice: 1500, toInvoiceCount: 1 });
  });

  it("asks for the invoice once settled, even before the work is realised (full payment)", () => {
    const q = accepted({ workStatus: "in_production", payments: [qp(2000, "collected")] });
    const acts = buildActions(data({ quotes: [q] }), today);
    expect(acts.map((a) => a.kind)).toEqual(["invoice"]);
    expect(acts[0].short).toBe("Soldé · facture non émise");
  });

  it("keeps one obligation and its history when the invoice is issued after prior payments", () => {
    const invoice = {
      id: "f1",
      number: "FAC-1",
      issueState: "issued",
      dueDate: "2026-11-20",
      total: 2000,
      issuedAt: "2026-11-05",
    };
    const q = accepted({
      workStatus: "completed",
      invoiced: true,
      invoice,
      payments: [
        qp(500, "collected", { id: "dep1", payment_type: "deposit" }),
        qp(500, "collected", { id: "pay1", invoice_id: "f1" }),
      ],
    });
    const before = fu({ quote_id: "q1", invoice_id: null, promised_date: null });
    const d = data({
      quotes: [q],
      invoices: [
        inv({ id: "f1", number: "FAC-1", quoteId: "q1", balance: 1000, dueDate: "2026-11-20" }),
      ],
      followUps: [before],
    });
    const rel = relances(d);
    expect(rel).toHaveLength(1);
    expect(rel[0]).toMatchObject({
      id: "q-q1",
      title: "Relancer la facture",
      doc: "FAC-1",
      amount: 1000,
      followUp: before,
      target: { to: "/invoices/$id", id: "f1" },
    });
    expect(rel[0].obligation).toMatchObject({ quoteId: "q1", invoiceId: "f1" });
    expect(buildActions(d, today).some((a) => a.kind === "invoice")).toBe(false);
  });

  it("flags a broken payment promise from the merged follow-up history", () => {
    const q = accepted({ workStatus: "in_production", payments: [qp(500, "collected")] });
    const d = data({ quotes: [q], followUps: [fu({ promised_date: "2026-11-28" })] });
    const [a] = relances(d);
    expect(a).toMatchObject({ title: "Engagement de paiement dépassé", amount: 1500, rank: 1 });
    expect(a.promise).toBe("2026-11-28");
  });

  it("excludes pending cheques and lets the rejet action handle a rejected one", () => {
    const base = {
      workStatus: "completed",
      balanceDueDate: "2026-11-15",
      invoiced: true,
      invoice: {
        id: "f1",
        number: "FAC-1",
        issueState: "draft",
        dueDate: null,
        total: 2000,
        issuedAt: null,
      },
    };
    const rejected = pay({
      id: "r1",
      status: "rejected",
      amount: 600,
      invoiceId: null,
      quoteId: "q1",
    });
    const pending = pay({
      id: "c1",
      status: "pending",
      amount: 400,
      invoiceId: null,
      quoteId: "q1",
    });
    const q = accepted({
      ...base,
      payments: [qp(1000, "collected"), qp(400, "pending"), qp(600, "rejected")],
    });
    // Uncovered 600 is entirely the rejected cheque: only the rejet action remains.
    const d = data({ quotes: [q], payments: [rejected, pending] });
    expect(
      buildActions(d, today)
        .map((a) => a.kind)
        .sort(),
    ).toEqual(["cheque", "rejet"]);
    expect(buildMoney(d, today)).toMatchObject({
      lateUncovered: 600,
      overduePending: 400,
      overdue: 1000,
      pending: 400,
    });

    // More uncovered than the open rejection: the obligation shows only the rest.
    const more = accepted({ ...base, payments: [qp(800, "collected"), qp(600, "rejected")] });
    const [a] = relances(data({ quotes: [more], payments: [rejected] }));
    expect(a.amount).toBe(600);
    expect(a.obligation?.due).toBe(1200);
  });

  it("follows an accepted amendment and ignores reversed payments", () => {
    const q = accepted({
      contract: 2600,
      workStatus: "completed",
      payments: [qp(2000, "collected"), qp(600, "reversed")],
    });
    const [a] = relances(data({ quotes: [q] }));
    expect(a.amount).toBe(600);
  });
});
