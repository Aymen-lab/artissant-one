import {
  calculateInvoiceFinancialSummary,
  getInvoiceDisplayStatus,
  type InvoiceDisplayStatus,
  type InvoiceFinancialSummary,
} from "@/features/invoices/invoice-domain";
import { paymentState } from "@/features/payments/payment-states";
import { normalizeWorkStatus } from "@/features/quotes/quote-workflow";
import { sumTnd } from "@/shared/lib/money";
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
export const isIssued = (f: InvoiceLike) => !f.cancelled_at && f.issue_state !== "draft";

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

export function customerMoney({
  quotes,
  invoices,
  payments,
}: {
  quotes: QuoteLike[];
  invoices: InvoiceLike[];
  payments: PaymentLike[];
}): CustomerMoney {
  const issued = invoices.filter(isIssued).map((f) => invoiceMoney(f, payments));
  return {
    quoted: sumTnd(
      quotes.filter((q) => isRootQuote(q) && q.status !== "rejected").map(contractAmount),
    ),
    invoiced: sumTnd(issued.map((m) => m.summary.invoiceTotal)),
    collected: sumTnd(
      payments.filter((p) => paymentState(p) === "collected").map((p) => p.amount ?? 0),
    ),
    rest: sumTnd(issued.map((m) => m.summary.remainingBalance)),
    late: sumTnd(issued.filter((m) => m.summary.isOverdue).map((m) => m.summary.remainingBalance)),
  };
}

/** Root quote count, balance and late balance per customer for the Clients list. */
export function listFigures(
  quotes: CustomerQuoteFigures[],
  invoices: CustomerInvoiceFigures[],
): Map<string, CustomerListFigures> {
  const out = new Map<string, CustomerListFigures>();
  const get = (id: string) => {
    let v = out.get(id);
    if (!v) out.set(id, (v = { quotes: 0, rest: 0, late: 0 }));
    return v;
  };
  for (const q of quotes) if (isRootQuote(q)) get(q.customer_id).quotes += 1;
  for (const f of invoices) {
    if (!isIssued(f)) continue;
    const { summary } = invoiceMoney(f);
    const v = get(f.customer_id);
    v.rest = sumTnd([v.rest, summary.remainingBalance]);
    if (summary.isOverdue) v.late = sumTnd([v.late, summary.remainingBalance]);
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
  if (f) {
    if (f.issue_state === "draft") return { label: labels.issue, tab: "finance" };
    return invoiceMoney(f, payments).summary.remainingBalance > 0
      ? { label: labels.collect, tab: "finance" }
      : { label: labels.invoice, tab: "finance" };
  }
  const work = normalizeWorkStatus(q.work_status);
  const requested = Number(q.advance_request_amount ?? 0);
  const got = sumTnd(
    payments
      .filter(
        (p) =>
          p.quote_id === q.id &&
          p.payment_type === "deposit" &&
          ["collected", "pending"].includes(paymentState(p)),
      )
      .map((p) => p.amount ?? 0),
  );
  if (requested > 0 && got < requested && work === "not_started") {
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
