import {
  calculateInvoiceFinancialSummary,
  getInvoiceDisplayStatus,
  type InvoiceDisplayStatus,
  type InvoiceFinancialSummary,
} from "@/features/invoices/invoice-domain";
import { paymentState } from "@/features/payments/payment-states";
import {
  quoteObligation,
  quoteSettlement,
  type QuoteSettlement,
} from "@/features/payments/quote-settlement";
import { normalizeWorkStatus } from "@/features/quotes/quote-workflow";
import { todayIso } from "@/shared/lib/format";
import { subtractTnd, sumTnd } from "@/shared/lib/money";
import type {
  CustomerInvoiceFigures,
  CustomerListFigures,
  CustomerQuoteFigures,
} from "./customers.types";

// Customer figures (prototype sales.js custMoney): only collected money counts as paid (FR-037).

type QuoteLike = Pick<
  CustomerQuoteFigures,
  "status" | "total" | "current_contract_amount" | "parent_quote_id"
>;
type InvoiceLike = Omit<CustomerInvoiceFigures, "customer_id"> & {
  id?: string;
  quote_id?: string | null;
};
type PaymentLike = {
  amount: number | string | null;
  status?: string | null;
  voided_at?: string | null;
  payment_type?: string | null;
  invoice_id?: string | null;
  quote_id?: string | null;
};

/** Contract amount of a quote: the accepted contract (amendments included) or its total. */
export const contractAmount = (q: QuoteLike) => Number(q.current_contract_amount ?? q.total ?? 0);

/** A final invoice that was issued and not cancelled (prototype `state === "issued"`). */
const isIssued = (f: InvoiceLike) => !f.cancelled_at && f.issue_state !== "draft";

/** Root quotes only (amendments hang off their parent, prototype `!q.parent`). */
export const isRootQuote = (q: QuoteLike) => !q.parent_quote_id;

export type InvoiceMoney = {
  summary: InvoiceFinancialSummary;
  status: InvoiceDisplayStatus;
};

/** Paid, pending, rest and display state of one invoice from the customer's payments. */
export function invoiceMoney(f: InvoiceLike, payments: PaymentLike[] = []): InvoiceMoney {
  const own = f.id ? payments.filter((p) => p.invoice_id === f.id) : [];
  const deposits =
    f.id && f.quote_id
      ? payments.filter(
          (p) => !p.invoice_id && p.quote_id === f.quote_id && p.payment_type === "deposit",
        )
      : [];
  const summary = calculateInvoiceFinancialSummary({ invoice: f, payments: own, deposits });
  return { summary, status: getInvoiceDisplayStatus(f, summary) };
}

export type CustomerMoney = {
  quoted: number;
  invoiced: number;
  collected: number;
  rest: number;
  late: number;
};

type RootQuoteLike = QuoteLike & {
  id: string;
  quote_type?: string | null;
  work_status?: string | null;
  advance_request_amount?: number | null;
  advance_due_date?: string | null;
  balance_due_date?: string | null;
};
type RootInvoiceLike = InvoiceLike & { id: string; quote_id: string | null };

/** Accepted root quotes whose money is owed (work not cancelled). */
const isOwingRoot = (q: RootQuoteLike) =>
  isRootQuote(q) && q.status === "accepted" && q.work_status !== "cancelled";

/** Settlement of one root quote from its active invoice and every payment of the root. */
export function rootSettlement(
  q: RootQuoteLike,
  invoices: RootInvoiceLike[],
  payments: PaymentLike[],
): QuoteSettlement {
  const f = invoices.find((x) => x.quote_id === q.id && !x.cancelled_at);
  return quoteSettlement({
    contract: contractAmount(q),
    status: q.status,
    quoteType: q.quote_type,
    advanceRequested: q.advance_request_amount,
    payments: payments.filter((p) => p.quote_id === q.id || (!!f && p.invoice_id === f.id)),
    invoice: f
      ? { id: f.id, issue_state: f.issue_state, due_date: f.due_date, total: f.total }
      : null,
  });
}

/**
 * Remaining and late money of a customer, per accepted root quote (the same settlement and
 * obligation as Home): rest = contract − collected; late = overdue obligation (uncovered + pending).
 * Issued invoices without a quote keep their invoice figures.
 */
function owed(
  quotes: RootQuoteLike[],
  invoices: RootInvoiceLike[],
  payments: PaymentLike[],
  today: string,
) {
  const roots = quotes.filter(isOwingRoot);
  const rootIds = new Set(roots.map((q) => q.id));
  const rest: number[] = [];
  const late: number[] = [];
  for (const q of roots) {
    const s = rootSettlement(q, invoices, payments);
    const f = invoices.find((x) => x.quote_id === q.id && !x.cancelled_at);
    rest.push(s.uncovered, s.pending);
    const o = quoteObligation(s, {
      today,
      workStatus: q.work_status,
      advanceDueDate: q.advance_due_date,
      balanceDueDate: q.balance_due_date,
      invoiceDueDate: f?.due_date,
    });
    if (o?.overdue) late.push(o.due, o.pending);
  }
  for (const f of invoices) {
    if (!isIssued(f) || (f.quote_id && rootIds.has(f.quote_id))) continue;
    const { summary } = invoiceMoney(f, payments);
    rest.push(summary.remainingBalance);
    if (summary.isOverdue) late.push(summary.remainingBalance);
  }
  return { rest: sumTnd(rest), late: sumTnd(late) };
}

export function customerMoney({
  quotes,
  invoices,
  payments,
  refunds = [],
  today = todayIso(),
}: {
  quotes: RootQuoteLike[];
  invoices: RootInvoiceLike[];
  payments: PaymentLike[];
  /** customer_refunds of the customer: completed ones are money paid back (I2). */
  refunds?: { amount: number | string | null; status: string | null }[];
  today?: string;
}): CustomerMoney {
  const issued = invoices.filter(isIssued).map((f) => invoiceMoney(f, payments));
  return {
    quoted: sumTnd(
      quotes.filter((q) => isRootQuote(q) && q.status !== "rejected").map(contractAmount),
    ),
    invoiced: sumTnd(issued.map((m) => m.summary.invoiceTotal)),
    collected: subtractTnd(
      sumTnd(payments.filter((p) => paymentState(p) === "collected").map((p) => p.amount ?? 0)),
      sumTnd(refunds.filter((r) => r.status === "completed").map((r) => Number(r.amount || 0))),
    ),
    ...owed(quotes, invoices, payments, today),
  };
}

/** Root quote count, balance and late balance per customer for the Clients list. */
export function listFigures(
  quotes: CustomerQuoteFigures[],
  invoices: CustomerInvoiceFigures[],
  payments: (PaymentLike & { customer_id: string })[] = [],
  today = todayIso(),
): Map<string, CustomerListFigures> {
  const out = new Map<string, CustomerListFigures>();
  const get = (id: string) => {
    let v = out.get(id);
    if (!v) out.set(id, (v = { quotes: 0, rest: 0, late: 0 }));
    return v;
  };
  const group = <T extends { customer_id: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.customer_id, [...(map.get(r.customer_id) ?? []), r]);
    return map;
  };
  const qBy = group(quotes);
  const fBy = group(invoices);
  const pBy = group(payments);
  for (const q of quotes) if (isRootQuote(q)) get(q.customer_id).quotes += 1;
  for (const id of new Set([...qBy.keys(), ...fBy.keys()])) {
    const m = owed(qBy.get(id) ?? [], fBy.get(id) ?? [], pBy.get(id) ?? [], today);
    if (!m.rest && !m.late) continue;
    const v = get(id);
    v.rest = m.rest;
    v.late = m.late;
  }
  return out;
}

export type QuoteStepTab = "overview" | "quote" | "work" | "finance";
export type QuoteStep = { label: string; tab: QuoteStepTab };

type StepQuote = QuoteLike & {
  id: string;
  quote_type?: string | null;
  work_status?: string | null;
  advance_request_amount?: number | null;
};

/**
 * Next step of a root quote for the "Action" column (prototype data.js nextStep), from the real
 * quote, its amendments, its active invoice and the customer's payments.
 */
export function quoteStep(
  q: StepQuote,
  all: StepQuote[],
  invoices: (InvoiceLike & { id: string; quote_id: string | null })[],
  payments: PaymentLike[],
  labels: Record<
    | "edit"
    | "accept"
    | "duplicate"
    | "amendment"
    | "issue"
    | "collect"
    | "invoice"
    | "advance"
    | "start"
    | "ready"
    | "plan"
    | "fulfil"
    | "prepare"
    | "view",
    string
  >,
): QuoteStep {
  if (q.status === "draft") return { label: labels.edit, tab: "quote" };
  if (q.status === "sent" || q.status === "follow_up")
    return { label: labels.accept, tab: "overview" };
  if (q.status !== "accepted") return { label: labels.duplicate, tab: "quote" };
  const amendment = all.some(
    (a) => a.parent_quote_id === q.id && a.quote_type === "amendment" && a.status === "sent",
  );
  if (amendment) return { label: labels.amendment, tab: "quote" };
  const f = invoices.find((x) => x.quote_id === q.id && !x.cancelled_at);
  // Payment state comes from the quote settlement; the invoice only adds the fiscal step.
  const s = rootSettlement(q, invoices, payments);
  if (f) {
    if (f.issue_state === "draft") return { label: labels.issue, tab: "finance" };
    return s.uncovered > 0
      ? { label: labels.collect, tab: "finance" }
      : { label: labels.invoice, tab: "finance" };
  }
  const work = normalizeWorkStatus(q.work_status);
  if (s.advanceMissing > 0 && work === "not_started") {
    return { label: labels.advance, tab: "finance" };
  }
  const byWork: Partial<Record<string, QuoteStep>> = {
    not_started: { label: labels.start, tab: "work" },
    materials_purchase: { label: labels.ready, tab: "work" },
    in_production: { label: labels.ready, tab: "work" },
    ready: { label: labels.plan, tab: "work" },
    installation_scheduled: { label: labels.fulfil, tab: "work" },
    completed: { label: labels.prepare, tab: "finance" },
  };
  return byWork[work] ?? { label: labels.view, tab: "overview" };
}
